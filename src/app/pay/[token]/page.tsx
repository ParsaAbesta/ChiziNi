import type { Metadata } from 'next';
import { db } from '@/lib/db';
import PayClient from './PayClient';
import PayStateCard, { type PayPageState } from './PayStateCard';

export const dynamic = 'force-dynamic';

// ─── لینک پرداخت مستقیم /pay/<token> ─────────────────────────────────────
// ساخته‌شده از API توکن: /api/payments/token?action=create
// امنیت: توکن تصادفی ۳۲ نویسه‌ای، انقضای کوتاه (پیش‌فرض ۳۰ دقیقه)،
// فقط سفارش در وضعیت «در انتظار پرداخت» قابل پرداخت است؛ پس از پرداخت موفق
// یا تغییر وضعیت، صفحه دیگر درگاه را باز نمی‌کند.

export const metadata: Metadata = {
  title: 'پرداخت مستقیم سفارش — ChiziNi',
  description: 'پرداخت امن سفارش چیزی‌نی از طریق درگاه بانکی',
  robots: { index: false, follow: false },
};

const faDate = (d: Date): string =>
  new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(d);

export default async function PayTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const t = await db.payToken
    .findUnique({
      where: { token },
      include: {
        order: {
          include: {
            customer: { select: { mobile: true, fullName: true } },
            payments: { where: { status: 'SUCCESS' }, orderBy: { confirmedAt: 'desc' }, take: 1 },
          },
        },
        productOrder: { include: { payments: { where: { status: 'SUCCESS' }, orderBy: { confirmedAt: 'desc' }, take: 1 } } },
      },
    })
    .catch(() => null);

  let state: PayPageState;

  if (!t) {
    state = { kind: 'error', title: 'لینک پرداخت یافت نشد', message: 'این لینک اشتباه وارد شده یا حذف شده است. برای دریافت لینک جدید با پشتیبانی چیزی‌نی در تماس باشید.' };
  } else if (t.revokedAt) {
    state = { kind: 'error', title: 'لینک باطل شده است', message: 'این لینک پرداخت توسط پشتیبانی باطل شده و قابل استفاده نیست. برای دریافت لینک جدید تماس بگیرید.' };
  } else if (t.expiresAt.getTime() < Date.now()) {
    state = {
      kind: 'error',
      title: 'لینک منقضی شده است',
      message: `اعتبار این لینک پرداخت تا ${faDate(t.expiresAt)} بود. از پشتیبانی بخواهید لینک جدید بسازد.`,
    };
  } else if (t.productOrderId && t.productOrder) {
    // ─── پیام ۵۹: سفارش کالا (CNP-/ASP-) — پرداخت واقعی میز کالا ───
    const po = t.productOrder;
    if (po.status === 'CANCELLED') {
      state = { kind: 'error', title: 'سفارش لغو شده است', message: 'این سفارش لغو شده و امکان پرداخت آن وجود ندارد.' };
    } else if (po.status !== 'PENDING') {
      const p = po.payments[0];
      state = {
        kind: 'paid',
        title: 'این سفارش قابل پرداخت نیست',
        message: po.status === 'CONFIRMED'
          ? 'پرداخت این سفارش دریافت شده است — نیازی به پرداخت دوباره نیست.'
          : 'وضعیت این سفارش تغییر کرده و در همین صفحه قابل پرداخت نیست. برای پرداخت با پشتیبانی تماس بگیرید.',
        rrn: p?.rrn ?? null,
        paidAt: p?.confirmedAt ? faDate(p.confirmedAt) : null,
        amount: po.total,
      };
    } else {
      await db.payToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }).catch(() => {});
      state = {
        kind: 'ready',
        code: po.code,
        mobile: po.mobile,
        amount: po.total,
        gateway: t.gateway,
        expiresAt: t.expiresAt.toISOString(),
        customerName: po.fullName,
      };
    }
  } else if (t.order) {
    const o = t.order;
    if (o.status === 'PAID' || o.status === 'SCHEDULED' || o.status === 'IN_PROGRESS' || o.status === 'DONE') {
      const p = o.payments[0];
      state = {
        kind: 'paid',
        title: 'این سفارش قبلاً پرداخت شده است',
        message: 'نیازی به پرداخت دوباره نیست — مبلغ این سفارش با موفقیت دریافت شده است.',
        rrn: p?.rrn ?? null,
        paidAt: p?.confirmedAt ? faDate(p.confirmedAt) : null,
        amount: o.total,
      };
    } else if (o.status === 'CANCELLED') {
      state = { kind: 'error', title: 'سفارش لغو شده است', message: 'این سفارش لغو شده و امکان پرداخت آن وجود ندارد.' };
    } else if (o.status === 'EXPERT_REVIEW') {
      state = { kind: 'error', title: 'سفارش در انتظار کارشناسی است', message: 'پس از نهایی‌شدن کارشناسی و اعلام مبلغ، لینک پرداخت برای شما ارسال می‌شود.' };
    } else {
      // ثبت «آخرین ورود موفق» برای گزارش مالک
      await db.payToken.update({ where: { id: t.id }, data: { usedAt: new Date() } }).catch(() => {});
      state = {
        kind: 'ready',
        code: o.code,
        mobile: o.customer.mobile,
        amount: o.total,
        gateway: t.gateway,
        expiresAt: t.expiresAt.toISOString(),
        customerName: o.customer.fullName,
      };
    }
  } else {
    state = { kind: 'error', title: 'لینک پرداخت یافت نشد', message: 'این لینک اشتباه وارد شده یا حذف شده است. برای دریافت لینک جدید با پشتیبانی چیزی‌نی در تماس باشید.' };
  }

  return (
    <div
      dir="rtl"
      lang="fa"
      className="flex min-h-screen flex-col items-center justify-center bg-[#0b1512] bg-[radial-gradient(48rem_48rem_at_85%_-10%,rgba(168,85,247,0.16),transparent_70%),radial-gradient(50rem_36rem_at_5%_-12%,rgba(57,255,20,0.10),transparent_72%)] px-4 py-10 text-white"
    >
      {state.kind === 'ready' ? (
        <PayClient
          code={state.code}
          mobile={state.mobile}
          amount={state.amount}
          gateway={state.gateway}
          expiresAt={state.expiresAt}
          customerName={state.customerName}
        />
      ) : (
        <PayStateCard state={state} />
      )}
    </div>
  );
}
