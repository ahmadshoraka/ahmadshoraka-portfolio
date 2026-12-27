"use client";

import { usePathname } from "next/navigation";
import { useAccount } from "@/components/account/use-account";
import { useVorood } from "@/components/vorood-provider";
import { todayKey } from "@/lib/calories";
import { downloadText } from "@/lib/download";

/** Shown on the old address after the app has moved to a new one. */
export function MoveNotice() {
  const onSettings = usePathname() === "/settings"; // has the same button
  const { newAddress } = useAccount();
  const { profile, diaryCount, hasDamagedData, exportBackup } = useVorood();
  if (!newAddress) return null;

  const link = (
    <a href={`${newAddress}/settings`} dir="ltr">
      {new URL(newAddress).host}
    </a>
  );
  if (!profile && diaryCount === 0 && !hasDamagedData) {
    return (
      <p className="save-warning" role="status">
        نشانی ورود عوض شده. از این به بعد اینجا بازش کن: {link}
      </p>
    );
  }
  return (
    <section className="save-warning move-notice" aria-label="نشانی تازه ورود">
      نشانی ورود عوض شده و وعده‌هایت خودشان به آنجا نمی‌روند. اول فایل پشتیبان را دانلود کن، بعد{" "}
      {link} را باز کن و «بازگرداندن از فایل» را بزن.
      {onSettings ? null : (
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() =>
              downloadText(`vorood-backup-${todayKey()}.json`, exportBackup(), "application/json")
            }
          >
            دانلود فایل پشتیبان
          </button>
        </div>
      )}
    </section>
  );
}
