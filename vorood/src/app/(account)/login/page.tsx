"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AccountForm, PasswordField, UsernameField } from "@/components/account/account-form";
import { AccountScreen } from "@/components/account/account-screen";
import { useAccount } from "@/components/account/use-account";
import { accountRequest, refreshAccount } from "@/lib/account/client";

export default function LoginPage() {
  const router = useRouter();
  const { signupOpen } = useAccount();

  return (
    <AccountScreen title="ورود به حساب">
      <section className="panel form-panel">
        <AccountForm
          submitLabel="وارد شو"
          busyLabel="در حال ورود…"
          onSubmit={async (values) => {
            await accountRequest("auth/login", values);
            await refreshAccount();
            router.push("/connect");
          }}
        >
          <UsernameField />
          <PasswordField />
        </AccountForm>
        <div className="account-links">
          <Link href="/recover" className="link-action">
            رمزم را فراموش کرده‌ام
          </Link>
          {signupOpen ? (
            <Link href="/signup" className="link-action">
              ساخت حساب
            </Link>
          ) : null}
        </div>
      </section>
    </AccountScreen>
  );
}
