import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { queueReport, logActivity } from '@/lib/reports';
import { ORDER_STATUS } from '@/lib/constants';
import { logGeo } from '@/lib/geo';
import { pspConfig, pspStart, pspLabel, pspNameFa } from '@/lib/psp';
import { notifyAdmins } from '@/lib/notify';
import { logSecurity } from '@/lib/security';

export const dynamic = 'force-dynamic';

// ─── پلن مالی ۲٫۱ (پیام ۴۱) + پیام ۵۱: پرداخت «فقط واقعی» ────────────────────
// درگاه شبیه‌سازی شاپرک/شتاب (init/gateway-confirm/gateway-fail) و کل مسیر
// /pay-test حذف شد. تنها دو مسیر مجاز است:
//   ۱) gateway-start  → ریدایرکت واقعی به درگاه PSP (زیبال/زرین‌پال) → callback GET با verify سمت سرور
//   ۲) card-submit    → رسید کارت‌به‌کارت برای تأیید دستی ادمین
// اگر مرچنت واقعی تنظیم نشده باشد، مسیر درگاه پاسخ شفاف ۵۰۳ می‌دهد و کارت‌به‌کارت
// به‌عنوان تنها روش پرداخت معرفی می‌شود. هیچ دادهٔ کارتی (PAN/رمز/OTP) ذخیره نمی‌شود.
// کدهای سفارش جدید CN- و قدیمی AS- هر دو پذیرفته می‌شوند (پیام ۳۹).
const ORDER_CODE_RE = /^(AS|CN)-\d{6}$/;
const startSchema = z.object({
  action: z.literal('gateway-start'),
  code: z.string().trim().regex(ORDER_CODE_RE),
  mobile: z.string().trim().regex(/^09\d{9}$/),
});
const cardSubmitSchema = z.object({
  action: z.literal('card-submit'),
  code: z.string().trim().regex(ORDER_CODE_RE),
  mobile: z.string().trim().regex(/^09\d{9}$/),
  rrn: z.string().trim().min(6).max(40),
});

/** URL کامل callback بر پایهٔ هدرهای درخواست (دامنهٔ عمومی پشت Cloudflare) */
function originOf(req: Request): string {
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

/** GET /api/payments — وضعیت درگاه واقعی برای انتخاب مسیر UI (فقط واقعی — بدون شبیه‌سازی) */
export async function GET() {
  const cfg = await pspConfig();
  if (!cfg) {
    return NextResponse.json({
      ok: true,
      psp: null,
      configured: false,
      simulated: false,
      message: 'درگاه پرداخت آنلاین در حال حاضر فعال نیست — پرداخت با کارت‌به‌کارت انجام می‌شود.',
    });
  }
  return NextResponse.json({
    ok: true,
    psp: cfg.provider,
    pspName: pspNameFa(cfg.provider),
    label: pspLabel(cfg),
    configured: true,
    simulated: false,
  });
}

/** POST /api/payments — دو action واقعی: gateway-start | card-submit */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  const start = startSchema.safeParse(body);
  if (start.success) {
    const cfg = await pspConfig();
    if (!cfg) {
      await logSecurity('PAY_FAIL', { req, detail: `درگاه کانفیگ نشده — سفارش ${start.data.code}` });
      return NextResponse.json(
        { error: 'PSP_NOT_CONFIGURED', simulated: false, message: 'درگاه پرداخت آنلاین فعال نیست — لطفاً با کارت‌به‌کارت پرداخت کنید یا با پشتیبانی تماس بگیرید.' },
        { status: 503 }
      );
    }
    const order = await db.order.findUnique({
      where: { code: start.data.code },
      include: { customer: true },
    });
    if (!order || order.customer.mobile !== start.data.mobile) {
      return NextResponse.json({ error: 'NOT_FOUND', message: 'سفارش با این کد و موبایل یافت نشد' }, { status: 404 });
    }
    if (order.status !== ORDER_STATUS.PENDING_PAYMENT) {
      return NextResponse.json({ error: 'NOT_PAYABLE', message: 'این سفارش در وضعیت قابل پرداخت نیست' }, { status: 400 });
    }
    const payment = await db.payment.create({
      data: { orderId: order.id, method: 'GATEWAY', status: 'PENDING', amount: order.total },
    });
    try {
      const cb = `${originOf(req)}/api/payments/callback?paymentId=${encodeURIComponent(payment.id)}`;
      const started = await pspStart({
        cfg,
        amountToman: order.total,
        callbackUrl: cb,
        description: `پرداخت سفارش ${order.code} — چیزینی`,
        orderId: payment.id,
        mobile: order.customer.mobile,
      });
      await logActivity('CUSTOMER', `آغاز پرداخت واقعی ${order.code}`, `${pspLabel(cfg)} — مبلغ ${order.total.toLocaleString('fa-IR')} تومان`);
      return NextResponse.json({ ok: true, paymentId: payment.id, redirectUrl: started.redirectUrl, psp: cfg.provider, pspName: pspNameFa(cfg.provider), label: pspLabel(cfg), simulated: false });
    } catch (err) {
      await db.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }).catch(() => {});
      await logSecurity('PAY_FAIL', { req, detail: `آغاز پرداخت ${order.code} شکست خورد` });
      await logActivity('CUSTOMER', `آغاز پرداخت واقعی ${order.code} شکست خورد`, err instanceof Error ? err.message : 'خطای نامعلوم');
      await notifyAdmins('PAYMENT', `آغاز پرداخت ناموفق — ${order.code}`, `ارتباط با ${pspLabel(cfg)} برقرار نشد. مشتری می‌تواند کارت‌به‌کارت پرداخت کند.`, '/admin');
      return NextResponse.json({ error: 'PSP_START_FAILED', message: 'ارتباط با درگاه پرداخت ناموفق بود — چند لحظه بعد تلاش کنید' }, { status: 502 });
    }
  }

  const card = cardSubmitSchema.safeParse(body);
  if (card.success) {
    const order = await db.order.findUnique({ where: { code: card.data.code }, include: { customer: true } });
    if (!order || order.customer.mobile !== card.data.mobile) {
      return NextResponse.json({ error: 'NOT_FOUND', message: 'سفارش با این کد و موبایل یافت نشد' }, { status: 404 });
    }
    const payment = await db.payment.create({
      data: { orderId: order.id, method: 'CARD_TRANSFER', status: 'AWAITING_ADMIN', amount: order.total, rrn: card.data.rrn },
    });
    await db.orderEvent.create({
      data: {
        orderId: order.id,
        status: ORDER_STATUS.PENDING_PAYMENT,
        noteFa: `رسید کارت‌به‌کارت ثبت شد (پیگیری ${card.data.rrn}) — در انتظار تأیید ادمین`,
        noteEn: `Card transfer receipt submitted (RRN ${card.data.rrn}) — awaiting admin confirmation`,
      },
    });
    await queueReport(
      'PAYMENT',
      `رسید کارت‌به‌کارت سفارش ${order.code} ثبت شد`,
      [
        `کد سفارش: ${order.code} | مشتری: ${order.customer.fullName} (${order.customer.mobile})`,
        `مبلغ: ${order.total.toLocaleString('fa-IR')} تومان | شمارهٔ رسید: ${card.data.rrn}`,
        'تأیید پس از واریز به حساب شرکت، از پنل ادمین انجام می‌شود.',
        `زمان: ${new Date().toLocaleString('fa-IR')}`,
      ].join('\n')
    );
    await notifyAdmins('PAYMENT', `رسید کارت‌به‌کارت — ${order.code}`, `مبلغ ${order.total.toLocaleString('fa-IR')} تومان — رسید ${card.data.rrn} در انتظار تأیید شماست.`, '/admin');
    await logActivity('CUSTOMER', `رسید کارت‌به‌کارت ${order.code} ثبت شد`, `مبلغ ${order.total} — در انتظار تأیید ادمین`);
    return NextResponse.json({ ok: true, paymentId: payment.id });
  }

  return NextResponse.json({ error: 'INVALID_ACTION', message: 'درخواست پرداخت نامعتبر است' }, { status: 400 });
}
