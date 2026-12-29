'use client';

// ─── پیام ۵۰ (۱۴۰۵/۱۰/۱۰) — دکمهٔ راهنمای هر بخش ────────────────────────────
// دستور مالک: «بدون توضیحات اضافه، برای هر بخش دکمه راهنما جهت سهولت از استفاده بگذار.»
// یک دکمهٔ کوچک «؟» در سرصفحهٔ هر بخش؛ با کلیک، راهنمای کوتاه و کاربردی همان بخش
// در یک دیالوگ شیشه‌ای برند باز می‌شود — بدون شلوغ‌کردن ظاهر صفحه.
// رنگ دکمه: بنفش برند (لایهٔ ویژه) در سرصفحه‌های معمولی؛ سفید شیشه‌ای روی هیروهای گرادیانی.

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { CircleHelp } from 'lucide-react';
import { useAs } from './store';

export type HelpView =
  | 'home' | 'services' | 'sg' | 'products' | 'own' | 'market' | 'invest'
  | 'fund' | 'order' | 'track' | 'join' | 'hamkar' | 'stores' | 'trust' | 'contact';

/** نقطه‌های سه‌رنگ برند — چرخش سبز/بنفش/نارنجی برای هر بند راهنما */
const DOT = ['bg-brand-green', 'bg-brand-purple', 'bg-brand-orange'];

const HELP: Record<HelpView, { fa: { title: string; sub: string; items: string[] }; en: { title: string; sub: string; items: string[] } }> = {
  home: {
    fa: {
      title: 'راهنمای خانهٔ چیزی‌نی',
      sub: 'از اینجا به همهٔ میزها و خدمات هلدینگ دسترسی دارید.',
      items: [
        'کارت‌های زیر بنر، ورودی میز خدمات، کالا، سرمایه‌گذاری و صندوق هستند.',
        'جستجوی سراسری، هر خدمت و کالا را با قیمت در یک خط پیدا می‌کند.',
        'منوی «بیشتر» بالای صفحه، پیگیری سفارش، پنل همکار و راهنما را دارد.',
        'برای سفارش، خدمت یا کالای دلخواه را باز کنید و «افزودن» را بزنید.',
      ],
    },
    en: {
      title: 'ChiziNi home guide',
      sub: 'Your gateway to every desk of the holding.',
      items: [
        'The cards below the hero open Services, Goods, Investment and the Fund.',
        'Global search finds any service or product with its price in one line.',
        'The “More” menu in the header holds Order tracking, Partner panel and Help.',
        'To order, open a service or product and tap “Add”.',
      ],
    },
  },
  services: {
    fa: {
      title: 'راهنمای میز خدمات',
      sub: 'بیش از ۹۵۰ خدمت در ۱۶ دسته — از تعمیرات تا ساختمان و فناوری.',
      items: [
        'با جستجو یا انتخاب دسته، خدمت موردنظر را پیدا کنید.',
        'فلش کنار هر دسته زیرگروه‌ها را باز می‌کند؛ قیمت فقط در ریز جزئیات است.',
        'با «افزودن» چند خدمت را در سبد جمع کنید و سفارش را ثبت کنید.',
        'دکمهٔ استعلام کنار هر خدمت، قیمت روز را برایتان می‌گیرد.',
        'قیمت‌ها به‌دلیل نوسان بازار تقریبی‌اند؛ ملاک، پیش‌فاکتور سفارش است.',
      ],
    },
    en: {
      title: 'Services desk guide',
      sub: '950+ services in 16 categories — repairs to construction and tech.',
      items: [
        'Find a service via search or by picking a category.',
        'The arrow next to each category opens subgroups; prices live in the fine details.',
        'Use “Add” to collect several services, then place your order.',
        'The inquiry button next to each service fetches today’s price.',
        'Prices are approximate due to market swings; the proforma is authoritative.',
      ],
    },
  },
  sg: {
    fa: {
      title: 'راهنمای سفارش‌گیر چیزینی',
      sub: 'ثبت سفارش ترکیبی خدمات، ریزخدمات و کالا با فاکتور شفاف.',
      items: [
        'ابتدا حالت کامل (کاتالوگ سفارش‌گیر) یا خدمات پایه را انتخاب کنید.',
        'آیتم‌ها را به سبد اضافه کنید؛ تعداد و تخفیف در فاکتور اعمال می‌شود.',
        'مشخصات و آدرس را کامل کنید تا فاکتور روی سرور ساخته شود.',
        'کد SG-XXXXXX را نگه دارید؛ با شمارهٔ تماس می‌توانید پیگیری کنید.',
      ],
    },
    en: {
      title: 'ChiziNi Order guide',
      sub: 'Mixed orders of services, sub-services and goods with a clear invoice.',
      items: [
        'Pick the full SG catalog or basic services first.',
        'Add items to the cart; quantity and discounts apply to the invoice.',
        'Complete your details so the server builds the invoice.',
        'Keep the SG-XXXXXX code; track it with your phone number.',
      ],
    },
  },
  products: {
    fa: {
      title: 'راهنمای میز کالا',
      sub: 'خرید کالای دیجیتال و لوازم خانگی با موجودی به‌روز.',
      items: [
        'تب «کالاها» موجودی و قیمت هر قلم را نشان می‌دهد.',
        'برچسب موجودی: سبز = موجودی خوب، نارنجی = کم؛ «سفارشی» یعنی با استعلام تأمین می‌شود.',
        'با «سفارش» کالا به جادوگر سفارش می‌رود؛ افزودنی پرداخت فقط در مرحلهٔ پرداخت است.',
        'دکمهٔ استعلام کنار هر کالا، قیمت روز را می‌گیرد.',
      ],
    },
    en: {
      title: 'Goods desk guide',
      sub: 'Digital goods and home appliances with live stock.',
      items: [
        'The “Goods” tab shows stock and price per item.',
        'Stock badge: green = healthy, orange = low; “On request” means sourced after inquiry.',
        '“Order” sends the item to the order wizard; checkout markup applies at payment only.',
        'The inquiry button next to each item fetches today’s price.',
      ],
    },
  },
  own: {
    fa: {
      title: 'راهنمای تولیدات ما',
      sub: 'نرم‌افزارها و تولیدات اختصاصی چیزی‌نی.',
      items: [
        'هر محصول با توضیح و لینک دانلود نمایش داده می‌شود.',
        'تحویل دیجیتال است و هزینهٔ پیک ندارد.',
        'برای نصب و راه‌اندازی، از میز خدمات سفارش ثبت کنید.',
      ],
    },
    en: {
      title: 'Our products guide',
      sub: 'ChiziNi in-house software and products.',
      items: [
        'Each product shows its description and download link.',
        'Delivery is digital — no courier fee.',
        'For setup and installation, place an order on the services desk.',
      ],
    },
  },
  market: {
    fa: {
      title: 'راهنمای ترمینال بازار',
      sub: 'نرخ لحظه‌ای ارز، طلا و سکه برای تصمیم‌گیری بهتر.',
      items: [
        'نرخ‌ها در سه گروه آمده‌اند و درصدِ تغییر نسبت به قبل دارند.',
        'دکمهٔ «بروزرسانی» نرخ‌ها را تازه می‌کند.',
        'مبنای قیمت‌گذاری کالاهای میز کالا، همین نرخ‌های روز بازار است.',
      ],
    },
    en: {
      title: 'Market terminal guide',
      sub: 'Live rates of currency, gold and coins for better decisions.',
      items: [
        'Rates appear in three groups, each with its change percentage.',
        'The “Refresh” button fetches the freshest rates.',
        'Goods-desk pricing is anchored to these daily market rates.',
      ],
    },
  },
  invest: {
    fa: {
      title: 'راهنمای سرمایه‌گذاری',
      sub: 'اعلام آماده‌به‌کار همکاری سرمایه‌گذاری با چیزی‌نی.',
      items: [
        'نام، تماس و بازهٔ سرمایه را ثبت کنید؛ کارشناسان تماس می‌گیرند.',
        'این فرم درخواست همکاری است، نه پرداخت — هیچ مبلغی گرفته نمی‌شود.',
        'جزئیات پروژه‌ها پس از تماس و توافق، رسمی ارائه می‌شود.',
      ],
    },
    en: {
      title: 'Investment guide',
      sub: 'Declare your readiness to invest alongside ChiziNi.',
      items: [
        'Register your name, contact and investment range; our team calls you.',
        'This form is a cooperation request, not a payment — nothing is charged.',
        'Project details are shared formally after the call and agreement.',
      ],
    },
  },
  fund: {
    fa: {
      title: 'راهنمای صندوق',
      sub: 'حمایت مالی یا مشارکت در اهداف صندوق چیزی‌نی.',
      items: [
        'دو مسیر دارید: «حمایت» برای کمک و «مشارکت» برای ایده و منابع.',
        'اهداف صندوق بالای فرم آمده است؛ پیام شما به مدیران می‌رسد.',
        'همهٔ مشارکت‌ها با رسید و پیگیری رسمی ثبت می‌شود.',
      ],
    },
    en: {
      title: 'Fund guide',
      sub: 'Support or contribute to the ChiziNi fund goals.',
      items: [
        'Two paths: “Support” for donations, “Contribute” for ideas and resources.',
        'The fund goals are listed above the form; your message reaches the managers.',
        'Every contribution is recorded with a receipt and tracking.',
      ],
    },
  },
  order: {
    fa: {
      title: 'راهنمای ثبت سفارش',
      sub: 'پنج مرحله: خدمات، مشخصات، نحوهٔ انجام، پیش‌فاکتور و پرداخت.',
      items: [
        'در مرحلهٔ خدمات، از کاتالوگ کامل سفارش‌گیر یا خدمات پایه انتخاب کنید.',
        'در پیش‌فاکتور، ریز محاسبهٔ قیمت شفاف نمایش داده می‌شود.',
        'پرداخت فقط به حساب‌های رسمی چیزی‌نی انجام می‌شود.',
        'پس از پرداخت، کد رهگیری CN-XXXXXX می‌گیرید.',
      ],
    },
    en: {
      title: 'Order wizard guide',
      sub: 'Five steps: services, details, mode, proforma and payment.',
      items: [
        'Pick items from the full SG catalog or basic services.',
        'The proforma shows the full itemized calculation transparently.',
        'Payment goes only to official ChiziNi accounts.',
        'After payment you receive an CN-XXXXXX tracking code.',
      ],
    },
  },
  track: {
    fa: {
      title: 'راهنمای پیگیری سفارش',
      sub: 'وضعیت لحظه‌ای سفارش با کد رهگیری و شمارهٔ تماس.',
      items: [
        'کد CN-XXXXXX یا SG-XXXXXX و شمارهٔ همراه سفارش را وارد کنید.',
        'خط زمانی وضعیت، مرحلهٔ فعلی کار را نشان می‌دهد.',
        'پس از پایان کار می‌توانید امتیاز مهارت و اخلاق ثبت کنید.',
      ],
    },
    en: {
      title: 'Order tracking guide',
      sub: 'Live order status with tracking code and phone.',
      items: [
        'Enter the CN-XXXXXX or SG-XXXXXX code and the order mobile.',
        'The timeline shows the current stage of the job.',
        'After completion you can rate skill and ethics.',
      ],
    },
  },
  join: {
    fa: {
      title: 'راهنمای جذب همکار',
      sub: 'دو مسیر: همکار بازاریابی/معرف (ثبت‌نام فوری) و همکار فنی.',
      items: [
        'ابتدا در سامانهٔ هدا (autpwa.ncr.ir) احراز هویت شوید و کد پیگیری را در فرم بگذارید.',
        'پس از ثبت‌نام، کد معرف و QR اختصاصی می‌گیرید.',
        'لینک معرفی، تخفیف خرید اول را برای دعوت‌شدگان فعال می‌کند.',
        'پورسانت‌ها در کیف پول چیزی‌نی شمرده و پس از تأیید برداشت می‌شود.',
      ],
    },
    en: {
      title: 'Partner signup guide',
      sub: 'Two paths: instant referrer signup and technical partner.',
      items: [
        'First verify your identity in the Heda system (autpwa.ncr.ir) and enter its tracking code.',
        'After signup you get a personal referral code and QR.',
        'Your referral link activates the first-purchase discount for invitees.',
        'Commissions accrue to your ChiziNi wallet and withdraw after approval.',
      ],
    },
  },
  hamkar: {
    fa: {
      title: 'راهنمای پنل همکار',
      sub: 'داشبورد، سفارش‌ها، پیام‌ها، کیف پول و تنظیمات.',
      items: [
        'ورود با موبایل یا کد معرف + رمز عبور.',
        'در «کیف پول» موجودی و سابقهٔ تسویه را می‌بینید.',
        'همکاران فنی سفارش‌های قابل انجام را در تب «سفارش‌ها» می‌بینند.',
        'از «تنظیمات» می‌توانید رمز عبور را تغییر دهید.',
      ],
    },
    en: {
      title: 'Partner panel guide',
      sub: 'Dashboard, orders, messages, wallet and settings.',
      items: [
        'Sign in with your mobile or referral code + password.',
        'The “Wallet” tab shows your balance and settlement history.',
        'Technical partners see available jobs under “Orders”.',
        'Change your password from “Settings”.',
      ],
    },
  },
  stores: {
    fa: {
      title: 'راهنمای فروشگاه‌های همکار',
      sub: 'ثبت فروشگاه برای عرضهٔ کالا در همکاری با چیزی‌نی.',
      items: [
        'قواعد همکاری و لینک‌های احراز هویت لازم بالای فرم آمده است.',
        'مشخصات فروشگاه و کالاهای خود را ثبت کنید.',
        'پس از بررسی، فروشگاه در فهرست همکاران نمایش داده می‌شود.',
        'با کد ثبت‌شده می‌توانید وضعیت درخواست را پیگیری کنید.',
      ],
    },
    en: {
      title: 'Partner stores guide',
      sub: 'Register your store to sell goods in partnership with ChiziNi.',
      items: [
        'Cooperation rules and required verification links are above the form.',
        'Submit your store details and product list.',
        'After review, your store appears in the partner list.',
        'Track your request status with the issued code.',
      ],
    },
  },
  trust: {
    fa: {
      title: 'راهنمای نمادها و اعتماد',
      sub: 'وضعیت اینماد و ساماندهی چیزی‌نی — شفاف و بدون نمایش جعلی.',
      items: [
        'وضعیت هر نماد و مراحل دریافت آن اینجا آمده است.',
        'لینک استعلام رسمی هر نماد در دسترس است.',
        'هیچ نماد صادرنشده‌ای در سایت نمایش داده نمی‌شود.',
      ],
    },
    en: {
      title: 'Trust badges guide',
      sub: 'ChiziNi’s Enamad and Samandehi status — honest, nothing fake.',
      items: [
        'Each badge’s current status and issuance steps are listed here.',
        'The official inquiry link for every badge is available.',
        'No unissued badge is ever displayed on the site.',
      ],
    },
  },
  contact: {
    fa: {
      title: 'راهنمای تماس با ما',
      sub: 'پیام مستقیم به تیم چیزی‌نی + راه‌های تماس رسمی.',
      items: [
        'فرم پیام را کامل کنید؛ پاسخ از طریق تماس یا ایمیل می‌آید.',
        'تلفن پشتیبانی در فوتر سایت درج شده است.',
        'برای وضعیت سفارش از «پیگیری سفارش» استفاده کنید — سریع‌تر است.',
      ],
    },
    en: {
      title: 'Contact guide',
      sub: 'Direct message to the ChiziNi team + official channels.',
      items: [
        'Fill the message form; we reply by call or email.',
        'The support phone is listed in the site footer.',
        'For order status use “Order tracking” — it is faster.',
      ],
    },
  },
};

export default function SectionHelp({ view, floating = false }: { view: HelpView; floating?: boolean }) {
  const { lang } = useAs();
  const fa = lang === 'fa';
  const c = fa ? HELP[view].fa : HELP[view].en;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={fa ? 'راهنمای این بخش' : 'Section help'}
          title={fa ? 'راهنمای این بخش' : 'Section help'}
          className={
            floating
              ? 'absolute end-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white backdrop-blur transition-colors hover:bg-white/30'
              : 'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-brand-purple/40 bg-brand-purple/10 text-brand-purple transition-colors hover:bg-brand-purple/20'
          }
        >
          <CircleHelp className={floating ? 'h-4.5 w-4.5' : 'h-4 w-4'} />
        </button>
      </DialogTrigger>
      <DialogContent className="cn-glass max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <span className="brand-tricolor-bar h-4 w-1.5 shrink-0 rounded-full" />
            {c.title}
          </DialogTitle>
          <DialogDescription className="text-xs leading-5">{c.sub}</DialogDescription>
        </DialogHeader>
        <ul className="space-y-2">
          {c.items.map((it, i) => (
            <li key={i} className="flex items-start gap-2 text-[13px] leading-6">
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${DOT[i % 3]}`} />
              <span>{it}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
