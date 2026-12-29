import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { queueReport, logActivity } from '@/lib/reports';
import { formatJalaliTime } from '@/lib/jalali';
import { nationalIdValid, NATIONAL_ID_MSG, HEDA_TRACKING_MSG, HEDA_CONFIRM_MSG } from '@/lib/nationalId';

export const dynamic = 'force-dynamic';

const schema = z.object({
  fullName: z.string().trim().min(3).max(120),
  // پیام ۴۹: کد ملی همکار فنی + اعتبارسنجی الگوریتم کد ملی ایران
  nationalId: z.string({ required_error: 'کد ملی الزامی است — ثبت‌نام همکاران ملزم به احراز هویت سامانهٔ هدا است' }).trim().regex(/^\d{10}$/, 'کد ملی باید ۱۰ رقم باشد').refine(nationalIdValid, NATIONAL_ID_MSG),
  mobile: z.string().trim().regex(/^09\d{9}$/, 'تلفن همراه باید با ۰۹ شروع شده و ۱۱ رقم باشد'),
  city: z.string().trim().min(2).max(60),
  field: z.string().trim().min(2).max(120),
  resume: z.string().trim().max(4000).optional().nullable(),
  // پیام ۴۹: احراز هویت سامانهٔ هدا (autpwa.ncr.ir — پیام ۵۰) الزامی است
  hedaTrackingCode: z.string({ required_error: HEDA_TRACKING_MSG }).trim().min(4, HEDA_TRACKING_MSG).max(60),
  hedaConfirmed: z.boolean({ required_error: HEDA_CONFIRM_MSG }).refine((v) => v, HEDA_CONFIRM_MSG),
});

/** جذب همکار — ثبت مستقیم درخواست در پنل ادمین چیزی‌نی (PRD §8)
 *  پیام ۴۹: ثبت‌نام ملزم به احراز هویت سامانهٔ هدا — کد ملی معتبر + کد پیگیری هدا + تیک تأیید */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? 'اطلاعات فرم نامعتبر است';
    return NextResponse.json({ error: 'INVALID_INPUT', message: msg }, { status: 400 });
  }
  const { fullName, nationalId, mobile, city, field, resume, hedaTrackingCode } = parsed.data;

  // کد ملی تکراری: اگر قبلاً درخواست داده، وضعیت فعلی را برمی‌گردانیم
  const existing = await db.worker.findUnique({ where: { nationalId } });
  if (existing) {
    if (existing.status === 'REJECTED') {
      await db.worker.update({
        where: { id: existing.id },
        data: { fullName, nationalId, mobile, city, field, resume: resume ?? null, hedaTrackingCode, hedaVerifiedAt: new Date(), status: 'PENDING' },
      });
      await queueReport('WORKER', `درخواست مجدد همکاری ${fullName}`, [
        `نام: ${fullName} | کد ملی: ${nationalId}`,
        `موبایل: ${mobile} | شهر: ${city} | رشته: ${field}`,
        resume ? `سوابق: ${resume}` : '',
        `احراز هویت هدا ✓ کد پیگیری: ${hedaTrackingCode}`,
        `زمان: ${formatJalaliTime(new Date())}`,
      ].filter(Boolean).join('\n'));
      return NextResponse.json({ ok: true, status: 'PENDING' });
    }
    return NextResponse.json({
      ok: true,
      status: existing.status,
      message: existing.status === 'APPROVED' ? 'شما همکار تأییدشدهٔ چیزی‌نی هستید' : 'درخواست همکاری شما قبلاً ثبت شده و در انتظار بررسی ادمین است',
    });
  }

  await db.worker.create({
    data: { fullName, nationalId, mobile, city, field, resume: resume ?? null, hedaTrackingCode, hedaVerifiedAt: new Date(), status: 'PENDING' },
  });
  await queueReport(
    'WORKER',
    `درخواست جذب همکار جدید — ${fullName}`,
    [
      `نام: ${fullName} | کد ملی: ${nationalId}`,
      `موبایل: ${mobile} | شهر: ${city}`,
      `رشتهٔ تخصصی: ${field}`,
      resume ? `سوابق: ${resume}` : '',
      `احراز هویت هدا ✓ کد پیگیری: ${hedaTrackingCode}`,
      `زمان: ${formatJalaliTime(new Date())}`,
    ].filter(Boolean).join('\n')
  );
  await logActivity('CUSTOMER', `درخواست جذب همکار: ${fullName} (احراز هویت هدا ✓)`, `رشته: ${field} | شهر: ${city} | کد پیگیری هدا: ${hedaTrackingCode}`);
  return NextResponse.json({ ok: true, status: 'PENDING' });
}
