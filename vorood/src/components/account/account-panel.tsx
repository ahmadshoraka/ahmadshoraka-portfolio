"use client";

import Link from "next/link";
import { LeaveDevice } from "./leave-device";
import { SyncStatusText } from "./sync-status";
import { useAccount } from "./use-account";
import { useSync } from "./use-sync";

/** Renders nothing while accounts are off. */
export function AccountPanel() {
  const { status, signupOpen, user, reachable } = useAccount();
  const { owner } = useSync();
  if (status === "signed-in" && user) {
    return (
      <section className="panel">
        <h2>حساب کاربری</h2>
        <p className="muted">
          با نام <bdi>{user.username}</bdi> وارد شده‌ای.
        </p>
        {owner?.id === user.id ? <SyncStatusText /> : null}
        <div className="settings-actions">
          <Link href="/account" className="btn btn-ghost btn-block">
            مدیریت حساب
          </Link>
        </div>
      </section>
    );
  }
  if (!reachable && owner) {
    return (
      <section className="panel">
        <h2>
          حساب <bdi>{owner.username}</bdi>
        </h2>
        <SyncStatusText />
      </section>
    );
  }
  if (status === "signed-out" && owner) {
    return (
      <section className="panel">
        <h2>
          حساب <bdi>{owner.username}</bdi>
        </h2>
        <SyncStatusText />
        <div className="settings-actions">
          <Link href="/login" className="btn btn-primary btn-block">
            دوباره وارد شو
          </Link>
          <LeaveDevice signedIn={false} label="پاک کردن از این دستگاه" onLeft={() => {}} />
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
