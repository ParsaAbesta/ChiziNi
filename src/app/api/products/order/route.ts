import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { computeOfferPolicy } from '@/lib/policy';
import { freshCutoffJalaliKey, courierFeeFor, goodsSellBase } from '@/lib/inventory';
import { isFirstInvoiceAnyDesk } from '@/lib/referral';
import { loyaltyFor, pickDiscountAmount, LOYALTY_LABELS } from '@/lib/loyalty';
import { plusRecordFor, plusPctFromRecord } from '@/lib/plus';
import { queueReport, logActivity } from '@/lib/reports';
import { notifyAdmins, notifyHamkar } from '@/lib/notify'; // پیام ۵۱: اعلان پنل‌ها
import { formatJalaliTime } from '@/lib/jalali';
import { HEAVY_GOODS_CATEGORIES, MIZKALA_PUBLIC_ENABLE } from '@/lib/constants';
import { logGeo } from '@/lib/geo';
import { createPayToken } from '@/lib/paytoken'; // پیام ۵۹: صفحهٔ پرداخت واقعی میز کالا

export const dynamic = 'force-dynamic';

// ─── پلن ۱۹ (۱۴۰۵/۰۹/۲۷): ثبت سفارش کالا از میز کالا (Products.tsx)
// پایهٔ فروش = مرجع بازار − ۱٬۰۰۰ تومان (فقط افزایش) | افزودنی = سهم کارشناس + افزایش قیمت پلتفرم + گارانتی
//          | پیک | حداقل فاکتور ۵٬۰۰۰٬۰۰۰ تومان | خرید از ارزان‌ترین انبار (محرمانه)
//          | تخفیف خرید اول با کد معرف = ۲۰۰٬۰۰۰ تومان ثابت (به‌جای درصد)
const schema = z.object({
  productKey: z.string().trim().min(2).max(80).optional(), // پیام ۵۸: با items[] اختیاری می‌شود
  qty: z.number().int().min(1).max(99),
  // پیام ۵۸: سفارش چندکالایی از جستجوی تیک‌خور میز کالا — یک فرم، یک کد سفارش، چند کالا
  items: z.array(z.object({
    productKey: z.string().trim().min(2).max(80),
    qty: z.number().int().min(1).max(99),
  })).min(1).max(20).optional(),
  fullName: z.string().trim().min(3).max(120),
  mobile: z.string().trim().regex(/^09\d{9}$/, 'تلفن همراه باید با ۰۹ شروع شده و ۱۱ رقم باشد'),
  address: z.string().trim().min(10).max(600),
  plaque: z.string().trim().min(1).max(20),
  floor: z.string().trim().min(1).max(20),
  unit: z.string().trim().min(1).max(20),
  postalCode: z.string().trim().regex(/^\d{10}$/).optional().nullable(),
  serviceItems: z.array(z.object({
    title: z.string().trim().min(2).max(120),
    price: z.number().int().min(0).max(5_000_000_000),
    qty: z.number().int().min(1).max(9),
  })).max(8).optional(),
  notes: z.string().trim().max(2000).optional().nullable(),
  referrerCode: z.string().trim().min(4).max(40).optional().nullable(), // کد ملی معرف یا کد معرف همکار/معرف (v1.1)
  care: z.boolean().optional(), // چیزینی کر کالا — تعویض ۷ روزه، اختیاری ۱٪ (پلن ۲٫۱)
});

const toThousands = (v: number) => Math.round(v / 1000) * 1000;

/** POST /api/products/order → OrderResult (شکل دقیق موردانتظار Products.tsx) */
export async function POST(req: Request) {
  // پیام ۳۱ (۱۴۰۵/۱۰/۰۱): تا اطلاع ثانوی میز کالا غیرفعال است — هیچ سفارش کالایی پذیرفته نمی‌شود
  // پیام ۴۲ (۱۴۰۵/۱۰/۰۵): تا مهاجرت انباری (+۲۵٪ و پاک‌سازی فروشگاه‌محور) کامل نشده، سفارش کالا بسته است
  const sGate = await getSettings();
  if (!MIZKALA_PUBLIC_ENABLE || sGate.MIZKALA_MSG42_14051005 !== '1') {
    return NextResponse.json(
      {
        error: 'DESK_DISABLED',
        message: MIZKALA_PUBLIC_ENABLE
          ? 'میز کالا در حال به‌روزرسانی قیمت‌ها و موجودی انباری است — ثبت سفارش به‌زودی باز می‌شود'
          : 'میز کالا موقتاً غیرفعال است — ثبت سفارش کالا تا اطلاع ثانوی انجام نمی‌شود',
      },
      { status: 403 }
    );
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? 'دادهٔ سفارش نامعتبر است';
    return NextResponse.json({ error: 'INVALID_INPUT', message: msg }, { status: 400 });
  }
  const d = parsed.data;
  // پیام ۵۸: items[] (چندکالایی) یا تک‌کالای قدیمی — هر دو مسیر یکسان پردازش می‌شوند
  const rawItems = d.items?.length ? d.items : d.productKey ? [{ productKey: d.productKey, qty: d.qty }] : null;
  if (!rawItems) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'کالا یا فهرست کالاها مشخص نشده است' }, { status: 400 });
  }
  // حذف تکراری‌ها (همان کالا با چند ردیف → جمع تعداد)
  const merged = new Map<string, number>();
  for (const it of rawItems) merged.set(it.productKey, (merged.get(it.productKey) ?? 0) + it.qty);
  const wantedItems = [...merged.entries()].map(([productKey, qty]) => ({ productKey, qty }));

  const s = sGate; // همان تنظیمات خوانده‌شده در گیت بالا — یک خوانش، بدون دوباره‌کاری
  const minInvoice = parseInt(s.MIN_INVOICE_AMOUNT || '5000000', 10) || 5000000;
  const shebaThreshold = parseInt(s.SHEBA_THRESHOLD || minInvoice.toString(), 10) || minInvoice;
  const courierSmall = parseInt(s.COURIER_FEE_SMALL || '250000', 10) || 250000;
  const courierHeavy = parseInt(s.COURIER_FEE_HEAVY || '750000', 10) || 750000;
  const cutoff = freshCutoffJalaliKey(s.PRICE_FRESH_FROM);
  // پلن ۲٫۱: فروش کالا = میانهٔ فروشگاه‌های معتبر + حاشیهٔ شفاف ۵–۸٪ — پیام ۴۲ب: از تنظیمات، بدون خوانش اضافه
  const marginOrder = Math.min(
    Math.max(parseFloat(s.GOODS_MARGIN_PCT || '6') || 6, parseFloat(s.GOODS_MARGIN_PCT_MIN || '5') || 5),
    parseFloat(s.GOODS_MARGIN_PCT_MAX || '8') || 8,
  );

  // پایهٔ فروش — همان موتور میز کالا (پلن ۱۹: مرجع بازار − ۱٬۰۰۰ تومان، فقط افزایش؛
  // در نبود مرجع معتبر، قیمت ثبت‌شده) — هم‌روال با فهرست عمومی /api/products
  // پیام ۵۸: برای سفارش چندکالایی، پایهٔ فروش و کلاس پیکِ «هر» کالا جداگانه محاسبه می‌شود
  const computedItems: Array<{
    product: NonNullable<Awaited<ReturnType<typeof db.product.findUnique>>>;
    sellBase: number;
    qty: number;
    courierFee: number;
    lineTotal: number;
    buyUnit: number;
  }> = [];
  for (const it of wantedItems) {
    const product = await db.product.findUnique({ where: { key: it.productKey } });
    if (!product || !product.active || product.priceStatus === 'FROZEN') {
      return NextResponse.json({ error: 'NOT_AVAILABLE', message: `کالای «${it.productKey}» در حال حاضر قابل سفارش نیست` }, { status: 400 });
    }
    const offers = await db.productOffer.findMany({ where: { productId: product.id, active: true } });
    const policy = await computeOfferPolicy(
      offers.map((o) => ({
        side: (o.side as 'STORE' | 'WAREHOUSE') ?? 'STORE',
        offeredPrice: o.offeredPrice,
        negotiatedPrice: o.negotiatedPrice,
        stockQty: o.stockQty,
        storeName: o.storeName,
        fetchedAt: o.fetchedAt,
        active: o.active,
        shamsi: o.fetchedShamsi,
      })),
      { marginPct: marginOrder }
    );
    const gsb = await goodsSellBase({ price: product.price, refPrice: product.refPrice, priceDate: product.priceDate, basePrice: product.basePrice }, policy, cutoff, marginOrder); // پیام ۵۲: هم‌روال با فهرست عمومی
    computedItems.push({
      product,
      sellBase: gsb.base,
      qty: it.qty,
      courierFee: courierFeeFor(product.category, product.section, courierSmall, courierHeavy),
      lineTotal: gsb.base * it.qty,
      buyUnit: policy.buyTarget ?? 0,
    });
  }
  const firstItem = computedItems[0];
  const product = firstItem.product; // سازگاری: کالای نخست روی سرِ سفارش (گزارش‌ها/پنل‌ها)

  // محاسبات صفحهٔ پرداخت — پلن ۲٫۱: قیمت فروش = میانهٔ مرجع + حاشیهٔ شفاف (همان sellBase)؛
  // هیچ افزودنی کارشناس/پلتفرم جداگانه روی کالا ندارد؛ پوشش پایه (گارانتی سازنده و حقوق قانونی) رایگان است؛
  // چیزینی کر کالا اختیاری با ۱٪ است (CARE_GOODS_PCT).
  // پیام ۵۸: جمعِ ردیف‌ها + پیکِ «سنگین‌ترین» کالا + یک تخفیف/حداقل‌فاکتور برای کل سفارش
  const goodsTotal = computedItems.reduce((sum, it) => sum + it.lineTotal, 0);
  const careGoodsPct = Math.min(Math.max(parseFloat(s.CARE_GOODS_PCT || '1') || 1, 0), 100);
  const careFee = d.care === true ? toThousands((goodsTotal * careGoodsPct) / 100) : 0;
  const markupAmount = careFee;
  const courierFee = computedItems.reduce((mx, it) => Math.max(mx, it.courierFee), 0);
  const servicesTotal = (d.serviceItems ?? []).reduce((sum, i) => sum + i.price * i.qty, 0);

  // ─── پلن ۲٫۱: کد معرف در هر سفارش ثبت می‌شود (حق معرف = ۴۰٪ سود چیزینی)؛
  // «تخفیف ۲۰۰٬۰۰۰ تومانی» فقط خرید اول؛ سایر تخفیف‌ها از نردبان وفاداری (برنزی→همکار).
  // تخفیف فقط روی (کالا + افزودنی) اعمال می‌شود؛ پیک و خدمات کنار خرید مشمول تخفیف نیستند.
  // تخفیف‌ها جمع نمی‌شوند — بزرگ‌ترینِ (معرف | وفاداری | چیزینی+) فاکتور می‌بیند.
  const loyalty = await loyaltyFor({ mobile: d.mobile });
  let referralAmt = 0;
  let referrerCode: string | null = null;
  let partnerCode: string | null = null;
  let firstInvoice = false;
  if (d.referrerCode) {
    if (/^\d{10}$/.test(d.referrerCode)) {
      const ref = await db.customer.findUnique({ where: { nationalId: d.referrerCode }, select: { nationalId: true, fullName: true } });
      if (!ref) {
        return NextResponse.json({ error: 'REFERRAL_INVALID', message: 'کد ملی معرف در سامانه ثبت نشده است' }, { status: 400 });
      }
      referrerCode = d.referrerCode;
      firstInvoice = await isFirstInvoiceAnyDesk({ mobile: d.mobile });
      if (firstInvoice) referralAmt = Math.max(0, parseInt(s.FIRST_INVOICE_DISCOUNT_AMT || '200000', 10) || 200000);
    } else {
      // v1.1 — کد معرف همکار/معرف/مدیر (OwnerCode)
      const p = await db.partner.findUnique({ where: { code: d.referrerCode.toUpperCase() }, select: { code: true, active: true } });
      if (!p || !p.active) {
        return NextResponse.json({ error: 'REFERRAL_INVALID', message: 'کد معرف معتبر نیست یا غیرفعال است' }, { status: 400 });
      }
      partnerCode = p.code;
      firstInvoice = await isFirstInvoiceAnyDesk({ mobile: d.mobile });
      if (firstInvoice) referralAmt = Math.max(0, parseInt(s.FIRST_INVOICE_DISCOUNT_AMT || '200000', 10) || 200000);
    }
  }
  const discountBase = goodsTotal + markupAmount;
  const plusRec = await plusRecordFor([d.mobile]);
  const pick = pickDiscountAmount({ referralAmt, loyaltyPct: loyalty.pct, plusPct: plusRec ? plusPctFromRecord(s) : 0, base: discountBase, loyaltyTier: loyalty.tier });
  const loyaltyAmount = pick.amount;
  const loyaltyPct = pick.pct;

  const beforeMin = goodsTotal + markupAmount + courierFee + servicesTotal - loyaltyAmount;
  const minInvoiceAdj = Math.max(0, minInvoice - beforeMin);
  const total = beforeMin + minInvoiceAdj;

  // خرید از ارزان‌ترین انبار (توافقی) — محرمانه؛ فقط در دیتابیس/گزارش بک‌اند — پیام ۵۸: جمع همهٔ ردیف‌ها
  const purchaseAmount = computedItems.reduce((sum, it) => sum + it.buyUnit * it.qty, 0);

  // گارد معرف در بلوک وفاداری بالا انجام شد؛ متغیرها همان‌جا پر می‌شوند
  // کد یکتا CNP-XXXXXX (کدهای قدیمی ASP- پذیرفته می‌مانند)
  let code = `CNP-${Math.floor(100000 + Math.random() * 900000)}`;
  for (let i = 0; i < 5; i++) {
    const ex = await db.productOrder.findUnique({ where: { code }, select: { id: true } });
    if (!ex) break;
    code = `CNP-${Math.floor(100000 + Math.random() * 900000)}`;
  }

  const paySheba = total >= shebaThreshold;
  const po = await db.productOrder.create({
    data: {
      code,
      productId: product.id,
      qty: computedItems.reduce((sum, it) => sum + it.qty, 0),
      unitPrice: firstItem.sellBase,
      total,
      listTotal: goodsTotal,
      markupPct: marginOrder, // حاشیهٔ شفاف کالا (٪) — پلن ۲٫۱
      expertSharePct: 0, // افزودنی کارشناس حذف شد (پلن ۲٫۱) — حاشیهٔ شفاف جایگزین است
      platformMarginPct: marginOrder,
      markupAmount,
      purchaseAmount,
      courierFee,
      minInvoiceAdj,
      fullName: d.fullName,
      mobile: d.mobile,
      address: d.address,
      plaque: d.plaque,
      floor: d.floor,
      unit: d.unit,
      postalCode: d.postalCode ?? null,
      leadTimeDays: product.section === 'SOFTWARE' || product.section === 'OWN' ? '1-3' : '3-7',
      paySheba,
      referrerCode,
      partnerCode, // v1.1: کد معرف همکار/معرف/مدیر
      firstInvoice,
      fundsState: 'HELD', // v1.1: پول مشتری تا تائید نهایی در کیف پول چیزی‌نی
      loyaltyTier: loyalty.tier,
      loyaltyPct,
      loyaltyAmount,
      notes: d.notes ?? null,
      status: 'PENDING',
      services: { create: (d.serviceItems ?? []).map((i) => ({ title: i.title, price: i.price, qty: i.qty })) },
      // پیام ۵۸: ردیف‌های سفارش چندکالایی — اسنپ‌شات نام/قیمت هر کالا در لحظهٔ ثبت
      items: { create: computedItems.map((it) => ({ productId: it.product.id, nameFa: it.product.nameFa, qty: it.qty, unitPrice: it.sellBase })) },
    },
    include: { services: true, items: true },
  });

  // v1.0.1: ضدکلاهبرداری — ثبت موقعیت سطح شبکهٔ سفارش کالا (بدون ذخیرهٔ IP خام)
  await logGeo('ORDER', req, code);

  await queueReport(
    'PRODUCT',
    `سفارش کالای جدید ${code} ثبت شد`,
    [
      `کد سفارش: ${code} | ${computedItems.length > 1 ? `سفارش چندکالایی (${computedItems.length} کالا): ` : 'کالا: '}${computedItems.map((it) => `${it.product.nameFa} × ${it.qty.toLocaleString('fa-IR')}`).join(' + ')}`,
      `مشتری: ${d.fullName} (${d.mobile})`,
      `آدرس دقیق: ${d.address} — پلاک ${d.plaque}، طبقه ${d.floor}، واحد ${d.unit}${d.postalCode ? `، کدپستی ${d.postalCode}` : ''}`,
      `مبلغ نهایی: ${total.toLocaleString('fa-IR')} تومان${minInvoiceAdj > 0 ? ` (تعدیل حداقل فاکتور +${minInvoiceAdj.toLocaleString('fa-IR')})` : ''}${loyaltyAmount > 0 ? ` — تخفیف ${pick.src === 'REFERRAL' ? '۲۰۰٬۰۰۰ تومانی خرید اول (کد معرف)' : `وفاداری — سطح ${LOYALTY_LABELS[loyalty.tier].fa}`} −${loyaltyAmount.toLocaleString('fa-IR')}` : ''}`,
      `دریافت: ${paySheba ? 'شبای حساب دریافت (بانک مهر ایران)' : 'درگاه/کارت'}`,
      referrerCode ? `معرف: ${partnerCode ?? referrerCode} — ${firstInvoice ? 'خرید اول (تخفیف ۲۰۰٬۰۰۰ تومانی، به‌شرط بزرگ‌تر بودن از وفاداری)' : 'قبلاً فاکتور داشته (بدون تخفیف خرید اول) — حق معرف ۵۰٪ سود خالص در تسویه ثبت می‌شود'}` : 'بدون معرف',
      po.services.length ? `خدمات کنار خرید: ${po.services.map((x) => x.title).join('، ')}` : '',
      d.notes ? `یادداشت مشتری: ${d.notes}` : '',
      `زمان: ${formatJalaliTime(new Date())}`,
    ].filter(Boolean).join('\n')
  );
  await logActivity('CUSTOMER', `سفارش کالا ${code}`, `${computedItems.map((it) => `${it.product.nameFa} × ${it.qty}`).join(' + ')} | مبلغ: ${total}`);
  await notifyAdmins('ORDER', `سفارش کالا جدید — ${code}`, `${computedItems.map((it) => `${it.product.nameFa} × ${it.qty.toLocaleString('fa-IR')}`).join(' + ')} — مبلغ ${total.toLocaleString('fa-IR')} تومان`, '/admin');
  await notifyHamkar('ORDER', `سفارش کالای جدید ثبت شد`, `کد ${code} — وضعیت در تب «سفارش‌های کالا» پنل شما`, '/hamkar');

  // ─── پیام ۵۹: لینک صفحهٔ پرداخت واقعی — مشتری میز کالا هم به /pay/<token> منتقل می‌شود ───
  let payUrl: string | null = null;
  try {
    const hh = req.headers;
    const origin = `${hh.get('x-forwarded-proto') || 'https'}://${hh.get('x-forwarded-host') || hh.get('host') || new URL(req.url).host}`;
    const tk = await createPayToken({ code: po.code, mobile: po.mobile, gateway: 'zibal', ttlMinutes: 240, createdBy: 'CUSTOMER', base: origin });
    if (tk.ok && tk.row) payUrl = tk.row.payUrl;
  } catch { /* لینک پرداخت اختیاری است — سفارش ثبت شده باقی می‌ماند */ }

  // پاسخ — شکل دقیق OrderResult در Products.tsx (بدون هیچ سهم محرمانه)
  return NextResponse.json({
    ok: true,
    code,
    total,
    goodsTotal,
    marginPct: marginOrder, // حاشیهٔ شفاف کالا (٪) — پلن ۲٫۱
    careFee, // چیزینی کر کالا (اختیاری)
    markupAmount,
    courierFee,
    servicesTotal,
    minInvoice,
    minInvoiceAdj,
    loyaltyTier: loyalty.tier,
    loyaltyTierFa: LOYALTY_LABELS[loyalty.tier].fa,
    loyaltyPct,
    loyaltyAmount,
    discountSrc: pick.src,
    leadTimeDays: po.leadTimeDays,
    paySheba,
    sheba: paySheba ? (s.SHEBA_RECEIVING || null) : null,
    pol: paySheba ? (s.POL_RECEIVING || null) : null,
    accountName: s.ACCOUNT_NAME || 'چیزی‌نی',
    nameFa: computedItems.length > 1 ? `${computedItems.length} کالا` : product.nameFa,
    // پیام ۵۸: ردیف‌های سفارش چندکالایی برای نمایش در رسید
    items: computedItems.map((it) => ({ nameFa: it.product.nameFa, qty: it.qty, unitPrice: it.sellBase })),
    // پیام ۵۹: صفحهٔ پرداخت واقعی — دکمهٔ پرداخت در رسید سفارش کالا
    payUrl,
  });
}
