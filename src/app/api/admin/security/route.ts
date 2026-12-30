import { NextResponse } from 'next/server';
import { getSession } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { logSecurity, purgeOldSecurityEvents } from '@/lib/security';
import { getSettings } from '@/lib/settings';

export const dynamic = 'force-dynamic';

// ─── پیام ۵۱: پنل نظارت بر امنیت — وضعیت و رویدادها برای ادمین/مالک ──────────
// GET  → آمار ۲۴ ساعت + آخرین رویدادهای امنیتی + آخرین لاگ فعالیت + پیکربندی امنیتی
// POST → { action: 'purge' } — پاک‌سازی رویدادهای قدیمی‌تر از ۳۰ روز (مالک)

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'ابتدا وارد پنل مدیریت شوید' }, { status: 401 });
  }
  const since24 = new Date(Date.now() - 24 * 3_600_000);
  const [fails24, ok24, locks24, payFails24, total, lastEvents, lastActivity, notifUnread, settings] = await Promise.all([
    db.securityEvent.count({ where: { kind: 'LOGIN_FAIL', createdAt: { gte: since24 } } }),
    db.securityEvent.count({ where: { kind: 'LOGIN_OK', createdAt: { gte: since24 } } }),
    db.securityEvent.count({ where: { kind: 'LOCKOUT', createdAt: { gte: since24 } } }),
    db.securityEvent.count({ where: { kind: 'PAY_FAIL', createdAt: { gte: since24 } } }),
    db.securityEvent.count(),
    db.securityEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
    db.activityLog.findMany({ orderBy: { createdAt: 'desc' }, take: 25 }),
    db.notification.count({ where: { audience: 'ADMIN', read: false } }),
    getSettings(),
  ]);
  const adminUsers = await db.adminUser.findMany({
    select: { username: true, role: true, active: true, lastLoginAt: true, displayName: true },
    orderBy: { role: 'asc' },
  });
  return NextResponse.json({
    ok: true,
    stats: {
      fails24, ok24, locks24, payFails24, total,
      unreadAdminNotifications: notifUnread,
    },
    events: lastEvents.map((e) => ({ id: e.id, kind: e.kind, actor: e.actor, ipHash: e.ipHash, ua: e.ua, detail: e.detail, createdAt: e.createdAt })),
    activity: lastActivity.map((a) => ({ id: a.id, actor: a.actor, action: a.action, detail: a.detail, createdAt: a.createdAt })),
    admins: adminUsers,
    config: {
      sessionTtlHours: 12,
      loginRateLimit: '۸ تلاش در دقیقه برای هر IP (middleware)',
      dbLockout: '۵ شکست در ۱۵ دقیقه → قفل حساب',
      apiRateLimit: '۲۴۰ POST در دقیقه برای هر IP',
      headers: ['CSP', 'HSTS', 'X-Frame-Options: DENY', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy', 'COOP'],
      pspConfigured: Boolean(process.env.ZIBAL_MERCHANT || settings.ZIBAL_MERCHANT || process.env.ZARINPAL_MERCHANT || settings.ZARINPAL_MERCHANT),
      version: settings.VERSION ?? '',
    },
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'ابتدا وارد پنل مدیریت شوید' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if ((body as { action?: string } | null)?.action === 'purge') {
    if (session.role !== 'OWNER') {
      return NextResponse.json({ error: 'FORBIDDEN', message: 'این عملیات فقط با دسترسی مالک مجاز است' }, { status: 403 });
    }
    const removed = await purgeOldSecurityEvents(30);
    await logSecurity('LOGIN_OK', { actor: session.username, detail: `پاک‌سازی ${removed} رویداد قدیمی‌تر از ۳۰ روز` });
    return NextResponse.json({ ok: true, removed });
  }
  return NextResponse.json({ error: 'INVALID_ACTION', message: 'درخواست نامعتبر است' }, { status: 400 });
}
