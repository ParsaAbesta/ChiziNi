import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// ─── پیام ۵۷ (۱۴۰۵/۱۰/۱۲ — دستور مالک): «پیام‌رسان درست کار نمی‌کند» ─────────
// ریشهٔ مشکل: ابزار «پیام‌رسان انبوه» (/tools/bulk-sms) کاملاً مرورگری است و
// API پنل‌های پیامک (کاوه‌نگار/ملی‌پیامک/SMS.ir/Twilio) درخواست مستقیم از
// مرورگر را با خطای CORS رد می‌کند؛ در نتیجه هر ارسال واقعی شکست می‌خورد.
// راه‌حل: پروکسی داخلی سمت سرور روی همان هاست — Worker خروجی را از سرور به
// مقصد می‌فرستد (بدون محدودیت CORS مرورگر) و پاسخ را برمی‌گرداند.
// امنیت: فقط میزبان‌های رسمیِ داخل فهرست سفید مجازند تا این مسیر به‌عنوان
// پروکسی باز (open proxy) قابل سوءاستفاده نباشد.

const ALLOWED_HOSTS = new Set([
  'api.kavenegar.com', // کاوه‌نگار
  'rest.payamak-panel.com', // ملی‌پیامک
  'api.sms.ir', // SMS.ir
  'api.twilio.com', // Twilio
]);

const FORWARD_HEADERS = ['content-type', 'x-api-key', 'authorization'];
const TIMEOUT_MS = 20_000;

/** POST/GET /api/tools/sms-proxy?url=<encoded-target>
 *  متد، هدرهای ضروری و بدنهٔ درخواست عیناً به مقصد بازارسال می‌شود. */
async function forward(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('url');
  if (!target) {
    return NextResponse.json({ ok: false, error: 'پارامتر url لازم است' }, { status: 400 });
  }
  let u: URL;
  try {
    u = new URL(target);
  } catch {
    return NextResponse.json({ ok: false, error: 'نشانی مقصد نامعتبر است' }, { status: 400 });
  }
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) {
    return NextResponse.json(
      { ok: false, error: 'میزبان مقصد در فهرست سفید پروکسی پیامک نیست' },
      { status: 403 },
    );
  }
  const method = req.method === 'POST' ? 'POST' : 'GET';
  const headers: Record<string, string> = {};
  for (const h of FORWARD_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers[h] = v;
  }
  const body = method === 'POST' ? await req.text() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(u.toString(), {
      method,
      headers,
      body: body || undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
  } catch (e) {
    const msg = e instanceof Error && e.name === 'TimeoutError' ? 'مهلت پاسخ پنل پیامک تمام شد' : 'اتصال به پنل پیامک برقرار نشد';
    return NextResponse.json({ ok: false, error: msg }, { status: 502 });
  }
  const text = await upstream.text().catch(() => '');
  return new NextResponse(text, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Sms-Proxy': 'chizini',
    },
  });
}

export async function GET(req: NextRequest) {
  return forward(req);
}

export async function POST(req: NextRequest) {
  return forward(req);
}
