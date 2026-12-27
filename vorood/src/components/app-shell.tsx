"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AccountNotice } from "@/components/account/account-notice";
import { MoveNotice } from "@/components/move-notice";
import { OfflineNotice } from "@/components/offline-notice";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";

const NAV = [
  {
    href: "/today",
    label: "امروز",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    href: "/log",
    label: "ثبت غذا",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M12 5v14M5 12h14"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
  {
    href: "/chat",
    label: "دستیار",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M5 16.5V8.8A3.8 3.8 0 0 1 8.8 5h6.4A3.8 3.8 0 0 1 19 8.8v4.4a3.8 3.8 0 0 1-3.8 3.8H9l-4 3v-3.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
] as const;

function NavPendingIcon({ icon }: { icon: ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size="sm" label="در حال باز کردن" /> : icon;
}

const SETTINGS_ICON = (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden>
    <path
      d="M4 7.5h8.5M18.5 7.5H20M4 16.5h1.5M11.5 16.5H20"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    />
    <circle cx="15.5" cy="7.5" r="2.6" stroke="currentColor" strokeWidth="1.8" />
    <circle cx="8.5" cy="16.5" r="2.6" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

function BrandPendingMark() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="btn-busy">
      <Spinner size="sm" />
      ورود
    </span>
  ) : (
    "ورود"
  );
}

export function AppShell({
  children,
  title,
  variant = "default",
}: {
  children: ReactNode;
  title?: string;
  variant?: "default" | "chat" | "log";
}) {
  const pathname = usePathname();
  const { saveFailed } = useVorood();
  const modeClass =
    variant === "chat" ? "chat-mode" : variant === "log" ? "log-mode" : "";
  const frameClass = modeClass ? `app-frame ${modeClass}` : "app-frame";
  const mainClass = modeClass ? `page-main ${modeClass}` : "page-main";

  return (
    <div className={frameClass}>
      <header className="topbar">
        <Link href="/today" className="brand-mark" aria-label="ورود — صفحه امروز">
          <BrandPendingMark />
        </Link>
        <div className="topbar-end">
          {title ? <p className="topbar-title">{title}</p> : null}
          <Link
            href="/settings"
            className="icon-action"
            aria-label="تنظیمات"
            aria-current={pathname === "/settings" ? "page" : undefined}
          >
            <NavPendingIcon icon={SETTINGS_ICON} />
          </Link>
        </div>
      </header>
      {saveFailed ? (
        <p className="save-warning" role="alert">
          حافظه مرورگر پر است و تغییر آخر ذخیره نشد. اگر صفحه را ببندی از دست
          می‌رود.
        </p>
      ) : null}
      <MoveNotice />
      <AccountNotice />
      <OfflineNotice />
      <main className={mainClass}>{children}</main>
      <nav className="bottom-nav" aria-label="ناوبری اصلی">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "nav-item active" : "nav-item"}
              aria-current={active ? "page" : undefined}
            >
              <NavPendingIcon icon={item.icon} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
