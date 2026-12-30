'use client';

// ─── پیام ۵۱: درگاه واقعی فقط — جایگزین دیالوگ شبیه‌سازی شاپرک/شتاب ──────────
// دو مسیر مجاز: ۱) ریدایرکت واقعی به درگاه PSP (زیبال/زرین‌پال) با verify سمت سرور
//               ۲) رسید کارت‌به‌کارت با تأیید دستی ادمین
// اگر مرچنت واقعی تنظیم نشده باشد، فقط مسیر کارت‌به‌کارت پیشنهاد می‌شود و پیام
// شفاف نمایش داده می‌شود. هیچ چرخهٔ کارت/رمز/OTP ساختگی وجود ندارد.
import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, ShieldCheck, Landmark, Check, Info } from 'lucide-react';
import { toast } from 'sonner';
import { t, type Lang } from './i18n';
import { money } from './util';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  code: string;
  mobile: string;
  amount: number;
  lang: Lang;
  /** پس از پرداخت موفق درگاه (RRN) یا ثبت رسید کارت‌به‌کارت صدا زده می‌شود */
  onSuccess: (rrn: string | null, method: 'GATEWAY' | 'CARD_TRANSFER') => void;
}

interface PspStatus { psp: string | null; pspName?: string; configured: boolean; message?: string }

export default function RealPayDialog({ open, onOpenChange, code, mobile, amount, lang, onSuccess }: Props) {
  const [status, setStatus] = useState<PspStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [rrn, setRrn] = useState('');

  useEffect(() => {
    if (!open) { setRrn(''); return; }
    setStatus(null);
    fetch('/api/payments')
      .then((r) => r.json())
      .then((d: { psp?: string | null; pspName?: string; configured?: boolean; message?: string }) => {
        setStatus({ psp: d.psp ?? null, pspName: d.pspName, configured: !!d.configured, message: d.message });
      })
      .catch(() => setStatus({ psp: null, configured: false }));
  }, [open]);

  async function startGateway() {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'gateway-start', code, mobile }),
      });
      const d = await res.json();
      if (!res.ok || !d.redirectUrl) throw new Error(d.message ?? t('errGeneric', lang));
      window.location.href = d.redirectUrl; // ریدایرکت واقعی — پس از callback به /pay-result برمی‌گردد
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('errGeneric', lang));
      setBusy(false);
    }
  }

  async function submitCard() {
    if (busy) return;
    if (rrn.trim().length < 6) {
      toast.error(lang === 'fa' ? 'شمارهٔ پیگیری واریز را وارد کنید' : 'Enter the transfer tracking number');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/payments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'card-submit', code, mobile, rrn: rrn.trim() }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.message ?? t('errGeneric', lang));
      toast.success(t('transferWait', lang));
      onSuccess(rrn.trim(), 'CARD_TRANSFER');
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('errGeneric', lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-3xl">
        <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
          <ShieldCheck className="h-5 w-5 text-primary" />
          پرداخت سفارش <span className="ltr-num" dir="ltr">{code}</span>
        </DialogTitle>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-center">
          <p className="text-xs text-muted-foreground">مبلغ قابل پرداخت</p>
          <p className="ltr-num text-xl font-black text-emerald-600 dark:text-emerald-400" dir="ltr">{money(amount, lang)}</p>
        </div>

        {status === null ? (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="space-y-4">
            {status.configured && status.psp ? (
              <div className="space-y-2">
                <Button className="w-full font-extrabold" disabled={busy} onClick={startGateway}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  انتقال به درگاه پرداخت واقعی{status.pspName ? ` — ${status.pspName}` : ''}
                </Button>
                <p className="text-center text-[10px] leading-4 text-muted-foreground">
                  پرداخت در محیط امن بانکی انجام می‌گیرد؛ اطلاعات کارت شما نزد چیزی‌نی ذخیره نمی‌شود.
                </p>
              </div>
            ) : (
              <p className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-6 text-amber-700 dark:text-amber-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                {status.message ?? 'درگاه پرداخت آنلاین فعال نیست — با کارت‌به‌کارت پرداخت کنید.'}
              </p>
            )}

            <div className="space-y-2 rounded-xl border bg-secondary/40 p-3">
              <p className="flex items-center gap-1.5 text-xs font-extrabold"><Landmark className="h-4 w-4" /> پرداخت کارت‌به‌کارت</p>
              <p className="text-[11px] leading-5 text-muted-foreground">
                مبلغ را به حساب شرکت واریز کنید و شمارهٔ پیگیری واریز را ثبت کنید — پس از تأیید ادمین، سفارش پرداخت‌شده می‌شود.
              </p>
              <Label htmlFor="realpay-rrn" className="text-xs">شمارهٔ پیگیری واریز</Label>
              <Input
                id="realpay-rrn"
                dir="ltr"
                className="ltr-num text-start"
                value={rrn}
                onChange={(e) => setRrn(e.target.value)}
                placeholder="مثلاً 123456789"
              />
              <Button variant="outline" className="w-full font-bold" disabled={busy} onClick={submitCard}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                ثبت رسید واریز
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
