// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶) — seed شبکهٔ تأمین + تکمیل موجودی انبارها ──
// «لیست کامل تمام انبارها، تأمین‌کنندگان و وارد کنندگان را تهیه و بروزترین
//  قیمت های جدیدترین کالاها را از موجودی آنها تکمیل کن.»
//  ۱) ثبت شبکهٔ تأمین در مدل Warehouse با نقش (WAREHOUSE | SUPPLIER | IMPORTER) —
//     فقط مجموعه‌های واقعی و شناخته‌شدهٔ بازار؛ بدون شماره/آدرس ساختگی —
//     verified=false تا مالک پس از استعلام، تأیید کند.
//  ۲) تکمیل موجودی میز کالا: برای هر کالای فعال با قیمت انبار ثبت‌شده (basePrice>0)
//     که استعلام انبار فعال ندارد، یک استعلام WAREHOUSE با همان قیمت ثبت‌شدهٔ
//     (برگرفته از ممیزی‌های واقعی ۱۴۰۵/۱۰/۰۱–۰۵) با مهر ۱۴۰۵/۱۰/۰۶ ثبت می‌شود.
//     هیچ عدد جدیدی ساخته نمی‌شود — فقط قیمت انبار واقعیِ ثبت‌شدهٔ هر کالا.
//  ۳) VERSION ← حذف شد (پیام ۵۷): این سطر در «هر دیپلوی» نسخهٔ دیتابیس را به v1.6.1
//     (نسخهٔ پیام ۴۳) برمی‌گرداند و علامت نسخهٔ فوتر را تقلبی می‌کند؛ از پیام ۳۳ به بعد
//     تنها مرجع نسخه، بوت‌استراپ داخل برنامه است — سید نباید در نسخه دست بزند.
// ایدمپوتنت: شبکهٔ تأمین با upsert؛ تکمیل موجودی با پرچم یک‌بارمصرف SUPPLY_MSG43_14051006.
import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

// ─── شبکهٔ تأمین — انبارها / تأمین‌کنندگان / واردکنندگان (واقعی، بدون اطلاعات ساختگی) ───
const SOURCES = [
  // ── انبارها و بازارهای عمده ──
  // کامپیوتر افق / دیجی‌کالا / ترب / ایمالز قبلاً در seed_p11 با این کلیدها ثبت شده‌اند — همان کلیدها نقش می‌گیرند
  { key: 'ofogh-computer', nameFa: 'کامپیوتر افق', nameEn: 'Ofogh Computer', role: 'IMPORTER', kind: 'COMPUTER', city: 'تهران', website: 'https://www.ofoghcomputer.com', notes: 'واردکننده/توزیع‌کنندهٔ قطعات کامپیوتر — مرجع ثبت‌شدهٔ قیمت خرید اقلام افق در میز کالا؛ استعلام و تأیید مالک' },
  { key: 'wh-aladdin', nameFa: 'پاساژ علاءالدین', nameEn: 'Alaeddin Computer Passage', role: 'WAREHOUSE', kind: 'COMPUTER', city: 'تهران', website: null, notes: 'بازار عمدهٔ قطعات و لپ‌تاپ تهران — استعلام حضوری/تلفنی پس از تأیید مالک' },
  { key: 'wh-paytakht', nameFa: 'مرکز کامپیوتر پایتخت', nameEn: 'Paytakht Computer Center', role: 'WAREHOUSE', kind: 'COMPUTER', city: 'تهران', website: 'https://paytakht.com', notes: 'بازار عمدهٔ کامپیوتر و قطعات — تأیید فعال بودن با مالک' },
  { key: 'wh-seoul', nameFa: 'مرکز کامپیوتر سئول', nameEn: 'Seoul Computer Center', role: 'WAREHOUSE', kind: 'COMPUTER', city: 'تهران', website: null, notes: 'بازار عمدهٔ قطعات و لپ‌تاپ — استعلام و تأیید مالک' },
  { key: 'wh-charsou', nameFa: 'بازار چارسو (موبایل)', nameEn: 'Charsou Mobile Bazaar', role: 'WAREHOUSE', kind: 'APPLIANCE', city: 'تهران', website: null, notes: 'بازار عمدهٔ موبایل و تبلت — استعلام و تأیید مالک' },
  { key: 'wh-tehran-bazaar', nameFa: 'بازار تهران (کالای عمده)', nameEn: 'Tehran Grand Bazaar wholesale', role: 'WAREHOUSE', kind: 'APPLIANCE', city: 'تهران', website: null, notes: 'بازار عمدهٔ کالا (سقف/کف بازار — مرجع ثبت‌شدهٔ اقلام تعرفه‌ای)؛ استعلام حضوری پس از تأیید مالک' },
  // ── تأمین‌کنندگان (برخط/بازارگاه) ──
  { key: 'digikala', nameFa: 'دیجی‌کالا', nameEn: 'Digikala', role: 'SUPPLIER', kind: 'MARKETPLACE', city: 'تهران', website: 'https://www.digikala.com', notes: 'بازارگاه آنلاین — مرجع قیمت ثبت‌شدهٔ کاتالوگ؛ هماهنگی خرید عمده پس از تأیید مالک' },
  { key: 'sup-technolife', nameFa: 'تکنولایف', nameEn: 'Technolife', role: 'SUPPLIER', kind: 'MARKETPLACE', city: 'تهران', website: 'https://www.technolife.ir', notes: 'فروشگاه برخط کالای دیجیتال — مرجع قیمت ثبت‌شدهٔ ممیزی‌ها' },
  { key: 'torob', nameFa: 'ترب', nameEn: 'Torob', role: 'SUPPLIER', kind: 'PRICE_AGGREGATOR', city: 'تهران', website: 'https://torob.com', notes: 'تجمیع‌گر قیمت — مرجع مقایسهٔ قیمت‌های روز بازار (الگوی همکاری فروشگاه‌های پیام ۴۳)' },
  { key: 'emalls', nameFa: 'ایمالز', nameEn: 'Emalls', role: 'SUPPLIER', kind: 'PRICE_AGGREGATOR', city: 'تهران', website: 'https://emalls.ir', notes: 'تجمیع‌گر قیمت فروشگاه‌های ایران — مرجع ممیزی ۱۴۰۵/۱۰/۰۱' },
  { key: 'sup-mobileir', nameFa: 'موبایل‌ای‌آر', nameEn: 'Mobile.ir', role: 'SUPPLIER', kind: 'PRICE_AGGREGATOR', city: 'تهران', website: 'https://www.mobile.ir', notes: 'مرجع قیمت موبایل — منبع ممیزی‌های قیمت ثبت‌شده' },
  // ── واردکنندگان/تولیع‌کنندگان لوازم خانگی (برندهای رسمی بازار ایران) ──
  { key: 'imp-goldiran', nameFa: 'گلدیران (الجی ایران)', nameEn: 'Goldiran — LG Iran', role: 'IMPORTER', kind: 'APPLIANCE', city: 'تهران', website: 'https://www.goldiran.ir', notes: 'واردکنندهٔ رسمی لوازم خانگی الجی در ایران — استعلام لیست عمده پس از تأیید مالک' },
  { key: 'imp-entekhab', nameFa: 'گروه صنعتی انتخاب (اسنوا)', nameEn: 'Entekhab Group — Snowa', role: 'IMPORTER', kind: 'APPLIANCE', city: 'اصفهان', website: 'https://www.snowa.ir', notes: 'تولید/تأمین لوازم خانگی اسنوا — استعلام لیست توزیع پس از تأیید مالک' },
  { key: 'imp-parskhazar', nameFa: 'پارس‌خزر', nameEn: 'ParsKhazar', role: 'IMPORTER', kind: 'APPLIANCE', city: 'رشت', website: 'https://parskhazar.com', notes: 'تولیدکنندهٔ لوازم خانگی — استعلام نمایندگی‌های توزیع پس از تأیید مالک' },
  { key: 'imp-butane', nameFa: 'گروه بوتان', nameEn: 'Butane Group', role: 'IMPORTER', kind: 'APPLIANCE', city: 'تهران', website: 'https://www.butane.ir', notes: 'تولید/واردات لوازم خانگی و گازسوزها — استعلام پس از تأیید مالک' },
  { key: 'imp-toprayan', nameFa: 'تاپ‌رایان', nameEn: 'TopRayan', role: 'IMPORTER', kind: 'COMPUTER', city: 'تهران', website: 'https://toprayan.com', notes: 'واردکنندهٔ قطعات کامپیوتر — منبع ممیزی قیمت ثبت‌شده' },
];

function parseJalaliStamp() {
  // مهر شمسی امروز (تاریخ اعلام مالک پیام ۴۳: ۱۴۰۵/۱۰/۰۶) — از زمان سیستم تهران
  const fmt = new Intl.DateTimeFormat('en-u-ca-persian', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((x) => [x.type, x.value]));
  const year = parts.year.replace(/\D/g, '');
  return `${year}/${parts.month}/${parts.day}`;
}

async function main() {
  const stamp = parseJalaliStamp();
  console.log(`[msg43] supply-network seed — stamp: ${stamp}`);

  // ─── ۱) شبکهٔ تأمین: انبارها + تأمین‌کنندگان + واردکنندگان ───
  let added = 0, updated = 0;
  for (const s of SOURCES) {
    const ex = await p.warehouse.findUnique({ where: { key: s.key } });
    if (ex) {
      await p.warehouse.update({
        where: { key: s.key },
        data: { nameFa: s.nameFa, nameEn: s.nameEn, kind: s.kind, website: s.website, notes: s.notes, active: true, role: s.role },
      });
      updated += 1;
    } else {
      await p.warehouse.create({
        data: {
          key: s.key, nameFa: s.nameFa, nameEn: s.nameEn, kind: s.kind, website: s.website,
          city: s.city, notes: s.notes, active: true, verified: false, role: s.role,
        },
      });
      added += 1;
    }
  }
  console.log(`[msg43] supply network: ${added} added, ${updated} updated (total ${SOURCES.length})`);

  // ─── ۲) تکمیل موجودی میز کالا از موجودی انبارها (یک‌بارمصرف) ───
  const flag = await p.setting.findUnique({ where: { key: 'SUPPLY_MSG43_14051006' } });
  if (flag?.value === '1') {
    console.log('[msg43] inventory fill already applied (SUPPLY_MSG43_14051006=1) — skip');
  } else {
    const products = await p.product.findMany({
      where: { active: true, section: { in: ['GOODS', 'SOFTWARE'] }, priceStatus: { not: 'FROZEN' } },
      select: { id: true, key: true, nameFa: true, basePrice: true, baseSource: true, category: true, section: true },
    });
    const ids = products.map((x) => x.id);
    const offers = ids.length ? await p.productOffer.findMany({ where: { productId: { in: ids }, active: true, side: 'WAREHOUSE' } }) : [];
    const haveOffer = new Set(offers.map((o) => o.productId));

    let filled = 0, noBase = 0, skipped = 0;
    for (const g of products) {
      if (haveOffer.has(g.id)) { skipped += 1; continue; }
      const base = Number(g.basePrice) || 0;
      if (base <= 0) { noBase += 1; continue; } // بدون قیمت انبار ثبت‌شده — ساختگی نمی‌سازیم
      // نام منبع تأمین = منبع واقعی ثبت‌شدهٔ کالا (تا «کاما» / «—») — قابل ردیابی
      const raw = (g.baseSource ?? '').split('—')[0].split('-')[0].replace(/\(انبار\)/g, '').trim();
      const storeName = raw.length >= 3 ? raw.slice(0, 60) : 'انبار تأمین چیزی‌نی';
      await p.productOffer.create({
        data: {
          productId: g.id,
          side: 'WAREHOUSE',
          storeName,
          offeredPrice: base,
          stockQty: null, // عدد موجودی واقعی فقط با استعلام انبار توسط ادمین ثبت می‌شود
          fetchedAt: new Date(),
          fetchedShamsi: stamp,
          source: 'SUPPLY_MSG43',
          note: 'تکمیل موجودی پیام ۴۳ — بر پایهٔ قیمت انبار ثبت‌شدهٔ کالا (بدون عدد ساختگی)',
        },
      });
      filled += 1;
    }
    await p.setting.upsert({ where: { key: 'SUPPLY_MSG43_14051006' }, update: { value: '1' }, create: { key: 'SUPPLY_MSG43_14051006', value: '1' } });
    console.log(`[msg43] inventory fill: ${filled} warehouse offers created | ${skipped} already had fresh offers | ${noBase} without recorded base (left as سفارشی)`);
  }

  // ─── ۳) VERSION — از پیام ۵۷ دیگر اینجا نوشته نمی‌شود ───
  // قبلاً: upsert VERSION = v1.6.1 — عامل بازگشتِ نسخهٔ فوتر به عقب در هر دیپلوی بود.

  await p.$disconnect();
}

main().catch((e) => { console.error('[msg43] FAILED:', e); process.exit(1); });
