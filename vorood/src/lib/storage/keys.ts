export const STORAGE_KEYS = {
  profile: "vorood.profile.v1",
  diary: "vorood.diary.v1",
  chat: "vorood.chat.v1",
  sync: "vorood.sync.v1",
} as const;

/** Unreadable values are copied here before anything can overwrite them. */
export const DAMAGED_PREFIX = "vorood.damaged.";

/** A backup of this device from just before it was connected to an account. */
export const BEFORE_ACCOUNT_KEY = "vorood.before-account.v1";
