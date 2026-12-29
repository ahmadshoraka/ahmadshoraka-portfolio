"use client";

import Link from "next/link";
import { AccountPanel } from "@/components/account/account-panel";
import { useSync } from "@/components/account/use-sync";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";

export default function SettingsPage() {
  const { ready, profile, diaryCount, hasDamagedData } = useVorood();
  const { owner } = useSync();

  if (!ready) return <LoadingScreen message="در حال آماده‌سازی…" />;

  return (
    <AppShell title="تنظیمات">
      {profile ? (
        <section className="panel">
          <h2>پروفایل</h2>
          <p className="muted">
            {profile.name} · هدف {formatNumberFa(profile.dailyCalorieTarget)} کالری
          </p>
          <div className="settings-actions">
            <Link href="/profile" className="btn btn-ghost btn-block">
              دیدن و ویرایش پروفایل
            </Link>
          </div>
        </section>
      ) : null}
      <AccountPanel />
      <section className="panel">
        <h2>اطلاعات این دستگاه</h2>
        <p className="budget-note">
          {diaryCount > 0
            ? `${formatNumberFa(diaryCount)} وعده روی این دستگاه ثبت شده.`
            : "هنوز وعده‌ای روی این دستگاه ثبت نشده."}
        </p>
        <p className="muted">
          {owner
            ? "گفتگو با دستیار فقط در همین مرورگر می‌ماند."
            : "پروفایل، وعده‌ها و گفتگوها فقط در همین مرورگر ذخیره می‌شوند. اگر داده‌های مرورگر را پاک کنی، آن‌ها هم پاک می‌شوند."}
        </p>
        {hasDamagedData ? (
          <p className="settings-notice error">
            بخشی از اطلاعات خوانده نشد. نسخه اصلی آن پاک نشده و در همین مرورگر مانده است.
          </p>
        ) : null}
      </section>
    </AppShell>
  );
}
