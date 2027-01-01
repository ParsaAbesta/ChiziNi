'use client';

// ─── پیام ۵۹ (سرعت): واکشی مشترک و پیش‌خوان دادهٔ میز خدمات و میز کالا ──────
// دستور مالک: «تا حد امکان سرعت دانلود و پردازش دیتا را بالا ببر. (میز ها دیر load میشوند.)»
//
// سه مکانیزم:
//   ۱) پیش‌خوانی در لود اپ — با requestIdleCallback هر دو میز در پس‌زمینه واکشی می‌شوند،
//      تا وقتی کاربر «میز» را باز می‌کند داده آماده باشد (لود لحظه‌ای).
//   ۲) واکشی مشترک (dedupe) — هر مؤلفه (Catalog / Products / چیپ‌های مرتبط) از همان
//      Promise استفاده می‌کند؛ درخواست تکراری روی سیم نمی‌رود.
//   ۳) TTL کوتاه سمت کاربر — بازکردن مجدد میز تا TTL از کش می‌آید و بعد تازه می‌شود.
//
// خطا کش نمی‌شود: Promiseِ شکسته حذف می‌شود تا تلاش بعدی واقعاً شبکه را بزند.

type Json = Record<string, unknown>;

const SVC_TTL_MS = 45_000; // هم‌راستا با کش ۶۰ثانیه‌ای سمت سرور
const PROD_TTL_MS = 120_000; // هم‌راستا با کش چنددقیقه‌ای سمت سرور

const svcCache = new Map<string, { at: number; p: Promise<Json> }>();
let prodCache: { at: number; p: Promise<Json> } | null = null;
let prefetched = false;

async function fetchJson(url: string): Promise<Json> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP_${res.status}`);
  return (await res.json()) as Json;
}

/** فهرست خدمات میز — واکشی مشترک بر پایهٔ edition (IRAN | WORLD) */
export function fetchServicesDesk(edition: string): Promise<Json> {
  const ed = edition === 'WORLD' ? 'WORLD' : 'IRAN';
  const hit = svcCache.get(ed);
  if (hit && Date.now() - hit.at < SVC_TTL_MS) return hit.p;
  const p = fetchJson(`/api/services?edition=${ed}`);
  p.catch(() => svcCache.delete(ed)); // خطا کش نمی‌شود
  svcCache.set(ed, { at: Date.now(), p });
  return p;
}

/** فهرست میز کالا — واکشی مشترک */
export function fetchProductsDesk(): Promise<Json> {
  if (prodCache && Date.now() - prodCache.at < PROD_TTL_MS) return prodCache.p;
  const p = fetchJson('/api/products');
  p.catch(() => { prodCache = null; }); // خطا کش نمی‌شود
  prodCache = { at: Date.now(), p };
  return p;
}

/** پیش‌خوانی هر دو میز در فرصت بیکاری مرورگر — از مونت اپ فراخوانی می‌شود */
export function prefetchDesks(): void {
  if (typeof window === 'undefined' || prefetched) return;
  prefetched = true;
  const go = () => {
    fetchServicesDesk('IRAN').catch(() => { prefetched = false; });
    fetchProductsDesk().catch(() => { prefetched = false; });
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') {
    w.requestIdleCallback(go, { timeout: 2500 });
  } else {
    setTimeout(go, 900);
  }
}
