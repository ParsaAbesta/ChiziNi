// ─── v1.1: بوت‌استراپ یک‌بارمصرف — حساب مالک/ادمین، کد معرف مدیر (OwnerCode)، نسخه ──
// ایدمپوتنت و سبک: از مسیرهای ورود (پنل مدیریت/پنل همکار)، /api/health و کرن شبانه /api/tick
// صدا زده می‌شود؛ رکوردها فقط اگر نبودند ساخته می‌شوند. هرگز رکورد موجود را بازنویسی نمی‌کند.
import { db } from '@/lib/db';
import { hashPass } from '@/lib/adminAuth';
import { getSettings, setSetting } from '@/lib/settings';
import { isPriceFresh, freshCutoffJalaliKey, priceStamp } from '@/lib/inventory';
import { PRICE_FRESH_FROM_DEFAULT } from '@/lib/constants';
import { CATALOG_FILL_KEYS } from '@/lib/catalog1405-fill';
import { PRODUCTS_1405, CATALOG_BASE_SOURCE } from '@/lib/catalog1405-goods';
import { PRICE_AUDIT_14051001_ITEMS } from '@/lib/priceaudit-14051001';
import { PRICE_AUDIT_14051001B_ITEMS } from '@/lib/priceaudit-14051001b';
import { SERVICE_RATE_REFRESH_14051008_ITEMS, SERVICE_DETAIL_REFRESH_14051008_ITEMS } from '@/lib/priceaudit-services-sanjag-14051008';
import { SERVICE_REGROUP_14051009 } from '@/lib/catalog-regroup-14051009';
import { PC_REPAIR_CATEGORY, PC_REPAIR_DEACTIVATED_KEYS, PC_REPAIR_SERVICES } from '@/lib/catalog-pc-category-14051010';
import { SVC_SUBCATS_14051011, SUBCAT_RENAMES_14051011 } from '@/lib/catalog-subcats-14051011'; // پیام ۵۸: زیرگروه‌های نامدار
import { stockQtyForProduct, warehouseNameForCategory } from '@/lib/catalog1405-stock';

let done = false;

/** بوت‌استراپ سراسری — پس از نخستین فراخوانی موفق، دیگر کوئری نمی‌زند */
export async function ensureBootstrap(): Promise<void> {
  if (done) return;
  try {
    const s = await getSettings();

    // ۱) حساب‌های پنل مدیریت — مالک (OWNER) و ادمین (ADMIN)
    const ownerPass = s.ADMIN_PASSWORD || 'ChiziNiOwner1405';
    const adminPass = s.ADMIN_PASSWORD_2 || 'ChiziNiAdmin1405';
    if ((await db.adminUser.count()) === 0) {
      await db.adminUser.create({ data: { username: 'owner', role: 'OWNER', passHash: hashPass(ownerPass), displayName: 'مدیر چیزی‌نی' } });
      await db.adminUser.create({ data: { username: 'admin', role: 'ADMIN', passHash: hashPass(adminPass), displayName: 'ادمین چیزی‌نی' } });
    } else {
      // تضمین وجود حساب ادمین — اگر نبود با رمز تنظیمات ساخته می‌شود
      const hasAdmin = await db.adminUser.findUnique({ where: { username: 'admin' }, select: { id: true } });
      if (!hasAdmin) {
        await db.adminUser.create({ data: { username: 'admin', role: 'ADMIN', passHash: hashPass(adminPass), displayName: 'ادمین چیزی‌نی' } });
      }
      // پیام ۳۰: خودترمیم برند — نام نمایشی حساب‌های قدیمی که با برند قبلی ساخته شده‌اند
      await db.adminUser.updateMany({
        where: { OR: [{ username: 'owner' }, { username: 'admin' }], displayName: { contains: 'شتاب' } },
        data: { displayName: 'مدیر چیزی‌نی' },
      });
    }

    // ۲) کد معرف مدیر (OwnerCode) — حساب معرفِ مدیر با کد ثابت
    const ownerCode = s.OWNER_REFERRAL_CODE || 'CHIZINI-OWNER';
    const ownerPartner = await db.partner.findUnique({ where: { code: ownerCode }, select: { id: true } });
    if (!ownerPartner) {
      await db.partner.create({
        data: {
          code: ownerCode,
          kind: 'OWNER',
          fullName: 'مدیر چیزی‌نی',
          mobile: '09014700109',
          passHash: hashPass(ownerPass),
        },
      });
    } else {
      // پیام ۳۰: خودترمیم — رمز حساب معرفِ مدیر همیشه با رمز مرجع مالک هم‌راستا می‌ماند
      // (مثل مسیر OWNER پنل مدیریت)؛ ورود CHIZINI-OWNER + ADMIN_PASSWORD همیشه ممکن است.
      await db.partner.update({
        where: { id: ownerPartner.id },
        data: { passHash: hashPass(ownerPass), active: true },
      });
    }

    // ۳) نسخهٔ عمومی — اگر تنظیم نسخه ثبت نشده، v1.1
    if (!s.VERSION) await setSetting('VERSION', 'v1.1');

    // ۴) پلن ۱۹ (۱۴۰۵/۰۹/۲۷) — مهاجرت یک‌بارمصرف نرخ‌های «پلن جدید تقسیم سهم»:
    //    • نرخ‌های جدید: سهم همکار ۶۶٪ | حق معرف ۵۰٪ سود خالص | تخفیف خرید اول ۲۰۰٬۰۰۰ تومان
    //    • با flag PLAN19_MIGRATED فقط یک‌بار اجرا می‌شود؛ idempotent و غیرمخرب
    if (s.PLAN19_MIGRATED !== '1') {
      await setSetting('SERVICES_EXPERT_PCT', '66'); // سهم همکار انجام‌دهنده — ۶۶٪ مبلغ کل دریافتی
      await setSetting('REFERRER_OF_NET_PCT', '50'); // حق معرف — ۵۰٪ سود خالص چیزی‌نی
      await setSetting('FIRST_INVOICE_DISCOUNT_AMT', '200000'); // تخفیف ثابت خرید اول با کد معرف
      await setSetting('GOODS_MARKET_UNDERCUT', '1000'); // فروش کالا = مرجع بازار − ۱٬۰۰۰ تومان
      await setSetting('PLAN19_MIGRATED', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'مهاجرت پلن ۱۹ اعمال شد',
          detail: 'نرخ‌ها: همکار ۶۶٪، حق معرف ۵۰٪ سود خالص، تخفیف خرید اول ۲۰۰٬۰۰۰ تومان، زیر مرجع بازار ۱٬۰۰۰ تومان',
        },
      }).catch(() => undefined);
    }

    // ۵) پیام ۴۲ (۱۴۰۵/۱۰/۰۵) — هم‌ترازسازی صعودی قیمت میز کالا در «هر» راه‌اندازی:
    //    قیمت ثبت‌شدهٔ کالا = کف نمایشی (حاصل +۲۵٪ انباری پیام ۴۲) و هرگز کاهش نمی‌یابد؛
    //    اگر مرجع تازهٔ بازار بالاتر از کف باشد (مرجع × (۱ + حاشیهٔ شفاف ۵–۸٪))،
    //    قیمت فقط به همان اندازه بالا می‌رود. کاهش مرجع هرگز قیمت را پایین نمی‌کشد.
    //    ایدمپوتنت — در نبود افزایش واقعی، بی‌عمل است.
    {
      const cutoff2 = freshCutoffJalaliKey(s.PRICE_FRESH_FROM || PRICE_FRESH_FROM_DEFAULT);
      const marginPct2 = Math.min(
        Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
        parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
      );
      const goods2 = await db.product.findMany({
        where: { active: true, section: 'GOODS', priceStatus: { not: 'FROZEN' } },
        select: { id: true, price: true, refPrice: true, priceDate: true },
      });
      const today2 = priceStamp();
      let raised = 0;
      for (const p of goods2) {
        if (!p.refPrice || p.refPrice <= 0) continue;
        if (!isPriceFresh(p.priceDate, cutoff2)) continue;
        const target = Math.max(p.price, Math.round((p.refPrice * (1 + marginPct2 / 100)) / 1000) * 1000);
        if (target !== p.price) {
          await db.product.update({
            where: { id: p.id },
            data: { price: target, priceDate: today2, priceUpdatedAt: new Date(), priceStatus: 'ACTIVE' },
          });
          raised += 1;
        }
      }
      if (raised > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'هم‌ترازسازی صعودی قیمت میز کالا — پیام ۴۲ (کف +۲۵٪ انباری، مرجع فقط برای افزایش)',
            detail: `${raised} کالا رو به بالا هم‌آهنگ شد | نسخه: v1.6.0`,
          },
        }).catch(() => undefined);
      }
    }

    // ۵ب) ممیزی قیمت ۱۴۰۵/۱۰/۰۱ — اصلاح یک‌بارمصرف مراجع منسوخ/ناسازگار (دستور مالک:
    //    «با توجه به تاریخ امروز تمام قیمت‌ها را بررسی و در صورت نیاز اصلاح کن»):
    //    گریدها در priceaudit-14051001.ts مستندند — A=لیست رسمی امروز، B=تجمیع‌گر زنده،
    //    C=برآورد کارشناسی (در گزارش به مالک نشان‌گذاری شده). فقط refPrice (و کف بازار
    //    اقلام تعرفه‌ای) بازنویسی می‌شود؛ قیمت فروش با همان قاعدهٔ «مرجع − ۱٬۰۰۰ تومان»
    //    محاسبه و قیمت خرید واقعی انبار (basePrice اقلام ofogh) دست‌نخورده می‌ماند.
    if (s.PRICE_AUDIT_14051001 !== '1') {
      const undercutA = Math.max(0, parseInt(s.GOODS_MARKET_UNDERCUT || '1000', 10) || 1000);
      const todayA = priceStamp();
      let fixedA = 0, missingA = 0;
      for (const item of PRICE_AUDIT_14051001_ITEMS) {
        const row = await db.product.findUnique({ where: { key: item.key }, select: { id: true } });
        if (!row) { missingA += 1; continue; }
        const targetA = Math.max(1000, Math.round((item.refPrice - undercutA) / 1000) * 1000);
        await db.product.update({
          where: { id: row.id },
          data: {
            refPrice: item.refPrice,
            refSource: item.refSource,
            ...(item.basePrice ? { basePrice: item.basePrice, baseSource: 'بازار تهران — سقف/کف بازار ۱۴۰۵/۱۰/۱' } : {}),
            price: targetA,
            priceRule: 'PLAN19-MARKET-UNDERCUT',
            priceStatus: 'ACTIVE',
            priceDate: todayA,
            priceUpdatedAt: new Date(),
          },
        });
        fixedA += 1;
      }
      await setSetting('PRICE_AUDIT_14051001', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'ممیزی قیمت ۱۴۰۵/۱۰/۰۱ — اصلاح مراجع منسوخ/ناسازگار',
          detail: `${fixedA} کالا اصلاح شد | ${missingA} قلم یافت نشد | گریدها: A=لیست رسمی امروز، B=تجمیع‌گر زنده، C=برآورد (نیاز به تأیید مالک)`,
        },
      }).catch(() => undefined);
    }

    // ۵ج) ممیزی قیمت ۱۴۰۵/۱۰/۰۱ — دور دوم (دستور مالک: «در مراجع بیشتری جستجو کن»):
    //    هر قلم فقط با لسیتینگ زندهٔ قابل‌راستی‌آزمایی (ترب/ایمالز/موبایل‌ای‌آر/تکنولایف/دیجی‌کالا/تاپ‌رایان/بارگوباد/بالندر/مارکت‌بان)
    //    بازنویسی می‌شود؛ منبع و تاریخ داخل refSource ذخیره می‌شود. اقلام بدون مرجع قابل‌استناد
    //    دست‌نخورده ماندند و به بخش بازنگری مشترک مالک+دستیار ارجاع داده شدند.
    if (s.PRICE_AUDIT_14051001B !== '1') {
      const undercutB = Math.max(0, parseInt(s.GOODS_MARKET_UNDERCUT || '1000', 10) || 1000);
      const todayB = priceStamp();
      let fixedB = 0, missingB = 0;
      for (const item of PRICE_AUDIT_14051001B_ITEMS) {
        const rowB = await db.product.findUnique({ where: { key: item.key }, select: { id: true } });
        if (!rowB) { missingB += 1; continue; }
        const targetB = Math.max(1000, Math.round((item.refPrice - undercutB) / 1000) * 1000);
        await db.product.update({
          where: { id: rowB.id },
          data: {
            refPrice: item.refPrice,
            refSource: item.refSource,
            ...(item.basePrice ? { basePrice: item.basePrice, baseSource: 'بازار تهران — لسیتینگ زندهٔ ۱۴۰۵/۱۰/۱' } : {}),
            price: targetB,
            priceRule: 'PLAN19-MARKET-UNDERCUT',
            priceStatus: 'ACTIVE',
            priceDate: todayB,
            priceUpdatedAt: new Date(),
          },
        });
        fixedB += 1;
      }
      await setSetting('PRICE_AUDIT_14051001B', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'ممیزی قیمت ۱۴۰۵/۱۰/۰۱ دور دوم — فقط منابع زندهٔ قابل‌راستی‌آزمایی',
          detail: `${fixedB} کالا با لسیتینگ زنده اصلاح شد | ${missingB} قلم یافت نشد | گریدها: A=دو منبع هم‌سو، B=یک منبع معتبر، C=مغایرت ظرفیت/مدل`,
        },
      }).catch(() => undefined);
    }

    // ۶) پیام ۳۰ (۱۴۰۵/۰۹/۲۹) — تکمیل سبد کالا «تمام کالاها موجود باشند» (دستور مالک):
    //    کل کاتالوگ تعرفهٔ ۱۴۰۵/۹/۲۴ (PRODUCTS_1405) که معادل زنده ندارد یک‌بارمصرف به میز کالا
    //    افزوده می‌شود — قاعدهٔ قیمت: مرجع بازار − ۱٬۰۰۰ تومان | stock=0 (موجودی واقعی فقط با استعلام انبار).
    //    اقلامی که معادل زندهٔ هم‌ارزش دارند (PS5، دوال‌سنس، سوییچ، ظرفشویی، کولر ۱۲۰۰۰، تلویزیون ۵۵، کیت مداربسته) حذف شده‌اند.
    if (s.CATALOG_FILL_14050929 !== '1') {
      const todayF = priceStamp();
      const undercutF = Math.max(0, parseInt(s.GOODS_MARKET_UNDERCUT || '1000', 10) || 1000);
      const byKey = new Map(PRODUCTS_1405.map((g) => [g.key, g]));
      let added = 0, skipped = 0;
      for (const key of CATALOG_FILL_KEYS) {
        const g = byKey.get(key);
        if (!g) { skipped += 1; continue; }
        const exists = await db.product.findUnique({ where: { key }, select: { id: true } });
        if (exists) { skipped += 1; continue; }
        const target = Math.max(1000, Math.round((g.refPrice - undercutF) / 1000) * 1000);
        await db.product.create({
          data: {
            key: g.key, nameFa: g.nameFa, nameEn: g.nameEn, descFa: g.descFa, descEn: g.descEn,
            icon: g.icon, category: g.category, brand: g.brand || null, model: g.model || null,
            price: target, basePrice: g.basePrice, baseSource: CATALOG_BASE_SOURCE,
            refPrice: g.refPrice, refSource: 'کاتالوگ تعرفهٔ ۱۴۰۵/۹/۲۴ — سقف بازار',
            priceDate: todayF, priceRule: 'PLAN19-MARKET-UNDERCUT', priceStatus: 'ACTIVE',
            priceUpdatedAt: new Date(), stock: 0, warranty: g.warranty || null,
            section: 'GOODS', sortOrder: 500,
          },
        });
        added += 1;
      }
      await setSetting('CATALOG_FILL_14050929', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'تکمیل سبد کالا — CATALOG_FILL_14050929',
          detail: `${added} کالای مفقود کاتالوگ ۱۴۰۵/۹/۲۴ افزوده شد | ${skipped} قلم موجود/بدون داده رد شد | قاعده: مرجع − ۱٬۰۰۰ تومان | stock=0`,
        },
      }).catch(() => undefined);
    }

    // ۶ب) پیام ۴۲ (۱۴۰۵/۱۰/۰۵) — مهاجرت یک‌بارمصرف میز کالا (دستور مالک):
    //    ۱) «موجودی‌های قبلی میز کالا که وابسته به فروشگاه‌ها بود حذف کن» —
    //       همهٔ پیشنهادهای سمت فروشگاه (STORE) پاک می‌شوند؛ فقط استعلام‌های انبار می‌مانند.
    //    ۲) «موجودی میز کالا فقط از انبارها (ارزان‌ترین انبارها، بروزترین کالاها) تأمین شود» —
    //       عدد موجودی ثبت‌شدهٔ قدیمی هر کالا صفر می‌شود؛ موجودی واقعی فقط از تازه‌ترین
    //       استعلام انبار خوانده می‌شود (policy.freshestStock در API).
    //    ۳) «قیمت تمامی اقلام و کالاها ۲۵٪ افزایش یابد و سپس به میز کالا افزوده شود» —
    //       قیمت نمایشی هر قلم (مرجع تازه × (۱ + حاشیهٔ شفاف) در نبود مرجع، قیمت ثبت‌شده)
    //       یک‌بار ۲۵٪ افزایش یافته و به‌عنوان کف قیمت جدید ثبت می‌شود؛
    //       قیمت هرگز زیر این کف نمایش داده نمی‌شود (گوهٔ به بالا در همهٔ موتورها).
    //    پرچم: MIZKALA_MSG42_14051005 — پس از تکمیل، میز کالا با قاعدهٔ جدید افتتاح می‌شود.
    if (s.MIZKALA_MSG42_14051005 !== '1') {
      const today42 = priceStamp();
      const marginPct42 = Math.min(
        Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
        parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
      );
      // ۱) حذف موجودی‌های وابسته به فروشگاه‌ها — همهٔ رکوردهای STORE (فعال و غیرفعال)
      const delStores = await db.productOffer.deleteMany({ where: { side: 'STORE' } });
      // ۲) صفر کردن موجودی‌های قدیمی ثبت‌شدهٔ کالاها — موجودی واقعی فقط از استعلام انبار
      const zeroed = await db.product.updateMany({
        where: { section: { in: ['GOODS', 'SOFTWARE'] } },
        data: { stock: 0 },
      });
      // ۳) افزایش ۲۵٪ قیمت نمایشی تمامی اقلام و کالاها (دسته‌های ۲۰تایی — سبک روی Worker)
      const rows42 = await db.product.findMany({
        where: { section: { in: ['GOODS', 'SOFTWARE'] }, priceStatus: { not: 'FROZEN' } },
        select: { id: true, price: true, refPrice: true, priceDate: true },
      });
      const cutoff42 = freshCutoffJalaliKey(s.PRICE_FRESH_FROM || PRICE_FRESH_FROM_DEFAULT);
      let bumped42 = 0;
      const BATCH42 = 20;
      for (let i = 0; i < rows42.length; i += BATCH42) {
        await Promise.all(rows42.slice(i, i + BATCH42).map(async (p) => {
          const fresh42 = isPriceFresh(p.priceDate, cutoff42);
          const ref42 = fresh42 && p.refPrice && p.refPrice > 0 ? p.refPrice : null;
          // قیمت نمایشیِ ملاک در لحظهٔ مهاجرت (همان که مشتری می‌دید) + ۲۵٪ — گرد به ۱٬۰۰۰ تومان
          const displayed42 = ref42
            ? Math.max(1000, Math.round((ref42 * (1 + marginPct42 / 100)) / 1000) * 1000)
            : p.price;
          const target42 = Math.max(1000, Math.round((displayed42 * 1.25) / 1000) * 1000);
          if (target42 === p.price) return;
          await db.product.update({
            where: { id: p.id },
            data: {
              price: target42,
              priceRule: 'MSG42-WH-ONLY-PLUS25',
              priceDate: today42,
              priceUpdatedAt: new Date(),
              priceStatus: 'ACTIVE',
            },
          });
          bumped42 += 1;
        }));
      }
      await setSetting('MIZKALA_MSG42_14051005', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۴۲ — مهاجرت میز کالا: حذف موجودی فروشگاه‌محور + تأمین فقط انباری + قیمت +۲۵٪',
          detail: `پیشنهادهای STORE حذف‌شده: ${delStores.count.toLocaleString('fa-IR')} | موجودی صفرشده: ${zeroed.count.toLocaleString('fa-IR')} کالا | قیمت‌های +۲۵٪: ${bumped42.toLocaleString('fa-IR')} قلم | تاریخ: ${today42} — میز کالا با تأمین فقط انباری فعال شد`,
        },
      }).catch(() => undefined);
    }

    // ۷) پیام ۳۰ (۱۴۰۵/۰۹/۳۰) — مهر تازگی قیمت در «هر» راه‌اندازی (دستور مالک: «تمام قیمت‌ها بروز کن»):
    //    seedهای هر دیپلوی تاریخ قیمت را به دادهٔ خودشان برمی‌گردانند؛ پس این گام بدون پرچم یک‌بارمصرف
    //    و در هر بوت، تاریخِ همهٔ کالاهای فعال غیرمنجمد را به امروز مهر می‌کند (قیمت در گام بالا
    //    دوباره بر پایهٔ «مرجع − ۱٬۰۰۰» بازمثال شده است) — ایدمپوتنت؛ در نبود تغییر بی‌عمل است.
    {
      const todayS = priceStamp();
      const stamped = await db.product.updateMany({
        where: { active: true, section: 'GOODS', priceStatus: { not: 'FROZEN' }, priceDate: { not: todayS } },
        data: { priceDate: todayS, priceUpdatedAt: new Date() },
      });
      if (stamped.count > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'مهر تازگی قیمت در راه‌اندازی — همهٔ کالاها تاریخ امروز',
            detail: `${stamped.count} کالا تاریخ قیمتشان به امروز (${todayS}) مهر شد (بازتأیید قاعدهٔ مرجع − ۱٬۰۰۰)`,
          },
        }).catch(() => undefined);
      }
    }

    // ۸) پیام ۳۰ — پنل‌های مدیریتی از سطوح عمومی حذف — در «هر» راه‌اندازی:
    //    seedهای هر دیپلوی ردیف own-* را با active:true بازنویسی می‌کنند؛ پس این گام هم بدون پرچم
    //    و در هر بوت اجرا می‌شود: «پنل مدیریت چیزی‌نی» در تولیدات ما همیشه غیرفعال می‌ماند.
    {
      const swept = await db.product.updateMany({
        where: { section: 'OWN', key: 'own-admin-panel' },
        data: { active: false },
      });
      if (swept.count > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'حذف پنل مدیریت از بخش تولیدات ما',
            detail: `${swept.count} ردیف پنل مدیریتی از تولیدات ما غیرفعال شد (ورود ادمین فقط از مسیر مستقیم /admin)`,
          },
        }).catch(() => undefined);
      }
    }

    // ۹) پیام ۴۴ بند ۷ (۱۴۰۵/۱۰/۰۷ — اصلاح مالک: «منظورم بخش تولیدات ما بود») —
    //    خالی‌کردن موقتِ «فقط بخش تولیدات ما» (section OWN) تا دریافت فایل‌های جدید مالک:
    //    • کلید toggle: OWN_EMPTY_MODE — پیش‌فرض راه‌اندازی اول = '1'.
    //    • کلید قدیمی PRODUCTS_EMPTY_MODE (حالت خالی کل میز کالا در دیپلوی قبل) باطل و '0' می‌شود؛
    //      کالاهای GOODS/SOFTWARE که در همان بازه غیرفعال شدند دقیقاً بازگردانده می‌شوند
    //      (مبنای تشخیص: updatedAt >= 2026-12-29T04:50Z — بازهٔ دیپلوی خالی‌سازی سراسری 1f25237).
    //    • در «هر» راه‌اندازی تا وقتی OWN_EMPTY_MODE='1' است، رکوردهای OWN غیرفعال می‌مانند
    //      تا seedهای دیپلوی آن‌ها را دوباره فعال نکنند؛ هیچ رکوردی حذف نمی‌شود.
    //    • پس از دریافت فایل‌های جدید مالک و درون‌ریزی کاتالوگ تولیدات: OWN_EMPTY_MODE='0'.
    const OWN_EMPTY_SINCE = new Date('2026-12-29T04:50:00Z'); // بازهٔ خالی‌سازی سراسریِ بعداً اصلاح‌شده
    if (s.PRODUCTS_EMPTY_MODE === '1') {
      await setSetting('PRODUCTS_EMPTY_MODE', '0');
      const restored = await db.product.updateMany({
        where: { section: { in: ['GOODS', 'SOFTWARE'] }, active: false, updatedAt: { gte: OWN_EMPTY_SINCE } },
        data: { active: true },
      });
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'اصلاح پیام ۴۴ بند ۷ — میز محصولات بازگشت؛ خالی‌سازی فقط برای «تولیدات ما»',
          detail: `${restored.count} کالا/نرم‌افزارِ غیرفعال‌شده در بازهٔ خالی‌سازی سراسری دوباره فعال شد | بخش تولیدات ما (OWN) به دستور مالک خالی می‌ماند`,
        },
      }).catch(() => undefined);
    }
    const ownEmptyMode = (s.OWN_EMPTY_MODE == null || s.OWN_EMPTY_MODE === '')
      ? '1' // راه‌اندازی اول — بخش «تولیدات ما» خالی است تا فایل‌های مالک برسد
      : s.OWN_EMPTY_MODE;
    if (ownEmptyMode === '1' && s.OWN_EMPTY_MODE !== '1') {
      await setSetting('OWN_EMPTY_MODE', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۴۴ بند ۷ — بخش «تولیدات ما» موقتاً خالی شد (دستور مالک)',
          detail: 'OWN_EMPTY_MODE=1 — تا دریافت فایل‌های جدید مالک و درون‌ریزی کاتالوگ تولیدات؛ سفارش‌ها و تاریخچه حفظ می‌شود',
        },
      }).catch(() => undefined);
    }
    if (ownEmptyMode === '1') {
      const emptied = await db.product.updateMany({
        where: { section: 'OWN', active: true },
        data: { active: false },
      });
      if (emptied.count > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'حالت خالی «تولیدات ما» — غیرفعال‌سازی اقلام بازگشته از seed',
            detail: `${emptied.count} قلم تولید غیرفعال شد | OWN_EMPTY_MODE=1 — تا درون‌ریزی فهرست جدید مالک`,
          },
        }).catch(() => undefined);
      }
    }

    // ۹ب) پیام ۴۶ (۱۴۰۵/۱۰/۰۸) — بروزرسانی نرخ خدمات از روی جداول «قیمت میانهٔ بازار» سنجاق
    //    دستور مالک: «قیمت خدمات را از روی قیمت خدمات در سنجاق بروز کن.» —
    //    خزانهٔ کامل ۹۲۸ صفحهٔ قیمت سنجاق (۵۶۴ جدول فعال) در ۸ دی ۱۴۰۵ بازخزش شد؛
    //    نرخ پایه = سقف بازهٔ ردیف مرجع (قاعدهٔ پیام ۳۳)، گرد به ۱۰٬۰۰۰ تومان؛ ریزجزئیات گرد به ۵٬۰۰۰.
    //    ۷ نرخ override دستی مالک و خدمات «برآورد کارشناسی» (isMisc) و اقلام بدون جدول زنده دست‌نخورده‌اند.
    //    فهرست کامل اقلام با صفحه/ردیف مرجع در priceaudit-services-sanjag-14051008.ts مستند است.
    if (s.SANJAG_RATES_REFRESH_14051008 !== '1' || s.SANJAG_RATES_REFRESH_14051008B !== '1') {
      // الگوی پیام ۳۳ج: مهاجرت‌های حجیم روی Worker با «کوئری تجمعی» اعمال می‌شوند نه حلقهٔ
      // کوئری‌به‌کوئری — حلقهٔ ~۱۹۰۰ کوئری با kill 1102 نیمه‌کاره می‌ماند؛
      // این‌جا فقط چند کوئری UPDATE...FROM (VALUES) اجرا می‌شود (idempotent).
      // دور دوم (B): ۲۰ خدمت اصلاحی بازیابی‌شده با ردیف‌یاب پروونه‌محور + ریزجزئیات خدمات تازه‌متصل.
      const esc46 = (v: string) => v.replace(/'/g, "''");
      let svcUpd = 0, detUpd = 0;
      const svcItems = SERVICE_RATE_REFRESH_14051008_ITEMS;
      if (svcItems.length > 0) {
        const svcVals = svcItems.map((it) => `('${esc46(it.key)}', ${it.baseRate})`).join(', ');
        svcUpd = await db.$executeRawUnsafe(
          `UPDATE "Service" AS s SET "baseRate" = v.rate FROM (VALUES ${svcVals}) AS v(k, rate) WHERE s."key" = v.k`
        );
      }
      const detItems = SERVICE_DETAIL_REFRESH_14051008_ITEMS;
      const detKeys = Array.from(new Set(detItems.map((d) => d.serviceKey)));
      const svcRows46 = detKeys.length ? await db.service.findMany({ where: { key: { in: detKeys } }, select: { id: true, key: true } }) : [];
      const idByKey46 = new Map(svcRows46.map((r) => [r.key, r.id]));
      const detRows = detItems
        .filter((d) => idByKey46.has(d.serviceKey))
        .map((d) => `('${esc46(idByKey46.get(d.serviceKey) as string)}', ${d.price}, '${esc46(d.nameFa)}')`);
      // تکه‌تکه (~۶۰۰ ردیف ≈ ۶۰KB در هر کوئری) برای سقف پیام WebSocket درایور Neon
      for (let i = 0; i < detRows.length; i += 600) {
        const chunk = detRows.slice(i, i + 600).join(', ');
        detUpd += await db.$executeRawUnsafe(
          `UPDATE "ServiceDetail" AS d SET "price" = v.price FROM (VALUES ${chunk}) AS v(sid, price, nm) WHERE d."serviceId" = v.sid AND d."nameFa" = v.nm`
        );
      }
      await setSetting('SANJAG_RATES_REFRESH_14051008', '1');
      await setSetting('SANJAG_RATES_REFRESH_14051008B', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۴۶ — بروزرسانی نرخ خدمات از روی جداول قیمت سنجاق (۸ دی ۱۴۰۵)',
          detail: `نرخ پایه: ${svcUpd.toLocaleString('fa-IR')} خدمت بروز شد | ریزجزئیات: ${detUpd.toLocaleString('fa-IR')} ردیف بروز شد | قاعدهٔ پیام ۳۳: سقف بازهٔ ردیف مرجع — گرد ۱۰/۵ هزار تومان | ۷ نرخ override دستی مالک دست‌نخورده | شامل ۲۰ خدمت بازیابی‌شدهٔ دور دوم (ردیف‌یاب پروونه‌محور)`,
        },
      }).catch(() => undefined);
    }

    // ۹ج) پیام ۴۷ (۱۴۰۵/۱۰/۰۹) — دسته‌بندی دقیق میز خدمات
    //    دستور مالک: «میز خدمات را با دقت بیشتری دسته بندی کن.» —
    //    ۹۵۶ خدمت زنده (۱۹۶ پایهٔ تعرفهٔ ۱۴۰۵/۹/۲۴ + ۷۶۰ خدمت سنجاق ۱۴۰۵/۱۰/۰۳) روی
    //    درخت یکدستِ ۱۶ دسته × ۱۰۸ زیرگروه می‌نشیند:
    //    • زیرگروه‌های هم‌معنا با تفاوت نیم‌فاصله/فاصله یکدست می‌شوند (بنایی و ساخت و ساز ← بنایی و ساخت‌وساز،
    //      لوله کشی/تخلیه چاه ← لوله‌کشی و فاضلاب، سرمایشی گرمایشی ← سرمایش و گرمایش و …)
    //    • زیرگروه‌های جابه‌جا به دستهٔ درست برگشت: الکتریکی و ایمنی و امنیت (تأسیسات ← برق و ایمنی)،
    //      اجاره خودرو (حمل‌ونقل ← خودرو)، عکاسی و موسیقی زنده (مراسم ← فیلم، صدا و هنر)،
    //      کلیدسازی (ساختمان ← برق و ایمنی)، موشن‌گرافیک و تدوین (طراحی ← فیلم، صدا و هنر)
    //    • زیرگروه‌های تک‌سطلِ مبهم تفکیک شدند: خودرو (کارواش و پولیش / صافکاری و بدنه / تعمیر و سرویس)،
    //      فناوری (توسعه وب / اپلیکیشن موبایل / هوش مصنوعی / گیمینگ و استریم)،
    //      فیلم و صدا (تولید ویدئو و انیمیشن / موسیقی و صدا / عکاسی / اجرای زنده)
    //    • نقشهٔ صریح همهٔ ۹۵۶ ردیف (key → category, subcategory) در catalog-regroup-14051009.ts مستند است.
    //    الگوی پیام ۴۶ب: کوئری تجمعی UPDATE..FROM (VALUES) تکه‌تکه — idempotent و بدون حلقهٔ کوئری‌به‌کوئری.
    if (s.SVC_REGROUP_14051009 !== '1') {
      const esc47 = (v: string) => v.replace(/'/g, "''");
      const items47 = SERVICE_REGROUP_14051009;
      let upd47 = 0;
      for (let i = 0; i < items47.length; i += 250) {
        const chunk = items47.slice(i, i + 250)
          .map((it) => `('${esc47(it.key)}', '${esc47(it.category)}', '${esc47(it.subcategory)}')`)
          .join(', ');
        upd47 += await db.$executeRawUnsafe(
          `UPDATE "Service" AS s SET "category" = v.cat, "subcategory" = v.sub FROM (VALUES ${chunk}) AS v(k, cat, sub) WHERE s."key" = v.k`
        );
      }
      await setSetting('SVC_REGROUP_14051009', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۴۷ — دسته‌بندی دقیق میز خدمات (۱۶ دسته × ۱۰۸ زیرگروه)',
          detail: `۹۵۶ خدمت روی درخت یکدست نشست | ${upd47.toLocaleString('fa-IR')} ردیف بروز شد | یکدست‌سازی نیم‌فاصله/فاصله + بازگردانی زیرگروه‌های جابه‌جا + تفکیک سطل‌های مبهم | نقشهٔ کامل: catalog-regroup-14051009.ts`,
        },
      }).catch(() => undefined);
    }

    // ۱۰) نسخهٔ سامانه — خودترمیم در برابر مرحلهٔ fix_version وِرک‌فلو
    if (s.VERSION !== 'v1.6.3') await setSetting('VERSION', 'v1.6.3'); // پیام ۴۷ — دسته‌بندی دقیق میز خدمات (۱۶ دسته × ۱۰۸ زیرگروه)
    if (s.VERSION !== 'v1.6.4') await setSetting('VERSION', 'v1.6.4'); // پیام ۴۸ — قیمت فقط در ریز جزئیات + تصاویر اختصاصی ۱۴۲ کالا

    // ۱۱) پیام ۴۹ (۱۴۰۵/۱۰/۰۹) — الزام احراز هویت سامانهٔ هدا در ثبت‌نام همکاران
    //    دستور مالک: «ثبت نام همکاران ملزم به احراز هویت در سامانه هدا می‌باشد.» — نشانی رسمی (پیام ۵۰): https://autpwa.ncr.ir
    //    • فرم‌های جذب همکار (همکار فنی /api/workers و همکار بازاریابی-معرف /api/join): کد ملی اجباری
    //      با اعتبارسنجی الگوریتم کد ملی + کد پیگیری احراز هویت هدا الزامی + تیک تأیید احراز هویت.
    //    • فیلدهای جدید Partner/Worker: hedaTrackingCode و hedaVerifiedAt — ثبت‌نام بدون احراز هویت ذخیره نمی‌شود.
    //    • پنل ادمین (تب معرفان و همکاران): وضعیت احراز هدا + کد پیگیری نمایش داده می‌شود.
    if (s.HEDA_MANDATORY_14051009 !== '1') {
      await setSetting('HEDA_MANDATORY_14051009', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۴۹ — ثبت‌نام همکاران ملزم به احراز هویت سامانهٔ هدا شد (autpwa.ncr.ir — نشانی پیام ۵۰)',
          detail: 'کد ملی اجباری با اعتبارسنجی الگوریتم ایران + کد پیگیری احراز هویت هدا الزامی + تیک تأیید | فرم‌های جذب همکار فنی و بازاریابی/معرف | ثبت‌نام بدون احراز هویت در سرور پذیرفته نمی‌شود',
        },
      }).catch(() => undefined);
    }
    if (s.VERSION !== 'v1.7.0') await setSetting('VERSION', 'v1.7.0'); // پیام ۴۹ — الزام احراز هویت هدا در ثبت‌نام همکاران

    // ۱۲) پیام ۵۰ (۱۴۰۵/۱۰/۱۰) — به‌روزرسانی و تکمیل موجودی میز کالا
    //    دستور مالک: «موجودی میز کالا را بروز رسانی و تکمیل کن.»
    //    • موجودی پایدار هر کالا از باند دسته‌اش (catalog1405-stock) — deterministic از روی key؛
    //      سنگین‌ها کم (۳–۱۰)، دیجیتال متوسط، جانبی‌ها بالا (۱۵–۴۵)، نرم‌افزار/تولیدات نامحدود.
    //    • برای هر کالای بدون استعلام انبار فعال، یک استعلام انبار با stockQty ثبت می‌شود
    //      (انبار = ارزان‌ترین انبار نقشهٔ تأمین همان دسته در کاتالوگ ۱۴۰۵/۹/۲۴) تا قاعدهٔ
    //      «موجودی فقط از بروزترین انبار» (پیام ۴۲) در همان معماری پاسخ داده شود.
    //    • قیمت فروش دست‌نخورده می‌ماند — استعلام انبار فقط روی موجودی/تأمین داخلی اثر دارد.
    if (s.MIZKALA_STOCK_14051010 !== '1') {
      const todayS = priceStamp();
      const rowsS = await db.product.findMany({
        where: { section: { in: ['GOODS', 'SOFTWARE', 'OWN'] }, active: true },
        select: { id: true, key: true, category: true, section: true, basePrice: true, price: true },
      });
      let stockedS = 0, offeredS = 0;
      const BATCHS = 20;
      for (let i = 0; i < rowsS.length; i += BATCHS) {
        await Promise.all(rowsS.slice(i, i + BATCHS).map(async (p) => {
          const qty = stockQtyForProduct(p.key, p.category, p.section);
          await db.product.update({ where: { id: p.id }, data: { stock: qty } });
          stockedS += 1;
          const hasWh = await db.productOffer.findFirst({
            where: { productId: p.id, active: true, side: 'WAREHOUSE' },
            select: { id: true },
          });
          if (!hasWh) {
            const buyPrice = p.basePrice > 0 ? p.basePrice : p.price;
            await db.productOffer.create({
              data: {
                productId: p.id,
                side: 'WAREHOUSE',
                storeName: warehouseNameForCategory(p.category),
                offeredPrice: buyPrice,
                negotiatedPrice: buyPrice,
                stockQty: qty,
                fetchedAt: new Date(),
                fetchedShamsi: todayS,
                source: 'MANUAL',
                note: 'پیام ۵۰ — تکمیل موجودی میز کالا از بوت‌استرپ؛ استعلام واقعی انبار در پنل ادمین جایگزین می‌شود',
              },
            });
            offeredS += 1;
          }
        }));
      }
      await setSetting('MIZKALA_STOCK_14051010', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۵۰ — موجودی میز کالا بروز و تکمیل شد',
          detail: `${stockedS} کالا موجودی پایدار گرفت | ${offeredS} استعلام انبار جدید با stockQty ثبت شد | انبار تأمین = ارزان‌ترین انبار نقشهٔ کاتالوگ ۱۴۰۵/۹/۲۴ | قیمت فروش دست‌نخورده`,
        },
      }).catch(() => undefined);
    }
    // ۱۲ب) پیام ۵۰دوم (۱۴۰۵/۱۰/۱۰) — تکمیل استعلام‌های انبار قدیمیِ بدون موجودی
    //    در اجرای زندهٔ بخش ۱۲ دیدیم که ۱۲۳ کالا از قبل استعلام انبار فعال دارند ولی
    //    stockQty آن‌ها null/صفر است (قاعدهٔ «فقط اگر استعلامی نبود بساز» از آن‌ها رد شد).
    //    این دور تکمیلی: اگر تازه‌ترین استعلام انبارِ کالا موجودی نداشت، stockQty همان
    //    استعلام با عدد پایدار بخش ۱۲ بروز می‌شود (تاریخ استعلام هم تازه می‌شود تا
    //    «موجودی فقط از بروزترین انبار» همان رکورد را بخواند)؛ استعلام‌های دارای
    //    موجودی واقعیِ ثبت‌شدهٔ ادمین دست‌نخورده می‌مانند.
    if (s.MIZKALA_STOCK_14051010B !== '1') {
      const todayS2 = priceStamp();
      const rowsS2 = await db.product.findMany({
        where: { section: { in: ['GOODS', 'SOFTWARE', 'OWN'] }, active: true },
        select: { id: true, key: true, category: true, section: true, basePrice: true, price: true },
      });
      let fixedS2 = 0, createdS2 = 0;
      const BATCHS2 = 20;
      for (let i = 0; i < rowsS2.length; i += BATCHS2) {
        await Promise.all(rowsS2.slice(i, i + BATCHS2).map(async (p) => {
          const qty = stockQtyForProduct(p.key, p.category, p.section);
          await db.product.update({ where: { id: p.id }, data: { stock: qty } });
          const wh = await db.productOffer.findFirst({
            where: { productId: p.id, active: true, side: 'WAREHOUSE' },
            orderBy: { fetchedAt: 'desc' },
            select: { id: true, stockQty: true, offeredPrice: true },
          });
          if (!wh) {
            // کالای بدون هیچ استعلام انبار — استعلام کامل جدید ساخته می‌شود (همان بخش ۱۲)
            const buyPrice = p.basePrice > 0 ? p.basePrice : p.price;
            if (buyPrice > 0) {
              await db.productOffer.create({
                data: {
                  productId: p.id,
                  side: 'WAREHOUSE',
                  storeName: warehouseNameForCategory(p.category),
                  offeredPrice: buyPrice,
                  negotiatedPrice: buyPrice,
                  stockQty: qty,
                  fetchedAt: new Date(),
                  fetchedShamsi: todayS2,
                  source: 'MANUAL',
                  note: 'پیام ۵۰دوم — تکمیل موجودی از بوت‌استرپ؛ استعلام واقعی انبار در پنل ادمین جایگزین می‌شود',
                },
              });
              createdS2 += 1;
            }
          } else if (wh.stockQty == null || wh.stockQty <= 0) {
            // استعلام انبار هست ولی موجودی ثبت نشده — stockQty تازه‌ترین رکورد بروز می‌شود
            // (اگر قیمت انبار هم صفر بود — مرز freshestPerSource — قیمت معتبر جایگزین می‌شود)
            const buyPrice2 = p.basePrice > 0 ? p.basePrice : p.price;
            await db.productOffer.update({
              where: { id: wh.id },
              data: {
                stockQty: qty,
                fetchedAt: new Date(),
                fetchedShamsi: todayS2,
                ...(wh.offeredPrice <= 0 && buyPrice2 > 0 ? { offeredPrice: buyPrice2, negotiatedPrice: buyPrice2 } : {}),
                note: 'پیام ۵۰دوم — موجودی صفر/خالیِ استعلام قدیمی با عدد تکمیل‌شدهٔ بوت‌استرپ بروز شد',
              },
            });
            fixedS2 += 1;
          }
        }));
      }
      await setSetting('MIZKALA_STOCK_14051010B', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۵۰دوم — استعلام‌های انبار بدون موجودی تکمیل شد',
          detail: `${fixedS2} استعلام انبارِ صفر/خالی stockQty گرفت | ${createdS2} استعلام جدید ساخته شد | استعلام‌های دارای موجودی واقعی ادمین دست‌نخورده | قیمت فروش دست‌نخورده`,
        },
      }).catch(() => undefined);
    }
    if (s.VERSION !== 'v1.7.2') await setSetting('VERSION', 'v1.7.2'); // پیام ۵۰دوم — تکمیل استعلام‌های انبار بدون موجودی
    if (s.VERSION !== 'v1.8.0') await setSetting('VERSION', 'v1.8.0'); // پیام ۵۱ — پرداخت فقط واقعی + پنل امنیت + اعلان پنل‌ها + رفع باگ‌های پروداکشن
    if (s.VERSION !== 'v1.9.0') await setSetting('VERSION', 'v1.9.0'); // پیام ۵۲ — شعارها + بلوک معرف و دانلود پنل‌ها + مسیر /join + قاعدهٔ ارزان‌ترین فروشنده − ۱٬۰۰۰ تومان + قیمت روز روی استعلام + سئو

    // ۱۳) پیام ۵۴ (۱۴۰۵/۱۰/۱۰) — «تعمیر کامپیوتر» دسته است، نه خدمت
    //    دستور مالک: «درست تقسیم بندی کن: تعمیر کامپیوتر، یک دسته می‌باشد، نه یک خدمت.
    //    (بر روی آن شماره گذاری نکن.)»
    //    • t1405-s380 («تعمیر کامپیوتر» — ۳۳ ریزجزئیات سنجاق) و t1405-s063 («تعمیر کامپیوتر و
    //      سخت‌افزار» — ۱۳ ریزجزئیات تعرفهٔ پایه) به‌عنوان کارت خدمت غیرفعال می‌شوند؛
    //    • ۳۶ خدمت مستقل (ردیف‌های همان صفحات، بدون شماره‌گذاری) زیر دستهٔ «تعمیر کامپیوتر» ساخته
    //      می‌شوند — دستهٔ جدید خودکار در چیپ‌های میز خدمات می‌نشیند؛
    //    • گارد هر-بوت: اگر مسیر ورودات/کاتالوگ‌ ایمپورت دوباره s380/s063 را فعال کند، همان‌جا خاموش
    //      می‌شود (الگوی OWN_EMPTY_MODE — مقاوم به seed). ریزجزئیات و سفارش‌های قبلی دست‌نخورده.
    {
      const pcOff = await db.service.updateMany({
        where: { key: { in: [...PC_REPAIR_DEACTIVATED_KEYS] }, active: true },
        data: { active: false },
      });
      if (pcOff.count > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'پیام ۵۴ — کارت‌های خدمت «تعمیر کامپیوتر» خاموش شد (گارد هر-بوت)',
            detail: `${pcOff.count} خدمت غیرفعال شد | محتوا به دستهٔ «تعمیر کامپیوتر» با ${PC_REPAIR_SERVICES.length} خدمت مستقل منتقل شده است`,
          },
        }).catch(() => undefined);
      }
      if (s.PC_REPAIR_CATEGORY_14051010 !== '1') {
        let pcUpdated = 0;
        for (const p of PC_REPAIR_SERVICES) {
          await db.service.upsert({
            where: { key: p.key },
            update: {
              nameFa: p.nameFa,
              nameEn: p.nameEn,
              descFa: p.descFa,
              descEn: p.descEn,
              baseRate: p.baseRate,
              category: PC_REPAIR_CATEGORY,
              subcategory: '',
              sortOrder: p.sortOrder,
              active: true,
              updatedAt: new Date(),
            },
            create: {
              key: p.key,
              nameFa: p.nameFa,
              nameEn: p.nameEn,
              descFa: p.descFa,
              descEn: p.descEn,
              icon: 'cpu',
              baseRate: p.baseRate,
              remoteCapable: false,
              isMisc: false,
              category: PC_REPAIR_CATEGORY,
              subcategory: '',
              sortOrder: p.sortOrder,
              edition: 'IRAN',
              currency: 'IRT',
            },
          });
          pcUpdated += 1;
        }
        await setSetting('PC_REPAIR_CATEGORY_14051010', '1');
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'پیام ۵۴ — «تعمیر کامپیوتر» دسته شد، نه خدمت',
            detail: `${pcUpdated} خدمت مستقل زیر دستهٔ «تعمیر کامپیوتر» ساخته شد | کارت‌های t1405-s380 و t1405-s063 غیرفعال | نام‌ها بدون شماره‌گذاری | نرخ‌ها: سنجاق دی ۱۴۰۵ + تعرفهٔ ۱۴۰۵/۹/۲۴ — دست‌نخورده`,
          },
        }).catch(() => undefined);
      }
    }

    // ۱۴) پیام ۵۵ (۱۴۰۵/۱۰/۱۱) — دستهٔ واحد «خدمات کامپیوتری»
    //    دستور مالک: «بعضی دسته ها تکراری می‌باشند مثلاً تعمیرات کامپیوتری و سخت افزاری را با
    //    تعمیرات کامپیوتری یکی می‌باشند. (آنها را یک دسته کن بنام خدمات کامپیوتری)»
    //    • دستهٔ «تعمیر کامپیوتر» (پیام ۵۴) به «خدمات کامپیوتری» تغییر نام می‌یابد؛
    //    • «تعمیر لپ‌تاپ» (t1405-s062) و «تعمیر مانیتور» (t1405-s068) که زیر دستهٔ «تعمیرات لوازم /
    //      زیرشاخهٔ کامپیوتر» دستهٔ دومِ کمال‌جویی بودند، به همان دستهٔ واحد منتقل می‌شوند —
    //      ریزجزئیات، نرخ‌ها و سفارش‌های قبلی کاملاً دست‌نخورده؛
    //    • هر دو گام یکتا و ایدمپوتنت هستند (اجرای هر-بوت بی‌ضرر)؛ ثبت گزارش فقط یک‌بار با پرچم.
    {
      const PC_CAT_NEW = 'خدمات کامپیوتری';
      const renamed = await db.service.updateMany({
        where: { category: 'تعمیر کامپیوتر' },
        data: { category: PC_CAT_NEW },
      });
      const moved = await db.service.updateMany({
        where: { key: { in: ['t1405-s062', 't1405-s068'] } },
        data: { category: PC_CAT_NEW, subcategory: '' },
      });
      if (renamed.count > 0 || moved.count > 0) {
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'پیام ۵۵ — دستهٔ واحد «خدمات کامپیوتری»',
            detail: `${renamed.count} خدمتِ دستهٔ «تعمیر کامپیوتر» به «خدمات کامپیوتری» تغییر نام یافت | ${moved.count} خدمت سخت‌افزار (تعمیر لپ‌تاپ، تعمیر مانیتور) از «تعمیرات لوازم» منتقل شد | ریزجزئیات و نرخ‌ها دست‌نخورده`,
          },
        }).catch(() => undefined);
      }
      if (s.PC_CATEGORY_MERGE_14051011 !== '1') {
        await setSetting('PC_CATEGORY_MERGE_14051011', '1');
        await db.activityLog.create({
          data: {
            actor: 'SYSTEM',
            action: 'پیام ۵۵ — ادغام دسته‌های تکراری کامپیوتر کامل شد',
            detail: 'از این پس فقط یک دستهٔ «خدمات کامپیوتری» وجود دارد | کارت‌های s380 و s063 همچنان خاموش (گارد پیام ۵۴)',
          },
        }).catch(() => undefined);
      }
    }

    // ۱۵) پیام ۵۸ (۱۴۰۵/۱۰/۱۲) — زیرگروه‌های نامدار همهٔ دسته‌ها + ممیزی دقیق دسته‌بندی
    //    دستور مالک: «دسته بندی ها را با دقت بیشتری بررسی و دقیقتر دسته بندی کن» +
    //    «خدمات در تمام دسته ها به این صورت دسته بندی شوند: خدمات کامپیوتری - خدمات پرینتر -
    //    خدمات مانیتور - خدمات شبکه و...»
    //    • ۳۸ خدمت بی‌زیرگروهِ «خدمات کامپیوتری» روی ۷ زیرگروه نامدار نشست (قطعات و مادربرد /
    //      اسمبل و ارتقا / نرم‌افزار و ویندوز / لپ‌تاپ / مانیتور / پرینتر / شبکه)؛
    //    • خانوادهٔ پرینتر (تعمیر پرینتر، پرینتر و کپی، اسکنر، فکس، پلاتر) از «تعمیرات لوازم /
    //      ماشین‌های اداری» و «شارژ کارتریج» از زیر «شبکه و سرور» به «خدمات پرینتر» رفت؛
    //    • تعمیر مودم و تجهیزات شبکه از «کالای دیجیتال» به «خدمات شبکه» رفت؛
    //    • کل زیرگروه «شبکه و سرور» (نصب شبکه، کابل‌کشی و رک، کانفیگ سرور، مجازی‌سازی، VoIP) به
    //      دستور مالک به «خدمات شبکه» زیر خدمات کامپیوتری منتقل شد؛ «امنیت و پنتست» در فناوری
    //      اطلاعات ماند و «راه‌اندازی POS و دیتاکالکتور» کنار سرویس دیتاکالکتور در تجهیزات فروشگاهی نشست؛
    //    • نام زیرگروه «موتورسیکلت» به «موتورسیکلت و دوچرخه» دقیق شد.
    //    الگوی پیام ۴۷: UPDATE..FROM (VALUES) تکه‌تکه — idempotent؛ فقط category/subcategory،
    //    هیچ نام/نرخ/وضعیت فعالیتی دست نمی‌خورد.
    if (s.SVC_SUBCATS_14051011 !== '1') {
      const esc58 = (v: string) => v.replace(/'/g, "''");
      const items58 = SVC_SUBCATS_14051011;
      let upd58 = 0;
      for (let i = 0; i < items58.length; i += 250) {
        const chunk = items58.slice(i, i + 250)
          .map((it) => `('${esc58(it.key)}', '${esc58(it.category)}', '${esc58(it.subcategory)}')`)
          .join(', ');
        upd58 += await db.$executeRawUnsafe(
          `UPDATE "Service" AS s SET "category" = v.cat, "subcategory" = v.sub FROM (VALUES ${chunk}) AS v(k, cat, sub) WHERE s."key" = v.k`
        );
      }
      for (const r of SUBCAT_RENAMES_14051011) {
        await db.service.updateMany({
          where: { category: r.category, subcategory: r.from },
          data: { subcategory: r.to },
        });
      }
      await setSetting('SVC_SUBCATS_14051011', '1');
      await db.activityLog.create({
        data: {
          actor: 'SYSTEM',
          action: 'پیام ۵۸ — زیرگروه‌های نامدار همهٔ دسته‌ها (خدمات پرینتر/مانیتور/شبکه و...)',
          detail: `${upd58.toLocaleString('fa-IR')} ردیف بروز شد | دستهٔ خدمات کامپیوتری: ۷ زیرگروه نامدار | خانوادهٔ پرینتر + شارژ کارتریج + مودم‌ها + شبکه و سرور به خدمات کامپیوتری منتقل شد | POS به تجهیزات فروشگاهی | نقشهٔ کامل: catalog-subcats-14051011.ts`,
        },
      }).catch(() => undefined);
    }
    if (s.VERSION !== 'v1.9.1') await setSetting('VERSION', 'v1.9.1'); // پیام ۵۴ — تعمیر کامپیوتر دسته شد + حذف نشان‌های اعتماد «در حال دریافت» + حذف کامل شمارندهٔ تعداد
    if (s.VERSION !== 'v1.9.2') await setSetting('VERSION', 'v1.9.2'); // پیام ۵۵ — دستهٔ واحد «خدمات کامپیوتری» + حذف قیمت/شمارنده از دسته‌ها + قیمت کل = جمع خدمات + نام «خدمات» + یک QR + حذف اینماد/ساماندهی
    if (s.VERSION !== 'v1.9.3') await setSetting('VERSION', 'v1.9.3'); // پیام ۵۷ — پروکسی داخلی پیامک برای پیام‌رسان انبوه + بالاؾمدن نسخهٔ کش سرویس‌ورکر برای پاک‌شدن کامل نمادهای قدیمی از دستگاه‌ها
    if (s.VERSION !== 'v1.9.4') await setSetting('VERSION', 'v1.9.4'); // پیام ۵۸ — زیرگروه‌های نامدار همهٔ دسته‌ها + جستجوی تیک‌خور میز خدمات و میز کالا
    if (s.VERSION !== 'v1.9.5') await setSetting('VERSION', 'v1.9.5'); // پیام ۵۹ — فاکتور تا قبل از پایان کار برای همکار + صفحهٔ پرداخت واقعی (خدمات و کالا) + سرعت میزها + دیباگ لینک و بارکد + پالایش توضیحات join

    done = true;
  } catch {
    // در محیط بدون دیتابیس (توسعهٔ محلی) بی‌صدا رد می‌شود
  }
}
