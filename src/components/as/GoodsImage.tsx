'use client';

// ─── پیام ۳۰ (۱۴۰۵/۰۹/۲۹): تصاویر واقعی کالاها (دستور مالک: «تصاویر کالاها افزوده شود») ───
// عکس‌های دسته‌ای در /public/goods-img (۱۷ دسته). نگاشت «دستهٔ فارسی کالا → عکس» با کلیدواژه‌ها؛
// اگر عکس دسته نبود یا لود نشد، همان کاشی هنری قبلی (ArtTile) نمایش داده می‌شود — هرگز تصویر خالی نمی‌ماند.
// ─── پیام ۴۸ (۱۴۰۵/۱۰/۰۸) — دستور مالک: «تصاویر کالاها را نیز بگذار» ───
// عکس اختصاصی هر کالا در /public/goods-img/products/<key>.jpg (۱۴۲ کالا)؛ زنجیرهٔ فالبک:
//   ۱) عکس اختصاصی کالا  ۲) عکس دسته (کلیدواژه)  ۳) کاشی هنری — هرگز تصویر خالی نمی‌ماند.
import { useState } from 'react';
import { ArtTile, subjectForProduct } from './artwork';

/** [کلیدواژهٔ دسته/نام، فایل عکس] — ترتیب مهم است (اولین تطبیق برنده) */
const CAT_IMG: [string, string][] = [
  ['مانیتور', 'monitor'], ['نمایشگر', 'monitor'],
  ['ماوس', 'mouse'], ['موس', 'mouse'],
  ['یخچال', 'fridge'], ['فریزر', 'fridge'], ['ساید', 'fridge'],
  ['لباسشویی', 'washer'], ['ظرفشویی', 'washer'],
  ['تلویزیون', 'tv'], ['سینما', 'tv'],
  ['کولر گازی', 'ac'], ['اسپلیت', 'ac'], ['کولر', 'ac'], ['سرمایش', 'ac'],
  ['بخاری', 'heater'], ['گرمایش', 'heater'], ['رادیاتور', 'heater'],
  ['پکیج', 'boiler'], ['آبگرمکن', 'boiler'], ['تاسیسات', 'boiler'],
  ['ابزار', 'tools'], ['دریل', 'tools'], ['مته', 'tools'],
  ['شبکه', 'network'], ['روتر', 'network'], ['مودم', 'network'], ['سوئیچ', 'network'],
  ['مداربسته', 'cctv'], ['دوربین', 'cctv'], ['امنیت', 'cctv'], ['نظارت', 'cctv'],
  ['لوازم خانگی', 'appliance'], ['آشپزخانه', 'appliance'], ['مایکروویو', 'appliance'], ['تصفیه', 'appliance'], ['جارو', 'appliance'],
  ['قطعات', 'hardware'], ['رم', 'hardware'], ['حافظه', 'hardware'], ['گرافیک', 'hardware'], ['پردازنده', 'hardware'], ['مادربرد', 'hardware'], ['SSD', 'hardware'], ['هارد', 'hardware'], ['پاور', 'hardware'], ['کیس', 'hardware'],
  ['جانبی', 'accessories'], ['هدفون', 'accessories'], ['پاوربانک', 'accessories'], ['شارژر', 'accessories'], ['کیف', 'accessories'], ['صفحه‌کلید', 'accessories'], ['کیبورد', 'accessories'], ['فلش', 'accessories'],
  ['کنسول', 'gaming'], ['گیمینگ', 'gaming'], ['پلی‌استیشن', 'gaming'], ['ایکس‌باکس', 'gaming'], ['دستهٔ بازی', 'gaming'], ['بازی', 'gaming'],
  ['پرینتر', 'office'], ['اسکنر', 'office'], ['اداری', 'office'], ['فکس', 'office'], ['بارکد', 'office'], ['صندوق', 'office'],
  ['موبایل', 'brand'], ['گوشی', 'brand'], ['تبلت', 'brand'], ['لپ‌تاپ', 'brand'], ['لپتاپ', 'brand'], ['نوت‌بوک', 'brand'], ['ساعت هوشمند', 'brand'], ['صوتی', 'brand'], ['صوتی‌تصویری', 'brand'],
];

export function goodsImgFor(category: string, name = ''): string | null {
  const hay = `${category} ${name}`;
  for (const [needle, img] of CAT_IMG) {
    if (hay.includes(needle)) return `/goods-img/${img}.jpg`;
  }
  return null;
}

/** عکس اختصاصی کالا بر اساس key پایدار (/goods-img/products/<key>.jpg) — پیام ۴۸ */
export function productImgFor(productKey?: string | null): string | null {
  if (!productKey || !/^[a-z0-9][a-z0-9-]*$/i.test(productKey)) return null;
  return `/goods-img/products/${productKey}.jpg`;
}

/** تصویر کالا — عکس اختصاصی کالا ← عکس دسته؛ در نبود عکس/خطای لود، کاشی هنری قبلی */
export default function GoodsImage({
  category,
  name,
  productKey,
  className = 'h-12 w-12',
}: {
  category: string;
  name?: string;
  productKey?: string | null; // پیام ۴۸: عکس اختصاصی هر کالا
  className?: string;
}) {
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const prodImg = productImgFor(productKey);
  const catImg = goodsImgFor(category, name);
  // زنجیرهٔ فالبک پیام ۴۸: عکس کالا ← عکس دسته ← کاشی هنری
  const img = prodImg && !failed[prodImg] ? prodImg : catImg && !failed[catImg] ? catImg : null;
  if (!img) {
    return <ArtTile subject={subjectForProduct(category, productKey ?? undefined)} className={className} />;
  }
  return (
    <img
      src={img}
      alt=""
      loading="lazy"
      decoding="async"
      className={`${className} shrink-0 rounded-xl border object-cover bg-white`}
      onError={() => setFailed((f) => ({ ...f, [img]: true }))}
    />
  );
}
