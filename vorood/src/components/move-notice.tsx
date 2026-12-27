"use client";

import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/components/account/use-account";
import { useSync } from "@/components/account/use-sync";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";
import { readMove, startMove, type MoveResult } from "@/lib/move";

const FAILED: Record<Extract<MoveResult, { ok: false }>["reason"] | "blocked", string> = {
  unreadable: "انتقال انجام نشد. هر دو صفحه را تازه کن و دوباره امتحان کن.",
  "no-room": "مرورگر برای نشانی تازه جا ندارد و چیزی منتقل نشد.",
  "other-account": "در نشانی تازه حساب دیگری باز است. اول آنجا از آن خارج شو.",
  blocked: "مرورگر صفحه تازه را باز نکرد. اجازه باز شدنش را بده و دوباره بزن.",
};

/** Shown on an address the app has left. */
export function MoveNotice() {
  const { newAddress } = useAccount();
  return newAddress ? <Notice newAddress={newAddress} /> : null;
}

function Notice({ newAddress }: { newAddress: string }) {
  const { profile, diaryCount, chat } = useVorood();
  const { owner } = useSync();
  // Only rendered after the browser has asked the server, so storage can be read here.
  const [moved, setMoved] = useState(() => readMove(newAddress));
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const link = (
    <a href={newAddress} dir="ltr">
      {newAddress}
    </a>
  );
  if (!profile && diaryCount === 0 && chat.length === 0) {
    return (
      <p className="save-warning" role="status">
        نشانی ورود عوض شده. از این به بعد اینجا بازش کن: {link}
      </p>
    );
  }

  function move() {
    stop.current?.();
    setError("");
    stop.current = startMove(newAddress, (result) => {
      setWaiting(false);
      if (result.ok) setMoved(result.meals);
      else setError(FAILED[result.reason]);
    });
    setWaiting(stop.current !== null);
    if (!stop.current) setError(FAILED.blocked);
  }

  return (
    <section className="save-warning move-notice" aria-label="نشانی تازه ورود">
      {moved === null ? (
        <p>
          نشانی ورود عوض شده: <bdi dir="ltr">{newAddress}</bdi>
          <br />
          با این دکمه وعده‌ها، پروفایل و گفتگویت به آنجا می‌روند. از اینجا چیزی پاک نمی‌شود.
        </p>
      ) : (
        <p role="status">
          {`${formatNumberFa(moved)} وعده در نشانی تازه ذخیره شده.`} از این به بعد اینجا بازش کن:{" "}
          {link}
        </p>
      )}
      {owner ? (
        <p>
          آنجا با همین حساب <bdi>{owner.username}</bdi> وارد شو.
        </p>
      ) : null}
      {waiting ? <p role="status">صفحه تازه باز شد. کار آنجا ادامه دارد…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className="settings-actions">
        <button
          type="button"
          className={moved === null ? "btn btn-primary btn-block" : "link-action"}
          onClick={move}
        >
          {moved === null ? "انتقال به نشانی تازه" : "دوباره منتقل کن"}
        </button>
      </div>
    </section>
  );
}
