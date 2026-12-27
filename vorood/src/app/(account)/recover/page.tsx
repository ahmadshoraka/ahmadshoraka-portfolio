"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AccountForm, PasswordField, UsernameField } from "@/components/account/account-form";
import { AccountScreen } from "@/components/account/account-screen";
import { RecoveryCodePanel } from "@/components/account/recovery-code-panel";
import { accountRequest, refreshAccount } from "@/lib/account/client";

export default function RecoverPage() {
  const router = useRouter();
  const [renewed, setRenewed] = useState<{ username: string; code: string } | null>(null);

  if (renewed) {
    return (
      <AccountScreen
        title="رمزت عوض شد"
        intro="کد قبلی دیگر کار نمی‌کند و همه دستگاه‌های دیگر از حساب خارج شدند."
      >
        <RecoveryCodePanel
          username={renewed.username}
          code={renewed.code}
          doneLabel="برو به امروز"
          onDone={() => router.push("/today")}
        />
      </AccountScreen>
    );
  }

  return (
    <AccountScreen
      title="ساخت رمز تازه"
      intro="کد بازیابی را هنگام ثبت‌نام گرفته‌ای. اگر گمش کرده‌ای، به کسی که دعوتت کرده پیام بده."
    >
      <section className="panel form-panel">
        <AccountForm
          submitLabel="رمز را عوض کن"
          busyLabel="در حال تغییر…"
          onSubmit={async (values) => {
            const { user, recoveryCode } = await accountRequest("auth/recover", values);
            setRenewed({ username: user!.username, code: recoveryCode! });
            void refreshAccount();
          }}
        >
          <UsernameField />
          <div className="field">
            <label htmlFor="recovery">کد بازیابی</label>
            <input
              id="recovery"
              name="recoveryCode"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
              required
            />
          </div>
          <PasswordField name="newPassword" label="رمز تازه" isNew />
        </AccountForm>
        <div className="account-links">
          <Link href="/login" className="link-action">
            برگشت به ورود
          </Link>
        </div>
      </section>
    </AccountScreen>
  );
}
