// ─── پلن مالی ۲٫۱ (پیام ۴۱) — درگاه پرداخت واقعی (PSP) ─────────────────────
// ─── پیام ۵۱: پرداخت «فقط واقعی» — هر مسیر آزمایشی/شبیه‌سازی حذف شد ──────────
// ریدایرکت واقعی به درگاه معتبر + verify سمت سرور. دو تأمین‌کننده:
//
//  • Zibal   — https://gateway.zibal.ir — merchant از env ZIBAL_MERCHANT یا تنظیمات پنل مالک
//  • ZarinPal — https://www.zarinpal.com/pg — merchant از env ZARINPAL_MERCHANT یا تنظیمات پنل مالک
//
// مبالغ ورودی این ماژول همیشه «تومان» است و در مرز API به «ریال» (×۱۰) تبدیل می‌شود.
// هیچ رازی هاردکد نمی‌شود؛ کانفیگ از env یا تنظیمات پنل مالک (settings) خوانده می‌شود.
// در نبود مرچنت واقعی، pspConfig() برنمی‌گرداند و پرداخت فقط از مسیر کارت‌به‌کارت
// (تأیید دستی ادمین) انجام می‌شود — هیچ درگاه ساختگی/آزمایشی وجود ندارد.

import { getSettings } from '@/lib/settings';

export type PspProvider = 'zibal' | 'zarinpal';

export interface PspConfig {
  provider: PspProvider;
  merchant: string; // مرچنت واقعی پذیرنده — بدون مرچنت، تراکنش آغاز نمی‌شود
}

/**
 * خواندن کانفیگ PSP — env اولویت دارد، سپس تنظیمات پنل مالک
 * (کلیدهای PAY_PSP | ZIBAL_MERCHANT | ZARINPAL_MERCHANT).
 * null یعنی درگاه واقعی کانفیگ نشده — فقط کارت‌به‌کارت در دسترس است.
 */
export async function pspConfig(): Promise<PspConfig | null> {
  let s: Record<string, string> = {};
  try { s = await getSettings(); } catch { /* بدون تنظیمات — فقط env */ }
  const provider = (process.env.PAY_PSP || s.PAY_PSP || '').trim().toLowerCase();
  if (provider === 'off' || provider === 'simulated' || provider === 'none') return null;
  if (provider === 'zarinpal') {
    const m = (process.env.ZARINPAL_MERCHANT || s.ZARINPAL_MERCHANT || '').trim();
    return m ? { provider: 'zarinpal', merchant: m } : null;
  }
  if (provider === 'zibal') {
    const m = (process.env.ZIBAL_MERCHANT || s.ZIBAL_MERCHANT || '').trim();
    return m ? { provider: 'zibal', merchant: m } : null;
  }
  // پیش‌فرض: zibal — فقط با مرچنت واقعی؛ بدون مرچنت هیچ درگاهی فعال نیست
  const m = (process.env.ZIBAL_MERCHANT || s.ZIBAL_MERCHANT || '').trim();
  return m ? { provider: 'zibal', merchant: m } : null;
}

export interface PspStartResult {
  token: string; // trackId (zibal) | authority (zarinpal)
  redirectUrl: string;
}

interface RawStartResponse {
  result?: number;
  message?: string;
  trackId?: number | string;
  data?: { authority?: string; code?: number; message?: string };
}

async function fetchJson(url: string, body: unknown): Promise<RawStartResponse> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`PSP_HTTP_${res.status}`);
  return (await res.json()) as RawStartResponse;
}

/** آغاز پرداخت واقعی — مبلغ تومان؛ callback باید URL کامل GET باشد */
export async function pspStart(p: {
  cfg: PspConfig;
  amountToman: number;
  callbackUrl: string;
  description: string;
  orderId?: string; // شناسهٔ خودی (paymentId) — در callback برگردانده می‌شود
  mobile?: string;
}): Promise<PspStartResult> {
  const amountRial = Math.max(1000, Math.round(p.amountToman * 10)); // حداقل ۱۰۰ ریال
  if (p.cfg.provider === 'zibal') {
    const r = await fetchJson('https://gateway.zibal.ir/v1/request', {
      merchant: p.cfg.merchant,
      amount: amountRial,
      callbackUrl: p.callbackUrl,
      description: p.description,
      orderId: p.orderId,
      mobile: p.mobile || undefined,
      // درصد سهم‌بندی لازم نیست — تسویهٔ مستقیم کامل به پذیرنده
      percentMode: 0,
    });
    if (r.result !== 100 || r.trackId === undefined) {
      throw new Error(`ZIBAL_REQUEST_${r.result ?? 'NULL'}: ${r.message ?? 'بدون پیام'}`);
    }
    return { token: String(r.trackId), redirectUrl: `https://gateway.zibal.ir/start/${r.trackId}` };
  }
  // zarinpal
  const r = await fetchJson('https://api.zarinpal.com/pg/v4/payment/request.json', {
    merchant_id: p.cfg.merchant,
    amount: amountRial,
    callback_url: p.callbackUrl,
    description: p.description,
  });
  const authority = r.data?.authority;
  if (!authority || r.data?.code !== 100) {
    throw new Error(`ZARINPAL_REQUEST_${r.data?.code ?? 'NULL'}: ${r.data?.message ?? 'بدون پیام'}`);
  }
  return { token: authority, redirectUrl: `https://www.zarinpal.com/pg/StartPay/${authority}` };
}

export interface PspVerifyResult {
  ok: boolean;
  refId: string; // شمارهٔ پیگیری بانکی (RRN)
  amountRial: number;
  cardMask?: string; // در صورت ارائهٔ درگاه
}

/** تأیید پرداخت در مسیر callback — نتیجهٔ قطعی PSP ملاک است */
export async function pspVerify(p: {
  cfg: PspConfig;
  amountToman: number;
  token: string; // trackId | authority از callback
}): Promise<PspVerifyResult> {
  const amountRial = Math.max(1000, Math.round(p.amountToman * 10));
  if (p.cfg.provider === 'zibal') {
    const r = await fetchJson('https://gateway.zibal.ir/v1/verify', {
      merchant: p.cfg.merchant,
      trackId: p.token,
    });
    // result=100 تأیید موفق؛ result=201 قبلاً verify شده (idempotent — موفق در نظر گرفته می‌شود)
    if (r.result === 100 || r.result === 201) {
      const refNumber = String((r as { refNumber?: number | string }).refNumber ?? p.token);
      const cardNumber = (r as { cardNumber?: string }).cardNumber;
      return { ok: true, refId: refNumber, amountRial, cardMask: maskPspCard(cardNumber) };
    }
    return { ok: false, refId: '', amountRial };
  }
  // zarinpal
  const r = await fetchJson('https://api.zarinpal.com/pg/v4/payment/verify.json', {
    merchant_id: p.cfg.merchant,
    amount: amountRial,
    authority: p.token,
  });
  const code = r.data?.code;
  if (code === 100 || code === 101) {
    const ref = (r.data as { ref_id?: number | string } | undefined)?.ref_id;
    return { ok: true, refId: String(ref ?? p.token), amountRial, cardMask: undefined };
  }
  return { ok: false, refId: '', amountRial };
}

function maskPspCard(card?: string): string | undefined {
  if (!card) return undefined;
  const d = card.replace(/\D/g, '');
  return d.length >= 4 ? `****-${d.slice(-4)}` : undefined;
}

/** برچسب نمایشی provider برای رسیدها/پنل ادمین */
export function pspLabel(cfg: PspConfig): string {
  if (cfg.provider === 'zibal') return 'درگاه واقعی زیبال';
  return 'درگاه واقعی زرین‌پال';
}

/** نام فارسی provider برای UI عمومی */
export function pspNameFa(provider: string): string {
  if (provider === 'zarinpal') return 'زرین‌پال';
  if (provider === 'zibal') return 'زیبال';
  return 'درگاه پرداخت';
}
