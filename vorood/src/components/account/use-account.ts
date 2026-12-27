"use client";

import { useSyncExternalStore } from "react";
import { getAccount, LOADING_ACCOUNT, subscribeAccount } from "@/lib/account/client";

export function useAccount() {
  return useSyncExternalStore(subscribeAccount, getAccount, () => LOADING_ACCOUNT);
}
