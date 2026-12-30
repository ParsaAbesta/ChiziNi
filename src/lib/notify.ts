// ─── پیام ۵۱: مرکز اعلان‌ها (نوتیفیکیشن پنل‌ها) ─────────────────────────────
// هر رویداد مهم (سفارش، پرداخت، امنیت، موجودی) یک Notification برای مخاطبان
// «ADMIN» (پنل مدیریت) یا «HAMKAR» (پنل همکار) می‌سازد. زنگ اعلان در سربرگ هر
// پنل با polling سبک (۳۰ ثانیه) آن را نشان می‌دهد.
// fire-and-forget: شکست ثبت اعلان هرگز جریان اصلی را نمی‌شکند.
import { db } from '@/lib/db';

export type NotifyAudience = 'ADMIN' | 'HAMKAR' | 'ALL';
export type NotifyKind = 'ORDER' | 'PAYMENT' | 'SECURITY' | 'STOCK' | 'MESSAGE' | 'SYSTEM';

export async function notify(audience: NotifyAudience, kind: NotifyKind, title: string, body?: string, link?: string): Promise<void> {
  try {
    const targets: ('ADMIN' | 'HAMKAR')[] = audience === 'ALL' ? ['ADMIN', 'HAMKAR'] : [audience];
    await db.notification.createMany({
      data: targets.map((a) => ({ audience: a, kind, title, body: body ?? null, link: link ?? null })),
    });
  } catch {
    // اعلان هرگز نباید عملیات اصلی را ناموفق کند
  }
}

/** اعلان برای پنل مدیریت */
export async function notifyAdmins(kind: NotifyKind, title: string, body?: string, link?: string): Promise<void> {
  await notify('ADMIN', kind, title, body, link);
}

/** اعلان برای پنل همکار */
export async function notifyHamkar(kind: NotifyKind, title: string, body?: string, link?: string): Promise<void> {
  await notify('HAMKAR', kind, title, body, link);
}
