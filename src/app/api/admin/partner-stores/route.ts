import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { isAdmin, unauthorized } from '@/lib/adminAuth';
import { logActivity } from '@/lib/reports';

export const dynamic = 'force-dynamic';

// ─── پیام ۴۳: پنل بررسی فروشگاه‌های همکار (ادمین/مالک) ──
// مراحل: SUBMITTED → ID_CHECK (شاهکار/نشانی/مالیات) → LICENSE_CHECK (مجوزیار) → ACTIVE | REJECTED
// پورسانت مطابق ترب: درصد توافق‌شده با ثبت‌کننده (پیش‌فرض صفر = مدل ترب) — در محاسبات فروش لحاظ می‌شود.
// تسویه به قیمت انبار؛ فروش ثبت‌شدهٔ هر فروشگاه با پورسانت محاسبه‌شده ثبت می‌شود.

const STATUS_FA: Record<string, string> = {
  SUBMITTED: 'دریافت شد',
  ID_CHECK: 'احراز هویت هویتی',
  LICENSE_CHECK: 'استعلام جواز',
  ACTIVE: 'فعال',
  REJECTED: 'رد شده',
};

/** GET /api/admin/partner-stores → { stores, totals } */
export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  const stores = await db.partnerStore.findMany({
    orderBy: { createdAt: 'desc' },
    include: { sales: { orderBy: { createdAt: 'desc' }, take: 5 } },
  });
  const totals = await db.partnerStoreSale.aggregate({ _count: { id: true }, _sum: { amount: true, commission: true, warehouseAmount: true } });
  return NextResponse.json({
    stores: stores.map((r) => ({
      id: r.id, code: r.code, storeName: r.storeName, ownerName: r.ownerName,
      ownerNationalId: r.ownerNationalId, mobile: r.mobile, phone: r.phone,
      city: r.city, address: r.address, website: r.website, category: r.category,
      licenseType: r.licenseType, licenseNumber: r.licenseNumber, licenseIssuer: r.licenseIssuer,
      verify: { mojavez: r.verifyMojavez, shahkar: r.verifyShahkar, neshani: r.verifyNeshani, tax: r.verifyTax },
      verifiedAt: r.verifiedAt, verifiedBy: r.verifiedBy,
      commissionPct: r.commissionPct, commissionAgreedAt: r.commissionAgreedAt, commissionNote: r.commissionNote,
      warehouseTerms: r.warehouseTerms, status: r.status, statusFa: STATUS_FA[r.status] ?? r.status,
      rejectReason: r.rejectReason, active: r.active, createdAt: r.createdAt, updatedAt: r.updatedAt,
      salesRecent: r.sales.map((s) => ({ id: s.id, amount: s.amount, warehouseAmount: s.warehouseAmount, commission: s.commission, note: s.note, createdAt: s.createdAt })),
    })),
    totals: { salesCount: totals._count.id, salesAmount: totals._sum.amount ?? 0, warehouseAmount: totals._sum.warehouseAmount ?? 0, commission: totals._sum.commission ?? 0 },
  });
}

const patchSchema = z.object({
  id: z.string().trim().min(1),
  verifyMojavez: z.boolean().optional(),
  verifyShahkar: z.boolean().optional(),
  verifyNeshani: z.boolean().optional(),
  verifyTax: z.boolean().optional(),
  commissionPct: z.number().min(0).max(50).optional(),
  commissionNote: z.string().trim().max(400).optional().nullable(),
  status: z.enum(['SUBMITTED', 'ID_CHECK', 'LICENSE_CHECK', 'ACTIVE', 'REJECTED']).optional(),
  rejectReason: z.string().trim().max(400).optional().nullable(),
  active: z.boolean().optional(),
  warehouseTerms: z.boolean().optional(),
});

/** PATCH — تیک مراحل احراز هویت، پورسانت توافق‌شده، تغییر وضعیت */
export async function PATCH(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  const p = patchSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: p.error.issues[0]?.message ?? 'نامعتبر' }, { status: 400 });
  }
  const { id, status, commissionPct, ...rest } = p.data;
  const cur = await db.partnerStore.findUnique({ where: { id } });
  if (!cur) return NextResponse.json({ error: 'NOT_FOUND', message: 'فروشگاه یافت نشد' }, { status: 404 });

  const data: Record<string, unknown> = { ...rest };
  if (commissionPct !== undefined) {
    data.commissionPct = commissionPct;
    data.commissionAgreedAt = new Date(); // پورسانت حین ثبت با ثبت‌کننده توافق شد — قفل
  }

  const nextStatus = status ?? cur.status;
  // گیت فعال‌سازی: هر چهار مرحلهٔ احراز هویت + جواز ثبت‌شده الزامی است
  if (nextStatus === 'ACTIVE') {
    const v = {
      mojavez: rest.verifyMojavez ?? cur.verifyMojavez,
      shahkar: rest.verifyShahkar ?? cur.verifyShahkar,
      neshani: rest.verifyNeshani ?? cur.verifyNeshani,
      tax: rest.verifyTax ?? cur.verifyTax,
    };
    if (!v.mojavez || !v.shahkar || !v.neshani || !v.tax) {
      return NextResponse.json(
        { error: 'VERIFY_INCOMPLETE', message: 'تا تأیید در هر چهار سایت احراز هویت (مجوزیار، شاهکار، نشانی، مالیات) فعال‌سازی مجاز نیست' },
        { status: 400 }
      );
    }
    data.verifiedAt = new Date();
    data.verifiedBy = 'ADMIN';
    if (commissionPct === undefined && cur.commissionAgreedAt == null) {
      return NextResponse.json(
        { error: 'COMMISSION_NOT_AGREED', message: 'پورسانت توافق‌شدهٔ حین ثبت ثبت نشده است — ابتدا درصد پورسانت را ثبت کنید' },
        { status: 400 }
      );
    }
  }
  if (status) data.status = status;
  if (status === 'REJECTED' && !p.data.rejectReason) {
    return NextResponse.json({ error: 'REASON_REQUIRED', message: 'ثبت دلیل رد الزامی است' }, { status: 400 });
  }

  const row = await db.partnerStore.update({ where: { id }, data });
  await logActivity('ADMIN', `بروزرسانی فروشگاه همکار ${row.code} — ${row.storeName}`, `وضعیت: ${row.status} | احراز: مجوزیار=${row.verifyMojavez} شاهکار=${row.verifyShahkar} نشانی=${row.verifyNeshani} مالیات=${row.verifyTax} | پورسانت: ${row.commissionPct}٪`);
  return NextResponse.json({ ok: true, store: { id: row.id, code: row.code, status: row.status, commissionPct: row.commissionPct } });
}

const saleSchema = z.object({
  action: z.literal('add-sale'),
  storeId: z.string().trim().min(1),
  amount: z.number().int().min(1000).max(50_000_000_000), // مبلغ فروش (قیمت نمایش‌داده‌شده)
  warehouseAmount: z.number().int().min(0).max(50_000_000_000), // تسویه به قیمت انبار
  note: z.string().trim().max(300).optional().nullable(),
});

/** POST — ثبت فروش فروشگاه همکار + محاسبهٔ پورسانت توافق‌شده (در محاسبات لحاظ می‌شود) */
export async function POST(req: Request) {
  if (!(await isAdmin())) return unauthorized();
  const s = saleSchema.safeParse(await req.json().catch(() => null));
  if (!s.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: s.error.issues[0]?.message ?? 'نامعتبر' }, { status: 400 });
  }
  const { storeId, amount, warehouseAmount, note } = s.data;
  const store = await db.partnerStore.findUnique({ where: { id: storeId } });
  if (!store) return NextResponse.json({ error: 'NOT_FOUND', message: 'فروشگاه یافت نشد' }, { status: 404 });
  if (store.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'NOT_ACTIVE', message: 'فقط فروشگاه‌های فعال (احراز هویت‌شده) فروش ثبت می‌کنند' }, { status: 400 });
  }
  const commission = Math.round((amount * store.commissionPct) / 100);
  const sale = await db.partnerStoreSale.create({
    data: { storeId, amount, warehouseAmount, commission, note: note ?? null },
  });
  await logActivity('ADMIN', `ثبت فروش فروشگاه همکار ${store.code}`, `فروش: ${amount.toLocaleString('fa-IR')} | تسویهٔ انبار: ${warehouseAmount.toLocaleString('fa-IR')} | پورسانت ${store.commissionPct}٪: ${commission.toLocaleString('fa-IR')} تومان`);
  return NextResponse.json({ ok: true, sale: { id: sale.id, amount, warehouseAmount, commission } });
}
