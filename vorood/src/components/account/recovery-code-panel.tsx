"use client";

import { useState } from "react";
import { downloadText } from "@/lib/download";

export function RecoveryCodePanel({
  username,
  code,
  doneLabel,
  onDone,
}: {
  username: string;
  code: string;
  doneLabel: string;
  onDone: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [note, setNote] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setNote("کد کپی شد.");
    } catch {
      setNote("کپی نشد. کد را انتخاب کن یا فایلش را دانلود کن.");
    }
  }

  function download() {
    downloadText(
      `vorood-recovery-${username}.txt`,
      `کد بازیابی حساب ورود\nنام کاربری: ${username}\nکد: ${code}\n`,
      "text/plain",
    );
    setNote("فایل کد ساخته شد. آن را جای امنی نگه دار.");
  }

  return (
    <section className="panel form-panel">
      <h2>کد بازیابی‌ات را نگه دار</h2>
      <p className="muted">
        اگر رمزت را فراموش کنی، فقط با این کد می‌توانی خودت رمز تازه بسازی. این کد دیگر نشان داده
        نمی‌شود.
      </p>
      <p>
        نام کاربری: <strong><bdi>{username}</bdi></strong>
      </p>
      <p className="recovery-code" dir="ltr">
        {code}
      </p>
      <div className="row-2 recovery-actions">
        <button type="button" className="btn btn-ghost" onClick={copy}>
          کپی کد
        </button>
        <button type="button" className="btn btn-ghost" onClick={download}>
          دانلود فایل
        </button>
      </div>
      {note ? (
        <p className="field-hint" role="status">
          {note}
        </p>
      ) : null}
      <label className="check-row">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
        کد را جایی بیرون از این صفحه نگه داشته‌ام
      </label>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={!saved}
        onClick={onDone}
      >
        {doneLabel}
      </button>
    </section>
  );
}
