import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { accountsFor } from "@/lib/server/account-gate";

/** While accounts are off, these pages do not exist. */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  if (!accountsFor({ headers: await headers() })) notFound();
  return children;
}
