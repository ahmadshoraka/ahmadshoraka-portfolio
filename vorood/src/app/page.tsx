"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAccount } from "@/components/account/use-account";
import { LoadingScreen } from "@/components/loading-screen";
import { MoveNotice } from "@/components/move-notice";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";

function StartPendingLabel() {
  const { pending } = useLinkStatus();
  if (pending) {
    return (
      <span className="btn-busy">
        <Spinner size="sm" />
        در حال شروع…
      </span>
    );
  }
  return "شروع کن";
}

export default function HomePage() {
  const { ready, profile } = useVorood();
  const account = useAccount();
  const router = useRouter();

  useEffect(() => {
    if (ready && profile) router.replace("/today");
  }, [ready, profile, router]);

  if (!ready) {
    return <LoadingScreen message="در حال آماده‌سازی…" />;
  }

  if (profile) {
    return <LoadingScreen message="ورود به امروز…" />;
  }

  return (
    <section className="hero-landing">
      <MoveNotice />
      <h1 className="hero-brand">ورود</h1>
      <p className="hero-line">کالری ورودی به بدن، ساده و قابل پیگیری.</p>
      <p className="hero-sub">
        وزن هدف بگذار، کالری روزانه‌ات را ببین، غذا را ثبت کن و با دستیار تغذیه حرف بزن.
        بدون بخش ورزش.
      </p>
      <div className="stack-gap" style={{ position: "relative" }}>
        <Link href="/onboarding" className="btn btn-primary btn-block" aria-label="شروع کن">
          <StartPendingLabel />
        </Link>
        {account.status === "signed-out" ? (
          <Link href="/login" className="btn btn-ghost btn-block">
            حساب دارم
          </Link>
        ) : null}
        <Link href="/settings" className="link-action hero-restore">
          فایل پشتیبان دارم
        </Link>
      </div>
    </section>
  );
}
