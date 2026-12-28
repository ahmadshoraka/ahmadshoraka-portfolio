"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Spinner } from "@/components/spinner";

export function UsernameField({ hint }: { hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>نام کاربری</label>
      <input
        id={id}
        name="username"
        dir="auto"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
      />
      {hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export function PasswordField({
  name = "password",
  label = "رمز",
  isNew = false,
}: {
  name?: string;
  label?: string;
  isNew?: boolean;
}) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password-row">
        <input
          id={id}
          name={name}
          type={visible ? "text" : "password"}
          dir="ltr"
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
        />
        <button
          type="button"
          className="link-action"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? `پنهان کردن ${label}` : `نمایش ${label}`}
        >
          {visible ? "پنهان" : "نمایش"}
        </button>
      </div>
      {isNew ? (
        <p className="field-hint">دست‌کم ۱۰ نویسه. چند کلمه بی‌ربط کنار هم خوب و به‌یادماندنی است.</p>
      ) : null}
    </div>
  );
}

/** Shows the error of a failed submit and blocks a second submit while one is running. */
export function AccountForm({
  submitLabel,
  busyLabel,
  danger = false,
  onSubmit,
  children,
}: {
  submitLabel: string;
  busyLabel: string;
  danger?: boolean;
  onSubmit: (values: Record<string, string>) => Promise<void>;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const empty = form.querySelector<HTMLInputElement>("input:invalid");
    if (empty) {
      setError("همه خانه‌ها را پر کن.");
      empty.focus();
      return;
    }
    const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setBusy(true);
    setError("");
    try {
      await onSubmit(values);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    // noValidate: the browser's own messages follow its language, not the app's.
    <form className="account-form" method="post" noValidate onSubmit={submit}>
      {children}
      {error ? (
        <p className="settings-notice error" role="alert">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        className={danger ? "btn btn-danger btn-block" : "btn btn-primary btn-block"}
        disabled={busy}
        aria-busy={busy}
      >
        {busy ? (
          <span className="btn-busy">
            <Spinner size="sm" />
            {busyLabel}
          </span>
        ) : (
          submitLabel
        )}
      </button>
    </form>
  );
}
