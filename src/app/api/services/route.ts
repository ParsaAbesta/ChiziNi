import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { cachedJson, cacheHeaders, edgeGetJson } from '@/lib/edgeCache';
import { weekFactorFor, hourFactorFor, SERVICE_MARKUP_PCT } from '@/lib/pricing';
import { tehranDateKey } from '@/lib/jalali';

export const dynamic = 'force-dynamic';

/** فهرست خدمات نسخه‌ای — IRAN (v1) یا WORLD (v2.0) — همراه ریز جزئیات
 *  پیام ۳۰ (سرعت): کش درون-isolate + کش لبهٔ s-maxage/SWR + fallback lastGood
 *  پیام ۳۳ (۱۴۰۵/۱۰/۰۳): کش کوتاه‌تر شد — در ممیزی‌های قیمت، مشتری نباید تا یک روز قیمت کهنه ببیند.
 *  پیام ۵۹: کش لبهٔ کولو Cache API + فست‌پس‌مس؛ TTL ۱۲۰ ثانیه — تازگی قیمت عملاً ۲ دقیقه، بدون محاسبهٔ سرد مکرر.
 *  پیام ۵۲: priceToday هر خدمت (نرخ پایه × ضرایب امروز + افزودنی) — برای نمایش
 *  «قیمت روز» روی خود دکمهٔ استعلام؛ همان فرمول /api/price-inquiry خدمت. */
export async function GET(req: Request) {
  const edition = new URL(req.url).searchParams.get('edition') === 'WORLD' ? 'WORLD' : 'IRAN';
  // پیام ۵۹ (سرعت): فست‌پس‌مس کش لبهٔ کولو — پیش از هر کوئری/بوت‌استرپ؛
  // میز خدمات در isolate تازه هم در چند ده میلی‌ثانیه پاسخ می‌گیرد
  const early = await edgeGetJson(`services:${edition}`);
  if (early !== undefined) {
    return NextResponse.json(early, { headers: cacheHeaders('cached', 120, 600) });
  }
  try {
    const { data, state } = await cachedJson(`services:${edition}`, 120_000, async () => {
      const services = await db.service.findMany({
        where: { active: true, edition },
        orderBy: { sortOrder: 'asc' },
        include: { details: { where: { active: true }, orderBy: { sortOrder: 'asc' } } },
      });
      // ضرایب امروز — یک‌بار در سطح فراخوان (سبک‌سازی)
      const now = new Date();
      const weekF = weekFactorFor(now);
      const hourF = hourFactorFor(now);
      const dayRate = await db.dayRate.findUnique({ where: { date: tehranDateKey(now) } });
      const dayF = Number.isFinite(dayRate?.multiplier ?? NaN) && (dayRate?.multiplier ?? 0) > 0 ? (dayRate!.multiplier as number) : 1;
      const factors = weekF * hourF * dayF;
      return {
        edition,
        services: services.map((s) => ({
          key: s.key,
          nameFa: s.nameFa,
          nameEn: s.nameEn,
          descFa: s.descFa,
          descEn: s.descEn,
          icon: s.icon,
          baseRate: s.baseRate,
          remoteCapable: s.remoteCapable,
          isMisc: s.isMisc,
          category: s.category,
          subcategory: s.subcategory, // پیام ۲۳
          percentValue: s.percentValue,
          edition: s.edition,
          currency: s.currency,
          aiGenerated: s.aiGenerated,
          pendingReview: s.pendingReview,
          updatedAt: s.updatedAt, // تازگی قیمت/اطلاعات خدمت — درخواست مالک (گزارش تازگی قیمت‌ها)
          // پیام ۵۲: قیمت روز خدمت — null برای خدمات کارشناسی/درصدی (مثل استعلام)
          priceToday: s.isMisc || s.percentValue != null ? null : Math.round((s.baseRate * factors * (1 + SERVICE_MARKUP_PCT)) / 1000) * 1000,
          details: s.details.map((d) => ({ id: d.id, nameFa: d.nameFa, nameEn: d.nameEn, price: d.price })), // پیام ۵۹: createdAt حذف شد — مصرف‌کننده نداشت و حجم پاسخ را می‌زد
        })),
      };
    });
    return NextResponse.json(data, { headers: cacheHeaders(state, 120, 600) });
  } catch (e) {
    return NextResponse.json(
      { edition, services: [], error: e instanceof Error ? e.message.slice(0, 160) : 'خطا' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
