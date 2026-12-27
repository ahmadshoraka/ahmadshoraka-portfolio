"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountScreen } from "@/components/account/account-screen";
import { useAccount } from "@/components/account/use-account";
import { useSync } from "@/components/account/use-sync";
import { Spinner } from "@/components/spinner";
import { formatNumberFa } from "@/lib/calories";
import { listenForMove, type MoveResult } from "@/lib/move";

type State = MoveResult | "waiting" | "slow" | "no-old-tab";

const SLOW_AFTER_MS = 6000;

const PROBLEMS: Record<Extract<MoveResult, { ok: false }>["reason"], string> = {
  unreadable: "داده‌ای که رسید خوانا نبود. هر دو صفحه را تازه کن و دوباره امتحان کن.",
  "no-room": "حافظه مرورگر برای این نشانی جا ندارد. کمی جا باز کن و دوباره امتحان کن.",
  "other-account": "اینجا حساب دیگری باز است. اول از آن خارج شو، بعد دوباره منتقل کن.",
};

export function ReceiveMove({ oldOrigins }: { oldOrigins: string[] }) {
  const [state, setState] = useState<State>("waiting");

  useEffect(() => {
    const stop = listenForMove(oldOrigins, setState);
    if (!stop) {
      // Only the browser knows whether another tab opened this page.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("no-old-tab");
      return;
    }
    const timer = setTimeout(
      () => setState((current) => (current === "waiting" ? "slow" : current)),
      SLOW_AFTER_MS,
    );
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [oldOrigins]);

  if (state === "no-old-tab") {
    return (
      <AccountScreen
        topic="انتقال"
        title="از نشانی قبلی شروع کن"
        intro="ورود را در نشانی قبلی باز کن و آنجا «انتقال به نشانی تازه» را بزن."
      >
        <section className="panel">
          <p className="muted">
            اگر همین کار را کرده‌ای و باز اینجایی، نشانی قبلی را در خود مرورگر باز کن، نه از آیکن
            صفحه اصلی گوشی.
          </p>
          <div className="settings-actions">
            <Link href="/" className="btn btn-ghost btn-block">
              برو به ورود
            </Link>
          </div>
        </section>
      </AccountScreen>
    );
  }
  if (state === "waiting" || state === "slow") {
    return (
      <AccountScreen topic="انتقال" title="در حال انتقال وعده‌هایت…">
        <section className="panel" role="status">
          {state === "waiting" ? (
            <Spinner label="در حال انتقال" />
          ) : (
            <p>
              صفحه قبلی هنوز جواب نداده. یک لحظه به آن برگرد و دوباره به اینجا بیا. اگر بسته شده،
              نشانی قبلی را باز کن و دوباره شروع کن.
            </p>
          )}
        </section>
      </AccountScreen>
    );
  }
  if (!state.ok) {
    return (
      <AccountScreen
        topic="انتقال"
        title="منتقل نشد"
        intro="چیزی از بین نرفته و همه وعده‌هایت در نشانی قبلی هستند."
      >
        <section className="panel">
          <p className="settings-notice error" role="alert">
            {PROBLEMS[state.reason]}
          </p>
        </section>
      </AccountScreen>
    );
  }
  return <Moved meals={state.meals} />;
}

function Moved({ meals }: { meals: number }) {
  const { status, user, signupOpen } = useAccount();
  const { owner } = useSync();
  const signedOut = status === "signed-out";
  const canSignUp = signedOut && signupOpen && !owner;
  return (
    <AccountScreen
      topic="انتقال"
      title="وعده‌هایت رسید"
      intro={
        signedOut
          ? "همین‌جا روی این دستگاه ذخیره شدند. با حساب، روی دستگاه‌های دیگرت هم می‌آیند."
          : "از این به بعد ورود را از همین نشانی باز کن."
      }
    >
      <section className="panel">
        <p role="status">{`${formatNumberFa(meals)} وعده اینجا ذخیره شده است.`}</p>
        <div className="settings-actions">
          {canSignUp ? (
            <Link href="/signup" className="btn btn-primary btn-block">
              ساخت حساب
            </Link>
          ) : null}
          {signedOut ? (
            <Link
              href="/login"
              className={canSignUp ? "btn btn-ghost btn-block" : "btn btn-primary btn-block"}
            >
              ورود به حساب
            </Link>
          ) : null}
          {user && owner?.id !== user.id ? (
            <Link href="/connect" className="btn btn-primary btn-block">
              وصل کردن به حساب
            </Link>
          ) : null}
          <Link href="/today" className={signedOut ? "link-action" : "btn btn-ghost btn-block"}>
            {signedOut ? "فعلاً بدون حساب" : "برو به امروز"}
          </Link>
        </div>
      </section>
    </AccountScreen>
  );
}
