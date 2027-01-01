'use client';

import { useEffect, useMemo, useState } from 'react';
import { Package, Loader2, BadgeCheck, ShoppingCart, Wrench, CalendarDays, Landmark, Copy, ShieldCheck, Cpu, Search, Trash2, CreditCard } from 'lucide-react';
import { normalizeFa, preNormDoc, rankDocs, prepareQuery, SEARCH_MIN_SCORE } from '@/lib/searchEngine'; // پیام ۵۸: همان موتور جستجوی میز خدمات
import { fetchProductsDesk } from '@/lib/deskPrefetch'; // پیام ۵۹: واکشی مشترک/پیش‌خوان‌شده
import { useAs } from './store';
import { t } from './i18n';
import { money, moneyLabel, ProductIconView, faDigits } from './util';
import { ArtTile, ArtWatermark, subjectForProduct } from './artwork'; // پیام ۲۷ (v11): آیکون طراحی‌شده + واترمارک هر کالا
import GoodsImage from './GoodsImage'; // پیام ۳۰: تصاویر واقعی کالاها (/goods-img)
import { InquiryNoteButton, PriceDisclaimerBanner } from './PriceInquiry'; // پیام ۴۳: استعلام قیمت روز کنار هر کالا + بنر توضیحات قیمت
import SectionHelp from './SectionHelp'; // پیام ۵۰: دکمهٔ راهنمای هر بخش
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Separator } from '@/components/ui/separator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';

interface WarehousePriceLite {
  name: string;
  price: number; // قیمت انبار (ارائه‌شده)
  stockQty: number | null;
  shamsi: string | null;
}

interface ProductLite {
  key: string;
  nameFa: string;
  nameEn: string;
  descFa: string;
  descEn: string;
  price: number; // پایهٔ فروش = گران‌ترین فروشگاه (پلن v3)
  icon: string;
  warranty: string | null;
  section: 'GOODS' | 'SOFTWARE' | 'OWN';
  category: string;
  brand: string | null;
  model: string | null;
  baseSource: string | null;
  basePrice?: number; // پیام ۲۲: قیمت خرید انبار (ارزان‌ترین منبع) — برای نمایش حاشیهٔ خرید→فروش
  sourceUrl?: string | null;
  refPrice?: number | null;
  priceDate: string | null;
  priceRule: string;
  priceStatus: string;
  stock: number; // موجودی از بروزترین انبار
  stockSource?: string | null; // نام انبار بروزترین موجودی
  sellBaseStore?: string | null; // نام گران‌ترین فروشگاه
  warehousePrices?: WarehousePriceLite[]; // لیست بروزترین قیمت بروزترین انبارها
  buyWarehouse?: { name: string; price: number } | null; // ارزان‌ترین انبار
  offersCount?: number; // تعداد مجموعه‌های مقایسه‌شده
  expertSharePct: number; // سهم کارشناس (۰٫۱۶۵–۰٫۲+)
  platformMarginPct: number; // افزایش قیمت پلتفرم (۰٫۱–۰٫۱۶۵)
  markupPct: number; // جمع افزودنی پرداخت
  courierFee: number; // هزینهٔ ارسال و بسته‌بندی (پیک) — نرم‌افزار: ۰
  warehouse?: { nameFa: string; website: string | null; linkTemplate: string | null } | null;
}

interface OrderResult {
  code: string;
  total: number;
  goodsTotal: number; // پایهٔ فروش (گران‌ترین فروشگاه) × تعداد
  expertSharePct: number;
  platformMarginPct: number;
  markupPct: number;
  expertShareAmount: number;
  platformMarginAmount: number;
  markupAmount: number;
  courierFee: number;
  servicesTotal: number;
  minInvoice: number;
  minInvoiceAdj: number;
  loyaltyTier?: 'NONE' | 'CUSTOMER' | 'PARTNER';
  loyaltyTierFa?: string;
  loyaltyPct?: number;
  loyaltyAmount?: number;
  discountSrc?: 'REFERRAL' | 'LOYALTY' | 'PLUS' | 'NONE';
  marginPct?: number; // پلن ۲٫۱: حاشیهٔ شفاف کالا (٪)
  careFee?: number; // پلن ۲٫۱: چیزینی کر کالا (اختیاری)
  leadTimeDays: string;
  paySheba: boolean;
  sheba: string | null;
  pol: string | null;
  accountName: string;
  nameFa: string;
  items?: Array<{ nameFa: string; qty: number; unitPrice: number }>; // پیام ۵۸: ردیف‌های سفارش چندکالایی
  payUrl?: string | null; // پیام ۵۹: صفحهٔ پرداخت واقعی (/pay/<token>)
}

// ─── سفارش خدمات کنار خرید (پیام ۱۱) ─────────────────────────
const ADDON_SERVICES = [
  { key: 'install', fa: 'نصب و راه‌اندازی در محل', en: 'On-site installation', price: 850_000 },
  { key: 'setup', fa: 'راه‌اندازی و تنظیمات نرم‌افزاری', en: 'Software setup', price: 600_000 },
  { key: 'training', fa: 'آموزش استفاده از دستگاه', en: 'Usage training', price: 450_000 },
  { key: 'moving', fa: 'حمل تا طبقه و نصب نهایی', en: 'Carry to floor & final install', price: 700_000 },
];

// پیام ۵۸: پروندهٔ سفارش چندکالایی میز کالا — نتیجهٔ مستقیم جستجوی تیک‌خور؛
// «items» = ردیف‌های تیک‌خورده (۱ ردیف = همان سفارش تک‌کالای قدیمی)
function OrderDialog({ items, lang, minInvoice, onClose }: { items: ProductLite[]; lang: 'fa' | 'en'; minInvoice: number; onClose: () => void }) {
  const { toast } = useToast();
  const [rows, setRows] = useState<ProductLite[]>(items);
  const [qtys, setQtys] = useState<Record<string, number>>(() => Object.fromEntries(items.map((it) => [it.key, 1])));
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [plaque, setPlaque] = useState('');
  const [floor, setFloor] = useState('');
  const [unit, setUnit] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [addons, setAddons] = useState<Record<string, boolean>>({});
  // پیام ۴۱ — چیزینی کر کالا: تعویض ۷ روزه، اختیاری ٪۱ (پلن ۲٫۱)
  const [care, setCare] = useState(false);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<OrderResult | null>(null);
  const fa = lang === 'fa';

  const servicesTotal = ADDON_SERVICES.filter((a) => addons[a.key]).reduce((s, a) => s + a.price, 0);
  const p = rows[0]; // کالای مرجع برای ظاهر کارت/آیکون — سفارش چندکالایی: ردیف نخست
  const listTotal = rows.reduce((sum, it) => sum + it.price * (qtys[it.key] ?? 1), 0);
  // برآورد صفحهٔ پرداخت (پلن v3) — محاسبهٔ قطعی سمت سرور انجام می‌شود
  const estExpert = Math.round((listTotal * p.expertSharePct) / 1000) * 1000;
  const estPlatform = Math.round((listTotal * p.platformMarginPct) / 1000) * 1000;
  const estMarkup = estExpert + estPlatform;
  const estCourier = rows.reduce((mx, it) => Math.max(mx, it.courierFee), 0);
  const beforeMin = listTotal + estMarkup + estCourier + servicesTotal;
  const minAdj = Math.max(0, minInvoice - beforeMin);
  const total = beforeMin + minAdj;
  const expertFa = faDigits(String(Math.round(p.expertSharePct * 100)));
  const platformFa = faDigits(String(Math.round(p.platformMarginPct * 100)));

  async function submit() {
    if (fullName.trim().length < 3 || !/^09\d{9}$/.test(mobile.trim()) || address.trim().length < 10) {
      toast({ title: fa ? 'لطفاً نام، موبایل (۰۹…) و آدرس دقیق را کامل وارد کنید.' : 'Please fill name, mobile (09…) and exact address.', variant: 'destructive' });
      return;
    }
    if (!plaque.trim() || !floor.trim() || !unit.trim()) {
      toast({
        title: fa
          ? 'ثبت آدرس دقیق الزامی است: پلاک، طبقه و واحد را کامل وارد کنید. (کد پستی اختیاری ولی ترجیحی است)'
          : 'Exact address is required: plaque, floor and unit. (Postal code optional but preferred)',
        variant: 'destructive',
      });
      return;
    }
    if (postalCode.trim() && !/^\d{10}$/.test(postalCode.trim())) {
      toast({ title: fa ? 'کد پستی باید ۱۰ رقم باشد (یا خالی بگذارید).' : 'Postal code must be 10 digits (or leave empty).', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      const r = await fetch('/api/products/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productKey: rows[0].key,
          qty: qtys[rows[0].key] ?? 1,
          // پیام ۵۸: سفارش چندکالایی — سرور همهٔ ردیف‌ها را با یک کد ثبت می‌کند
          items: rows.map((it) => ({ productKey: it.key, qty: qtys[it.key] ?? 1 })),
          care,
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          address: address.trim(),
          plaque: plaque.trim(),
          floor: floor.trim(),
          unit: unit.trim(),
          postalCode: postalCode.trim() || null,
          serviceItems: ADDON_SERVICES.filter((a) => addons[a.key]).map((a) => ({ title: fa ? a.fa : a.en, price: a.price, qty: 1 })),
          notes: notes.trim() || null,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message ?? 'error');
      setDone(d);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : t('errGeneric', lang), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  }

  function copyText(v: string) {
    navigator.clipboard?.writeText(v).then(() => toast({ title: fa ? 'کپی شد' : 'Copied' })).catch(() => {});
  }

  const toFa = (s: string) => s.replace(/[0-9]/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]);

  return (
    <DialogContent className="relative max-w-lg max-h-[88vh] overflow-y-auto as-scroll">
      <ArtWatermark subject={subjectForProduct(p.category, p.key)} className="rounded-lg" />
      <DialogHeader className="relative">
        <DialogTitle className="flex items-center gap-2">
          {/* پیام ۴۸: عکس واقعی کالا در پروندهٔ سفارش هم — نه فقط کاشی هنری */}
          {p.section === 'GOODS' ? (
            <GoodsImage category={p.category} name={fa ? p.nameFa : p.nameEn} productKey={p.key} className="h-9 w-9" />
          ) : (
            <ArtTile subject={subjectForProduct(p.category, p.key)} className="h-9 w-9" />
          )}
          {t('productOrder', lang)} — {rows.length > 1 ? `${faDigits(rows.length)} کالای انتخابی` : fa ? p.nameFa : p.nameEn}
        </DialogTitle>
        <DialogDescription className="text-start leading-6 pt-1">{fa ? p.descFa : p.descEn}</DialogDescription>
      </DialogHeader>

      {/* پیام ۵۸: ردیف‌های سفارش چندکالایی — تعداد هر کالا + حذف ردیف */}
      {rows.length > 1 && (
        <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-2.5">
          {rows.map((it) => (
            <div key={it.key} className="flex items-center gap-2 border-b last:border-0 border-primary/10 py-1.5">
              <span className="min-w-0 flex-1 truncate text-xs font-bold">{fa ? it.nameFa : it.nameEn}</span>
              <Input
                type="number"
                min={1}
                max={99}
                value={qtys[it.key] ?? 1}
                onChange={(e) => setQtys((s) => ({ ...s, [it.key]: Math.min(99, Math.max(1, parseInt(e.target.value) || 1)) }))}
                className="h-7 w-16 ltr-num"
                aria-label={fa ? 'تعداد' : 'Qty'}
              />
              <span className="w-24 text-[11px] font-bold text-primary ltr-num" dir="ltr">{money(it.price * (qtys[it.key] ?? 1), lang)}</span>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                aria-label={fa ? 'حذف ردیف' : 'Remove row'}
                disabled={rows.length <= 1}
                onClick={() => { setRows((rs) => rs.filter((x) => x.key !== it.key)); }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}

      {done ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40">
            <BadgeCheck className="h-6 w-6" />
          </span>
          <p className="text-sm font-bold leading-6">{t('poDone', lang)}</p>
          <p className="text-xs text-muted-foreground">{t('poCode', lang)}:</p>
          <p className="rounded-lg bg-secondary px-4 py-2 text-lg font-extrabold tracking-wider" dir="ltr">{done.code}</p>
          <div className="w-full rounded-xl bg-secondary/60 p-3 text-xs leading-6 text-start">
            {/* پیام ۵۸: ردیف‌های سفارش چندکالایی در رسید */}
            {(done.items?.length ?? 0) > 1 && (
              <div className="mb-1.5 rounded-lg bg-background px-2.5 py-1.5">
                {done.items!.map((it) => (
                  <p key={it.nameFa} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">{it.nameFa} × {faDigits(it.qty)}</span>
                    <b className="ltr-num shrink-0" dir="ltr">{money(it.unitPrice * it.qty, lang)}</b>
                  </p>
                ))}
              </div>
            )}
            <p className="flex justify-between"><span>{fa ? 'قیمت کالا × تعداد' : 'Goods price × qty'}</span><b className="ltr-num" dir="ltr">{money(done.goodsTotal, lang)}</b></p>
            {/* پلن ۲٫۱: حاشیهٔ شفاف + چیزینی کر کالا — ردیف‌های کارشناس/پلتفرمِ پلن v3 فقط وقتی سرور ارسال‌شان کند */}
            {(done.marginPct ?? 0) > 0 && (
              <p className="flex justify-between"><span>{fa ? `حاشیهٔ شفاف کالا +${toFa(String(Math.round(done.marginPct!)))}٪` : `Transparent margin +${Math.round(done.marginPct!)}%`}</span><b className="ltr-num" dir="ltr">{money(Math.max(0, done.goodsTotal - Math.round(done.goodsTotal / (1 + (done.marginPct ?? 0) / 100))), lang)}</b></p>
            )}
            {(done.careFee ?? 0) > 0 && (
              <p className="flex justify-between"><span>{fa ? 'چیزینی کر کالا (تعویض ۷ روزه، اختیاری)' : 'Chizini Care (7-day swap, optional)'}</span><b className="ltr-num" dir="ltr">{money(done.careFee!, lang)}</b></p>
            )}
            {(done.expertShareAmount ?? 0) > 0 && (
              <p className="flex justify-between"><span>{fa ? `سهم کارشناس +${toFa(String(Math.round((done.expertSharePct ?? 0) * 100)))}٪` : `Expert share +${Math.round((done.expertSharePct ?? 0) * 100)}%`}</span><b className="ltr-num" dir="ltr">{money(done.expertShareAmount!, lang)}</b></p>
            )}
            {(done.platformMarginAmount ?? 0) > 0 && (
              <p className="flex justify-between"><span>{fa ? `افزایش قیمت پلتفرم +${toFa(String(Math.round((done.platformMarginPct ?? 0) * 100)))}٪` : `Platform margin +${Math.round((done.platformMarginPct ?? 0) * 100)}%`}</span><b className="ltr-num" dir="ltr">{money(done.platformMarginAmount!, lang)}</b></p>
            )}
            {done.courierFee > 0 && (
              <p className="flex justify-between"><span>{fa ? 'هزینهٔ ارسال و بسته‌بندی (پیک)' : 'Shipping & packaging (courier)'}</span><b className="ltr-num" dir="ltr">{money(done.courierFee, lang)}</b></p>
            )}
            {done.servicesTotal > 0 && (
              <p className="flex justify-between"><span>{fa ? 'خدمات کنار خرید' : 'Add-on services'}</span><b className="ltr-num" dir="ltr">{money(done.servicesTotal, lang)}</b></p>
            )}
            {/* وفاداری v1.0 — تخفیف خریدمحور (مشتری = نارنجی | همکار = بنفش) */}
            {(done.loyaltyAmount ?? 0) > 0 && (
              <p className="flex justify-between text-brand-purple"><span>{fa ? `تخفیف وفاداری ${toFa(String(done.loyaltyPct ?? 0))}٪ — سطح «${done.loyaltyTierFa ?? ''}»` : `Loyalty discount ${done.loyaltyPct ?? 0}% — ${done.loyaltyTierFa ?? ''} tier`}</span><b className="ltr-num" dir="ltr">− {money(done.loyaltyAmount ?? 0, lang)}</b></p>
            )}
            {done.minInvoiceAdj > 0 && (
              <p className="flex justify-between text-amber-700 dark:text-amber-400"><span>{fa ? `تعدیل به حداقل فاکتور (${money(done.minInvoice, lang)})` : `Min-invoice adjustment (${money(done.minInvoice, lang)})`}</span><b className="ltr-num" dir="ltr">+ {money(done.minInvoiceAdj, lang)}</b></p>
            )}
            <p className="flex justify-between border-t pt-1.5 mt-1.5"><span>{fa ? 'مبلغ قابل پرداخت' : 'Payable'}</span><b className="ltr-num text-primary" dir="ltr">{money(done.total, lang)}</b></p>
            <p className="mt-1 flex items-center gap-1.5 text-muted-foreground">
              <CalendarDays className="h-3.5 w-3.5" />
              {fa ? `بازهٔ رسیدگی: ${toFa(done.leadTimeDays)} روز` : `Lead time: ${done.leadTimeDays} days`}
            </p>
          </div>
          {/* پیام ۵۹: دکمهٔ صفحهٔ پرداخت واقعی — مشتری به /pay/<token> منتقل می‌شود */}
          {done.payUrl && (
            <Button className="w-full gap-2 font-extrabold" onClick={() => { window.location.href = done.payUrl!; }}>
              <CreditCard className="h-4 w-4" />
              {fa ? `پرداخت آنلاین ${money(done.total, lang)} ${moneyLabel(lang)} — صفحهٔ پرداخت امن` : `Pay ${done.total.toLocaleString()} T online — secure payment page`}
            </Button>
          )}
          {done.paySheba && done.sheba && (
            <div className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-6 text-start">
              <p className="flex items-center gap-1.5 font-bold text-amber-700 dark:text-amber-400">
                <Landmark className="h-4 w-4" />
                {fa ? `فاکتور ≥ ${money(done.minInvoice, lang)} ${moneyLabel(lang)} — دریافت از طریق شبا/پل انجام شود` : `Invoice ≥ ${done.minInvoice.toLocaleString()} — pay via Sheba/card transfer`}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-2" dir="ltr">
                <code className="text-[13px] font-bold tracking-wide">{done.sheba.replace(/^(IR.{2})(.{4})(.{4})(.{4})(.{4})(.{4})(.+)$/, '$1 $2 $3 $4 $5 $6 $7')}</code>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => copyText(done.sheba!)} aria-label="copy sheba"><Copy className="h-3.5 w-3.5" /></Button>
              </div>
              {done.pol && (
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-background px-2.5 py-2" dir="ltr">
                  <code className="text-[13px] font-bold tracking-wide">{done.pol.replace(/(\d{4})(?=\d)/g, '$1-')}</code>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => copyText(done.pol!)} aria-label="copy card"><Copy className="h-3.5 w-3.5" /></Button>
                </div>
              )}
              <p className="mt-1.5 text-[11px] text-muted-foreground">{fa ? 'شبای حساب دریافت — بانک مهر ایران، به نام چیزی‌نی — پس از واریز، کد سفارش را در پیگیری ثبت کنید؛ رسید به پنل ادمین ارسال و به پروندهٔ مشتری الصاق می‌شود.' : 'Receiving Sheba — Bank Mehr Iran — after transfer, enter the order code in tracking; receipt goes to the admin panel and customer file.'}</p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3 pt-1">
          {/* قیمت و بازهٔ رسیدگی */}
          <div className="rounded-xl bg-secondary/50 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">{t('productTotal', lang)}:</span>
              <span className="font-extrabold text-primary ltr-num" dir="ltr">{money(total, lang)} {moneyLabel(lang)}</span>
            </div>
            {p.section === 'GOODS' && (
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <CalendarDays className="h-3.5 w-3.5" />
                {fa
                  ? `رسیدگی به امور کالا بین ۳ تا ۷ روز${servicesTotal > 0 ? ' — هماهنگی خدمات ۱ تا ۳ روز با تأیید ساعت و زمان شما' : ''}`
                  : `Goods handling takes 3–7 days${servicesTotal > 0 ? ' — service coordination 1–3 days after your time confirmation' : ''}`}
              </div>
            )}
          </div>

          {/* ریزدیسکی صفحهٔ پرداخت — پلن v3: پایهٔ فروش گران‌ترین فروشگاه + کارشناس + پلتفرم + پیک */}
          <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3 text-xs leading-6">
            <p className="mb-1 font-bold">{fa ? 'ریزدیسکی پرداخت — پلن v3' : 'Checkout breakdown — Plan v3'}</p>
            <p className="flex justify-between"><span>{fa ? 'قیمت کالا × تعداد' : 'Goods price × qty'}</span><b className="ltr-num" dir="ltr">{money(listTotal, lang)}</b></p>
            <p className="flex justify-between"><span>{fa ? `سهم کارشناس +${expertFa}٪` : `Expert share +${Math.round(p.expertSharePct * 100)}%`}</span><b className="ltr-num" dir="ltr">{money(estExpert, lang)}</b></p>
            <p className="flex justify-between"><span>{fa ? `افزایش قیمت پلتفرم +${platformFa}٪` : `Platform margin +${Math.round(p.platformMarginPct * 100)}%`}</span><b className="ltr-num" dir="ltr">{money(estPlatform, lang)}</b></p>
            <p className="flex justify-between"><span>{fa ? 'هزینهٔ ارسال و بسته‌بندی (پیک)' : 'Shipping & packaging (courier)'}</span><b className="ltr-num" dir="ltr">{estCourier === 0 ? (fa ? 'ارسال دیجیتال' : 'digital delivery') : money(estCourier, lang)}</b></p>
            {servicesTotal > 0 && (
              <p className="flex justify-between"><span>{fa ? 'خدمات کنار خرید' : 'Add-on services'}</span><b className="ltr-num" dir="ltr">{money(servicesTotal, lang)}</b></p>
            )}
            {minAdj > 0 && (
              <p className="flex justify-between text-amber-700 dark:text-amber-400"><span>{fa ? `تعدیل به حداقل فاکتور (${money(minInvoice, lang)})` : `Min-invoice adjustment`}</span><b className="ltr-num" dir="ltr">+ {money(minAdj, lang)}</b></p>
            )}
            <p className="flex justify-between border-t pt-1.5 mt-1"><span className="font-bold">{fa ? 'مبلغ قابل پرداخت' : 'Payable'}</span><b className="ltr-num text-primary" dir="ltr">{money(total, lang)}</b></p>
            <p className="mt-1 text-[10px] text-muted-foreground">{fa ? 'افزودنی پرداخت = سهم کارشناس (۱۶٫۵ تا ۲۰٪ یا بیشتر) + افزایش قیمت پلتفرم (۱۰ تا ۱۶٫۵٪). محاسبهٔ قطعی هنگام ثبت سمت سرور انجام می‌شود.' : 'Checkout markup = expert share (16.5–20%+) + platform margin (10–16.5%). Server computes the authoritative amount.'}</p>
          </div>

          <div className={rows.length > 1 ? 'flex flex-col gap-1.5' : 'grid grid-cols-2 gap-2'}>
            {/* پیام ۵۸: سفارش چندکالایی تعداد را در ردیف‌های بالای فرم دارد — اینجا فقط سفارش تک‌کالایی */}
            {rows.length === 1 && (
              <div className="flex flex-col gap-1.5">
                <Label>{t('productQty', lang)}</Label>
                <Input type="number" min={1} max={99} value={qtys[rows[0].key] ?? 1} onChange={(e) => setQtys((s) => ({ ...s, [rows[0].key]: Math.min(99, Math.max(1, parseInt(e.target.value) || 1)) }))} />
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label>{t('fullName', lang)} *</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={t('yourName', lang)} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t('mobile', lang)} *</Label>
            <Input dir="ltr" className="ltr-num" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="09xxxxxxxxx" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label>{t('address', lang)} *</Label>
            <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
          </div>
          {/* آدرس دقیق — پلاک/طبقه/واحد الزامی، کدپستی اختیاری */}
          <div className="grid grid-cols-4 gap-2">
            <div className="flex flex-col gap-1.5">
              <Label>{fa ? 'پلاک *' : 'No. *'}</Label>
              <Input value={plaque} onChange={(e) => setPlaque(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{fa ? 'طبقه *' : 'Floor *'}</Label>
              <Input value={floor} onChange={(e) => setFloor(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{fa ? 'واحد *' : 'Unit *'}</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>{fa ? 'کدپستی' : 'Postal'}</Label>
              <Input dir="ltr" className="ltr-num" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} placeholder={fa ? 'اختیاری' : 'optional'} />
            </div>
          </div>

          {/* چیزینی کر کالا (پلن ۲٫۱) — تعویض ۷ روزه با تحویل و بازبینی ۴۸ ساعته */}
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
            <Checkbox id="chizini-care" checked={care} onCheckedChange={(v) => setCare(!!v)} />
            <label htmlFor="chizini-care" className="flex-1 cursor-pointer text-sm">
              <b>{fa ? 'چیزینی کر کالا (اختیاری — ٪۱)' : 'ChiziNi Care (optional — 1%)'}</b>
              <span className="block text-[11px] text-muted-foreground">{fa ? 'تحویل + بازبینی ۴۸ ساعته + تعویض ۷ روزه' : 'Delivery + 48h inspection + 7-day replacement'}</span>
            </label>
          </div>
          {/* سفارش خدمات کنار خرید */}
          <div className="space-y-2 rounded-xl border border-primary/25 p-3">
            <Label className="flex items-center gap-1.5">
              <Wrench className="h-4 w-4 text-primary" />
              {fa ? 'سفارش خدمات کنار خرید (نصب، راه‌اندازی و...)' : 'Add-on services (installation, setup…)'}
            </Label>
            {ADDON_SERVICES.map((a) => (
              <div key={a.key} className="flex items-center gap-2">
                <Checkbox
                  id={`ad-${a.key}`}
                  checked={!!addons[a.key]}
                  onCheckedChange={(v) => setAddons((s) => ({ ...s, [a.key]: !!v }))}
                />
                <label htmlFor={`ad-${a.key}`} className="min-w-0 flex-1 cursor-pointer truncate text-sm">
                  {fa ? a.fa : a.en}
                </label>
                <span className="text-xs text-muted-foreground ltr-num" dir="ltr">{a.price === 0 ? (fa ? 'همراه خرید' : 'included') : money(a.price, lang)}</span>
              </div>
            ))}
            {servicesTotal > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {fa ? `جمع خدمات: ${money(servicesTotal, lang)} ${moneyLabel(lang)} — پس از رسیدگی کالا (۳ تا ۷ روز)، هماهنگی خدمات در ۱ تا ۳ روز با تأیید ساعت و زمان شما انجام می‌شود.` : `Services total: ${money(servicesTotal, lang)} — service coordination takes 1–3 days with your time confirmation.`}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>{t('needs', lang)}</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('needsHint', lang)} />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-[11px] leading-5 text-amber-700 dark:text-amber-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            {fa
              ? `حداقل مبلغ هر فاکتور ${money(minInvoice, lang)} ${moneyLabel(lang)} است؛ اگر جمع سفارش کمتر باشد، در همین صفحه به این سقف تعدیل می‌شود. دریافت از طریق شبای حساب دریافت (بانک مهر ایران) انجام می‌گیرد.`
              : `Minimum invoice amount is ${minInvoice.toLocaleString()} Toman; smaller orders are adjusted up to this floor at checkout. Payment is received via the receiving Sheba (Bank Mehr Iran).`}
          </div>

          <Button onClick={submit} disabled={busy} className="mt-1">
            {busy ? (<><Loader2 className="h-4 w-4 animate-spin" />{t('poBusy', lang)}</>) : (<><ShoppingCart className="h-4 w-4" />{t('poSubmit', lang)}</>)}
          </Button>
        </div>
      )}
    </DialogContent>
  );
}

function ProductCard({ p, lang, onOrder, selected = false, onToggle }: { p: ProductLite; lang: 'fa' | 'en'; onOrder: (p: ProductLite) => void; selected?: boolean; onToggle?: (on: boolean) => void }) {
  const fa = lang === 'fa';
  const isGoods = p.section === 'GOODS';
  // دادهٔ انبار/تدارکات فقط داخلی است — هیچ منبع خریدی به مشتری نمایش داده نمی‌شود
  return (
    <Card className="cn-glass cn-tilt3d cn-enter group relative">
      <CardContent className="flex h-full flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          {/* پیام ۳۰: کالا ← عکس واقعی دسته (فالبک: کاشی هنری) | نرم‌افزار/تولیدات ← کاشی هنری
              پیام ۴۸: عکس اختصاصی هر کالا (/goods-img/products/<key>.jpg) ← عکس دسته ← کاشی هنری */}
          {p.section === 'GOODS' ? (
            <GoodsImage category={p.category} name={fa ? p.nameFa : p.nameEn} productKey={p.key} className="h-14 w-14" />
          ) : (
            <ArtTile subject={subjectForProduct(p.category, p.key)} className="h-12 w-12" />
          )}
          <div className="min-w-0 flex-1">
            <h3 className="font-bold leading-6">{fa ? p.nameFa : p.nameEn}</h3>
            <div className="mt-1 flex flex-wrap gap-1">
              {p.warranty && (
                <Badge variant="secondary" className="text-[10px] gap-1">
                  <BadgeCheck className="h-3 w-3 text-emerald-600" />
                  {p.warranty}
                </Badge>
              )}
              {isGoods && p.brand && <Badge variant="outline" className="text-[10px]">{p.brand}</Badge>}
              {isGoods && p.stock > 0 ? (
                // پیام ۵۰: نشان موجودی رنگی — سبز = موجودی خوب (۱۰+)، نارنجی = کم (۱ تا ۹)
                <Badge variant="outline" className={`text-[10px] gap-1 ${p.stock >= 10 ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' : 'border-brand-orange/40 bg-brand-orange/10 text-brand-orange'}`}>
                  <Cpu className="h-3 w-3" />
                  {fa ? `موجودی: ${faDigits(p.stock)}` : `Stock: ${p.stock}`}
                </Badge>
              ) : (
                <Badge variant="outline" className="text-[10px] text-amber-600">{fa ? 'سفارشی' : 'On request'}</Badge>
              )}
            </div>
          </div>
        </div>
        <p className="flex-1 text-xs leading-5 text-muted-foreground line-clamp-3">{fa ? p.descFa : p.descEn}</p>
        {/* پلن v3: فهرست قیمت انبارها — دادهٔ داخلی تدارکات است و به مشتری نمایش داده نمی‌شود */}
        {!isGoods && (
          <p className="text-[10px] leading-4 text-muted-foreground/80">
            {fa ? 'قیمت نهایی — ارسال و نصب دیجیتال؛ افزودنی پرداخت در صفحهٔ پرداخت لحاظ می‌شود' : 'Final price — digital delivery; checkout markup applies at payment'}
          </p>
        )}
        <Separator />
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-base font-extrabold text-brand-orange ltr-num" dir="ltr">{p.price === 0 ? (fa ? 'رایگان' : 'Free') : money(p.price, lang)}</p>
            <p className="text-[10px] text-muted-foreground">
              {isGoods
                ? (fa ? `در پرداخت: کارشناس +${faDigits(String(Math.round(p.expertSharePct * 100)))}٪ و پلتفرم +${faDigits(String(Math.round(p.platformMarginPct * 100)))}٪ و پیک` : `At checkout: expert +${Math.round(p.expertSharePct * 100)}% & platform +${Math.round(p.platformMarginPct * 100)}% & courier`)
                : moneyLabel(lang)}
            </p>
          </div>
          {p.section === 'OWN' && p.sourceUrl && (
            <a href={p.sourceUrl} target="_blank" rel="noreferrer" download>
              <Button size="sm" variant="outline" className="gap-1.5">{t('ownDownload', lang)}</Button>
            </a>
          )}
          {/* پیام ۵۸: تیکِ انتخاب برای سفارش چندکالایی — نتیجهٔ جستجو/فهرست آمادهٔ تیک‌زدن است */}
          {onToggle && (
            <label
              htmlFor={`pick-${p.key}`}
              className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                selected
                  ? 'border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : 'border-border bg-background hover:bg-secondary'
              }`}
            >
              <Checkbox id={`pick-${p.key}`} checked={selected} onCheckedChange={(v) => onToggle(!!v)} className="shrink-0" />
              {selected ? (fa ? 'انتخاب شد' : 'Selected') : (fa ? 'انتخاب' : 'Select')}
            </label>
          )}
          <Button size="sm" className="gap-1.5" onClick={() => onOrder(p)}>
            <ShoppingCart className="h-4 w-4" />
            {t('productOrder', lang)}
          </Button>
        </div>
        {/* پیام ۴۳ (۱۴۰۵/۱۰/۰۶): متن نوسان بازار + دکمهٔ استعلام کنار هر کالا — دستور مالک */}
        <InquiryNoteButton productKey={p.key} priceToday={p.price} /> {/* پیام ۵۲: قیمت روز روی دکمهٔ استعلام */}
      </CardContent>
    </Card>
  );
}

export default function Products({ own: ownView = false }: { own?: boolean } = {}) { // پیام ۲۳: own → فقط میز محصولات
  const { lang } = useAs();
  const [products, setProducts] = useState<ProductLite[] | null>(null);
  const [selected, setSelected] = useState<ProductLite[] | null>(null); // پیام ۵۸: ردیف‌های پروندهٔ سفارش (۱ یا چند کالا)
  const [minInvoice, setMinInvoice] = useState(5_000_000);
  const [disabledNote, setDisabledNote] = useState<string | null>(null); // پیام ۲۱: پردهٔ موقت تا تأیید قیمت‌ها
  const [ownEmpty, setOwnEmpty] = useState(false); // پیام ۴۴ بند ۷: بخش تولیدات ما موقتاً خالی است (دستور مالک)
  // پیام ۵۸: جستجوی میز کالا + تیکِ انتخاب برای سفارش چندکالایی (دستور مالک: نتیجهٔ جستجو آمادهٔ تیک‌زدن و انتخاب باشد)
  const [q, setQ] = useState('');
  const [dq, setDq] = useState(''); // پرس‌وجوی debounce‌شدهٔ ۱۵۰ms — همان الگوی میز خدمات
  const [cat, setCat] = useState<string | null>(null);
  const [tab, setTab] = useState<'goods' | 'own'>(ownView ? 'own' : 'goods');
  const [sel, setSel] = useState<Record<string, number>>({}); // key → تعداد (تیک = ۱)
  const fa = lang === 'fa';

  useEffect(() => {
    // پیام ۵۹ (سرعت): واکشی مشترک/پیش‌خوان‌شده — درخواست تکراری روی سیم نمی‌رود
    fetchProductsDesk()
      .then((d) => {
        if ((d as { enabled?: boolean })?.enabled === false)
          setDisabledNote(((d as { notice?: string })?.notice ?? (fa ? 'میز کالا موقتاً تا تأیید قیمت‌ها غیرفعال است.' : 'Goods desk is temporarily disabled.')));
        setProducts(((d as { products?: ProductLite[] })?.products ?? []) as ProductLite[]);
        setOwnEmpty(!!(d as { ownEmpty?: boolean })?.ownEmpty); // پیام ۴۴ بند ۷ (اصلاح): فقط تولیدات ما خالی است
        const chk = (d as { checkout?: { minInvoice?: number } })?.checkout;
        if (chk?.minInvoice) setMinInvoice(chk.minInvoice);
      })
      .catch(() => setProducts([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goods = useMemo(() => (products ?? []).filter((p) => p.section === 'GOODS'), [products]);
  const own = useMemo(() => (products ?? []).filter((p) => p.section === 'OWN'), [products]); // پیام ۲۳: تولیدات خودمان

  // پیام ۵۸: جستجوی زندهٔ میز کالا — همان موتور میز خدمات؛ برند/مدل هم داخل نام جستجو می‌نشیند
  const searchIndex = useMemo(() => {
    const pool = [...goods, ...own].map((p) => ({
      ...p,
      nameFa: `${p.nameFa} ${p.brand ?? ''} ${p.model ?? ''}`,
    }));
    for (const doc of pool) preNormDoc(doc);
    return pool;
  }, [goods, own]);

  useEffect(() => {
    const id = setTimeout(() => setDq(q), 150);
    return () => clearTimeout(id);
  }, [q]);

  const byKey = useMemo(() => new Map((products ?? []).map((p) => [p.key, p as ProductLite])), [products]);

  function filterList(src: ProductLite[]): ProductLite[] {
    const inScope = src.filter((p) => !cat || p.category === cat);
    if (!dq.trim()) return inScope;
    const docs = inScope.map((p) => searchIndex.find((x) => x.key === p.key)!).filter(Boolean);
    return rankDocs(docs, dq).map((d) => byKey.get(d.key)!).filter(Boolean);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filteredGoods = useMemo(() => filterList(goods), [goods, cat, dq, searchIndex, byKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const filteredOwn = useMemo(() => filterList(own), [own, cat, dq, searchIndex, byKey]);

  // چیپ دسته‌های کالا — از فهرست تب فعال (مرتب فارسی)
  const FA_COLLATOR = new Intl.Collator('fa', { sensitivity: 'base', numeric: true });
  const tabCats = useMemo(() => {
    const src = tab === 'goods' ? goods : own;
    const seen: string[] = [];
    for (const p of src) if (p.category && !seen.includes(p.category)) seen.push(p.category);
    return seen.sort(FA_COLLATOR.compare);
  }, [tab, goods, own]);

  // سینی انتخاب‌شده‌ها — جمع و تعداد زنده
  const selKeys = Object.keys(sel);
  const selCount = selKeys.length;
  const selTotal = selKeys.reduce((sum, k) => sum + (byKey.get(k)?.price ?? 0) * (sel[k] || 1), 0);
  function toggleSel(key: string, on: boolean) {
    setSel((s) => {
      const next = { ...s };
      if (on) next[key] = 1;
      else delete next[key];
      return next;
    });
  }
  function openSelOrder() {
    const items = selKeys.map((k) => byKey.get(k)).filter(Boolean) as ProductLite[];
    if (items.length) setSelected(items);
  }
  function clearSearch() {
    setQ('');
    setDq('');
  }

  return (
    <div className="mx-auto max-w-6xl px-3 sm:px-4 pb-10">
      {/* Hero — پوستهٔ سه‌رنگ رسمی (سبز ← بنفش ← نارنجی) + دکمهٔ راهنمای بخش */}
      <section className="relative mt-4 overflow-hidden rounded-3xl brand-tricolor-bg px-5 py-10 sm:px-10 text-primary-foreground shadow-lg">
        <div className="absolute inset-x-0 top-0 h-1.5 brand-tricolor-bar" />
        <div className="cn-float absolute -top-14 -end-14 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-16 -start-10 h-44 w-44 rounded-full bg-[#7C3AED]/30 blur-2xl" />
        <SectionHelp view={ownView ? 'own' : 'products'} floating />
        <div className="relative max-w-2xl">
          <h1 className="text-2xl sm:text-4xl font-extrabold leading-snug">{t('productsTitle', lang)}</h1>
          <p className="mt-3 text-sm sm:text-base leading-7 opacity-90">{t('productsSub', lang)}</p>
        </div>
      </section>

      {/* دستور مالک «این توضیحات در همه ی بخش ها و دسته ها اعمال شوند»: بنر توضیحات قیمت در میز کالا (کالاها + تولیدات) */}
      <PriceDisclaimerBanner className="mt-4" />

      {disabledNote && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm leading-6 text-amber-900 dark:text-amber-200">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{disabledNote}</span>
        </div>
      )}

      {!products ? (
        <div className="mt-10 flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t('loading', lang)}
        </div>
      ) : (
        <>
          {/* پیام ۵۸: جستجوی میز کالا — نتیجه آمادهٔ تیک‌زدن و انتخاب (دستور مالک) */}
          <div className="mt-5 flex flex-col gap-3">
            <div className="relative">
              <Search className="absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape') clearSearch(); }}
                placeholder={fa ? 'جستجوی کالا… (مثلاً پرینتر، لپ‌تاپ لنوو، یخچال)' : 'Search goods… (printer, Lenovo laptop, fridge)'}
                aria-label={fa ? 'جستجوی کالا' : 'Search goods'}
                className="neon-search h-10 w-full rounded-xl border bg-background ps-9 pe-10 text-sm outline-none"
              />
              {q && (
                <button
                  onClick={clearSearch}
                  aria-label={fa ? 'پاک‌کردن جستجو' : 'Clear search'}
                  className="absolute top-1/2 end-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-secondary text-sm text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground"
                >
                  ×
                </button>
              )}
            </div>
            {dq.trim() && (
              <p className="-mt-1.5 text-xs font-bold">
                <span className="neon-green">{faDigits((tab === 'goods' ? filteredGoods : filteredOwn).length)}</span>{' '}
                <span className="text-muted-foreground">{fa ? `نتیجه برای «${dq.trim()}»` : `results for “${dq.trim()}”`}</span>
              </p>
            )}
            {tabCats.length > 0 && (
              <div className="-mt-1.5 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
                <button
                  onClick={() => setCat(null)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${cat === null ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-secondary'}`}
                >
                  {fa ? 'همهٔ دسته‌ها' : 'All categories'}
                </button>
                {tabCats.map((c) => (
                  <button
                    key={c}
                    onClick={() => setCat(cat === c ? null : c)}
                    className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${cat === c ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-secondary'}`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Tabs
            value={tab}
            onValueChange={(v) => { setTab(v as 'goods' | 'own'); setCat(null); }}
            className="mt-4"
          >
            <TabsList className="w-full sm:w-auto">
              {!ownView && (
                <TabsTrigger value="goods" className="gap-1.5">
                  <Package className="h-4 w-4" />
                  {t('tabGoods', lang)} <Badge variant="secondary" className="text-[10px]">{faDigits(filteredGoods.length)}</Badge>
                </TabsTrigger>
              )}
              <TabsTrigger value="own" className="gap-1.5">
                <Cpu className="h-4 w-4" />
                {t('tabOwn', lang)} <Badge variant="secondary" className="text-[10px]">{faDigits(filteredOwn.length)}</Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="goods" className="mt-4">
              {filteredGoods.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-primary/40 bg-primary/[0.04] p-10 text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Search className="h-7 w-7" />
                  </span>
                  <p className="mt-4 text-sm font-bold leading-7">
                    {dq.trim() || cat
                      ? (fa ? 'نتیجه‌ای یافت نشد — عبارت یا دستهٔ دیگری را امتحان کنید.' : 'No results — try another phrase or category.')
                      : t('emptyProducts', lang)}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredGoods.map((p) => (
                    <ProductCard
                      key={p.key}
                      p={p}
                      lang={lang}
                      onOrder={(pp) => setSelected([pp])}
                      selected={!!sel[p.key]}
                      onToggle={(on) => toggleSel(p.key, on)}
                    />
                  ))}
                </div>
              )}
            </TabsContent>

            <TabsContent value="own" className="mt-4">
              {/* پیام ۴۴ بند ۷ (اصلاح مالک): اطلاعیهٔ خالی بودن موقت بخش تولیدات ما */}
              {ownEmpty && filteredOwn.length > 0 && (
                <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-5 text-amber-900 dark:text-amber-200">
                  {fa
                    ? 'بخش «تولیدات ما» موقتاً خالی است — تا اعلام فهرست جدید از سوی مدیریت.'
                    : 'Our productions are temporarily empty — the new list is coming from management.'}
                </p>
              )}
              {filteredOwn.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-primary/40 bg-primary/[0.04] p-10 text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Cpu className="h-7 w-7" />
                  </span>
                  <p className="mt-4 text-sm font-bold leading-7">
                    {dq.trim() || cat
                      ? (fa ? 'نتیجه‌ای یافت نشد — عبارت یا دستهٔ دیگری را امتحان کنید.' : 'No results — try another phrase or category.')
                      : t('emptySoftware', lang)}
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredOwn.map((p) => (
                    <ProductCard
                      key={p.key}
                      p={p}
                      lang={lang}
                      onOrder={(pp) => setSelected([pp])}
                      selected={!!sel[p.key]}
                      onToggle={(on) => toggleSel(p.key, on)}
                    />
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>

          {/* پیام ۵۸: سینی انتخاب‌شده‌ها — سفارش چندکالایی با یک فرم و یک کد سفارش */}
          {selCount > 0 && (
            <div className="fixed bottom-4 inset-x-4 z-30 mx-auto max-w-md rounded-2xl border border-primary/30 bg-background/95 p-3 shadow-xl backdrop-blur">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>
                  {faDigits(selCount)} {fa ? 'کالا انتخاب شده — جمع: ' : 'selected — total: '}
                  <span className="ltr-num text-primary" dir="ltr">{money(selTotal, lang)}</span>
                </span>
                <button onClick={() => setSel({})} className="text-[11px] text-muted-foreground hover:underline">
                  {fa ? 'پاک‌کردن انتخاب‌ها' : 'Clear selection'}
                </button>
              </div>
              <Button className="mt-2 w-full gap-2 text-sm font-bold" onClick={openSelOrder}>
                <ShoppingCart className="h-4 w-4" />
                {fa ? 'ثبت سفارش انتخاب‌شده‌ها' : 'Order selected items'}
              </Button>
            </div>
          )}
        </>
      )}

      {selected && (
        <Dialog open onOpenChange={(o) => !o && setSelected(null)}>
          {/* پیام ۵۸: key از کلیدهای انتخاب — با تغییر انتخاب، پرونده از نو سوار می‌شود تا ردیف‌ها تازه باشند */}
          <OrderDialog key={selected.map((s) => s.key).join('|')} items={selected} lang={lang} minInvoice={minInvoice} onClose={() => setSelected(null)} />
        </Dialog>
      )}
    </div>
  );
}
