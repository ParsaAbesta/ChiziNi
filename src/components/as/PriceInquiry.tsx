'use client';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): استعلام قیمت روز — متن مالک + دکمهٔ استعلام کنار هر کالا و خدمت ──
// «بدلیل نوسانات بازار، قیمت ها بروز نمیباشند، بوسیله دکمه ی استعلام میتوانید
//  از قیمت های روز مطلع شوید.»
import { useEffect, useState } from 'react';
import { Loader2, SearchCheck, TrendingUp, Clock3 } from 'lucide-react';
import { useAs } from './store';
import { t } from './i18n';
import { money, faDigits } from './util';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';

interface InquiryResult {
  ok: boolean;
  kind?: 'PRODUCT' | 'SERVICE';
  message?: string;
  nameFa?: string;
  nameEn?: string;
  priceToday?: number | null;
  basePrice?: number;
  marketRefPrice?: number | null;
  refSource?: string | null;
  marginPct?: number;
  baseRate?: number;
  currency?: string;
  isMisc?: boolean;
  percentValue?: number | null;
  factors?: { week: number; hour: number; day: number };
  markupPct?: number;
  stampFa?: string;
  disclaimer?: string;
  // پیام ۵۲: شفافیت قاعدهٔ قیمت‌گذاری جدید
  undercut?: boolean;
  warehouseFloor?: boolean;
  storeCount?: number;
  warehousePrice?: number | null;
  rule?: string;
}

/** ردیف متن نوسان بازار + دکمهٔ استعلام — کنار هر کالا و خدمت (دستور مالک)
 *  پیام ۵۲: قیمت روز هم روی خود دکمهٔ استعلام نمایش داده می‌شود. */
export function InquiryNoteButton({ productKey, serviceKey, priceToday }: { productKey?: string; serviceKey?: string; priceToday?: number | null }) {
  const { lang } = useAs();
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-start gap-2">
        <p className="flex-1 text-[10px] leading-4 text-muted-foreground">{t('inquiryNote', lang)}</p>
        <Button size="sm" variant="outline" className="h-8 shrink-0 gap-1.5 px-2.5 text-[11px] font-bold" onClick={() => setOpen(true)}>
          <SearchCheck className="h-3.5 w-3.5" />
          {t('inquiryBtn', lang)}
          {priceToday != null && priceToday > 0 && (
            <span className="border-s border-primary/30 ps-1.5 text-[10px] font-extrabold text-primary">
              {t('inquiryBtnToday', lang)}: <span className="ltr-num" dir="ltr">{money(priceToday, lang)}</span>
            </span>
          )}
        </Button>
      </div>
      {open && <InquiryDialog productKey={productKey} serviceKey={serviceKey} onClose={() => setOpen(false)} />}
    </>
  );
}

/** بنر توضیحات قیمت — دستور مالک: «این توضیحات در همه ی بخش ها و دسته ها اعمال شوند»
 *  نوار فشردهٔ متن نوسان بازار؛ در بالای میز خدمات (همهٔ دسته‌ها)، میز کالا (کالاها + تولیدات)،
 *  ترمینال بازار، پروفرما سفارش و سفارش‌گیر (SG) نمایش داده می‌شود. دکمهٔ استعلام فقط کنار هر آیتم است. */
export function PriceDisclaimerBanner({ className = '' }: { className?: string }) {
  const { lang } = useAs();
  return (
    <div className={`flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 ${className}`}>
      <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <p className="text-[11px] font-medium leading-5 text-amber-900 dark:text-amber-200">{t('inquiryNote', lang)}</p>
    </div>
  );
}

function InquiryDialog({ productKey, serviceKey, onClose }: { productKey?: string; serviceKey?: string; onClose: () => void }) {
  const { lang } = useAs();
  const fa = lang === 'fa';
  const [data, setData] = useState<InquiryResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = productKey
      ? `productKey=${encodeURIComponent(productKey)}`
      : `serviceKey=${encodeURIComponent(serviceKey ?? '')}`;
    fetch(`/api/price-inquiry?${q}`)
      .then((r) => r.json())
      .then((d: InquiryResult) => {
        if (d?.ok) setData(d);
        else setError(d?.message ?? t('inquiryFail', fa ? 'fa' : 'en'));
      })
      .catch(() => setError(t('inquiryFail', fa ? 'fa' : 'en')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productKey, serviceKey]);

  const cur = data?.currency === 'USD' ? ' $' : ' تومان';
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="glass glass-card max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SearchCheck className="h-5 w-5 text-primary" />
            {t('inquiryTitle', lang)}
          </DialogTitle>
          <DialogDescription className="text-start leading-6 pt-1">
            {data ? (fa ? data.nameFa : data.nameEn ?? '') : ''}
          </DialogDescription>
        </DialogHeader>
        {error && <p className="rounded-lg bg-red-500/10 p-3 text-xs text-red-600">{error}</p>}
        {!data && !error && (
          <div className="flex items-center justify-center gap-2 py-8 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t('loading', lang)}
          </div>
        )}
        {data && (
          <div className="grid gap-3">
            {data.kind === 'PRODUCT' && (
              <>
                <p className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2.5 text-sm">
                  <span className="font-bold">{t('inquiryGoodsToday', lang)}</span>
                  <b className="ltr-num text-base text-primary" dir="ltr">{money(data.priceToday ?? 0, lang)}</b>
                </p>
                {data.marketRefPrice != null && data.marketRefPrice > 0 && (
                  <p className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5" />{t('inquiryRef', lang)}</span>
                    <span className="ltr-num" dir="ltr">{money(data.marketRefPrice, lang)}{cur}{data.marginPct ? ` (+${faDigits(String(Math.round(data.marginPct)))}٪)` : ''}</span>
                  </p>
                )}
                {/* پیام ۵۲: شفافیت قاعدهٔ ارزان‌ترین فروشنده − ۱٬۰۰۰ تومان / انبار +۱۲٪ */}
                {data.undercut && !data.warehouseFloor && (
                  <p className="flex items-center justify-between rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <span>{data.storeCount ? `استعلام از ${faDigits(String(data.storeCount))} فروشنده` : 'استعلام روز بازار'}</span>
                    <span>۱٬۰۰۰ تومان زیر ارزان‌ترین فروشنده</span>
                  </p>
                )}
                {data.undercut && data.warehouseFloor && (
                  <p className="flex items-center justify-between rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                    <span>استعلام زیر قیمت انبار — قیمت قدیمی</span>
                    <span>فروش: قیمت انبار +۱۲٪</span>
                  </p>
                )}
                {data.warehousePrice != null && data.warehousePrice > 0 && (
                  <p className="flex items-center justify-between text-[10px] text-muted-foreground/80">
                    <span>{fa ? 'قیمت انبار' : 'Warehouse price'}</span>
                    <span className="ltr-num" dir="ltr">{money(data.warehousePrice, lang)}{cur}</span>
                  </p>
                )}
                {data.refSource && <p className="text-[10px] leading-4 text-muted-foreground/80">{data.refSource}</p>}
                <p className="text-[11px] leading-5 text-muted-foreground">{t('inquiryFinalNote', lang)}</p>
              </>
            )}
            {data.kind === 'SERVICE' && (
              <>
                {data.priceToday != null ? (
                  <p className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2.5 text-sm">
                    <span className="font-bold">{t('inquiryServiceToday', lang)}</span>
                    <b className="ltr-num text-base text-primary" dir="ltr">{money(data.priceToday, lang)}{cur}</b>
                  </p>
                ) : (
                  <p className="rounded-xl bg-amber-500/10 px-3 py-2.5 text-xs leading-5 text-amber-700 dark:text-amber-300">
                    {t('inquiryExpertPriced', lang)}
                  </p>
                )}
                <p className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{t('baseRate', lang)}</span>
                  <span className="ltr-num" dir="ltr">{money(data.baseRate ?? 0, lang)}{cur}</span>
                </p>
                <p className="text-[11px] leading-5 text-muted-foreground">{t('inquiryServiceNote', lang)}</p>
              </>
            )}
            <Separator />
            <p className="flex items-center gap-1.5 text-[10px] text-muted-foreground/80">
              <Clock3 className="h-3 w-3" />
              {t('inquiryStamp', lang)}: {data.stampFa ? faDigits(data.stampFa) : '—'}
            </p>
            <p className="text-[10px] leading-4 text-muted-foreground/80">{data.disclaimer ?? t('inquiryNote', lang)}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
