import type { Metadata } from "next";
import { AccountScreen } from "@/components/account/account-screen";

export const metadata: Metadata = { title: "حریم خصوصی | ورود" };

export default function PrivacyPage() {
  return (
    <AccountScreen title="حریم خصوصی" intro="چه چیزی روی سرور می‌ماند و چه چیزی نه.">
      <section className="panel prose">
        <h3>روی سرور</h3>
        <ul>
          <li>نام کاربری‌ات و زمان ساخت حساب.</li>
          <li>رمز و کد بازیابی، فقط به شکل درهم‌شده؛ خود آن‌ها ذخیره نمی‌شوند.</li>
          <li>دستگاه‌های واردشده و تلاش‌های ناموفق ورود، برای امنیت حساب.</li>
        </ul>
        <h3>فقط روی دستگاه تو</h3>
        <ul>
          <li>پروفایل، وعده‌ها و گفتگو با دستیار.</li>
          <li>متن هر پیام برای گرفتن جواب به سرور می‌رود، ولی آنجا ذخیره نمی‌شود.</li>
        </ul>
        <h3>چه کسی می‌بیند؟</h3>
        <p>
          مدیر سرور از نظر فنی به داده‌های روی سرور دسترسی دارد. آن‌ها به کسی فروخته یا داده
          نمی‌شوند.
        </p>
        <h3>حذف</h3>
        <p>
          از صفحه حساب می‌توانی همه چیز را فوری حذف کنی. نسخه‌های پشتیبان سرور حداکثر ۳۰ روز بعد
          پاک می‌شوند.
        </p>
      </section>
    </AccountScreen>
  );
}
