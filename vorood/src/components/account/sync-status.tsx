"use client";

import { formatNumberFa } from "@/lib/calories";
import { syncNow } from "@/lib/sync/engine";
import { useSync } from "./use-sync";

export function SyncStatusText() {
  const { status, unsent, unsendable } = useSync();
  const waiting = `${formatNumberFa(unsent)} تغییر هنوز به حسابت نرسیده و روی همین دستگاه است.`;
  return (
    <>
      <p className="muted" role="status">
        {status === "syncing" ? "در حال همگام‌سازی…" : null}
        {status === "idle"
          ? unsent > 0
            ? waiting
            : "وعده‌ها و پروفایلت در حسابت ذخیره شده‌اند."
          : null}
        {status === "offline"
          ? `الان به سرور وصل نمی‌شویم؛ خودش دوباره امتحان می‌کند.${unsent > 0 ? ` ${waiting}` : ""}`
          : null}
        {status === "signed-out"
          ? `از حسابت خارج شده‌ای.${unsent > 0 ? ` ${waiting}` : ""}`
          : null}
        {status === "other-account" ? "با حساب دیگری وارد شده‌ای و چیزی فرستاده نمی‌شود." : null}
        {status === "no-room"
          ? "حافظه مرورگر جا ندارد و همه وعده‌های حسابت روی این دستگاه نیامد."
          : null}
      </p>
      {unsendable > 0 ? (
        <p className="settings-notice">
          {`${formatNumberFa(unsendable)} مورد در حساب ذخیره نشد و فقط روی همین دستگاه است. برای نگه‌داشتنش فایل پشتیبان بگیر.`}
        </p>
      ) : null}
      {status === "offline" || status === "no-room" ? (
        <button type="button" className="link-action" onClick={() => void syncNow()}>
          دوباره امتحان کن
        </button>
      ) : null}
    </>
  );
}
