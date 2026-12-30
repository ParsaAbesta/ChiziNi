import AsApp from '@/components/as/App';

/**
 * مسیر مستقل «جذب همکار / لندینگ لینک معرف» — پیام ۵۲ (۱۴۰۵/۱۰/۱۰)
 * تا امروز /join مسیر واقعی نداشت و هر لینک معرف ساخته‌شده (/join?ref=CODE —
 * partnerReferralLink در پنل همکار و /api/join) به صفحهٔ ۴۰۴ می‌رسید و QRها
 * هم همین لینک را نشان می‌دادند — کل چرخهٔ معرفی قطع بود.
 * با این صفحه، لینک معرف هر همکار/معرف به لندینگ ثبت‌نام معرف با همان کد می‌رسد؛
 * پارامتر ?ref=CODE داخل Join.tsx اعتبارسنجی و برای سفارش‌ها ذخیره می‌شود.
 */
export default function JoinPage() {
  return <AsApp initialView="join" />;
}
