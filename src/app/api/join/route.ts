import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { createPartner, partnerCodeValid } from '@/lib/partnerAuth';
import { ensureBootstrap } from '@/lib/bootstrap';
import { getSettings } from '@/lib/settings';
import { logActivity } from '@/lib/reports';
import { notifyAdmins } from '@/lib/notify'; // پیام ۵۱: اعلان پنل‌ها
import { partnerReferralLink } from '@/lib/partner';
import { nationalIdValid, NATIONAL_ID_MSG, HEDA_TRACKING_MSG, HEDA_CONFIRM_MSG } from '@/lib/nationalId';

export const dynamic = 'force-dynamic';

const schema = z.object({
  kind: z.enum(['HAMKAR', 'MOAREF']),
  fullName: z.string().trim().min(3).max(120),
  mobile: z.string().trim().regex(/^09\d{9}$/, 'تلفن همراه باید ۱۱ رقم و با ۰۹ شروع شود'),
  // پیام ۴۹: کد ملی همکار اجباری + اعتبارسنجی الگوریتم کد ملی ایران
  nationalId: z.string({ required_error: 'کد ملی الزامی است — ثبت‌نام همکاران ملزم به احراز هویت سامانهٔ هدا است' }).trim().regex(/^\d{10}$/, 'کد ملی باید دقیقاً ۱۰ رقم باشد').refine(nationalIdValid, NATIONAL_ID_MSG),
  // پیام ۴۹: احراز هویت سامانهٔ هدا (autpwa.ncr.ir — پیام ۵۰) الزامی است
  hedaTrackingCode: z.string({ required_error: HEDA_TRACKING_MSG }).trim().min(4, HEDA_TRACKING_MSG).max(60),
  hedaConfirmed: z.boolean({ required_error: HEDA_CONFIRM_MSG }).refine((v) => v, HEDA_CONFIRM_MSG),
  password: z.string().min(6).max(60),
  city: z.string().trim().max(60).optional().nullable(),
  field: z.string().trim().max(80).optional().nullable(),
});

/** POST /api/join — بخش جذب همکار: ثبت‌نام همکار (فنی) یا معرف + صدور کد معرف و QR
 *  پیام ۴۹: ثبت‌نام ملزم به احراز هویت سامانهٔ هدا — کد ملی معتبر + کد پیگیری هدا + تیک تأیید */
export async function POST(req: Request) {
  await ensureBootstrap();
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'اطلاعات ثبت‌نام ناقص است' }, { status: 400 });
  }
  const d = parsed.data;

  const dupMobile = await db.partner.findUnique({ where: { mobile: d.mobile }, select: { id: true } });
  if (dupMobile) {
    return NextResponse.json({ error: 'DUPLICATE', message: 'این شماره موبایل قبلاً ثبت شده است — وارد پنل همکار شوید' }, { status: 409 });
  }
  const dupNat = await db.partner.findUnique({ where: { nationalId: d.nationalId }, select: { id: true } });
  if (dupNat) {
    return NextResponse.json({ error: 'DUPLICATE', message: 'این کد ملی قبلاً ثبت شده است' }, { status: 409 });
  }

  const created = await createPartner({
    kind: d.kind,
    fullName: d.fullName,
    mobile: d.mobile,
    nationalId: d.nationalId,
    hedaTrackingCode: d.hedaTrackingCode,
    password: d.password,
    city: d.city ?? null,
    field: d.field ?? null,
  });
  await logActivity('PARTNER', `ثبت‌نام جدید ${d.kind === 'HAMKAR' ? 'همکار فنی' : 'معرف'} — ${created.code} (احراز هویت هدا ✓ کد پیگیری: ${d.hedaTrackingCode})`, d.fullName);
  await notifyAdmins('MESSAGE', `ثبت‌نام جدید ${d.kind === 'HAMKAR' ? 'همکار فنی' : 'معرف'} — ${d.fullName}`, `کد: ${created.code} — احراز هویت هدا ✓ (کد پیگیری: ${d.hedaTrackingCode})`, '/admin');

  const origin = process.env.PUBLIC_BASE_URL || 'https://www.chizini.ir';
  const link = partnerReferralLink(created.code, origin);
  return NextResponse.json({
    ok: true,
    code: created.code,
    kind: d.kind,
    link,
    qrUrl: `/api/qr?text=${encodeURIComponent(link)}`,
    panelUrl: '/hamkar',
    // پیام ۵۹ (دستور مالک): متن قواعد ثبت‌نام = فقط ۳ مورد رسمی — جملات پلن حجمی حذف شد
    rules: 'خرید اول مشتریِ معرفی‌شده: ۲۰۰٬۰۰۰ تومان تخفیف — بعد از آن طبق سقف‌های وفاداری. حق معرف: ۵۰٪ سود خالص چیزی‌نی از هر خرید معرفی‌شده (خدمات یا کالا) — علاوه بر پورسانت حجمی. پورسانت‌ها در کیف پول چیزی‌نی تا تائید نهایی مدیر/ادمین شمرده و قابل برداشت می‌شوند.',
  });
}

/** GET /api/join?code=XXX — اعتبارسنجی کد معرف (برای لندینگ لینک معرف) */
export async function GET(req: Request) {
  await ensureBootstrap();
  const code = new URL(req.url).searchParams.get('code') ?? '';
  if (!code) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400 });
  const v = await partnerCodeValid(code);
  if (!v.ok) return NextResponse.json({ ok: false }, { status: 404 });
  const s = await getSettings();
  return NextResponse.json({
    ok: true,
    code: code.toUpperCase(),
    kind: v.kind,
    name: v.name,
    owner: code.toUpperCase() === (s.OWNER_REFERRAL_CODE || 'CHIZINI-OWNER'),
  });
}
