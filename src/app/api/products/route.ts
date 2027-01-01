import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { ensureBootstrap } from '@/lib/bootstrap'; // پیام ۴۴ بند ۷ (اصلاح): مهاجرت بازگشت میز محصولات در نخستین درخواست تضمین شود
import { isPriceFresh, freshCutoffJalaliKey, freshCutoffLabel, courierFeeFor, goodsSellBase, PRICE_RULE_MARKET_UNDERCUT } from '@/lib/inventory';
import { HEAVY_GOODS_CATEGORIES, MIZKALA_PUBLIC_ENABLE } from '@/lib/constants';
import { computeOfferPolicy } from '@/lib/policy';
import { cachedJson, cacheHeaders, edgeGetJson } from '@/lib/edgeCache';

export const dynamic = 'force-dynamic';

/** فهرست میز محصولات — دو بخش: نرم‌افزار (SOFTWARE) و کالا (GOODS)
 *  پیام ۴۲ (۱۴۰۵/۱۰/۰۵) — قاعدهٔ جدید مالک:
 *  • موجودی‌های قبلی وابسته به فروشگاه‌ها حذف شد (مهاجرت MIZKALA_MSG42_14051005)
 *  • «موجودی میز کالا فقط از انبارها تأمین شود» — عدد موجودی فقط از تازه‌ترین استعلام انبار
 *    می‌آید (ارزان‌ترین انبارها مرجع تأمین داخلی‌اند)؛ بدون استعلام انبار ← موجودی صفر («سفارشی»)
 *  • «قیمت تمامی اقلام و کالاها ۲۵٪ افزایش یابد و سپس به میز کالا افزوده شود» —
 *    قیمت ثبت‌شدهٔ هر قلم = کف نمایشی (+۲۵٪ انباری) و هرگز کاهش نمی‌یابد؛
 *    رصد مرجع بازار (refPrice × (۱ + حاشیهٔ شفاف ۵–۸٪)) فقط برای افزایش است.
 *  • هزینهٔ ارسال و بسته‌بندی (پیک) فقط در صفحهٔ پرداخت اعمال می‌شود.
 *  فقط قیمت‌های تازه (از ۱۴۰۵/۰۸/۱۰ = ۲۰۲۶/۱۱/۰۱ به بعد) نمایش داده می‌شوند؛ مهر تازگی در هر بوت.
 *  پرده: تا مهاجرت ۴۲ کامل نشده، هیچ قیمت/موجودی‌ای عمومی نمی‌شود.
 *  سرعت (پیام ۵۹): کش لبهٔ کولو Cache API (۳۰ دقیقه) با فست‌پس‌مس + کش درون-isolate (۳۰ دقیقه) + fallback lastGood */
export async function GET() {
  // پیام ۵۹ (سرعت): فست‌پس‌مس کش لبهٔ کولو (Cache API) — پیش از بوت‌استرپ و هر کوئری؛
  // میز کالا در isolate تازه هم فوری پاسخ می‌گیرد (محاسبهٔ سرد قبلی ~۸ تا ۱۱ ثانیه بود)
  const early = await edgeGetJson('products:v1');
  if (early !== undefined) {
    return NextResponse.json(early, { headers: cacheHeaders('cached', 1800, 3600) });
  }
  // پیام ۴۴ بند ۷ (اصلاح مالک): بوت‌استرپ زودتر اجرا شود تا بازگشت کالاها بلافاصله اعمال شود
  await ensureBootstrap();
  const s = await getSettings();

  // پیام ۴۴ بند ۷ (۱۴۰۵/۱۰/۰۷ — اصلاح مالک: «منظورم بخش تولیدات ما بود») —
  // فقط بخش «تولیدات ما» (OWN) خالی است؛ میز محصولات (کالاها + نرم‌افزار) فعال می‌ماند.
  // (کلید قدیمی PRODUCTS_EMPTY_MODE از دیپلوی قبل هم تا مهاجرت بوت، فقط OWN را می‌بندد — نه کل میز)
  const ownEmpty = s.OWN_EMPTY_MODE === '1' || s.PRODUCTS_EMPTY_MODE === '1';

  // پیام ۲۱: کلید موقت — تا تأیید قیمت‌ها هیچ موجودی و قیمتی به نمایش عمومی نمی‌رود
  // پیام ۴۲: تا مهاجرت انباری (+۲۵٪ و پاک‌سازی فروشگاه‌محور) کامل نشده، میز کالا بسته می‌ماند
  if (!MIZKALA_PUBLIC_ENABLE || s.MIZKALA_MSG42_14051005 !== '1') {
    return NextResponse.json({
      enabled: false,
      products: [],
      goods: [],
      software: [],
      checkout: {
        minInvoice: parseInt(s.MIN_INVOICE_AMOUNT || '5000000', 10) || 5000000,
        freshFromIso: s.PRICE_FRESH_FROM,
        freshFromJalali: freshCutoffLabel(s.PRICE_FRESH_FROM),
      },
      notice: MIZKALA_PUBLIC_ENABLE
        ? 'میز کالا در حال به‌روزرسانی قیمت‌ها (+۲۵٪) و اتصال موجودی به انبارها است — به‌زودی افتتاح می‌شود.'
        : 'میز کالا موقتاً تا تأیید قیمت‌ها غیرفعال است — به‌زودی با قیمت‌های تأییدشده افتتاح می‌شود.',
    });
  }

  try {
    // پیام ۵۹ (سرعت): محاسبهٔ کامل این مسیر در سرد‌ترین حالت ~۸ تا ۱۱ ثانیه طول می‌کشد —
    // TTL کش (لبهٔ کولو + درون-isolate) ۳۰ دقیقه شد: قیمت کالا مقیاس روزانه دارد،
    // گیت تازگی (priceDate) همچنان ملاک نمایش است و ویرایش ادمین حداکثر ۳۰ دقیقه بعد عمومی می‌شود.
    const { data, state } = await cachedJson('products:v1', 30 * 60_000, async () => {
      const cutoff = freshCutoffJalaliKey(s.PRICE_FRESH_FROM);
      const minInvoice = parseInt(s.MIN_INVOICE_AMOUNT || '5000000', 10) || 5000000;
      const courierSmall = parseInt(s.COURIER_FEE_SMALL || '250000', 10) || 250000;
      const courierHeavy = parseInt(s.COURIER_FEE_HEAVY || '750000', 10) || 750000;
      // پیام ۴۲: کف قیمت = قیمت ثبت‌شدهٔ +۲۵٪ انباری؛ رصد مرجع فقط برای افزایش
      // پیام ۴۲ب: حاشیهٔ شفاف یک‌بار در سطح لودر خوانده می‌شود (سبک‌سازی — بدون ۲×N خوانش تنظیمات)
      const marginPct = Math.min(
        Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
        parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
      );

      const rows = await db.product.findMany({
        where: { active: true, priceStatus: { not: 'FROZEN' }, ...(ownEmpty ? { section: { not: 'OWN' } } : {}) },
        orderBy: [{ section: 'asc' }, { sortOrder: 'asc' }],
        select: {
          id: true, key: true, nameFa: true, nameEn: true, descFa: true, descEn: true,
          price: true, icon: true, warranty: true,
          section: true, category: true, brand: true, model: true,
          basePrice: true, baseSource: true, sourceUrl: true, priceDate: true, priceRule: true,
          refPrice: true, refSource: true,
          priceStatus: true, stock: true, priceUpdatedAt: true,
          warehouse: { select: { nameFa: true, website: true, linkTemplate: true } },
        },
      });

      // پلن v3: پیشنهادهای فعال فروشگاه‌ها + انبارها برای هر کالا
      const ids = rows.map((p) => p.id);
      const offerRows = ids.length
        ? await db.productOffer.findMany({ where: { productId: { in: ids }, active: true } })
        : [];
      const offersBy = new Map<string, typeof offerRows>();
      for (const o of offerRows) {
        const arr = offersBy.get(o.productId) ?? [];
        arr.push(o);
        offersBy.set(o.productId, arr);
      }

      // گیت تازگی — قیمت‌های کهنه (قبل از مرز تنظیم‌شده) نمایش داده نمی‌شوند
      const freshRows = rows.filter((p) => isPriceFresh(p.priceDate, cutoff));

      // پلن ۲٫۱ — قیمت فروش هر کالا: میانهٔ فروشگاه‌های معتبر + حاشیهٔ شفاف ۵–۸٪
      const products: Array<Record<string, unknown> & { section: string }> = [];
      for (const p of freshRows) {
        const pos = offersBy.get(p.id) ?? [];
        const policy = await computeOfferPolicy(
          pos.map((o) => ({
            side: (o.side as 'STORE' | 'WAREHOUSE') ?? 'STORE',
            offeredPrice: o.offeredPrice,
            negotiatedPrice: o.negotiatedPrice,
            stockQty: o.stockQty,
            storeName: o.storeName,
            fetchedAt: o.fetchedAt,
            active: o.active,
            shamsi: o.fetchedShamsi,
          })),
          { marginPct }
        );

        const gsb = await goodsSellBase({ price: p.price, refPrice: p.refPrice, priceDate: p.priceDate, basePrice: p.basePrice }, policy, cutoff, marginPct); // پیام ۵۲: قاعدهٔ ارزان‌ترین فروشنده − ۱٬۰۰۰ تومان با کف انبار
        const sellBase = gsb.base;
        // پیام ۴۲: موجودی فقط از بروزترین استعلام انبار — بدون استعلام انبار موجودی صفر است
        // (عدد ثبت‌شدهٔ قدیمی کالا دیگر به نمایش عمومی نمی‌رود)
        const stock = policy.freshestStock ?? 0;
        const courierFee = courierFeeFor(p.category, p.section, courierSmall, courierHeavy);

        products.push({
          ...p,
          price: sellBase, // کف +۲۵٪ انباری — رصد مرجع فقط صعودی (پیام ۴۲)
          priceRule: gsb.rule || PRICE_RULE_MARKET_UNDERCUT,
          marketRefPrice: gsb.marketRef, // مرجع تازهٔ بازار ملاک افزایش (شفافیت)
          marginPct: gsb.marginPct, // حاشیهٔ شفاف اعمال‌شده روی مرجع (٪)
          stock, // موجودی فقط از بروزترین استعلام انبار (پیام ۴۲) — بدون استعلام ← صفر
          stockSource: policy.freshestStockWarehouse, // نام انبار بروزترین موجودی
          stockDate: policy.freshestStockAt,
          offersCount: policy.storeCount, // تعداد فروشگاه‌های معتبر مقایسه‌شده
          sellBaseStore: policy.sellBaseStore, // «میانهٔ N فروشگاه معتبر»
          // پیام ۵۹ (سرعت): storePrices حذف شد — رابط عمومی از آن استفاده نمی‌کرد
          // و حجم پاسخ را چند برابر می‌کرد؛ دادهٔ شفافیت در پنل ادمین موجود است.
          courierFee,
          priceHint:
            p.section === 'SOFTWARE' || p.section === 'OWN'
              ? { courierFee: 0, note: p.section === 'OWN' ? 'تولید خودمان — تحویل دیجیتال/رایگان' : 'ارسال دیجیتال — بدون هزینهٔ پیک' }
              : { courierFee, note: HEAVY_GOODS_CATEGORIES.some((c) => p.category.includes(c)) ? 'کالای سنگین' : 'کالای سبک' },
        });
      }

      const goods = products.filter((p) => p.section === 'GOODS');
      const software = products.filter((p) => p.section === 'SOFTWARE');
      const own = products.filter((p) => p.section === 'OWN'); // پیام ۲۳: تولیدات خودمان — با OWN_EMPTY_MODE خالی می‌ماند
      return {
        products,
        goods,
        software,
        own,
        ownEmpty, // پیام ۴۴ بند ۷ — بخش تولیدات ما موقتاً خالی است (اطلاعیهٔ UI)
        checkout: {
          minInvoice,
          freshFromIso: s.PRICE_FRESH_FROM,
          freshFromJalali: freshCutoffLabel(s.PRICE_FRESH_FROM),
          marginPct: s.GOODS_MARGIN_PCT || '6', // حاشیهٔ شفاف کالا (٪) — پلن ۲٫۱
          marginPctMin: s.GOODS_MARGIN_PCT_MIN || '5',
          marginPctMax: s.GOODS_MARGIN_PCT_MAX || '8',
          careGoodsPct: s.CARE_GOODS_PCT || '1', // چیزینی کر کالا (٪) — اختیاری
        },
      };
    });
    return NextResponse.json(data, { headers: cacheHeaders(state, 1800, 3600) });
  } catch (e) {
    return NextResponse.json(
      { products: [], goods: [], software: [], own: [], error: e instanceof Error ? e.message.slice(0, 160) : 'خطا' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
