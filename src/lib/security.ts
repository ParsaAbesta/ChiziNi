// ─── پیام ۵۱: نظارت بر امنیت (پنل امنیت ادمین) ──────────────────────────────
// رویدادهای امنیتی (ورود ناموفق، قفل حساب، ۴۲۹ نرخ محدود، پرداخت ناموفق مشکوک)
// در SecurityEvent ثبت می‌شوند؛ IP هرگز خام ذخیره نمی‌شود (هش یک‌طرفهٔ کوتاه،
// همان سیاست GeoLog). پنل «امنیت» در پنل مدیریت همین رکوردها را نشان می‌دهد.
import { createHash } from 'crypto';
import { db } from '@/lib/db';

export function hashClientIp(ip: string): string {
  return createHash('sha256').update(`chizini-sec::${ip}`).digest('hex').slice(0, 12);
}

export function clientIpOf(req: Request): string {
  const xff = req.headers.get('x-forwarded-for') ?? '';
  return (xff.split(',')[0] ?? '').trim() || req.headers.get('cf-connecting-ip') || '0.0.0.0';
}

export type SecEventKind = 'LOGIN_FAIL' | 'LOGIN_OK' | 'LOCKOUT' | 'RATE_LIMIT' | 'PAY_FAIL' | 'SUSPECT';

/** ثبت رویداد امنیتی — fire-and-forget (هرگز جریان اصلی را نمی‌شکند) */
export async function logSecurity(kind: SecEventKind, opts?: { actor?: string; req?: Request; detail?: string }): Promise<void> {
  try {
    await db.securityEvent.create({
      data: {
        kind,
        actor: opts?.actor ?? null,
        ipHash: opts?.req ? hashClientIp(clientIpOf(opts.req)) : null,
        ua: opts?.req ? (opts.req.headers.get('user-agent') ?? '').slice(0, 180) : null,
        detail: opts?.detail ?? null,
      },
    });
  } catch {
    // ثبت امنیتی هرگز نباید مسیر اصلی را ناموفق کند
  }
}

/**
 * قفل سخت‌گیرانهٔ ورود پنل: بیش از maxFails شکست در پنجرهٔ windowMin دقیقه
 * برای همان کاربر → تا پایان پنجره قفل. نتیجه: { locked, remainingMin }
 */
export async function loginLockStatus(username: string, windowMin = 15, maxFails = 5): Promise<{ locked: boolean; remainingMin: number; fails: number }> {
  const since = new Date(Date.now() - windowMin * 60_000);
  const fails = await db.securityEvent.count({
    where: { kind: 'LOGIN_FAIL', actor: username.toLowerCase(), createdAt: { gte: since } },
  });
  if (fails >= maxFails) {
    const last = await db.securityEvent.findFirst({
      where: { kind: 'LOGIN_FAIL', actor: username.toLowerCase() },
      orderBy: { createdAt: 'desc' },
    });
    const remainingMin = last ? Math.max(1, Math.ceil((last.createdAt.getTime() + windowMin * 60_000 - Date.now()) / 60_000)) : windowMin;
    return { locked: true, remainingMin, fails };
  }
  return { locked: false, remainingMin: 0, fails };
}

/** پاک‌سازی رویدادهای قدیمی‌تر از N روز (نگهداری سبک پایگاه‌داده) */
export async function purgeOldSecurityEvents(days = 30): Promise<number> {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const r = await db.securityEvent.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return r.count;
}
