// ─── پیام ۴۲ (۱۴۰۵/۱۰/۰۵): لایهٔ موجودی و قیمت کالا + گزارش روزانه
// قاعدهٔ جدید مالک:
//  ۱) موجودی‌های وابسته به فروشگاه‌ها حذف شد؛ موجودی میز کالا فقط از انبارها تأمین می‌شود
//     (ارزان‌ترین انبارها، بروزترین استعلام‌ها).
//  ۲) قیمت تمامی اقلام و کالاها یک‌بار +۲۵٪ شده و به میز کالا افزوده شده است
//     (مهاجرت MIZKALA_MSG42_14051005) — این قیمت کف نمایشی است و هرگز کاهش نمی‌یابد.
//  ۳) رصد بازار فقط صعودی است: اگر مرجع تازهٔ بازار (refPrice × (۱+حاشیهٔ شفاف)) بالاتر
//     از کف باشد، قیمت بالا می‌رود؛ کاهش مرجع هرگز قیمت را پایین نمی‌کشد.
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { queueReport, logActivity } from '@/lib/reports';
import { formatJalali, tehranDateKey } from '@/lib/jalali';
import { HEAVY_GOODS_CATEGORIES } from '@/lib/constants';
import { computeOfferPolicy } from '@/lib/policy';

/** برچسب قاعدهٔ قیمت — پیام ۴۲ */
export const PRICE_RULE_V3 = 'SELL=MAX(MSG42+25% FLOOR, REF×(1+MARGIN)) · UP-ONLY · STOCK=FRESHEST(WAREHOUSE)';

/** پیام ۴۲ — قاعدهٔ قیمت میز کالا: کف = قیمت ثبت‌شدهٔ +۲۵٪ انباری؛ رصد مرجع بازار فقط صعودی.
 *  وابستگی فروشگاه حذف شده است (موجودی‌های فروشگاه‌محور پاک شدند) — مرجع = refPrice ثبت‌شدهٔ کالا. */
export const PRICE_RULE_MARKET_UNDERCUT = 'SELL=MAX(MSG42+25% FLOOR, REF×(1+MARGIN)) · UP-ONLY · STOCK=FRESHEST(WAREHOUSE)';

/** محاسبهٔ پایهٔ فروش کالا بر پایهٔ پیام ۴۲ — مشترک بین فهرست عمومی و صفحهٔ پرداخت
 *  تا قیمت نمایشی و قیمت تسویه هرگز اختلاف نداشته باشند.
 *  کف قیمت = قیمت ثبت‌شدهٔ کالا (حاصل +۲۵٪ انباری پیام ۴۲) — هرگز کاهش نمی‌یابد؛
 *  مرجع بازار = refPrice تازهٔ ثبت‌شدهٔ کالا × (۱ + حاشیهٔ شفاف ۵–۸٪) — فقط برای افزایش.
 *  پارامتر policy فقط برای سازگاری امضا نگه داشته شده است؛ وابستگی فروشگاه حذف شده.
 *  marginPct اختیاری: اگر فراخوان از قبل تنظیمات را خوانده، پاس داده شود تا
 *  هر قلم یک خوانش دیتابیس جدید نکند (پیام ۴۲ب — سبک‌سازی لودر میز کالا). */
export async function goodsSellBase(
  p: { price: number; refPrice: number | null; priceDate?: string | null; priceRule?: string | null },
  _policy: { sellBase: number | null; medianRef: number | null },
  cutoffJalali: string,
  marginPctHint?: number
): Promise<{ base: number; rule: string; marketRef: number | null; marginPct: number }> {
  const fresh = isPriceFresh(p.priceDate, cutoffJalali);
  let marketRef: number | null = null;
  let marginPct = 6;
  if (marginPctHint && Number.isFinite(marginPctHint) && marginPctHint > 0) {
    marginPct = marginPctHint; // خوانش یک‌باره در سطح فراخوان — بدون کوئری اضافه
  } else {
    try {
      const { getSettings } = await import('@/lib/settings');
      const s = await getSettings();
      marginPct = Math.min(
        Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
        parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
      );
    } catch { /* پیش‌فرض ۶٪ */ }
  }
  // پیام ۴۲: مرجع = قیمت مرجع ثبت‌شدهٔ کالا — هیچ استعلام فروشگاهی در قیمت‌گذاری نقش ندارد
  if (fresh && p.refPrice && p.refPrice > 0) {
    marketRef = p.refPrice;
  }
  if (marketRef == null || marketRef <= 0) {
    return { base: p.price, rule: p.priceRule || PRICE_RULE_MARKET_UNDERCUT, marketRef: null, marginPct };
  }
  const target = roundPrice(marketRef * (1 + marginPct / 100));
  // گوه به بالا (پیام ۴۲): قیمت نمایشی هرگز زیر کف +۲۵٪ انباری (قیمت ثبت‌شده) نمی‌رود
  return { base: Math.max(p.price, target), rule: PRICE_RULE_MARKET_UNDERCUT, marketRef, marginPct };
}

/** گیت تازگی — قیمت فقط بعد از مرز شمسی تنظیم‌شده معتبر است (مقایسهٔ رشته‌ای ۱۴۰۵/۰۸/۱۰) */
function normJalali(v: string | null | undefined): string {
  return (v ?? '').replace(/[-.]/g, '/');
}
export function isPriceFresh(priceDate: string | null | undefined, cutoffJalali: string): boolean {
  const p = normJalali(priceDate);
  if (!p) return false;
  return p >= cutoffJalali;
}

/** تبدیل مرز ISO (۲۰۲۶-۱۱-۰۱) به کلید شمسی قابل مقایسه (۱۴۰۵/۰۸/۱۰) */
export function freshCutoffJalaliKey(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '1405/08/10';
  return formatJalali(d, 'en');
}

/** برچسب نمایشی مرز تازگی برای کاربر */
export function freshCutoffLabel(iso: string): string {
  return formatJalali(new Date(`${iso}T00:00:00`), 'fa');
}

/** گرد کردن قیمت به ۱٬۰۰۰ تومان (پلن v3) */
export function roundPrice(v: number): number {
  return Math.max(0, Math.round(v / 1000) * 1000);
}

/** مُهر تاریخ امروز شمسی (لاتین، قابل مقایسه با مرز تازگی) — پیش‌فرض استعلام‌های جدید */
export function priceStamp(): string {
  return formatJalali(new Date(), 'en');
}

/** هزینهٔ ارسال و بسته‌بندی (پیک) — پیام ۱۲ */
export function courierFeeFor(category: string, section: string, small: number, heavy: number): number {
  if (section === 'SOFTWARE' || section === 'OWN') return 0; // تحویل دیجیتال
  if (HEAVY_GOODS_CATEGORIES.some((c) => (category || '').includes(c))) return heavy;
  return small;
}

export interface DailyReportItem {
  productId: string;
  title: string;
  listPrice: number;
  oldPrice: number;
  basePrice: number;
  refPrice: number | null;
  rule: string;
  source: string;
  priceDate: string;
  fresh: boolean;
  changed: boolean;
}

/** گزارش روزانهٔ قیمت — هر روز یک‌بار (کلید dateKey یونیک)؛ در tick و پنل ادمین */
export async function generateDailyReport(actor = 'SYSTEM'): Promise<{ reportId?: string; skipped?: boolean; itemCount?: number; dateShamsi?: string }> {
  const dateKey = tehranDateKey();
  const existing = await db.dailyPriceReport.findUnique({ where: { dateKey } });
  if (existing) return { skipped: true, reportId: existing.id, itemCount: existing.itemCount, dateShamsi: existing.dateShamsi };

  const s = await getSettings();
  const cutoff = freshCutoffJalaliKey(s.PRICE_FRESH_FROM);
  const products = await db.product.findMany({
    where: { active: true, section: { in: ['GOODS', 'SOFTWARE'] } },
    orderBy: [{ section: 'asc' }, { sortOrder: 'asc' }],
  });
  const ids = products.map((p) => p.id);
  const offers = ids.length ? await db.productOffer.findMany({ where: { productId: { in: ids }, active: true } }) : [];

  const items: DailyReportItem[] = [];
  const marginReport = Math.min(
    Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
    parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
  );
  for (const p of products) {
    const pos = offers.filter((o) => o.productId === p.id);
    const policy = await computeOfferPolicy(
      pos.map((o) => ({
        side: (o.side as 'STORE' | 'WAREHOUSE') ?? 'STORE',
        offeredPrice: o.offeredPrice,
        negotiatedPrice: o.negotiatedPrice,
        stockQty: o.stockQty,
        storeName: o.storeName,
        fetchedAt: o.fetchedAt,
        active: o.active,
      })),
      { marginPct: marginReport }
    );
    // پیام ۴۲: کف = قیمت ثبت‌شدهٔ +۲۵٪ انباری؛ مرجع بازار فقط برای افزایش
    const gsb = await goodsSellBase({ price: p.price, refPrice: p.refPrice, priceDate: p.priceDate }, policy, cutoff, marginReport);
    const fresh = isPriceFresh(p.priceDate, cutoff);
    items.push({
      productId: p.id,
      title: p.nameFa,
      listPrice: gsb.base,
      oldPrice: p.price,
      basePrice: p.basePrice,
      refPrice: p.refPrice,
      rule: gsb.rule,
      source: p.baseSource ?? '—',
      priceDate: p.priceDate ?? '',
      fresh,
      changed: gsb.base !== p.price,
    });
  }

  const dateShamsi = formatJalali(new Date(), 'fa');
  const report = await db.dailyPriceReport.create({
    data: {
      dateKey,
      dateShamsi,
      itemsJson: JSON.stringify(items),
      itemCount: items.length,
      status: 'PENDING',
    },
  });
  const changed = items.filter((i) => i.changed && i.fresh);
  await queueReport(
    'PRODUCT',
    `گزارش روزانهٔ قیمت میز کالا — ${dateShamsi}`,
    [
      `تعداد اقلام: ${items.length.toLocaleString('fa-IR')} | تازهٔ معتبر: ${items.filter((i) => i.fresh).length.toLocaleString('fa-IR')}`,
      changed.length
        ? `اقلام با قیمت جدید نسبت به دیروز:\n${changed.map((i) => `• ${i.title}: ${i.oldPrice.toLocaleString('fa-IR')} ← ${i.listPrice.toLocaleString('fa-IR')} تومان`).join('\n')}`
        : 'تغییری نسبت به ثبت قبلی نبود.',
      'قاعدهٔ پیام ۴۲: کف قیمت = قیمت ثبت‌شدهٔ +۲۵٪ انباری — فقط افزایش قیمت لحاظ می‌شود، کاهش هرگز؛ موجودی فقط از بروزترین استعلام انبارها تأمین می‌شود.',
    ].join('\n')
  );
  await logActivity(actor, 'گزارش روزانهٔ قیمت تولید شد', `اقلام: ${items.length} | تغییر: ${changed.length}`);
  return { reportId: report.id, itemCount: items.length, dateShamsi };
}

/** اعمال گزارش روزانهٔ تأییدشده — پیام ۴۲: گوهٔ به بالا؛ هدفِ پایین‌تر از قیمت فعلی هرگز اعمال نمی‌شود
 *  (کف +۲۵٪ انباری — گزارش‌های قدیمیِ پیش از مهاجرت نمی‌توانند قیمت‌ها را پایین بکشند) */
export async function applyDailyReport(reportId: string): Promise<number> {
  const report = await db.dailyPriceReport.findUnique({ where: { id: reportId } });
  if (!report || report.status === 'APPLIED') return 0;
  const items = JSON.parse(report.itemsJson) as DailyReportItem[];
  let applied = 0;
  for (const it of items) {
    if (!it.fresh || it.listPrice <= 0 || it.listPrice === it.oldPrice) continue;
    const cur = await db.product.findUnique({ where: { id: it.productId }, select: { price: true } });
    if (!cur || it.listPrice <= cur.price) continue;
    await db.product.update({
      where: { id: it.productId },
      data: { price: roundPrice(it.listPrice), priceUpdatedAt: new Date(), priceStatus: 'ACTIVE' },
    });
    applied += 1;
  }
  await db.dailyPriceReport.update({
    where: { id: reportId },
    data: { status: 'APPLIED', approvedBy: 'ADMIN', approvedAt: new Date() },
  });
  await logActivity('ADMIN', 'اعمال گزارش روزانهٔ قیمت', `اقلام به‌روزشده: ${applied}`);
  return applied;
}
