"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AccountForm, PasswordField } from "@/components/account/account-form";
import { RecoveryCodePanel } from "@/components/account/recovery-code-panel";
import { LeaveDevice } from "@/components/account/leave-device";
import { SyncStatusText } from "@/components/account/sync-status";
import { useAccount } from "@/components/account/use-account";
import { useSync } from "@/components/account/use-sync";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { accountRequest, refreshAccount } from "@/lib/account/client";
import { downloadText } from "@/lib/download";
import { disconnectAccount, readCopyBeforeAccount } from "@/lib/storage/local-store";

type Task = "password" | "code" | "delete";

const TASKS: { id: Task; label: string }[] = [
  { id: "password", label: "تغییر رمز" },
  { id: "code", label: "کد بازیابی تازه" },
  { id: "delete", label: "حذف حساب" },
];

export default function AccountPage() {
  const router = useRouter();
  const { status, user } = useAccount();
  const [task, setTask] = useState<Task | null>(null);
  const [newCode, setNewCode] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const connected = useSync().owner?.id === user?.id;

  useEffect(() => {
    if (status === "signed-out") router.replace("/login");
  }, [status, router]);

  if (status === "unreachable") {
    return (
      <AppShell title="حساب کاربری">
        <section className="panel">
          <h2>حساب در دسترس نیست</h2>
          <p className="muted">الان به سرور وصل نمی‌شویم. وعده‌های این دستگاه سر جایشان هستند.</p>
          <button type="button" className="btn btn-ghost btn-block" onClick={() => refreshAccount()}>
            دوباره امتحان کن
          </button>
        </section>
      </AppShell>
    );
  }
  if (!user) return <LoadingScreen message="در حال باز کردن حساب…" />;

  const copyBefore = connected ? readCopyBeforeAccount() : null;

  function open(next: Task) {
    setTask(task === next ? null : next);
    setNewCode("");
    setNotice("");
    setError("");
  }

  /** Nothing on this device belongs to the account yet, so nothing is removed. */
  async function logOut() {
    setError("");
    try {
      await accountRequest("auth/logout");
      await refreshAccount();
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  return (
    <AppShell title="حساب کاربری">
      <section className="panel">
        <h2>
          حساب <bdi>{user.username}</bdi>
        </h2>
        {connected ? (
          <SyncStatusText />
        ) : (
          <p className="muted">
            وعده‌های این دستگاه هنوز به حسابت وصل نشده.{" "}
            <Link href="/connect" className="text-link">
              وصل کن
            </Link>
          </p>
        )}
        <p className="muted">
          <Link href="/privacy" className="text-link">
            چه چیزی روی سرور است؟
          </Link>
        </p>
        {copyBefore ? (
          <button
            type="button"
            className="link-action"
            onClick={() =>
              downloadText("vorood-before-account.json", copyBefore, "application/json")
            }
          >
            دانلود نسخه پیش از وصل شدن این دستگاه
          </button>
        ) : null}
        <div className="settings-actions">
          {connected ? (
            <LeaveDevice
              signedIn
              label="خروج از حساب"
              onLeft={() => router.replace("/login")}
            />
          ) : (
            <button type="button" className="btn btn-ghost btn-block" onClick={logOut}>
              خروج از حساب
            </button>
          )}
        </div>
        {error ? (
          <p className="settings-notice error" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="settings-notice" role="status">
            {notice}
          </p>
        ) : null}
      </section>

      <div className="chip-row">
        {TASKS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            className={task === id ? "chip active" : "chip"}
            aria-pressed={task === id}
            onClick={() => open(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {task === "password" ? (
        <section className="panel form-panel">
          <h2>تغییر رمز</h2>
          <p className="muted">دستگاه‌های دیگرت از حساب خارج می‌شوند.</p>
          <AccountForm
            submitLabel="رمز را عوض کن"
            busyLabel="در حال تغییر…"
            onSubmit={async (values) => {
              await accountRequest("account/password", values);
              setTask(null);
              setNotice("رمزت عوض شد.");
            }}
          >
            <PasswordField label="رمز فعلی" />
            <PasswordField name="newPassword" label="رمز تازه" isNew />
          </AccountForm>
        </section>
      ) : null}

      {task === "code" && !newCode ? (
        <section className="panel form-panel">
          <h2>کد بازیابی تازه</h2>
          <p className="muted">کد قبلی از کار می‌افتد.</p>
          <AccountForm
            submitLabel="کد تازه بساز"
            busyLabel="در حال ساخت…"
            onSubmit={async (values) => {
              const { recoveryCode } = await accountRequest("account/recovery-code", values);
              setNewCode(recoveryCode!);
            }}
          >
            <PasswordField label="رمز فعلی" />
          </AccountForm>
        </section>
      ) : null}
      {task === "code" && newCode ? (
        <RecoveryCodePanel
          username={user.username}
          code={newCode}
          doneLabel="تمام"
          onDone={() => {
            open("code");
            setNotice("کد بازیابی تازه فعال است.");
          }}
        />
      ) : null}

      {task === "delete" ? (
        <section className="panel form-panel">
          <h2>حذف حساب</h2>
          <p className="muted">
            حساب و هر چه از تو روی سرور است همین حالا پاک می‌شود و برنمی‌گردد. نسخه‌های پشتیبان سرور
            حداکثر ۳۰ روز بعد پاک می‌شوند. وعده‌های روی همین دستگاه می‌مانند.
          </p>
          <AccountForm
            submitLabel="حسابم را برای همیشه حذف کن"
            busyLabel="در حال حذف…"
            danger
            onSubmit={async (values) => {
              await accountRequest("account/delete", values);
              if (connected) disconnectAccount();
              router.replace("/settings");
              await refreshAccount();
            }}
          >
            <PasswordField label="رمز فعلی" />
          </AccountForm>
        </section>
      ) : null}
    </AppShell>
  );
}
