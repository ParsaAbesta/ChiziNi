import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { queueReport, logActivity } from '@/lib/reports';
import { ORDER_STATUS } from '@/lib/constants';
import { logGeo } from '@/lib/geo';
import { pspConfig, pspVerify, pspLabel, pspNameFa } from '@/lib/psp';
import { notifyAdmins } from '@/lib/notify';

export const dynamic = 'force-dynamic';

// ─── پیام ۴۱ (پلن مالی ۲٫۱) — callback واقعی درگاه پرداخت + پیام ۵۹: سفارش کالا ──
// GET /api/payments/callback?paymentId=…&trackId=…&success=1&status=1   (zibal)
// GET /api/payments/callback?paymentId=…&Authority=…&Status=OK          (zarinpal)
// نتیجهٔ قطعی فقط از verify سمت سرور می‌آید؛ پارامترهای callback صرفاً یافتن
// تراکنش است. پس از verify موفق:
//   • سفارش خدمات (AS-/CN-) → Payment SUCCESS + Order PAID + OrderEvent
//   • سفارش کالا (CNP-/ASP-) → Payment SUCCESS + ProductOrder CONFIRMED (پرداخت دریافت شد)
// و ریدایرکت مرورگر مشتری به صفحهٔ رسید /pay-result.
function originOf(req: Request): string {
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function GET(req: Request) {
  const u = new URL(req.url);
  const paymentId = (u.searchParams.get('paymentId') || '').trim();
  const cfg = await pspConfig();
  const base = originOf(req);
  const back = (status: 'ok' | 'fail', extra: Record<string, string>) => {
    const q = new URLSearchParams({ status, ...extra });
    return NextResponse.redirect(`${base}/pay-result?${q.toString()}`, { status: 302 });
  };
  if (!cfg) return back('fail', { reason: 'PSP_NOT_CONFIGURED' });
  if (!paymentId) return back('fail', { reason: 'MISSING_PAYMENT' });

  const payment = await db.payment.findUnique({
    where: { id: paymentId },
    include: {
      order: { include: { customer: true, items: { include: { service: true } } } },
      productOrder: { include: { items: true } },
    },
  });
  if (!payment) return back('fail', { reason: 'NOT_FOUND' });

  // کد سفارش برای پیام‌ها — خدمات یا کالا
  const code = payment.productOrderId ? (payment.productOrder?.code ?? '—') : (payment.order?.code ?? '—');

  // Idempotent — پرداخت قبلاً تأیید شده
  if (payment.status === 'SUCCESS') {
    return back('ok', { code, rrn: payment.rrn ?? '', psp: cfg.provider, test: '0' });
  }

  const token = u.searchParams.get('trackId') || u.searchParams.get('Authority') || u.searchParams.get('authority') || '';
  if (!token) return back('fail', { reason: 'MISSING_TOKEN', code });

  const v = await pspVerify({ cfg, amountToman: payment.amount, token });
  if (!v.ok) {
    if (payment.status === 'PENDING') {
      await db.payment.update({ where: { id: payment.id }, data: { status: 'FAILED' } });
      await logActivity('CUSTOMER', `پرداخت درگاه واقعی ${code} ناموفق/لغو شد`, `${pspLabel(cfg)} — track ${token.slice(0, 8)}…`);
    }
    return back('fail', { reason: 'VERIFY_FAILED', code });
  }

  const now = new Date();

  if (payment.productOrderId && payment.productOrder) {
    // ─── سفارش کالا — پیام ۵۹: پرداخت واقعی میز کالا ───
    await db.$transaction(async (tx) => {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'SUCCESS', rrn: v.refId, cardMask: v.cardMask ?? payment.cardMask ?? null, confirmedAt: now },
      });
      await tx.productOrder.update({
        where: { id: payment.productOrderId! },
        data: { status: 'CONFIRMED', updatedAt: now }, // پرداخت دریافت شد — سفارش تأیید می‌شود
      });
    });
    await logGeo('PAY', req, code);
    await queueReport(
      'PAYMENT',
      `پرداخت موفق سفارش کالا ${code} (درگاه واقعی)`,
      [
        `کد سفارش کالا: ${code} | مشتری: ${payment.productOrder.fullName} (${payment.productOrder.mobile})`,
        `مبلغ: ${payment.amount.toLocaleString('fa-IR')} تومان | ${pspLabel(cfg)}`,
        `کارت: ${v.cardMask ?? '—'} | رسید: ${v.refId}`,
        `کالاها: ${payment.productOrder.items.map((i) => `${i.nameFa} ×${i.qty}`).join('، ')}`,
        `وضعیت: CONFIRMED (پرداخت دریافت شد — آمادهٔ ارسال/هماهنگی)`,
        `زمان: ${now.toLocaleString('fa-IR')}`,
      ].join('\n')
    );
    await logActivity('CUSTOMER', `پرداخت موفق کالا (درگاه واقعی) ${code}`, `${payment.amount} تومان — RRN ${v.refId}`);
    await notifyAdmins('PAYMENT', `پرداخت موفق کالا — ${code}`, `${pspNameFa(cfg.provider)} — مبلغ ${payment.amount.toLocaleString('fa-IR')} تومان (رسید ${v.refId}) — سفارش کالا تأیید شد`, '/admin');
    return back('ok', { code, rrn: v.refId, psp: cfg.provider, test: '0' });
  }

  if (!payment.orderId || !payment.order) return back('fail', { reason: 'NOT_FOUND' });

  // ─── سفارش خدمات — مسیر موجود ───
  await db.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'SUCCESS', rrn: v.refId, cardMask: v.cardMask ?? payment.cardMask ?? null, confirmedAt: now },
    });
    await tx.order.update({
      where: { id: payment.orderId! },
      data: { paidAt: now, status: payment.order!.status === ORDER_STATUS.PENDING_PAYMENT ? ORDER_STATUS.PAID : payment.order!.status },
    });
    await tx.orderEvent.create({
      data: {
        orderId: payment.orderId!,
        status: ORDER_STATUS.PAID,
        noteFa: `پرداخت موفق از ${pspLabel(cfg)} — مبلغ ${payment.amount.toLocaleString('fa-IR')} تومان (رسید ${v.refId})`,
        noteEn: `Real PSP payment succeeded — ${payment.amount} Toman (RRN ${v.refId})`,
      },
    });
  });
  await logGeo('PAY', req, code);
  await queueReport(
    'PAYMENT',
    `پرداخت موفق سفارش ${code} (درگاه واقعی)`,
    [
      `کد سفارش: ${code} | مشتری: ${payment.order.customer.fullName} (${payment.order.customer.mobile})`,
      `مبلغ: ${payment.amount.toLocaleString('fa-IR')} تومان | ${pspLabel(cfg)}`,
      `کارت: ${v.cardMask ?? '—'} | رسید: ${v.refId}`,
      `خدمات: ${payment.order.items.map((i) => `${i.service.nameFa} ×${i.qty}`).join('، ')}`,
      `زمان: ${now.toLocaleString('fa-IR')}`,
    ].join('\n')
  );
  await logActivity('CUSTOMER', `پرداخت موفق (درگاه واقعی) ${code}`, `${payment.amount} تومان — RRN ${v.refId}`);
  await notifyAdmins('PAYMENT', `پرداخت موفق — ${code}`, `${pspNameFa(cfg.provider)} — مبلغ ${payment.amount.toLocaleString('fa-IR')} تومان (رسید ${v.refId})`, '/admin');
  return back('ok', { code, rrn: v.refId, psp: cfg.provider, test: '0' });
}
