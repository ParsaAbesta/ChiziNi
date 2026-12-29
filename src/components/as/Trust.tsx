'use client';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): نمادها و اعتماد چیزی‌نی ─────────────────
// «برای چیزی‌نی، نماد اینماد و... بگذار. (در صورت نیاز به دریافت این نماد ها،
//  مراحل پیگیری را با لینک مستقیم قابل کلیک بده.)»
// صداقت برند: چون نمادها هنوز صادر نشده‌اند، هیچ نماد جعلی نمایش داده نمی‌شود؛
// کاشی «در حال دریافت» + مراحل دقیق پیگیری با لینک مستقیم به درگاه‌های رسمی.
import { BadgeCheck, ShieldCheck, ExternalLink, Landmark, Building2, Phone, MapPin, ReceiptText, Globe2 } from 'lucide-react';
import { useAs } from './store';
import { t } from './i18n';
import SectionHelp from './SectionHelp'; // پیام ۵۰: دکمهٔ راهنمای هر بخش
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';

// لینک‌های مستقیم رسمی — قابل کلیک (پیام ۴۳)
const LINKS = {
  enamad: 'https://enamad.ir/',
  enamadGuide: 'https://zibal.ir/blog/enamad-registration',
  samandehi: 'https://samandehi.ir/',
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

      {/* کاشی نمادها — صداقت برند: نماد صادرنشده جعل نمی‌شود */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Card className="cn-glass relative">
          <CardContent className="flex items-center gap-3 p-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ShieldCheck className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold leading-6">{t('trustInamad', lang)}</p>
              <Badge variant="outline" className="mt-1.5 gap-1 border-amber-500/50 text-[10px] text-amber-600 dark:text-amber-400">
                <BadgeCheck className="h-3 w-3" />
                {t('trustInamadState', lang)}
              </Badge>
            </div>
            <DirectLink href={LINKS.enamad} label="enamad.ir" />
          </CardContent>
        </Card>
        <Card className="cn-glass relative">
          <CardContent className="flex items-center gap-3 p-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <BadgeCheck className="h-7 w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold leading-6">{t('trustSamandehi', lang)}</p>
              <Badge variant="outline" className="mt-1.5 gap-1 border-amber-500/50 text-[10px] text-amber-600 dark:text-amber-400">
                <BadgeCheck className="h-3 w-3" />
                {t('trustInamadState', lang)}
              </Badge>
            </div>
            <DirectLink href={LINKS.samandehi} label="samandehi.ir" />
          </CardContent>
        </Card>
      </div>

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
            <p className="flex items-center gap-2 font-extrabold"><ShieldCheck className="h-4 w-4 text-primary" />{fa ? '۲) اینماد — نماد اعتماد الکترونیکی' : '2) e-Namad — electronic trust seal'}</p>
            <ol className="mt-1.5 list-decimal space-y-1.5 ps-5 text-muted-foreground">
              <li>
                {fa ? 'ثبت‌نام در سامانهٔ رسمی اینماد (کسب‌وکارها ← ثبت‌نام و ورود به پنل کاربری):' : 'Register at the official eNamad portal (Businesses → Sign up / panel login):'}
                {' '}<DirectLink href={LINKS.enamad} label="enamad.ir" />
              </li>
              <li>{fa ? 'تکمیل اطلاعات کاربر و دامنه (chizini.ir) و انتخاب بستهٔ سرویس' : 'Complete user & domain info (chizini.ir) and pick a service package'}</li>
              <li>{fa ? 'بارگذاری مدارک: جواز/پروانهٔ کسب، کارت ملی، مدارک مالکیت دامنه' : 'Upload documents: business license, national ID, domain ownership'}</li>
              <li>{fa ? 'پرداخت هزینهٔ بسته در پنل و درخواست بازرسی' : 'Pay the package fee in the panel and request inspection'}</li>
              <li>{fa ? 'پس از تأیید بازرس، کد نمایش نماد صادر می‌شود و در فوتر چیزی‌نی قرار می‌گیرد' : 'After inspector approval the seal embed code is issued and placed in the ChiziNi footer'}</li>
            </ol>
            <p className="mt-2 text-muted-foreground">
              {fa ? 'راهنمای تصویری گام‌به‌گام (مستند)' : 'Step-by-step illustrated guide:'}
              {' '}<DirectLink href={LINKS.enamadGuide} label="zibal.ir/blog/enamad-registration" />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-sm leading-7">
            <p className="flex items-center gap-2 font-extrabold"><BadgeCheck className="h-4 w-4 text-primary" />{fa ? '۳) ساماندهی — نشان ملی ثبت رسانه‌های دیجیتال' : '3) Samandehi — national digital-media seal'}</p>
            <ol className="mt-1.5 list-decimal space-y-1.5 ps-5 text-muted-foreground">
              <li>{fa ? 'ثبت‌نام در سامانه و تکمیل اطلاعات سایت (دامنه، موضوع، گردش‌کار):' : 'Register and complete site info (domain, subject, workflow):'}
                {' '}<DirectLink href={LINKS.samandehi} label="samandehi.ir" /></li>
              <li>{fa ? 'بارگذاری مدارک مالکیت سایت و هویتی' : 'Upload site ownership and identity documents'}</li>
              <li>{fa ? 'ارسال برای ارزیابی و رفع نواقص (در صورت اعلام)' : 'Submit for assessment and fix any declared gaps'}</li>
              <li>{fa ? 'دریافت کد نشان و درج در فوتر چیزی‌نی' : 'Receive the seal code and place it in the ChiziNi footer'}</li>
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 text-sm leading-7">
            <p className="flex items-center gap-2 font-extrabold"><Landmark className="h-4 w-4 text-primary" />{fa ? '۴) مجوزها و احراز هویت — پایهٔ اعتماد (برای چیزی‌نی و فروشگاه‌های همکار)' : '4) Licenses & identity — the trust base (for ChiziNi and partner stores)'}</p>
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
