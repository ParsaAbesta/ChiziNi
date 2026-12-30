import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loginAdmin, logoutAdmin, getSession, hashPass, changePassword } from '@/lib/adminAuth';
import { db } from '@/lib/db';
import { logActivity } from '@/lib/reports';
import { getSettings } from '@/lib/settings';
import { ensureBootstrap } from '@/lib/bootstrap';
import { logSecurity, loginLockStatus } from '@/lib/security';
import { notifyAdmins } from '@/lib/notify';

export const dynamic = 'force-dynamic';

const schema = z.object({
  username: z.string().trim().min(2).max(40),
  password: z.string().min(1).max(100),
});

/** ورود امن پنل مدیریتی — دو دسترسی: مالک (OWNER) و ادمین (ADMIN)
 *  پیام ۵۱: قفل ضد brute-force مبتنی بر دیتابیس + ثبت رویدادهای امنیتی + اعلان به پنل */
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'نام کاربری و رمز عبور الزامی است' }, { status: 400 });
  }
  const uname = parsed.data.username.trim().toLowerCase();
  try {
    // پیام ۵۱ — قفل حساب پس از ۵ شکست در ۱۵ دقیقه (ضد brute-force پایدار در همهٔ isolateها)
    const lock = await loginLockStatus(uname);
    if (lock.locked) {
      await logSecurity('LOCKOUT', { actor: uname, req, detail: `${lock.fails} شکست در پنجرهٔ ۱۵ دقیقه — قفل ${lock.remainingMin} دقیقه‌ای` });
      return NextResponse.json(
        { ok: false, message: `به‌دلیل تلاش‌های ناموفق مکرر، ورود این حساب ${lock.remainingMin} دقیقه قفل است` },
        { status: 429 }
      );
    }
    // v1.0.1: بوت‌استراپ ایدمپوتنت — ساخت مالک (OWNER) و ادمین (ADMIN) + OwnerCode
    await ensureBootstrap();
    // سازگاری: اگر هیچ کاربر پنلی وجود ندارد، مالک با رمز تنظیمات ساخته می‌شود
    const count = await db.adminUser.count();
    if (count === 0) {
      const s = await getSettings();
      if (parsed.data.password === s.ADMIN_PASSWORD) {
        await db.adminUser.create({
          data: { username: uname, role: 'OWNER', passHash: hashPass(parsed.data.password), displayName: 'مالک چیزی‌نی' },
        });
      }
    }
    const session = await loginAdmin(parsed.data.username, parsed.data.password);
    await logSecurity('LOGIN_OK', { actor: session.username, req, detail: `ورود موفق با دسترسی ${session.role}` });
    await logActivity('ADMIN', `ورود موفق پنل (${session.role === 'OWNER' ? 'مالک' : 'ادمین'})`, session.username);
    return NextResponse.json({ ok: true, role: session.role, displayName: session.displayName, username: session.username });
  } catch (err) {
    await logSecurity('LOGIN_FAIL', { actor: uname, req, detail: err instanceof Error ? err.message : 'رمز اشتباه' });
    const msg = err instanceof Error ? err.message : 'خطای ورود';
    // پیام ۵۱ — هر ۳ شکست پیاپی، اعلان امنیتی به پنل مدیریت
    try {
      const since = new Date(Date.now() - 15 * 60_000);
      const fails = await db.securityEvent.count({ where: { kind: 'LOGIN_FAIL', actor: uname, createdAt: { gte: since } } });
      if (fails > 0 && fails % 3 === 0) {
        await notifyAdmins('SECURITY', `تلاش مشکوک ورود به پنل — حساب «${uname}»`, `${fails} ورود ناموفق در ۱۵ دقیقهٔ اخیر ثبت شد. IP به‌صورت هش‌شده در تب «امنیت» ثبت است.`, '/admin');
      }
    } catch { /* اعلان هرگز ورود را نمی‌شکند */ }
    await logActivity('SYSTEM', 'تلاش ناموفق ورود پنل', uname);
    return NextResponse.json({ ok: false, message: msg }, { status: 401 });
  }
}

/** نشست فعلی — نقش و نام کاربر */
export async function GET() {
  const s = await getSession();
  if (!s) return NextResponse.json({ logged: false });
  return NextResponse.json({ logged: true, role: s.role, displayName: s.displayName, username: s.username });
}

export async function DELETE() {
  await logoutAdmin();
  return NextResponse.json({ ok: true });
}

/** تغییر رمز — مالک می‌تواند رمز هر دو را عوض کند؛ ادمین فقط رمز خودش */
export async function PATCH(req: Request) {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 });
  const body = await req.json().catch(() => null);
  const schema2 = z.object({
    target: z.enum(['OWNER', 'ADMIN']),
    newPassword: z.string().min(6).max(60),
  });
  const parsed = schema2.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: 'رمز جدید باید حداقل ۶ کاراکتر باشد' }, { status: 400 });
  }
  if (s.role !== 'OWNER') {
    return NextResponse.json({ error: 'FORBIDDEN', message: 'تغییر رمز فقط با دسترسی مالک مجاز است' }, { status: 403 });
  }
  const username = parsed.data.target === 'OWNER' ? 'owner' : 'admin';
  await changePassword(username, parsed.data.newPassword);
  await logActivity('ADMIN', `تغییر رمز ${parsed.data.target === 'OWNER' ? 'مالک' : 'ادمین'}`);
  await logSecurity('LOGIN_OK', { actor: s.username, detail: `تغییر رمز ${parsed.data.target} — همهٔ نشست‌ها باطل شد` });
  await notifyAdmins('SECURITY', `رمز ${parsed.data.target === 'OWNER' ? 'مالک' : 'ادمین'} تغییر کرد`, 'همهٔ نشست‌های فعال باطل می‌شوند؛ اگر شما این تغییر را انجام نداده‌اید فوراً تب «امنیت» را بررسی کنید.', '/admin');
  return NextResponse.json({ ok: true });
}
