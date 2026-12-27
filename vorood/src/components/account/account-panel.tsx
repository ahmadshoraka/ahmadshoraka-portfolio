"use client";

import Link from "next/link";
import { useAccount } from "./use-account";

/** Renders nothing while accounts are off. */
export function AccountPanel() {
  const { status, signupOpen, user } = useAccount();
  if (status === "signed-in" && user) {
    return (
      <section className="panel">
        <h2>حساب کاربری</h2>
        <p className="muted">
          با نام <bdi>{user.username}</bdi> وارد شده‌ای.
        </p>
        <div className="settings-actions">
          <Link href="/account" className="btn btn-ghost btn-block">
            مدیریت حساب
          </Link>
        </div>
      </section>
    );
  }
  if (status === "signed-out") {
    return (
      <section className="panel">
        <h2>حساب کاربری</h2>
        <p className="muted">بدون حساب هم همه چیز روی همین دستگاه کار می‌کند.</p>
        <div className="settings-actions">
          <Link href="/login" className="btn btn-primary btn-block">
            ورود به حساب
          </Link>
          {signupOpen ? (
            <Link href="/signup" className="btn btn-ghost btn-block">
              ساخت حساب
            </Link>
          ) : null}
        </div>
      </section>
    );
  }
  return null;
}
