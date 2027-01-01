// ─── پیام ۵۸ (۱۴۰۵/۱۰/۱۲) — زیرگروه‌های نامدار همهٔ دسته‌ها + ممیزی نهایی دسته‌بندی ──
// دستور مالک:
//   «دسته بندی ها را با دقت بیشتری بررسی و دقیقتر دسته بندی کن.»
//   «خدمات در تمام دسته ها به این صورت دسته بندی شوند:
//    خدمات کامپیوتری - خدمات پرینتر - خدمات مانیتور - خدمات شبکه و...»
//   «قیمت و استعلام قیمت بر روی دسته ها نباشد، بر روی خدمات باشد.» (در رابط کاربری از پیام ۵۵ برقرار است —
//    کارت دسته فقط آیکون + نام دارد؛ قیمت/استعلام فقط روی کارت خدمت)
//
// ممیزی دقیق ۹۹۰ خدمت زندهٔ میز خدمات (۱۷ دسته) انجام شد؛ خلاصهٔ اصلاح‌ها:
//   ۱) دستهٔ «خدمات کامپیوتری» (۳۸ خدمت بی‌زیرگروه) روی ۷ زیرگروه نامدار نشست:
//      قطعات و مادربرد | اسمبل و ارتقا | نرم‌افزار و ویندوز | لپ‌تاپ | مانیتور | پرینتر | شبکه
//   ۲) خدمات پرینتر از «تعمیرات لوازم > ماشین‌های اداری» جدا و به «خدمات کامپیوتری > خدمات پرینتر» رفت
//      (تعمیر پرینتر، پرینتر و کپی، اسکنر، فکس، پلاتر) + «شارژ کارتریج» که به‌غلط زیر «شبکه و سرور» بود.
//   ۳) تعمیر مودم و تجهیزات شبکه از «کالای دیجیتال» به «خدمات شبکه» رفت.
//   ۴) کل زیرگروه «شبکه و سرور» فناوری اطلاعات (نصب شبکه، کابل‌کشی و رک، کانفیگ سرور، مجازی‌سازی، VoIP)
//      به دستور صریح مالک («خدمات شبکه» زیر خدمات کامپیوتری) منتقل شد؛ «امنیت و پنتست» در فناوری اطلاعات ماند
//      و «راه‌اندازی POS و دیتاکالکتور» به «تعمیرات لوازم > تجهیزات فروشگاهی» (کنار سرویس دیتاکالکتور) رفت.
//   ۵) نام زیرگروه «موتورسیکلت» به «موتورسیکلت و دوچرخه» دقیق شد (سرویس دوچرخه هم همان‌جاست).
// نرخ‌ها، نام‌ها و فعال‌بودن هیچ خدمتی تغییر نمی‌کند — فقط category/subcategory.

export const PC_CATEGORY_14051011 = 'خدمات کامپیوتری';

export interface ServiceSubcatItem {
  key: string;
  category: string;
  subcategory: string;
}

/** نقشهٔ صریح key → (category, subcategory) — فقط ردیف‌های تغییرکردهٔ پیام ۵۸ */
export const SVC_SUBCATS_14051011: ServiceSubcatItem[] = [
  // ── خدمات قطعات و مادربرد (تعمیرِ سطح قطعه/برد) ──
  { key: 't1405-pc-03', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-04', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-05', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-06', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-07', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-08', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-09', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-10', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-11', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-12', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-13', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-14', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-16', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-34', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-35', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },
  { key: 't1405-pc-36', category: PC_CATEGORY_14051011, subcategory: 'خدمات قطعات و مادربرد' },

  // ── خدمات اسمبل و ارتقا (سرهم‌سازی، سرویس، خنک‌کننده، ارتقا) ──
  { key: 't1405-pc-01', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-02', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-18', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-19', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-20', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-21', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-22', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-23', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-24', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-25', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },
  { key: 't1405-pc-26', category: PC_CATEGORY_14051011, subcategory: 'خدمات اسمبل و ارتقا' },

  // ── خدمات نرم‌افزار و ویندوز ──
  { key: 't1405-pc-15', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-27', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-28', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-29', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-30', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-31', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },
  { key: 't1405-pc-32', category: PC_CATEGORY_14051011, subcategory: 'خدمات نرم‌افزار و ویندوز' },

  // ── دستگاه‌محورها — همان الگوی مالک: خدمات لپ‌تاپ / مانیتور / پرینتر / شبکه ──
  { key: 't1405-s062', category: PC_CATEGORY_14051011, subcategory: 'خدمات لپ‌تاپ' },
  { key: 't1405-s068', category: PC_CATEGORY_14051011, subcategory: 'خدمات مانیتور' },
  { key: 't1405-pc-17', category: PC_CATEGORY_14051011, subcategory: 'خدمات مانیتور' },
  { key: 't1405-pc-33', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // نصب نرم‌افزاری تجهیزات جانبی — پرینتر، اسکنر و…
  { key: 't1405-s391', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // تعمیر پرینتر ← از ماشین‌های اداری
  { key: 't1405-s074', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // تعمیر پرینتر و دستگاه کپی ← از ماشین‌های اداری
  { key: 't1405-s390', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // تعمیر و نصب اسکنر ← از ماشین‌های اداری
  { key: 't1405-s381', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // سرویس و تعمیر دستگاه فکس ← از ماشین‌های اداری
  { key: 't1405-s386', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // سرویس و تعمیر دستگاه پلاتر ← از ماشین‌های اداری
  { key: 't1405-s475', category: PC_CATEGORY_14051011, subcategory: 'خدمات پرینتر' }, // شارژ کارتریج ← به‌غلط زیر شبکه و سرور بود
  { key: 't1405-s476', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // نصب و راه اندازی شبکه ← از فناوری اطلاعات
  { key: 't1405-s120', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // کابل‌کشی شبکه و نصب رک ← از فناوری اطلاعات
  { key: 't1405-s118', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // نصب و کانفیگ سرور ← از فناوری اطلاعات
  { key: 't1405-s474', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // مجازی سازی سرور ← از فناوری اطلاعات
  { key: 't1405-s121', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // VoIP و سانترال ابری ← از فناوری اطلاعات
  { key: 't1405-s422', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // تعمیر مودم ← از کالای دیجیتال
  { key: 't1405-s069', category: PC_CATEGORY_14051011, subcategory: 'خدمات شبکه' }, // تعمیر مودم و تجهیزات شبکه ← از کالای دیجیتال

  // ── پراکنده‌های جابه‌جا شده (دقتِ پیام ۵۸) ──
  { key: 't1405-s122', category: 'تعمیرات لوازم', subcategory: 'تجهیزات فروشگاهی' }, // راه‌اندازی POS و دیتاکالکتور — کنار سرویس دیتاکالکتور
];

/** زیرگروه‌هایی که فقط «نام»شان دقیق شد (بدون جابه‌جایی دسته) */
export const SUBCAT_RENAMES_14051011: Array<{ category: string; from: string; to: string }> = [
  { category: 'خودرو', from: 'موتورسیکلت', to: 'موتورسیکلت و دوچرخه' },
];
