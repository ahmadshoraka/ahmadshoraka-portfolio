import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ReceiveMove } from "@/components/receive-move";
import { readAddresses, requestOrigin } from "@/lib/server/auth-config";

/** Only exists on the app's current address, and only when there is an old one. */
async function oldOrigins(): Promise<string[]> {
  // Read first, so this is decided per request and not while building without settings.
  const origin = requestOrigin(await headers());
  const addresses = readAddresses();
  if (!addresses || addresses.old.length === 0 || origin !== addresses.current) notFound();
  return addresses.old;
}

export async function generateMetadata(): Promise<Metadata> {
  await oldOrigins();
  return { title: "انتقال | ورود" };
}

export default async function MovePage() {
  return <ReceiveMove oldOrigins={await oldOrigins()} />;
}
