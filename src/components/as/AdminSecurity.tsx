'use client';

// ─── پیام ۵۱: تب «امنیت» پنل مدیریت — نظارت بر امنیت از تمام زوایا ──────────
// آمار ۲۴ ساعت (ورود ناموفق/موفق، قفل حساب، پرداخت ناموفق)، آخرین رویدادهای
// امنیتی با IP هش‌شده، آخرین لاگ فعالیت، پیکربندی امنیتی فعال، حساب‌های پنل،
// پاک‌سازی رویدادهای قدیمی (مالک) و ارسال اعلان دستی به پنل‌ها.
import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck, RefreshCw, Trash2, Send, Lock, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((d as { message?: string }).message ?? 'خطا');
  return d as T;
}

interface SecData {
  stats: { fails24: number; ok24: number; locks24: number; payFails24: number; total: number; unreadAdminNotifications: number };
  events: { id: string; kind: string; actor: string | null; ipHash: string | null; ua: string | null; detail: string | null; createdAt: string }[];
  activity: { id: string; actor: string; action: string; detail: string | null; createdAt: string }[];
  admins: { username: string; role: string; active: boolean; lastLoginAt: string | null; displayName: string }[];
  config: { sessionTtlHours: number; loginRateLimit: string; dbLockout: string; apiRateLimit: string; headers: string[]; pspConfigured: boolean; version: string };
}

const KIND_FA: Record<string, string> = {
  LOGIN_FAIL: 'ورود ناموفق',
  LOGIN_OK: 'ورود موفق',
  LOCKOUT: 'قفل حساب',
  RATE_LIMIT: 'نرخ محدود (۴۲۹)',
  PAY_FAIL: 'پرداخت ناموفق',
  SUSPECT: 'مشکوک',
};
const KIND_CLS: Record<string, string> = {
  LOGIN_FAIL: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/40',
  LOGIN_OK: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/40',
  LOCKOUT: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/40',
  RATE_LIMIT: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/40',
  PAY_FAIL: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/40',
  SUSPECT: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/40',
};

function faTime(iso: string | null): string {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }); } catch { return iso; }
}

export function SecurityTab({ role }: { role: 'OWNER' | 'ADMIN' }) {
  const [data, setData] = useState<SecData | null>(null);
  const [busy, setBusy] = useState(false);
  const [purging, setPurging] = useState(false);
  // اعلان دستی
  const [nAudience, setNAudience] = useState('ADMIN');
  const [nTitle, setNTitle] = useState('');
  const [nBody, setNBody] = useState('');
  const [nBusy, setNBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      setData(await api<SecData>('/api/admin/security'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function purge() {
    setPurging(true);
    try {
      const r = await api<{ removed: number }>('/api/admin/security', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'purge' }) });
      toast.success(`${r.removed.toLocaleString('fa-IR')} رویداد قدیمی پاک شد`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا');
    } finally {
      setPurging(false);
    }
  }

  async function sendNotify() {
    if (!nTitle.trim()) { toast.error('عنوان اعلان را بنویسید'); return; }
    setNBusy(true);
    try {
      await fetch('/api/notifications', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audience: nAudience, title: nTitle.trim(), body: nBody.trim() }) });
      toast.success('اعلان ارسال شد');
      setNTitle(''); setNBody('');
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'خطا');
    } finally {
      setNBusy(false);
    }
  }

  if (!data) {
    return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  const cards = [
    { label: 'ورود ناموفق (۲۴ ساعت)', v: data.stats.fails24, cls: 'text-orange-600 dark:text-orange-300 border-orange-500/40 bg-orange-500/10' },
    { label: 'ورود موفق (۲۴ ساعت)', v: data.stats.ok24, cls: 'text-emerald-600 dark:text-emerald-300 border-emerald-500/40 bg-emerald-500/10' },
    { label: 'قفل حساب (۲۴ ساعت)', v: data.stats.locks24, cls: 'text-purple-600 dark:text-purple-300 border-purple-500/40 bg-purple-500/10' },
    { label: 'پرداخت ناموفق (۲۴ ساعت)', v: data.stats.payFails24, cls: 'text-orange-600 dark:text-orange-300 border-orange-500/40 bg-orange-500/10' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-extrabold"><ShieldCheck className="h-4 w-4 text-primary" /> نظارت بر امنیت</p>
        <div className="flex items-center gap-2">
          {role === 'OWNER' && (
            <Button size="sm" variant="outline" className="gap-1" disabled={purging} onClick={purge}>
              {purging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} پاک‌سازی قدیمی‌ها
            </Button>
          )}
          <Button size="sm" variant="outline" className="gap-1" onClick={load} disabled={busy}>
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> بروزرسانی
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className={`rounded-xl border p-3 text-center ${c.cls}`}>
            <p className="ltr-num text-2xl font-black" dir="rtl">{c.v.toLocaleString('fa-IR')}</p>
            <p className="mt-1 text-[10px] font-bold leading-4">{c.label}</p>
          </div>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-2 p-4">
          <p className="text-xs font-extrabold">پیکربندی فعال</p>
          <div className="grid gap-1.5 text-[11px] leading-5 text-muted-foreground sm:grid-cols-2">
            <p>مدت نشست پنل: <b>{data.config.sessionTtlHours.toLocaleString('fa-IR')} ساعت</b></p>
            <p>محدودیت ورود: <b>{data.config.loginRateLimit}</b></p>
            <p>قفل پایگاه‌داده‌ای: <b>{data.config.dbLockout}</b></p>
            <p>محدودیت کل API: <b>{data.config.apiRateLimit}</b></p>
            <p className="sm:col-span-2">هدرهای امنیتی: <b>{data.config.headers.join(' • ')}</b></p>
            <p>درگاه واقعی: <b>{data.config.pspConfigured ? 'تنظیم‌شده ✓' : 'تنظیم نشده — پرداخت فقط کارت‌به‌کارت'}</b></p>
            <p>نسخه: <b className="ltr-num" dir="ltr">{data.config.version}</b></p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold"><UserCheck className="h-4 w-4" /> حساب‌های پنل</p>
          <div className="space-y-1.5">
            {data.admins.map((a) => (
              <div key={a.username} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-secondary/40 px-3 py-2 text-xs">
                <span className="font-bold">{a.displayName} <span className="ltr-num text-muted-foreground" dir="ltr">({a.username})</span></span>
                <span className="flex items-center gap-2">
                  <Badge variant={a.role === 'OWNER' ? 'default' : 'secondary'}>{a.role === 'OWNER' ? 'مالک' : 'ادمین'}</Badge>
                  <span className="text-[10px] text-muted-foreground">آخرین ورود: {faTime(a.lastLoginAt)}</span>
                  {a.active ? null : <Badge variant="destructive">غیرفعال</Badge>}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <p className="mb-2 text-xs font-extrabold">رویدادهای امنیتی اخیر ({data.stats.total.toLocaleString('fa-IR')} کل)</p>
          <div className="max-h-72 space-y-1.5 overflow-y-auto">
            {data.events.length === 0 && <p className="rounded-xl border border-dashed p-4 text-center text-xs text-muted-foreground">هنوز رویدادی ثبت نشده است.</p>}
            {data.events.map((e) => (
              <div key={e.id} className="rounded-xl border bg-secondary/30 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${KIND_CLS[e.kind] ?? KIND_CLS.SUSPECT}`}>{KIND_FA[e.kind] ?? e.kind}</span>
                  <span className="text-[10px] text-muted-foreground ltr-num" dir="rtl">{faTime(e.createdAt)}</span>
                </div>
                <p className="mt-1 leading-5">
                  {e.actor ? <b>حساب: <span className="ltr-num" dir="ltr">{e.actor}</span></b> : null}
                  {e.ipHash ? <> · IP هش‌شده: <span className="ltr-num font-bold" dir="ltr">{e.ipHash}</span></> : null}
                </p>
                {e.detail && <p className="mt-0.5 text-[11px] leading-5 text-muted-foreground">{e.detail}</p>}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4">
          <p className="mb-2 text-xs font-extrabold">آخرین فعالیت‌های سیستم</p>
          <div className="max-h-64 space-y-1 overflow-y-auto text-[11px] leading-5">
            {data.activity.map((a) => (
              <p key={a.id} className="rounded-lg bg-secondary/30 px-2 py-1.5">
                <b className="text-[10px]">{a.actor}</b> · {a.action}{a.detail ? <> — <span className="text-muted-foreground">{a.detail}</span></> : null}
                <span className="ms-2 text-[10px] text-muted-foreground ltr-num" dir="rtl">{faTime(a.createdAt)}</span>
              </p>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-2 p-4">
          <p className="flex items-center gap-1.5 text-xs font-extrabold"><Send className="h-4 w-4" /> ارسال اعلان دستی به پنل‌ها</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <Label className="text-xs">مخاطب</Label>
              <Select value={nAudience} onValueChange={setNAudience}>
                <SelectTrigger className="text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">پنل مدیریت</SelectItem>
                  <SelectItem value="HAMKAR">پنل همکاران</SelectItem>
                  <SelectItem value="ALL">هر دو پنل</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">عنوان</Label>
              <Input className="text-xs" value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="مثلاً: تذکر دربارهٔ قیمت‌های جدید" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">متن (اختیاری)</Label>
            <Textarea className="min-h-16 text-xs" value={nBody} onChange={(e) => setNBody(e.target.value)} />
          </div>
          <Button className="w-full font-bold" disabled={nBusy} onClick={sendNotify}>
            {nBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} ارسال اعلان
          </Button>
        </CardContent>
      </Card>

      <p className="flex items-center gap-1.5 text-[10px] leading-5 text-muted-foreground">
        <Lock className="h-3 w-3" />
        IP خام هرگز ذخیره نمی‌شود — فقط هش یک‌طرفه. رویدادهای قدیمی‌تر از ۳۰ روز با «پاک‌سازی» حذف می‌شوند.
      </p>
    </div>
  );
}
