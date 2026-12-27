import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ReceiveMove } from "@/components/receive-move";
import { readAddresses, requestOrigin } from "@/lib/server/auth-config";

export const metadata: Metadata = { title: "انتقال | ورود" };

/** Only exists on the app's current address, and only when there is an old one. */
export default async function MovePage() {
  // Read first, so this is decided per request and not while building without settings.
  const origin = requestOrigin(await headers());
  const addresses = readAddresses();
  if (!addresses || addresses.old.length === 0 || origin !== addresses.current) notFound();
  return <ReceiveMove oldOrigins={addresses.old} />;
}
