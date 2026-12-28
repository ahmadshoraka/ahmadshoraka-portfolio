"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AccountForm, PasswordField, UsernameField } from "@/components/account/account-form";
import { AccountScreen } from "@/components/account/account-screen";
import { RecoveryCodePanel } from "@/components/account/recovery-code-panel";
import { useAccount } from "@/components/account/use-account";
import { accountRequest, refreshAccount } from "@/lib/account/client";

export default function SignupPage() {
  const router = useRouter();
  const { status, signupOpen } = useAccount();
  const [created, setCreated] = useState<{ username: string; code: string } | null>(null);

  if (created) {
    return (
      <AccountScreen title="حسابت ساخته شد">
        <RecoveryCodePanel
          username={created.username}
          code={created.code}
          doneLabel="ادامه"
          onDone={() => router.push("/connect")}
        />
      </AccountScreen>
    );
  }

  if (status === "signed-out" && !signupOpen) {
    return (
      <AccountScreen title="ثبت‌نام فعلاً بسته است">
        <Link href="/login" className="btn btn-primary btn-block">
          حساب دارم
        </Link>
      </AccountScreen>
    );
  }

  return (
    <AccountScreen title="ساخت حساب" intro="ثبت‌نام فعلاً فقط با کد دعوت است.">
      <section className="panel form-panel">
        <AccountForm
          submitLabel="حساب بساز"
          busyLabel="در حال ساخت…"
          onSubmit={async (values) => {
            const { user, recoveryCode } = await accountRequest("auth/signup", values);
            setCreated({ username: user!.username, code: recoveryCode! });
            void refreshAccount();
          }}
        >
          <div className="field">
            <label htmlFor="invite">کد دعوت</label>
            <input
              id="invite"
              name="inviteCode"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              required
            />
          </div>
          <UsernameField hint="حرف فارسی یا انگلیسی، عدد و _ بدون فاصله؛ مثل سارا_۸۵" />
          <PasswordField isNew />
        </AccountForm>
        <p className="field-hint">
          با ساخت حساب، <Link href="/privacy">آنچه روی سرور می‌ماند</Link> را می‌پذیری.
        </p>
        <div className="account-links">
          <Link href="/login" className="link-action">
            حساب دارم
          </Link>
        </div>
      </section>
    </AccountScreen>
  );
}
