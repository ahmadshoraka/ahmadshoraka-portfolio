import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { metadata as notFoundMetadata } from "@/app/not-found";
import { accountsFor } from "@/lib/server/account-gate";

const accountsOff = async () => !accountsFor({ headers: await headers() });

export async function generateMetadata(): Promise<Metadata> {
  if (!(await accountsOff())) return {};
  const title = String(notFoundMetadata.title);
  // Without %s, the template also replaces the titles the pages set themselves.
  return { title: { default: title, template: title } };
}

/** While accounts are off, these pages do not exist. */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  if (await accountsOff()) notFound();
  return children;
}
