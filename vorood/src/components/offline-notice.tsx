"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useAccount } from "@/components/account/use-account";
import { useSync } from "@/components/account/use-sync";
import { getUpdateReady, isLongSinceContact, subscribeUpdate } from "@/lib/offline/client";

export function OfflineNotice() {
  const { reachable } = useAccount();
  const updateReady = useSyncExternalStore(subscribeUpdate, getUpdateReady, () => false);
  if (!reachable) return <Unreachable />;
  if (!updateReady) return null;
  return (
    <p className="quiet-notice" role="status">
      نسخه تازه ورود آماده است.{" "}
      <button type="button" className="text-link" onClick={() => window.location.reload()}>
        تازه کن
      </button>
    </p>
  );
}

function Unreachable() {
  const { owner } = useSync();
  const [longAgo, setLongAgo] = useState(false);
  useEffect(() => {
    void isLongSinceContact().then(setLongAgo);
  }, []);
  return (
    <p className={longAgo ? "save-warning" : "quiet-notice"} role="status">
      {longAgo
        ? "بیش از یک هفته است که به سرور وصل نشده‌ایم. اگر اینترنتت وصل است، شاید نشانی ورود عوض شده؛ از کسی که دعوتت کرده بپرس. "
        : "الان به سرور وصل نیستیم. "}
      {owner
        ? "وعده‌ها روی همین دستگاه ثبت می‌شوند و بعد خودشان به حسابت می‌روند."
        : "وعده‌ها مثل همیشه روی همین دستگاه ثبت می‌شوند."}
    </p>
  );
}
