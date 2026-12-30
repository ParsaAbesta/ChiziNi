import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { isPriceFresh, freshCutoffJalaliKey, goodsSellBase } from '@/lib/inventory';
import { weekFactorFor, hourFactorFor, SERVICE_MARKUP_PCT } from '@/lib/pricing';
import { formatJalali, tehranDateKey } from '@/lib/jalali';
import { cachedJson, cacheHeaders } from '@/lib/edgeCache';

export const dynamic = 'force-dynamic';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): استعلام قیمت روز — دکمهٔ کنار هر کالا و خدمت ──
// متن مالک: «بدلیل نوسانات بازار، قیمت ها بروز نمیباشند، بوسیله دکمه ی استعلام
// میتوانید از قیمت های روز مطلع شوید.»
//  • کالا: قیمت روز = همان موتور میز کالا (کف +۲۵٪ انباری پیام ۴۲ / مرجع تازه × (۱+حاشیهٔ شفاف) — فقط افزایش)
//  • خدمت: نرخ پایه × ضرایب امروز (روز هفته/ساعت/نرخ روز) + افزودنی میز خدمات — فاکتور نهایی در ثبت سفارش
// ─── دستور مالک (۱۴۰۵/۱۰/۰۸): «نامی از سایت ترب یا... در استعلام قیمت ذکر نشود.
//      (اگر قیمت استعلامی از قیمت روز بالاتر بود، نمایش دهد.)» ──
//  • منبع مرجع هرگز با نام سایت به کاربر نمایش داده نمی‌شود — فقط عبارت بی‌طرف «استعلام روز بازار».
//  • قیمت استعلامی ثبت‌شده (refPrice) همیشه در دیالوگ نمایش داده می‌شود — حتی وقتی
//    از قیمت روز بالاتر است (مثلاً مرجع قدیمی‌تر از مرز تازگی است ولی بازار بالا رفته).
//    قیمت روزِ ملاک تسویه همان موتور میز کالا می‌ماند تا با فاکتور پرداخت یک عدد باشد.
const DISCLAIMER = 'بدلیل نوسانات بازار، قیمت‌ها بروز نمی‌باشند؛ بوسیلهٔ دکمهٔ استعلام می‌توانید از قیمت‌های روز مطلع شوید.';
const NEUTRAL_SOURCE = 'بر اساس استعلام روز از فروشندگان فعال بازار';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const productKey = (searchParams.get('productKey') ?? '').trim();
  const serviceKey = (searchParams.get('serviceKey') ?? '').trim();

  if (!productKey && !serviceKey) {
    return NextResponse.json({ error: 'NO_TARGET', message: 'کالا یا خدمت برای استعلام لازم است' }, { status: 400 });
  }

  const s = await getSettings();
  const cutoff = freshCutoffJalaliKey(s.PRICE_FRESH_FROM);

  try {
    const { data, state } = await cachedJson(
      `inquiry:${productKey ? `p:${productKey}` : `s:${serviceKey}`}`,
      60_000,
      async () => {
        // ─── استعلام کالا ───
        if (productKey) {
          const p = await db.product.findUnique({
            where: { key: productKey },
            select: { id: true, key: true, nameFa: true, nameEn: true, price: true, refPrice: true, refSource: true, priceDate: true, priceRule: true, priceStatus: true, section: true, stock: true, active: true, basePrice: true },
          });
          if (!p || !p.active || p.priceStatus === 'FROZEN') {
            return { ok: false, kind: 'PRODUCT', message: 'این کالا در حال حاضر قابل استعلام نیست' };
          }
          const marginPct = Math.min(
            Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
            parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
          );
          // پیام ۵۲: استعلام از تمام فروشگاه‌ها → ارزان‌ترین فروشنده − ۱٬۰۰۰ تومان (کف: قیمت انبار × ۱٫۱۲)
          const offerRows = await db.productOffer.findMany({
            where: { productId: p.id, active: true },
            select: { side: true, offeredPrice: true, storeName: true },
          });
          const storePrices = offerRows
            .filter((o) => (o.side ?? 'STORE') === 'STORE' && o.offeredPrice > 0)
            .map((o) => o.offeredPrice);
          const cheapestStore = storePrices.length ? Math.min(...storePrices) : null;
          const gsb = await goodsSellBase(
            { price: p.price, refPrice: p.refPrice, priceDate: p.priceDate, basePrice: p.basePrice },
            { sellBase: null, medianRef: null, cheapestStore, storeCount: storePrices.length },
            cutoff,
            marginPct,
          );
          const fresh = isPriceFresh(p.priceDate, cutoff);
          return {
            ok: true,
            kind: 'PRODUCT',
            key: p.key,
            nameFa: p.nameFa,
            nameEn: p.nameEn,
            priceToday: gsb.base, // قیمت روز — همان عددی که در تسویه ملاک است
            basePrice: p.price,
            // قیمت استعلامی ثبت‌شده — همیشه نمایش داده می‌شود، حتی بالاتر از قیمت روز (دستور مالک)
            marketRefPrice: p.refPrice && p.refPrice > 0 ? p.refPrice : null,
            // نام سایت مرجع حذف شد — فقط عبارت بی‌طرف (دستور مالک: نامی از ترب یا... ذکر نشود)
            refSource: p.refSource ? NEUTRAL_SOURCE : null,
            marginPct: gsb.marginPct,
            // پیام ۵۲: شفافیت قاعدهٔ قیمت‌گذاری جدید
            undercut: gsb.undercut,
            warehouseFloor: gsb.warehouseFloor,
            storeCount: gsb.storeCount,
            warehousePrice: p.basePrice && p.basePrice > 0 ? p.basePrice : null,
            priceDate: p.priceDate,
            stampFa: formatJalali(new Date(), 'fa'),
            fresh,
            stock: p.stock,
            rule: gsb.rule,
            currency: 'IRT',
            disclaimer: DISCLAIMER,
          };
        }

        // ─── استعلام خدمت ───
        const sv = await db.service.findFirst({
          where: { key: serviceKey, active: true },
          select: { key: true, nameFa: true, nameEn: true, baseRate: true, currency: true, isMisc: true, percentValue: true, remoteCapable: true },
        });
        if (!sv) {
          return { ok: false, kind: 'SERVICE', message: 'این خدمت در حال حاضر قابل استعلام نیست' };
        }
        const now = new Date();
        const weekF = weekFactorFor(now);
        const hourF = hourFactorFor(now);
        const dayRate = await db.dayRate.findUnique({ where: { date: tehranDateKey(now) } });
        const dayF = dayRateRowMultiplier(dayRate?.multiplier);
        const factors = weekF * hourF * dayF;
        const todayRate = sv.isMisc || sv.percentValue != null
          ? null
          : Math.round((sv.baseRate * factors * (1 + SERVICE_MARKUP_PCT)) / 1000) * 1000;
        return {
          ok: true,
          kind: 'SERVICE',
          key: sv.key,
          nameFa: sv.nameFa,
          nameEn: sv.nameEn,
          baseRate: sv.baseRate,
          currency: sv.currency,
          isMisc: sv.isMisc,
          percentValue: sv.percentValue,
          factors: { week: weekF, hour: hourF, day: dayF },
          priceToday: todayRate, // برآورد اجرا در شرایط امروز — نرخ پایه × ضرایب + افزودنی میز خدمات
          markupPct: SERVICE_MARKUP_PCT,
          stampFa: formatJalali(new Date(), 'fa'),
          disclaimer: DISCLAIMER,
        };
      }
    );
    return NextResponse.json(data, { headers: cacheHeaders(state, 60, 600) });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message.slice(0, 160) : 'خطا' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

function dayRateRowMultiplier(v: number | null | undefined): number {
  return Number.isFinite(v) && (v as number) > 0 ? (v as number) : 1;
}
