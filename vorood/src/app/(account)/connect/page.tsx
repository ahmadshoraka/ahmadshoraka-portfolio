"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AccountScreen } from "@/components/account/account-screen";
import { LeaveDevice } from "@/components/account/leave-device";
import { useAccount } from "@/components/account/use-account";
import { LoadingScreen } from "@/components/loading-screen";
import { useVorood } from "@/components/vorood-provider";
import { refreshAccount } from "@/lib/account/client";
import { formatNumberFa, todayKey } from "@/lib/calories";
import { downloadText } from "@/lib/download";
import { joinAccount, type JoinChoices, type JoinStep } from "@/lib/sync/join";
import type { UserProfile } from "@/lib/types";

function describe(profile: UserProfile): string {
  return `${profile.name}، ${formatNumberFa(profile.dailyCalorieTarget)} کالری`;
}

/** Every sign-in passes here, so the app never opens with half of an account's data. */
export default function ConnectPage() {
  const router = useRouter();
  const { status, user } = useAccount();
  const { exportBackup } = useVorood();
  const userId = user?.id;
  const username = user?.username;
  const [step, setStep] = useState<JoinStep | null>(null);
  const [choices, setChoices] = useState<JoinChoices>({});
  const openToday = useCallback(() => router.replace("/today"), [router]);

  useEffect(() => {
    if (status === "signed-out") router.replace("/login");
  }, [status, router]);

  const join = useCallback(
    async (next: JoinChoices) => {
      if (!userId || !username) return;
      setChoices(next);
      setStep(null);
      const result = await joinAccount({ id: userId, username }, next);
      if (result.name === "done" && result.sent === 0 && result.unsendable === 0) openToday();
      else setStep(result);
    },
    [userId, username, openToday],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void join({});
  }, [join]);

  // The server only sends this page while accounts are on, so "off" is a failed check.
  if (status === "unreachable" || status === "off" || step?.name === "failed") {
    return (
      <AccountScreen
        title="هنوز کامل وصل نشد"
        intro="چیزی از این دستگاه پاک نشده. وقتی اینترنت برگشت، از همان جا ادامه می‌دهیم."
      >
        <section className="panel settings-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() =>
              step?.name === "failed"
                ? void join({ ...choices, sent: step.sent })
                : void refreshAccount()
            }
          >
            دوباره امتحان کن
          </button>
          <button type="button" className="link-action" onClick={openToday}>
            فعلاً برو به امروز
          </button>
        </section>
      </AccountScreen>
    );
  }
  if (!step) return <LoadingScreen message="در حال وصل کردن این دستگاه به حسابت…" />;

  if (step.name === "choose-profile") {
    return (
      <AccountScreen
        title="کدام پروفایل بماند؟"
        intro="پروفایل این دستگاه با پروفایل حسابت فرق دارد. وعده‌های هر دو می‌مانند."
      >
        <section className="panel settings-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => void join({ ...choices, profile: "account" })}
          >
            {`حساب: ${describe(step.account)}`}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-block"
            onClick={() => void join({ ...choices, profile: "device" })}
          >
            {`این دستگاه: ${describe(step.device)}`}
          </button>
        </section>
      </AccountScreen>
    );
  }

  if (step.name === "other-data") {
    return (
      <AccountScreen
        title="این دستگاه مال حساب دیگری است"
        intro={`وعده‌های حساب ${step.username} هنوز روی این دستگاه است. برای اینکه با حساب تو قاطی نشود، اول باید پاک شود.`}
      >
        <section className="panel">
          <LeaveDevice
            signedIn={false}
            label={`پاک کردن داده‌های ${step.username}`}
            onLeft={() => void join({})}
          />
          <div className="settings-actions">
            <button type="button" className="link-action" onClick={openToday}>
              فعلاً پاک نکن
            </button>
          </div>
        </section>
      </AccountScreen>
    );
  }

  if (step.name === "no-room") {
    return (
      <AccountScreen
        title="حافظه مرورگر جا ندارد"
        intro="قبل از وصل کردن، یک نسخه از اطلاعات این دستگاه نگه می‌داریم ولی جا نشد. آن را دانلود کن تا ادامه بدهیم."
      >
        <section className="panel settings-actions">
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              downloadText(`vorood-backup-${todayKey()}.json`, exportBackup(), "application/json");
              void join({ ...choices, copyDownloaded: true });
            }}
          >
            دانلود پشتیبان و ادامه
          </button>
          <button type="button" className="link-action" onClick={openToday}>
            فعلاً برو به امروز
          </button>
        </section>
      </AccountScreen>
    );
  }

  if (step.name !== "done") return null;
  const saved = Math.max(0, step.sent - step.unsendable);
  return (
    <AccountScreen title="این دستگاه به حسابت وصل شد">
      <section className="panel">
        <p>{`${formatNumberFa(saved)} وعده این دستگاه در حسابت ذخیره شده است.`}</p>
        {step.unsendable > 0 ? (
          <p className="settings-notice">
            {`${formatNumberFa(step.unsendable)} مورد ذخیره نشد و فقط روی همین دستگاه است. برای نگه‌داشتنش فایل پشتیبان بگیر.`}
          </p>
        ) : null}
        <div className="settings-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={openToday}>
            برو به امروز
          </button>
        </div>
      </section>
    </AccountScreen>
  );
}
