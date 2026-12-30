import { NextResponse } from 'next/server';
import { getSession } from '@/lib/adminAuth';
import { getPartnerSession } from '@/lib/partnerAuth';
import { db } from '@/lib/db';
import { notify } from '@/lib/notify';
import { logActivity } from '@/lib/reports';

export const dynamic = 'force-dynamic';

// ─── پیام ۵۱: مرکز اعلان‌ها — خواندن و علامت‌گذاری برای پنل‌ها ───────────────
// GET    → ۳۰ اعلان آخر مخاطبِ فراخوان (ADMIN با نشست پنل، HAMKAR با نشست همکار)
// POST   → { action: 'read', id } | { action: 'readAll' }
// PUT    → ارسال اعلان دستی از پنل مدیریت { audience, title, body, kind }

async function audienceOf(): Promise<{ audience: 'ADMIN' | 'HAMKAR'; name: string } | null> {
  const admin = await getSession();
  if (admin) return { audience: 'ADMIN', name: admin.displayName };
  const partner = await getPartnerSession();
  if (partner) return { audience: 'HAMKAR', name: partner.fullName };
  return null;
}

export async function GET() {
  const who = await audienceOf();
  if (!who) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'ابتدا وارد پنل شوید' }, { status: 401 });
  }
  const [items, unread] = await Promise.all([
    db.notification.findMany({ where: { audience: who.audience }, orderBy: { createdAt: 'desc' }, take: 30 }),
    db.notification.count({ where: { audience: who.audience, read: false } }),
  ]);
  return NextResponse.json({
    ok: true,
    audience: who.audience,
    unread,
    items: items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, link: n.link, read: n.read, createdAt: n.createdAt })),
  });
}

export async function POST(req: Request) {
  const who = await audienceOf();
  if (!who) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'ابتدا وارد پنل شوید' }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const action = (body as { action?: string }).action;
  if (action === 'read') {
    const id = String((body as { id?: string }).id ?? '');
    if (!id) return NextResponse.json({ error: 'INVALID_INPUT', message: 'شناسهٔ اعلان لازم است' }, { status: 400 });
    await db.notification.updateMany({ where: { id, audience: who.audience }, data: { read: true } });
    return NextResponse.json({ ok: true });
  }
  if (action === 'readAll') {
    await db.notification.updateMany({ where: { audience: who.audience, read: false }, data: { read: true } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: 'INVALID_ACTION', message: 'درخواست نامعتبر است' }, { status: 400 });
}

/** ارسال اعلان دستی — فقط از پنل مدیریت (خبر/تذکر برای همکاران یا ادمین‌ها) */
export async function PUT(req: Request) {
  const admin = await getSession();
  if (!admin) {
    return NextResponse.json({ error: 'UNAUTHORIZED', message: 'ابتدا وارد پنل مدیریت شوید' }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const b = body as { audience?: string; title?: string; body?: string; kind?: string } | null;
  if (!b?.title || !b.title.trim()) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'عنوان اعلان الزامی است' }, { status: 400 });
  }
  const audience = (b.audience === 'HAMKAR' || b.audience === 'ALL') ? b.audience : 'ADMIN';
  const kind = (b.kind === 'ORDER' || b.kind === 'PAYMENT' || b.kind === 'STOCK' || b.kind === 'MESSAGE') ? b.kind : 'SYSTEM';
  await notify(audience as 'ADMIN' | 'HAMKAR' | 'ALL', kind, b.title.trim().slice(0, 120), b.body?.trim().slice(0, 500), undefined);
  await logActivity('ADMIN', `اعلان دستی برای ${audience}`, b.title.trim().slice(0, 120));
  return NextResponse.json({ ok: true });
}
