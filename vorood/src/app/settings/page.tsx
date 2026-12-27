"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import { AccountPanel } from "@/components/account/account-panel";
import { useSync } from "@/components/account/use-sync";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa, todayKey } from "@/lib/calories";
import { downloadText } from "@/lib/download";
import { parseBackup, type BackupContent } from "@/lib/storage/backup";

const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

type Notice = { tone: "ok" | "error"; text: string };

export default function SettingsPage() {
  const {
    ready,
    profile,
    diaryCount,
    hasDamagedData,
    exportBackup,
    hasDifferentProfile,
    importBackup,
  } = useVorood();
  const { owner } = useSync();
  const fileInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<BackupContent | null>(null);

  if (!ready) return <LoadingScreen message="در حال آماده‌سازی…" />;

  function saveBackup() {
    downloadText(`vorood-backup-${todayKey()}.json`, exportBackup(), "application/json");
    setNotice({ tone: "ok", text: "فایل پشتیبان ساخته شد. آن را جای امنی نگه دار." });
  }

  function applyBackup(backup: BackupContent, replaceProfile: boolean) {
    setPending(null);
    const added = importBackup(backup, replaceProfile);
    if (added === null) {
      setNotice({
        tone: "error",
        text: "حافظه مرورگر جا ندارد و فایل کامل برنگشت. وعده‌های قبلی‌ات سر جایشان هستند.",
      });
      return;
    }
    const result =
      added > 0
        ? `${formatNumberFa(added)} وعده از فایل اضافه شد.`
        : "همه وعده‌های این فایل از قبل روی این دستگاه بود.";
    const skipped =
      backup.skipped > 0 ? ` ${formatNumberFa(backup.skipped)} مورد خراب بود و کنار گذاشته شد.` : "";
    setNotice({ tone: "ok", text: result + skipped });
  }

  async function readBackup(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setNotice(null);
    setPending(null);
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        setNotice({ tone: "error", text: "این فایل برای پشتیبان ورود زیادی بزرگ است." });
        return;
      }
      const result = parseBackup(await file.text());
      if (!result.ok) {
        setNotice({
          tone: "error",
          text:
            result.reason === "newer_version"
              ? "این فایل با نسخه تازه‌تری از ورود ساخته شده. صفحه را تازه کن و دوباره امتحان کن."
              : "این فایل پشتیبان ورود نیست یا خراب شده. چیزی تغییر نکرد.",
        });
        return;
      }
      if (hasDifferentProfile(result.content)) setPending(result.content);
      else applyBackup(result.content, false);
    } catch {
      setNotice({ tone: "error", text: "فایل خوانده نشد. دوباره انتخابش کن." });
    } finally {
      input.value = "";
    }
  }

  return (
    <AppShell title="تنظیمات">
      <AccountPanel />
      <section className="panel">
        <h2>پشتیبان اطلاعات</h2>
        <p className="muted">
          {owner
            ? "گفتگو با دستیار فقط در همین مرورگر است. فایل پشتیبان، وعده‌ها و پروفایلت را هم دارد."
            : "پروفایل، وعده‌ها و گفتگوها فقط در همین مرورگر ذخیره می‌شوند. با فایل پشتیبان می‌توانی آن‌ها را نگه داری یا به گوشی و مرورگر دیگری ببری."}
        </p>
        <p className="budget-note">
          {diaryCount > 0
            ? `${formatNumberFa(diaryCount)} وعده روی این دستگاه ثبت شده.`
            : "هنوز وعده‌ای روی این دستگاه ثبت نشده."}
        </p>
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={saveBackup}
            disabled={!profile && diaryCount === 0 && !hasDamagedData}
          >
            دانلود فایل پشتیبان
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={() => fileInput.current?.click()}
          >
            بازگرداندن از فایل
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            aria-label="انتخاب فایل پشتیبان"
            onChange={readBackup}
            hidden
          />
        </div>
        <p className="muted settings-hint">
          بازگرداندن فقط وعده‌های جاافتاده را اضافه می‌کند و چیزی را پاک نمی‌کند. فایل رمز ندارد؛
          آن را برای کسی نفرست.
        </p>
        {notice ? (
          <p
            className={notice.tone === "error" ? "settings-notice error" : "settings-notice"}
            role={notice.tone === "error" ? "alert" : "status"}
          >
            {notice.text}{" "}
            {notice.tone === "ok" && profile ? <Link href="/today">برو به امروز</Link> : null}
          </p>
        ) : null}
      </section>

      {pending ? (
        <section className="panel" aria-labelledby="profile-choice">
          <h2 id="profile-choice">کدام پروفایل بماند؟</h2>
          <p className="muted">
            پروفایل فایل با پروفایل این دستگاه فرق دارد. وعده‌ها در هر دو حالت اضافه می‌شوند.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => applyBackup(pending, false)}
            >
              {`این دستگاه: ${profile?.name}، ${formatNumberFa(profile?.dailyCalorieTarget ?? 0)} کالری`}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={() => applyBackup(pending, true)}
            >
              {`فایل: ${pending.profile?.name}، ${formatNumberFa(pending.profile?.dailyCalorieTarget ?? 0)} کالری`}
            </button>
            <button type="button" className="link-action" onClick={() => setPending(null)}>
              انصراف
            </button>
          </div>
        </section>
      ) : null}

      {hasDamagedData ? (
        <section className="panel">
          <h2>بخشی از اطلاعات خوانده نشد</h2>
          <p className="muted">
            نسخه اصلی آن پاک نشده و داخل فایل پشتیبان هم می‌آید. فایل را دانلود کن و نگه دار تا
            بشود بررسی‌اش کرد.
          </p>
        </section>
      ) : null}
    </AppShell>
  );
}
