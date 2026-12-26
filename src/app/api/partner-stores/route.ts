import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { logActivity } from '@/lib/reports';
import { logGeo } from '@/lib/geo';

export const dynamic = 'force-dynamic';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): ثبت فروشگاه برای همکاری و عرضهٔ کالا (مانند ترب) ──
// «فروشگاه ها بتوانند جهت همکاری با ما، فروشگاه خود را ثبت نموده و بدینوسیله
//  کالاهای خود را عرضه نمایند.»
// قواعد مدل (ثابت‌های همکاری):
//  ۱) ثبت‌نام فقط با جواز یا پروانهٔ کسب — الزامی؛ سپس تأیید اجباری در سایت‌های احراز هویت
//     (درگاه ملی مجوزها mojavez.ir، شاهکار shahkar.ir، نشانی ملی neshani.ir، ثبت‌نام مالیاتی my.tax.gov.ir)
//     — تا احراز کامل، فروشگاه فعال نمی‌شود.
//  ۲) پورسانت مطابق پورسانت ترب (مدل ترب = بدون پورسانت فروش) — در ثبت با ثبت‌کننده توافق و
//     پس از تأیید ادمین قفل می‌شود؛ در محاسبات فروش لحاظ می‌شود.
//  ۳) تسویه به قیمت انبار؛ قیمت فروش فروشگاه در میز کالا نمایش داده می‌شود.
const schema = z.object({
  storeName: z.string().trim().min(2).max(120),
  ownerName: z.string().trim().min(3).max(120),
  ownerNationalId: z.string().trim().regex(/^\d{10}$/, 'کد ملی باید ۱۰ رقم باشد'),
  mobile: z.string().trim().regex(/^09\d{9}$/, 'تلفن همراه باید با ۰۹ شروع شده و ۱۱ رقم باشد'),
  phone: z.string().trim().max(20).optional().nullable(),
  city: z.string().trim().min(2).max(60),
  address: z.string().trim().min(10).max(600),
  website: z.string().trim().max(200).optional().nullable(),
  category: z.enum(['COMPUTER', 'MOBILE', 'APPLIANCE', 'DIGITAL', 'OTHER']).default('OTHER'),
  licenseType: z.enum(['جواز کسب', 'پروانه کسب', 'مجوز ثبت‌شده']).default('جواز کسب'),
  licenseNumber: z.string().trim().min(2).max(60),
  licenseIssuer: z.string().trim().max(160).optional().nullable(),
  consent: z.literal(true, { message: 'پذیرش قواعد همکاری (تسویه به قیمت انبار + احراز هویت) الزامی است' }),
});

/** POST /api/partner-stores → ثبت درخواست همکاری فروشگاه (مانند ترب) */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? 'دادهٔ ثبت فروشگاه نامعتبر است';
    return NextResponse.json({ error: 'INVALID_INPUT', message: msg }, { status: 400 });
  }
  const d = parsed.data;

  // ضدتکرار: برای هر کد ملی فقط یک درخواست فعال/دربررسی
  const dup = await db.partnerStore.findFirst({
    where: { ownerNationalId: d.ownerNationalId, status: { not: 'REJECTED' } },
    select: { code: true, status: true },
  });
  if (dup) {
    return NextResponse.json(
      { error: 'DUPLICATE', message: `برای این کد ملی قبلاً درخواستی ثبت شده است (کد پیگیری: ${dup.code})` },
      { status: 409 }
    );
  }

  // کد پیگیری یکتا PS-XXXXXX
  let code = `PS-${Math.floor(100000 + Math.random() * 900000)}`;
  for (let i = 0; i < 5; i++) {
    const ex = await db.partnerStore.findUnique({ where: { code }, select: { id: true } });
    if (!ex) break;
    code = `PS-${Math.floor(100000 + Math.random() * 900000)}`;
  }

  const row = await db.partnerStore.create({
    data: {
      code,
      storeName: d.storeName,
      ownerName: d.ownerName,
      ownerNationalId: d.ownerNationalId,
      mobile: d.mobile,
      phone: d.phone ?? null,
      city: d.city,
      address: d.address,
      website: d.website ?? null,
      category: d.category,
      licenseType: d.licenseType,
      licenseNumber: d.licenseNumber,
      licenseIssuer: d.licenseIssuer ?? null,
      status: 'SUBMITTED',
      // پورسانت مدل ترب — پس از احراز هویت با ثبت‌کننده نهایی می‌شود
      commissionNote: 'پورسانت مطابق مدل ترب (بدون پورسانت فروش) — حین ثبت با ثبت‌کننده توافق و پس از احراز هویت قفل می‌شود.',
    },
  });

  await logActivity('CUSTOMER', `ثبت‌نام فروشگاه همکار ${code}`, `فروشگاه: ${d.storeName} | شهر: ${d.city} | ${d.licenseType}: ${d.licenseNumber}`);
  await logGeo('ORDER', req, code); // ضدکلاهبرداری — سطح شبکه

  return NextResponse.json({
    ok: true,
    code,
    message: 'ثبت‌نام فروشگاه دریافت شد. پس از تأیید در سایت‌های احراز هویت (مجوزیار، شاهکار، نشانی، مالیات) و توافق پورسانت، همکاری فعال می‌شود.',
    steps: [
      'بررسی و احراز هویت مدارک (۱ تا ۳ روز کاری)',
      'استعلام جواز از درگاه ملی مجوزهای کشور',
      'توافق نهایی پورسانت (مطابق مدل ترب)',
      'فعال‌سازی عرضهٔ کالاها با تسویهٔ قیمت انبار',
    ],
  });
}

/** GET /api/partner-stores?code=PS-XXXXXX → وضعیت ثبت‌نام برای پیگیری ثبت‌کننده */
export async function GET(req: Request) {
  const code = (new URL(req.url).searchParams.get('code') ?? '').trim().toUpperCase();
  if (!/^PS-\d{6}$/.test(code)) {
    return NextResponse.json({ error: 'INVALID_CODE', message: 'کد پیگیری باید به‌شکل PS-XXXXXX باشد' }, { status: 400 });
  }
  const row = await db.partnerStore.findUnique({ where: { code } });
  if (!row) {
    return NextResponse.json({ error: 'NOT_FOUND', message: 'درخواستی با این کد یافت نشد' }, { status: 404 });
  }
  const STATUS_FA: Record<string, string> = {
    SUBMITTED: 'دریافت شد — در انتظار بررسی',
    ID_CHECK: 'در حال احراز هویت هویتی (شاهکار/نشانی/مالیات)',
    LICENSE_CHECK: 'در حال استعلام جواز کسب (درگاه ملی مجوزها)',
    ACTIVE: 'فعال — همکاری و عرضهٔ کالا آغاز شد',
    REJECTED: 'رد شد',
  };
  return NextResponse.json({
    ok: true,
    code: row.code,
    storeName: row.storeName,
    status: row.status,
    statusFa: STATUS_FA[row.status] ?? row.status,
    verify: {
      mojavez: row.verifyMojavez,
      shahkar: row.verifyShahkar,
      neshani: row.verifyNeshani,
      tax: row.verifyTax,
    },
    commissionPct: row.commissionPct, // پورسانت توافق‌شدهٔ خودِ فروشگاه
    commissionLocked: row.commissionAgreedAt != null,
    rejectReason: row.status === 'REJECTED' ? row.rejectReason : null,
    createdAt: row.createdAt,
  });
}
