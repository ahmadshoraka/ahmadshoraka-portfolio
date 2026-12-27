export const STORAGE_KEYS = {
  profile: "vorood.profile.v1",
  diary: "vorood.diary.v1",
  chat: "vorood.chat.v1",
  sync: "vorood.sync.v1",
} as const;

/** Unreadable values are copied here before anything can overwrite them. */
export const DAMAGED_PREFIX = "vorood.damaged.";

/** A copy of this device from just before it was connected to an account. */
export const BEFORE_ACCOUNT_KEY = "vorood.before-account.v1";

/** On an address the app has left: where this browser's data was confirmed to have arrived. */
export const MOVED_KEY = "vorood.moved.v1";
