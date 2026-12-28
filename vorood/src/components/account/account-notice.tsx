"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isolate } from "@/lib/account/client";
import { useAccount } from "./use-account";
import { useSync } from "./use-sync";

/** Shown on every page, but only when meals are not reaching the account until the user acts. */
export function AccountNotice() {
  const pathname = usePathname();
  const account = useAccount();
  const { status, owner } = useSync();
  if (pathname === "/account" || pathname === "/settings") return null;

  let text = "";
  let action = { href: "/connect", label: "وصل کن" };
  if (account.user && owner?.id !== account.user.id) {
    text = owner
      ? `این دستگاه هنوز مال حساب ${isolate(owner.username)} است.`
      : "وعده‌های این دستگاه هنوز به حسابت وصل نشده.";
  } else if (owner && status === "signed-out") {
    text = "از حسابت خارج شده‌ای. وعده‌ها فعلاً فقط روی همین دستگاه می‌مانند.";
    action = { href: "/login", label: "دوباره وارد شو" };
  } else if (owner && status === "no-room") {
    text = "حافظه مرورگر جا ندارد و همه وعده‌های حسابت اینجا نیست.";
    action = { href: "/settings", label: "تنظیمات" };
  }
  if (!text) return null;
  return (
    <p className="save-warning" role="status">
      {text} <Link href={action.href}>{action.label}</Link>
    </p>
  );
}
