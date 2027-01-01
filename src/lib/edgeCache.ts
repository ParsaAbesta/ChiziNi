// ─── پیام ۳۰ (۱۴۰۵/۰۹/۲۹): کش سرعت — پاسخ‌های کند را سریع می‌کند ──────────
// چهار لایه در برابر کندی لود (دستور مالک: «گاهی طول می‌کشد تا میز خدمات یا کالا را لود کند»):
//   ۱) کش لبهٔ Cloudflare با Cache API (caches.default) — پیام ۵۹: در همان کولو، مستقل از
//      isolate؛ isolate های کارکردها هر لحظه ممکن است عوض شوند، ولی این کش در کولو می‌ماند —
//      فست‌پس‌مس <۵۰ms حتی در isolate تازه (میز خدمات/کالا دیگر ۳ تا ۱۱ ثانیه طول نمی‌کشد)
//   ۲) کش درون-isolate با TTL — همان isolate تا TTL دیگر کوئری نمی‌زند
//   ۳) کش لبهٔ هدر s-maxage + stale-while-revalidate — برای CDNهای میانی
//   ۴) fallback «lastGood» — اگر DB/Neon سرد بود، آخرین پاسخ سالم بلافاصله برمی‌گردد
// امن: فقط GETهای عمومی بدون کوکی. کلید باید پارامترهای مؤثر (مثل edition) را دربر بگیرد.

type Entry = { at: number; data: unknown };

const store = new Map<string, Entry>();
const lastGood = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

const EDGE_BASE = 'https://edge-cache.chizini.internal/';
const EDGE_ENABLED = typeof globalThis !== 'undefined' && 'caches' in globalThis;

type EdgeCacheLike = {
  match(req: Request): Promise<Response | undefined>;
  put(req: Request, res: Response): Promise<void>;
};

function edgeCache(): EdgeCacheLike | null {
  if (!EDGE_ENABLED) return null;
  try {
    return ((globalThis as { caches?: { default?: EdgeCacheLike } }).caches?.default) ?? null;
  } catch {
    return null;
  }
}

/** خواندن از کش لبهٔ کولو (Cache API) — miss = undefined */
export async function edgeGetJson(key: string): Promise<unknown | undefined> {
  const c = edgeCache();
  if (!c) return undefined;
  try {
    const hit = await c.match(new Request(EDGE_BASE + key));
    if (!hit) return undefined;
    const text = await hit.text();
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** نوشتن در کش لبهٔ کولو — TTL با max-age کنترل می‌شود */
export async function edgePutJson(key: string, data: unknown, ttlSec: number): Promise<void> {
  const c = edgeCache();
  if (!c) return;
  try {
    const res = new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${Math.max(5, Math.round(ttlSec))}` },
    });
    await c.put(new Request(EDGE_BASE + key), res);
  } catch {
    /* نوشتن کش اختیاری است */
  }
}

export type CacheState = 'live' | 'cached' | 'lastgood';

export async function cachedJson<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<{ data: T; state: CacheState }> {
  // پیام ۵۹: لایهٔ لبهٔ کولو اول — پاسخ سریع مستقل از isolate
  const edge = await edgeGetJson(key);
  if (edge !== undefined) return { data: edge as T, state: 'cached' };

  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.at < ttlMs) {
    return { data: hit.data as T, state: 'cached' };
  }
  let p = inflight.get(key) as Promise<T> | undefined;
  if (!p) {
    p = loader();
    inflight.set(key, p as Promise<unknown>);
    p = p.finally(() => inflight.delete(key)) as Promise<T>;
  }
  try {
    const data = await p;
    store.set(key, { at: now, data });
    lastGood.set(key, data);
    await edgePutJson(key, data, Math.round(ttlMs / 1000)); // پیام ۵۹: در کولو هم ذخیره شود
    return { data, state: 'live' };
  } catch (e) {
    const lg = lastGood.get(key);
    if (lg !== undefined) {
      return { data: lg as T, state: 'lastgood' };
    }
    const eEdge = await edgeGetJson(key);
    if (eEdge !== undefined) return { data: eEdge as T, state: 'lastgood' };
    throw e;
  }
}

/** هدرهای کش لبه — state=lastgood عمر کوتاه می‌گیرد تا سریع اصلاح شود */
export function cacheHeaders(state: CacheState, sMax: number, swr: number): Record<string, string> {
  const cc =
    state === 'lastgood'
      ? `public, max-age=10, stale-while-revalidate=${swr}`
      : `public, s-maxage=${sMax}, stale-while-revalidate=${swr}`;
  return {
    'Cache-Control': cc,
    'X-Cache': state === 'live' ? 'MISS' : state === 'cached' ? 'HIT' : 'LASTGOOD',
  };
}
