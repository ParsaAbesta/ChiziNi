'use client';

// ─── پیام ۴۳ (۱۴۰۵/۱۰/۰۶): ثبت فروشگاه برای همکاری و عرضهٔ کالا (مانند ترب) ──
// «فروشگاه ها بتوانند جهت همکاری با ما، فروشگاه خود را ثبت نموده و بدینوسیله
//  کالاهای خود را عرضه نمایند. (مانند ترب)»
//  • پورسانت مطابق ترب — حین ثبت با ثبت‌کننده توافق می‌شود و در محاسبات لحاظ می‌شود
//  • هر فروشگاه به قیمت انبار با ما حساب می‌کند تا ما به قیمت فروش آن فروشگاه نمایش دهیم
//  • ثبت‌نام با جواز و پروانهٔ کسب + تأیید اجباری در سایت‌های احراز هویت
import { useState } from 'react';
import { toast } from 'sonner';
import { Store, Loader2, SearchCheck, ExternalLink, ShieldCheck, BadgeCheck, Landmark, Phone, MapPin, ReceiptText, CheckCircle2 } from 'lucide-react';
import { useAs } from './store';
import { t } from './i18n';
import SectionHelp from './SectionHelp'; // پیام ۵۰: دکمهٔ راهنمای هر بخش
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Separator } from '@/components/ui/separator';

const VERIFY_LINKS = [
  { href: 'https://mojavez.ir/', label: 'mojavez.ir', fa: 'درگاه ملی مجوزهای کشور — اعتبار جواز', icon: Landmark },
  { href: 'https://shahkar.ir/', label: 'shahkar.ir', fa: 'شاهکار — تطابق موبایل با هویت', icon: Phone },
  { href: 'https://neshani.ir/', label: 'neshani.ir', fa: 'نشانی ملی — صحت نشانی محل کسب', icon: MapPin },
  { href: 'https://my.tax.gov.ir/', label: 'my.tax.gov.ir', fa: 'ثبت‌نام مالیاتی / کد اقتصادی', icon: ReceiptText },
] as const;

const STATUS_STEPS = [
  { key: 'SUBMITTED', fa: 'دریافت شد' },
  { key: 'ID_CHECK', fa: 'احراز هویت هویتی' },
  { key: 'LICENSE_CHECK', fa: 'استعلام جواز' },
  { key: 'ACTIVE', fa: 'فعال — عرضهٔ کالا' },
] as const;

function RuleRow({ icon: Icon, text }: { icon: typeof ShieldCheck; text: string }) {
  return (
    <p className="flex items-start gap-2 text-sm leading-6 text-muted-foreground">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <span>{text}</span>
    </p>
  );
}

export default function PartnerStores() {
  const { lang, setView } = useAs();
  const fa = lang === 'fa';

  // فرم ثبت
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerNationalId, setOwnerNationalId] = useState('');
  const [mobile, setMobile] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('تهران');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [category, setCategory] = useState('COMPUTER');
  const [licenseType, setLicenseType] = useState('جواز کسب');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [licenseIssuer, setLicenseIssuer] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [doneCode, setDoneCode] = useState<string | null>(null);
  const [doneSteps, setDoneSteps] = useState<string[]>([]);

  // پیگیری
  const [trackCode, setTrackCode] = useState('');
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackResult, setTrackResult] = useState<{
    status: string; statusFa: string; verify: { mojavez: boolean; shahkar: boolean; neshani: boolean; tax: boolean };
    commissionPct: number; commissionLocked: boolean; rejectReason?: string | null;
  } | null>(null);

  const canSubmit =
    storeName.trim().length >= 2 &&
    ownerName.trim().length >= 3 &&
    /^\d{10}$/.test(ownerNationalId.trim()) &&
    /^09\d{9}$/.test(mobile.trim()) &&
    city.trim().length >= 2 &&
    address.trim().length >= 10 &&
    licenseNumber.trim().length >= 2 &&
    consent;

  async function submit() {
    if (!canSubmit || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/partner-stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: storeName.trim(),
          ownerName: ownerName.trim(),
          ownerNationalId: ownerNationalId.trim(),
          mobile: mobile.trim(),
          phone: phone.trim() || undefined,
          city: city.trim(),
          address: address.trim(),
          website: website.trim() || undefined,
          category,
          licenseType,
          licenseNumber: licenseNumber.trim(),
          licenseIssuer: licenseIssuer.trim() || undefined,
          consent: true,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message ?? (fa ? 'ثبت ناموفق بود' : 'Submission failed'));
      setDoneCode(d.code);
      setDoneSteps(d.steps ?? []);
      toast.success(fa ? 'ثبت‌نام فروشگاه دریافت شد' : 'Store registration received');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (fa ? 'خطا' : 'Error'));
    } finally {
      setBusy(false);
    }
  }

  async function track() {
    const code = trackCode.trim().toUpperCase();
    if (!/^PS-\d{6}$/.test(code) || trackBusy) return;
    setTrackBusy(true);
    setTrackResult(null);
    try {
      const res = await fetch(`/api/partner-stores?code=${encodeURIComponent(code)}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.message ?? (fa ? 'یافت نشد' : 'Not found'));
      setTrackResult(d);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (fa ? 'خطا' : 'Error'));
    } finally {
      setTrackBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-3 pb-10 sm:px-4">
      <section className="relative mt-4 overflow-hidden rounded-3xl brand-tricolor-bg px-5 py-10 sm:px-10 text-primary-foreground shadow-lg">
        <div className="absolute inset-x-0 top-0 h-1.5 brand-tricolor-bar" />
        <div className="cn-float absolute -top-14 -end-14 h-52 w-52 rounded-full bg-white/10 blur-2xl" />
        <SectionHelp view="stores" floating />
        <div className="relative max-w-2xl">
          <h1 className="text-2xl font-extrabold leading-snug sm:text-4xl">{t('storesTitle', lang)}</h1>
          <p className="mt-3 text-sm leading-7 opacity-90 sm:text-base">{t('storesSub', lang)}</p>
        </div>
      </section>

      {/* قواعد همکاری — عین متن مالک */}
      <Card className="cn-glass mt-5">
        <CardContent className="grid gap-2.5 p-4">
          <RuleRow icon={ShieldCheck} text={t('storesRuleLicense', lang)} />
          <RuleRow icon={BadgeCheck} text={t('storesRuleCommission', lang)} />
          <RuleRow icon={Store} text={t('storesRuleWarehouse', lang)} />
          <Separator className="my-1" />
          <p className="text-xs font-bold text-muted-foreground">{fa ? 'سایت‌های احراز هویت مورد نیاز (لینک مستقیم):' : 'Required verification portals (direct links):'}</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {VERIFY_LINKS.map((v) => (
              <a
                key={v.href}
                href={v.href}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-[11px] font-bold text-primary hover:bg-primary/10"
              >
                <v.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{fa ? v.fa : v.label}</span>
                <span dir="ltr" className="flex shrink-0 items-center gap-0.5 text-[10px] opacity-80">
                  {v.label}
                  <ExternalLink className="h-3 w-3" />
                </span>
              </a>
            ))}
          </div>
        </CardContent>
      </Card>

      {doneCode ? (
        <Card className="cn-glass mt-5 border-emerald-500/40">
          <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-600" />
            <p className="font-extrabold">{t('storesDone', lang)}</p>
            <p className="ltr-num text-2xl font-black text-primary" dir="ltr">{doneCode}</p>
            <ol className="list-decimal space-y-1 ps-5 text-start text-xs leading-6 text-muted-foreground">
              {doneSteps.map((s) => <li key={s}>{s}</li>)}
            </ol>
            <p className="text-[11px] text-muted-foreground">{fa ? 'کد پیگیری را نزد خود نگه دارید — با همین کد می‌توانید وضعیت را در همین صفحه ببینید.' : 'Keep your tracking code — check status on this page anytime.'}</p>
            <Button variant="outline" size="sm" onClick={() => { setDoneCode(null); setTrackCode(doneCode); }}>{fa ? 'پیگیری وضعیت' : 'Track status'}</Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="cn-glass mt-5">
          <CardContent className="grid gap-3 p-4">
            <p className="flex items-center gap-2 text-sm font-extrabold"><Store className="h-4 w-4 text-primary" />{t('storesFormTitle', lang)}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label>{fa ? 'نام فروشگاه *' : 'Store name *'}</Label>
                <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder={fa ? 'مثلاً: فروشگاه کامپیوتر پارس' : 'e.g. Pars Computer Store'} />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('fullName', lang)} *</Label>
                <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('nationalId', lang)} *</Label>
                <Input dir="ltr" className="ltr-num text-start" value={ownerNationalId} onChange={(e) => setOwnerNationalId(e.target.value.replace(/\D/g, '').slice(0, 10))} />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('mobile', lang)} *</Label>
                <Input dir="ltr" className="ltr-num text-start" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="09xxxxxxxxx" />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('landline', lang)}</Label>
                <Input dir="ltr" className="ltr-num text-start" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))} />
              </div>
              <div className="grid gap-1.5">
                <Label>{fa ? 'شهر *' : 'City *'}</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>{t('address', lang)} *</Label>
                <Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('storesCategory', lang)}</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="COMPUTER">{fa ? 'کامپیوتر و قطعات' : 'Computers & parts'}</SelectItem>
                    <SelectItem value="MOBILE">{fa ? 'موبایل و تبلت' : 'Mobile & tablets'}</SelectItem>
                    <SelectItem value="APPLIANCE">{fa ? 'لوازم خانگی' : 'Home appliances'}</SelectItem>
                    <SelectItem value="DIGITAL">{fa ? 'کالای دیجیتال / نرم‌افزار' : 'Digital / software'}</SelectItem>
                    <SelectItem value="OTHER">{fa ? 'سایر' : 'Other'}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>{fa ? 'سایت فروشگاه (اختیاری)' : 'Store website (optional)'}</Label>
                <Input dir="ltr" className="ltr-num text-start" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="example.ir" />
              </div>
              <div className="grid gap-1.5">
                <Label>{t('storesLicenseType', lang)} *</Label>
                <Select value={licenseType} onValueChange={setLicenseType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="جواز کسب">{fa ? 'جواز کسب' : 'Business license (جواز)'}</SelectItem>
                    <SelectItem value="پروانه کسب">{fa ? 'پروانهٔ کسب' : 'Business permit (پروانه)'}</SelectItem>
                    <SelectItem value="مجوز ثبت‌شده">{fa ? 'مجوز ثبت‌شدهٔ دیگر' : 'Other registered license'}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>{t('storesLicenseNumber', lang)}</Label>
                <Input dir="ltr" className="ltr-num text-start" value={licenseNumber} onChange={(e) => setLicenseNumber(e.target.value.slice(0, 60))} />
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>{t('storesLicenseIssuer', lang)}</Label>
                <Input value={licenseIssuer} onChange={(e) => setLicenseIssuer(e.target.value)} />
              </div>
            </div>
            <label className="flex items-start gap-2 rounded-xl border border-primary/25 bg-primary/5 p-3 text-xs leading-6">
              <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
              <span>{t('storesConsent', lang)}</span>
            </label>
            <Button className="w-full font-bold" disabled={!canSubmit || busy} onClick={submit}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Store className="h-4 w-4" />}
              {t('storesSubmit', lang)}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* پیگیری ثبت‌نام */}
      <Card className="cn-glass mt-5">
        <CardContent className="grid gap-3 p-4">
          <p className="flex items-center gap-2 text-sm font-extrabold"><SearchCheck className="h-4 w-4 text-primary" />{t('storesTrackTitle', lang)}</p>
          <div className="flex gap-2">
            <Input dir="ltr" className="ltr-num text-start" value={trackCode} onChange={(e) => setTrackCode(e.target.value.toUpperCase())} placeholder="PS-XXXXXX" />
            <Button variant="outline" disabled={!/^PS-\d{6}$/.test(trackCode.trim()) || trackBusy} onClick={track}>
              {trackBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {fa ? 'پیگیری' : 'Track'}
            </Button>
          </div>
          {trackResult && (
            <div className="grid gap-2 rounded-xl border bg-secondary/40 p-3 text-xs leading-6">
              <p className="flex items-center justify-between">
                <span className="font-bold">{fa ? 'وضعیت:' : 'Status:'}</span>
                <Badge variant={trackResult.status === 'ACTIVE' ? 'default' : 'secondary'}>{trackResult.statusFa}</Badge>
              </p>
              <div className="grid gap-1 sm:grid-cols-2">
                {VERIFY_LINKS.map((v, i) => {
                  const ok = [trackResult.verify.mojavez, trackResult.verify.shahkar, trackResult.verify.neshani, trackResult.verify.tax][i];
                  return (
                    <p key={v.href} className="flex items-center gap-1.5">
                      <CheckCircle2 className={`h-3.5 w-3.5 ${ok ? 'text-emerald-600' : 'text-muted-foreground/40'}`} />
                      <span className="truncate">{fa ? v.fa : v.label}</span>
                      <span className="text-[10px] opacity-70">{ok ? (fa ? 'تأیید شد' : 'verified') : (fa ? 'در انتظار' : 'pending')}</span>
                    </p>
                  );
                })}
              </div>
              <p className="flex items-center justify-between">
                <span className="font-bold">{fa ? 'پورسانت توافق‌شده (مدل ترب):' : 'Agreed commission (Torob model):'}</span>
                <span className="font-extrabold text-primary">{trackResult.commissionPct}٪ {trackResult.commissionLocked ? (fa ? '— قفل‌شده' : '— locked') : (fa ? '— در انتظار توافق' : '— pending agreement')}</span>
              </p>
              {trackResult.rejectReason && (
                <p className="text-red-600">{fa ? 'دلیل رد:' : 'Reject reason:'} {trackResult.rejectReason}</p>
              )}
              <p className="text-[10px] text-muted-foreground">{STATUS_STEPS.map((s) => s.fa).join(' ← ')}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="mt-6 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setView('trust')}>{t('trustTitle', lang)}</Button>
        <Button variant="ghost" onClick={() => setView('home')}>{fa ? 'بازگشت به خانه' : 'Back home'}</Button>
      </div>
    </div>
  );
}
