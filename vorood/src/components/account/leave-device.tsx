"use client";

import { useState } from "react";
import { useVorood } from "@/components/vorood-provider";
import { accountRequest, refreshAccount } from "@/lib/account/client";
import { formatNumberFa, todayKey } from "@/lib/calories";
import { downloadText } from "@/lib/download";
import { eraseLocalData, getLocalSnapshot } from "@/lib/storage/local-store";
import { syncNow } from "@/lib/sync/engine";
import { countUnsendable, countUnsent } from "@/lib/sync/state";
import { useSync } from "./use-sync";

function countNotInAccount(): number {
  const { sync } = getLocalSnapshot();
  return countUnsent(sync) + countUnsendable(sync);
}

/** Removes an account's data from this device, but never silently drops what the account lacks. */
export function LeaveDevice({
  signedIn,
  label,
  onLeft,
}: {
  signedIn: boolean;
  label: string;
  onLeft: () => void;
}) {
  const { exportBackup } = useVorood();
  const { hasChat, hasDamagedData } = useSync();
  const [step, setStep] = useState<"start" | "checking" | "confirm">("start");
  const [missing, setMissing] = useState(0);
  const [error, setError] = useState("");

  async function check() {
    setStep("checking");
    setError("");
    if (signedIn) await syncNow();
    setMissing(countNotInAccount());
    setStep("confirm");
  }

  async function leave() {
    // Something may have been added in another tab since the count was shown.
    if (countNotInAccount() > missing) return check();
    setStep("checking");
    setError("");
    try {
      if (signedIn) await accountRequest("auth/logout");
    } catch (reason) {
      setError((reason as Error).message);
      setStep("confirm");
      return;
    }
    eraseLocalData();
    onLeft();
    if (signedIn) await refreshAccount();
  }

  if (step !== "confirm") {
    return (
      <button
        type="button"
        className="btn btn-ghost btn-block"
        onClick={check}
        disabled={step === "checking"}
        aria-busy={step === "checking"}
      >
        {step === "checking" ? "چند لحظه…" : label}
      </button>
    );
  }

  const losing = missing > 0 || hasDamagedData;
  return (
    <div className="leave-device" role="group" aria-label={label}>
      {missing > 0 ? (
        <p className="settings-notice error" role="alert">
          {`${formatNumberFa(missing)} تغییر هنوز در حساب نیست و با پاک‌شدن این دستگاه از دست می‌رود.`}
        </p>
      ) : null}
      {hasDamagedData ? (
        <p className="settings-notice error">
          بخش ناخوانای اطلاعات این دستگاه هم پاک می‌شود. در فایل پشتیبان هست.
        </p>
      ) : null}
      <p className="muted">
        {missing > 0
          ? "بقیه وعده‌ها در حسابت می‌مانند و از این دستگاه پاک می‌شوند."
          : "وعده‌ها و پروفایلت در حسابت می‌مانند و از این دستگاه پاک می‌شوند."}
        {hasChat ? " گفتگو با دستیار فقط روی همین دستگاه است و پاک می‌شود." : ""}
      </p>
      <div className="settings-actions">
        {losing || hasChat ? (
          <button
            type="button"
            className={losing ? "btn btn-primary btn-block" : "btn btn-ghost btn-block"}
            onClick={() =>
              downloadText(`vorood-backup-${todayKey()}.json`, exportBackup(), "application/json")
            }
          >
            دانلود فایل پشتیبان
          </button>
        ) : null}
        <button
          type="button"
          className={losing ? "btn btn-danger btn-block" : "btn btn-primary btn-block"}
          onClick={leave}
        >
          {signedIn ? "خارج شو و پاک کن" : "از این دستگاه پاک کن"}
        </button>
        <button type="button" className="link-action" onClick={() => setStep("start")}>
          انصراف
        </button>
      </div>
      {error ? (
        <p className="settings-notice error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
