import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { queueReport, logActivity } from '@/lib/reports';
import { ORDER_STATUS } from '@/lib/constants';
import { logGeo } from '@/lib/geo';
import { pspConfig, pspStart, pspLabel, pspNameFa } from '@/lib/psp';
import { notifyAdmins } from '@/lib/notify';
import { logSecurity } from '@/lib/security';
import { createPayToken, isProductOrderCode } from '@/lib/paytoken';

export const dynamic = 'force-dynamic';

// ─── پلن مالی ۲٫۱ (پیام ۴۱) + پیام ۵۱: پرداخت «فقط واقعی» + پیام ۵۹ ───────────
// درگاه شبیه‌سازی شاپرک/شتاب (init/gateway-confirm/gateway-fail) و کل مسیر
// /pay-test حذف شد. سه مسیر مجاز:
//   ۱) pay-page      → ساخت توکن و «صفحهٔ پرداخت واقعی» /pay/<token> — پیام ۵۹:
//                      مشتری (خدمات AS-/CN- و کالا CNP-/ASP-) همیشه به صفحهٔ پرداخت
//                      واقعی منتقل می‌شود و همان‌جا می‌تواند پرداخت کند (درگاه واقعی
//                      یا کارت‌به‌کارت واقعی — بسته به کانفیگ مرچنت).
//   ۲) gateway-start → ریدایرکت مستقیم به درگاه PSP واقعی (زیبال/زرین‌پال) → callback GET با verify سمت سرور
//   ۳) card-submit   → رسید کارت‌به‌کارت برای تأیید دستی ادمین
// اگر مرچنت واقعی تنظیم نشده باشد، gateway-start پاسخ شفاف ۵۰۳ می‌دهد و مشتری از
// صفحهٔ پرداخت واقعی مسیر کارت‌به‌کارت را می‌بیند. هیچ دادهٔ کارتی ذخیره نمی‌شود.
// کدهای سفارش خدمات CN-/AS- و سفارش کالا CNP-/ASP- پذیرفته می‌شوند.
const ORDER_CODE_RE = /^(AS|CN|CNP|ASP)-\d{6}$/;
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
const payPageSchema = z.object({
  action: z.literal('pay-page'),
  code: z.string().trim().regex(ORDER_CODE_RE),
  mobile: z.string().trim().regex(/^09\d{9}$/),
  ttl: z.number().int().min(5).max(1440).optional(),
});

/** URL کامل callback بر پایهٔ هدرهای درخواست (دامنهٔ عمومی پشت Cloudflare) */
function originOf(req: Request): string {
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

/** واکشی هدف پرداخت — سفارش خدمات یا سفارش کالا با گارد موبایل مشتری */
async function payableTarget(code: string, mobile: string) {
  if (isProductOrderCode(code)) {
    const po = await db.productOrder.findUnique({ where: { code } });
    if (!po || po.mobile !== mobile) return { error: 'NOT_FOUND' as const };
    if (po.status !== 'PENDING') return { error: 'NOT_PAYABLE' as const };
    return { kind: 'PRODUCT' as const, po };
  }
  const order = await db.order.findUnique({ where: { code }, include: { customer: true } });
  if (!order || order.customer.mobile !== mobile) return { error: 'NOT_FOUND' as const };
  if (order.status !== ORDER_STATUS.PENDING_PAYMENT) return { error: 'NOT_PAYABLE' as const };
  return { kind: 'SERVICE' as const, order };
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

/** POST /api/payments — سه action واقعی: pay-page | gateway-start | card-submit */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  // ─── پیام ۵۹: ساخت صفحهٔ پرداخت واقعی — مشتری به /pay/<token> منتقل می‌شود ──
  const page = payPageSchema.safeParse(body);
  if (page.success) {
    const base = originOf(req);
    const res = await createPayToken({
      code: page.data.code,
      mobile: page.data.mobile,
      gateway: 'zibal', // روی صفحهٔ پرداخت، درگاه واقعی کانفیگ‌شده انتخاب می‌شود
      ttlMinutes: page.data.ttl ?? 240,
      createdBy: 'CUSTOMER',
      base,
    });
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: res.error ?? 'ERROR', message: res.message ?? 'خطا' }, { status: res.status });
    }
    await logActivity('CUSTOMER', `انتقال مشتری به صفحهٔ پرداخت واقعی — ${res.row!.code}`, `مبلغ ${res.row!.amount!.toLocaleString('fa-IR')} تومان`);
    return NextResponse.json({
      ok: true,
      action: 'pay-page',
      payUrl: res.row!.payUrl,
      token: res.row!.token,
      code: res.row!.code,
      amount: res.row!.amount,
      expiresAt: res.expiresAt,
    });
  }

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
    const t = await payableTarget(start.data.code, start.data.mobile);
    if ('error' in t) {
      return NextResponse.json(
        { error: t.error, message: t.error === 'NOT_FOUND' ? 'سفارش با این کد و موبایل یافت نشد' : 'این سفارش در وضعیت قابل پرداخت نیست' },
        { status: t.error === 'NOT_FOUND' ? 404 : 400 }
      );
    }
    const amount = t.kind === 'PRODUCT' ? t.po.total : t.order.total;
    const description = t.kind === 'PRODUCT' ? `پرداخت سفارش کالا ${t.po.code} — چیزینی` : `پرداخت سفارش ${t.order.code} — چیزینی`;
    const payCode = t.kind === 'PRODUCT' ? t.po.code : t.order.code;
    const payMobile = t.kind === 'PRODUCT' ? t.po.mobile : t.order.customer.mobile;
    const payment = await db.payment.create({
      data: {
        method: 'GATEWAY',
        status: 'PENDING',
        amount,
        ...(t.kind === 'PRODUCT' ? { productOrderId: t.po.id } : { orderId: t.order.id }),
      },
    });
    try {
      const cb = `${originOf(req)}/api/payments/callback?paymentId=${encodeURIComponent(payment.id)}`;
      const started = await pspStart({
        cfg,
        amountToman: amount,
        callbackUrl: cb,
        description,
        orderId: payment.id,
        mobile: payMobile,
      });
      await logActivity('CUSTOMER', `آغاز پرداخت واقعی ${payCode}`, `${pspLabel(cfg)} — مبلغ ${amount.toLocaleString('fa-IR')} تومان`);
      return NextResponse.json({ ok: true, paymentId: payment.id, redirectUrl: started.redirectUrl, psp: cfg.provider, pspName: pspNameFa(cfg.provider), label: pspLabel(cfg), simulated: false });
    } catch (err) {
      await db.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }).catch(() => {});
      await logSecurity('PAY_FAIL', { req, detail: `آغاز پرداخت ${payCode} شکست خورد` });
      await logActivity('CUSTOMER', `آغاز پرداخت واقعی ${payCode} شکست خورد`, err instanceof Error ? err.message : 'خطای نامعلوم');
      await notifyAdmins('PAYMENT', `آغاز پرداخت ناموفق — ${payCode}`, `ارتباط با ${pspLabel(cfg)} برقرار نشد. مشتری می‌تواند کارت‌به‌کارت پرداخت کند.`, '/admin');
      return NextResponse.json({ error: 'PSP_START_FAILED', message: 'ارتباط با درگاه پرداخت ناموفق بود — چند لحظه بعد تلاش کنید' }, { status: 502 });
    }
  }

  const card = cardSubmitSchema.safeParse(body);
  if (card.success) {
    const t = await payableTarget(card.data.code, card.data.mobile);
    if ('error' in t) {
      return NextResponse.json(
        { error: t.error, message: t.error === 'NOT_FOUND' ? 'سفارش با این کد و موبایل یافت نشد' : 'این سفارش در وضعیت قابل پرداخت نیست' },
        { status: t.error === 'NOT_FOUND' ? 404 : 400 }
      );
    }
    const code = t.kind === 'PRODUCT' ? t.po.code : t.order.code;
    const amount = t.kind === 'PRODUCT' ? t.po.total : t.order.total;
    const fullName = t.kind === 'PRODUCT' ? t.po.fullName : t.order.customer.fullName;
    const payment = await db.payment.create({
      data: {
        method: 'CARD_TRANSFER',
        status: 'AWAITING_ADMIN',
        amount,
        rrn: card.data.rrn,
        ...(t.kind === 'PRODUCT' ? { productOrderId: t.po.id } : { orderId: t.order.id }),
      },
    });
    if (t.kind === 'SERVICE') {
      await db.orderEvent.create({
        data: {
          orderId: t.order.id,
          status: ORDER_STATUS.PENDING_PAYMENT,
          noteFa: `رسید کارت‌به‌کارت ثبت شد (پیگیری ${card.data.rrn}) — در انتظار تأیید ادمین`,
          noteEn: `Card transfer receipt submitted (RRN ${card.data.rrn}) — awaiting admin confirmation`,
        },
      });
    }
    await queueReport(
      'PAYMENT',
      `رسید کارت‌به‌کارت سفارش ${code} ثبت شد`,
      [
        `کد سفارش: ${code} | مشتری: ${fullName} (${card.data.mobile})`,
        `مبلغ: ${amount.toLocaleString('fa-IR')} تومان | شمارهٔ رسید: ${card.data.rrn}`,
        'تأیید پس از واریز به حساب شرکت، از پنل ادمین انجام می‌شود.',
        `زمان: ${new Date().toLocaleString('fa-IR')}`,
      ].join('\n')
    );
    await notifyAdmins('PAYMENT', `رسید کارت‌به‌کارت — ${code}`, `مبلغ ${amount.toLocaleString('fa-IR')} تومان — رسید ${card.data.rrn} در انتظار تأیید شماست.`, '/admin');
    await logActivity('CUSTOMER', `رسید کارت‌به‌کارت ${code} ثبت شد`, `مبلغ ${amount} — در انتظار تأیید ادمین`);
    return NextResponse.json({ ok: true, paymentId: payment.id });
  }

  return NextResponse.json({ error: 'INVALID_ACTION', message: 'درخواست پرداخت نامعتبر است' }, { status: 400 });
}
