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
        <circle cx="12" cy="12" r="3.4" fill="currentColor" />
        <path
          d="M12 3.6v2.1M12 18.3v2.1M3.6 12h2.1M18.3 12h2.1M6.1 6.1l1.5 1.5M16.4 16.4l1.5 1.5M17.9 6.1l-1.5 1.5M7.6 16.4l-1.5 1.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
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
          d="M12 6.2v11.6M6.2 12h11.6"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    href: "/chat",
    label: "دستیار",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden>
        <path
          d="M6.2 16.2V9.1A3.4 3.4 0 0 1 9.6 5.7h4.8A3.4 3.4 0 0 1 17.8 9.1v3.6a3.4 3.4 0 0 1-3.4 3.4H10l-3.8 2.6v-2.5Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <circle cx="10" cy="11" r="0.85" fill="currentColor" />
        <circle cx="12.6" cy="11" r="0.85" fill="currentColor" />
        <circle cx="15.2" cy="11" r="0.85" fill="currentColor" />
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
  action,
  variant = "default",
}: {
  children: ReactNode;
  title?: string;
  action?: ReactNode;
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
      <header className="topbar topbar-app">
        <Link href="/today" className="brand-mark" aria-label="ورود — صفحه امروز">
          <BrandPendingMark />
        </Link>
        <div className="topbar-end">
          {title ? <p className="topbar-title">{title}</p> : null}
          {action}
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
