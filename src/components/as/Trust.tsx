'use client';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): نمادها و اعتماد چیزی‌نی ─────────────────
// پیام ۵۴ (دستور مالک): «نشان های اعتماد در حال دریافت را حذف کن.» — کاشی‌های
// «در حال دریافت» حذف شد.
// پیام ۵۵ (۱۴۰۵/۱۰/۱۱ — دستور مالک): «نماد اعتماد الکترونیکی (اینماد) و نشان ملی
// رسانه‌های دیجیتال (ساماندهی) را حذف کن.» — دو کارت راهنمای اینماد و ساماندهی
// به‌کلی حذف شدند؛ فقط دامنهٔ رسمی و مجوزها/احراز هویت می‌ماند.
import { ExternalLink, Landmark, Building2, Phone, MapPin, ReceiptText, Globe2 } from 'lucide-react';
import { useAs } from './store';
import { t } from './i18n';
import SectionHelp from './SectionHelp'; // پیام ۵۰: دکمهٔ راهنمای هر بخش
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';

// لینک‌های مستقیم رسمی — قابل کلیک (پیام ۴۳) — پیام ۵۵: اینماد/ساماندهی حذف شدند
const LINKS = {
  mojavez: 'https://mojavez.ir/',
  shahkar: 'https://shahkar.ir/',
  neshani: 'https://neshani.ir/',
  tax: 'https://my.tax.gov.ir/',
  companies: 'https://companies.ssaa.ir/',
  nic: 'https://nic.ir/',
} as const;

function DirectLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary hover:bg-primary/20 hover:underline"
      dir="ltr"
    >
      {label}
      <ExternalLink className="h-3 w-3" />
    </a>
  );
}

export default function Trust() {
  const { lang, setView } = useAs();
  const fa = lang === 'fa';

  return (
    <div className="mx-auto max-w-4xl px-3 pb-10 sm:px-4">
      <section className="relative mt-4 overflow-hidden rounded-3xl brand-tricolor-bg px-5 py-10 sm:px-10 text-primary-foreground shadow-lg">
        <div className="absolute inset-x-0 top-0 h-1.5 brand-tricolor-bar" />
        <div className="cn-float absolute -top-14 -end-14 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
        <SectionHelp view="trust" floating />
        <div className="relative max-w-2xl">
          <h1 className="text-2xl font-extrabold leading-snug sm:text-4xl">{t('trustTitle', lang)}</h1>
          <p className="mt-3 text-sm leading-7 opacity-90 sm:text-base">{t('trustSub', lang)}</p>
        </div>
      </section>

      {/* پیام ۵۴: کاشی‌های «در حال دریافت» حذف شد — نماد صادرنشده نمایش داده نمی‌شود */}
      {/* پیام ۵۵: کارت‌های راهنمای اینماد و ساماندهی نیز به دستور مالک حذف شدند */}

      {/* مراحل پیگیری — لینک مستقیم قابل کلیک (دستور مالک) */}
      <h2 className="mt-8 text-lg font-extrabold">{t('trustStepsTitle', lang)}</h2>
      <div className="mt-3 grid gap-3">
        <Card>
          <CardContent className="p-4 text-sm leading-7">
            <p className="flex items-center gap-2 font-extrabold"><Globe2 className="h-4 w-4 text-primary" />{fa ? '۱) پیش‌نیاز — دامنهٔ رسمی .ir' : '1) Prerequisite — official .ir domain'}</p>
            <p className="mt-1.5 text-muted-foreground">
              {fa
                ? 'دامنهٔ chizini.ir فعال است. برای مدیریت/تمدید دامنه یا ثبت دامنه‌های دیگر، سامانهٔ رسمی نیک (.ir):'
                : 'The chizini.ir domain is live. Manage/renew or register .ir domains at the official NIC registry:'}
              {' '}
              <DirectLink href={LINKS.nic} label="nic.ir" />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-sm leading-7">
            <p className="flex items-center gap-2 font-extrabold"><Landmark className="h-4 w-4 text-primary" />{fa ? '۲) مجوزها و احراز هویت — پایهٔ اعتماد (برای چیزی‌نی و فروشگاه‌های همکار)' : '2) Licenses & identity — the trust base (for ChiziNi and partner stores)'}</p>
            <div className="mt-2 grid gap-2 text-muted-foreground sm:grid-cols-2">
              <p className="flex items-center gap-2"><Building2 className="h-3.5 w-3.5 shrink-0" />
                {fa ? 'درگاه ملی مجوزهای کشور (استعلام/صدور جواز):' : 'National licensing portal (license lookup/issue):'}
                {' '}<DirectLink href={LINKS.mojavez} label="mojavez.ir" /></p>
              <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 shrink-0" />
                {fa ? 'شاهکار — تطابق شماره موبایل با هویت:' : 'Shahkar — mobile-number identity match:'}
                {' '}<DirectLink href={LINKS.shahkar} label="shahkar.ir" /></p>
              <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 shrink-0" />
                {fa ? 'نشانی ملی — استعلام نشانی محل کسب:' : 'Neshani — business address registry:'}
                {' '}<DirectLink href={LINKS.neshani} label="neshani.ir" /></p>
              <p className="flex items-center gap-2"><ReceiptText className="h-3.5 w-3.5 shrink-0" />
                {fa ? 'ثبت‌نام مالیاتی / کد اقتصادی:' : 'Tax registration / economic code:'}
                {' '}<DirectLink href={LINKS.tax} label="my.tax.gov.ir" /></p>
              <p className="flex items-center gap-2"><Landmark className="h-3.5 w-3.5 shrink-0" />
                {fa ? 'ثبت شرکت‌ها و علائم تجاری:' : 'Companies & trademarks registry:'}
                {' '}<DirectLink href={LINKS.companies} label="companies.ssaa.ir" /></p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Separator className="my-6" />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setView('stores')}>{fa ? 'ثبت فروشگاه برای همکاری' : 'Register a partner store'}</Button>
        <Button variant="ghost" onClick={() => setView('home')}>{fa ? 'بازگشت به خانه' : 'Back home'}</Button>
      </div>
    </div>
  );
}
