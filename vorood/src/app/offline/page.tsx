import type { Metadata } from "next";
import Link from "next/link";
import { AccountScreen } from "@/components/account/account-screen";

export const metadata: Metadata = { title: "بدون اینترنت | ورود" };

/** The service worker sends people here from pages that need the server. */
export default function OfflinePage() {
  return (
    <AccountScreen
      topic="بدون اینترنت"
      title="این صفحه اینترنت می‌خواهد"
      intro="وقتی اینترنت برگشت، دوباره بازش کن. ثبت غذا بدون اینترنت هم کار می‌کند."
    >
      <section className="panel settings-actions">
        <Link href="/today" className="btn btn-primary btn-block">
          برو به امروز
        </Link>
      </section>
    </AccountScreen>
  );
}
