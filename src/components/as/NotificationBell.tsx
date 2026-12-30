'use client';

// ─── پیام ۵۱: زنگ اعلان پنل‌ها (ADMIN / HAMKAR) ─────────────────────────────
// polling سبک هر ۳۰ ثانیه، شمارندهٔ نخوانده‌ها، فهرست ۳۰ اعلان آخر،
// علامت‌گذاری تک‌تک یا «همه خوانده شد». خودکار با هر رویداد مهم (سفارش، پرداخت،
// امنیت، موجودی) پر می‌شود؛ ادمین از تب «امنیت»/تنظیمات اعلان دستی هم می‌فرستد.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, CheckCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface NotifItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  createdAt: string;
}

const KIND_FA: Record<string, string> = {
  ORDER: 'سفارش',
  PAYMENT: 'پرداخت',
  SECURITY: 'امنیت',
  STOCK: 'موجودی',
  MESSAGE: 'پیام',
  SYSTEM: 'سیستم',
};

const KIND_CLS: Record<string, string> = {
  ORDER: 'bg-purple-500/15 text-purple-600 dark:text-purple-300 border-purple-500/40',
  PAYMENT: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/40',
  SECURITY: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/40',
  STOCK: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/40',
  MESSAGE: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/40',
  SYSTEM: 'bg-secondary text-muted-foreground border',
};

function faTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export default function NotificationBell({ dark = false }: { dark?: boolean }) {
  const [items, setItems] = useState<NotifItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications', { cache: 'no-store' });
      if (!res.ok) return;
      const d = await res.json();
      if (d?.ok) {
        setItems(d.items ?? []);
        setUnread(d.unread ?? 0);
      }
    } catch {
      // بی‌صدا — polling بعدی
    }
  }, []);

  useEffect(() => {
    load();
    const iv = setInterval(load, 30_000);
    return () => clearInterval(iv);
  }, [load]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  async function markRead(id: string) {
    await fetch('/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'read', id }) }).catch(() => {});
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, read: true } : x)));
    setUnread((u) => Math.max(0, u - (items.find((x) => x.id === id && !x.read) ? 1 : 0)));
  }

  async function markAll() {
    setLoading(true);
    try {
      await fetch('/api/notifications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'readAll' }) });
      setItems((xs) => xs.map((x) => ({ ...x, read: true })));
      setUnread(0);
      toast.success('همهٔ اعلان‌ها خوانده شد');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        aria-label="اعلان‌ها"
        onClick={() => { setOpen((o) => !o); if (!open) load(); }}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl border bg-background transition-colors hover:bg-secondary"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -left-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border border-orange-500/50 bg-orange-500 px-1 text-[10px] font-black text-white">
            {unread > 99 ? '۹۹+' : unread.toLocaleString('fa-IR')}
          </span>
        )}
      </button>

      {open && (
        <div className={`absolute left-0 top-11 z-50 w-80 max-w-[92vw] overflow-hidden rounded-2xl border shadow-xl ${dark ? 'border-white/10 bg-[#0b1512] text-white' : 'border bg-background'}`}>
          <div className={`flex items-center justify-between border-b px-3 py-2.5 ${dark ? 'border-white/10' : ''}`}>
            <p className="text-xs font-extrabold">اعلان‌ها {unread > 0 ? <span className="text-orange-500">({unread.toLocaleString('fa-IR')} نخوانده)</span> : null}</p>
            <button onClick={markAll} disabled={loading || unread === 0} className="flex items-center gap-1 text-[10px] font-bold text-primary hover:underline disabled:opacity-40">
              {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCheck className="h-3 w-3" />}
              همه خوانده شد
            </button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-3 py-8 text-center text-xs text-muted-foreground">هنوز اعلانی ندارید — رویدادهای مهم همین‌جا می‌آیند.</p>
            ) : (
              items.map((n) => (
                <div key={n.id} className={`border-b px-3 py-2.5 ${dark ? 'border-white/5' : ''} ${n.read ? 'opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-xs font-extrabold leading-5">
                        <span className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-black ${KIND_CLS[n.kind] ?? KIND_CLS.SYSTEM}`}>{KIND_FA[n.kind] ?? n.kind}</span>
                        <span className="truncate">{n.title}</span>
                      </p>
                      {n.body && <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{n.body}</p>}
                      <p className="mt-1 text-[10px] text-muted-foreground ltr-num" dir="rtl">{faTime(n.createdAt)}</p>
                    </div>
                    {!n.read && (
                      <button onClick={() => markRead(n.id)} aria-label="خوانده شد" className="mt-0.5 shrink-0 rounded-lg border p-1 hover:bg-secondary">
                        <Check className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
