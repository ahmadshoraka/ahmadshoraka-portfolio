import Link from "next/link";
import type { ReactNode } from "react";

export function AccountScreen({
  title,
  intro,
  topic = "حساب کاربری",
  children,
}: {
  title: string;
  intro?: string;
  topic?: string;
  children: ReactNode;
}) {
  return (
    <div className="app-frame form-screen">
      <header className="topbar">
        <Link href="/" className="brand-mark">
          ورود
        </Link>
        <p className="topbar-title">{topic}</p>
      </header>
      <div className="form-screen-top">
        <div className="form-intro">
          <h2>{title}</h2>
          {intro ? <p className="muted">{intro}</p> : null}
        </div>
      </div>
      <div className="form-screen-body">{children}</div>
    </div>
  );
}
