import { rememberContact } from "../offline/client";

export type AccountUser = { id: string; username: string };

export type AccountState = {
  /** "off" also covers "not known yet to be on", so nothing about accounts shows by mistake. */
  status: "loading" | "off" | "unreachable" | "signed-out" | "signed-in";
  signupOpen: boolean;
  user: AccountUser | null;
  /** Set when the app has moved and this is the old address. */
  newAddress: string | null;
  /** False after the last question got no answer. The rest is then what was known before. */
  reachable: boolean;
};

const RETRY_MS = 30_000;

/** For text, not JSX (use <bdi> there): keeps a name with both Persian and English letters in its own order. */
export function isolate(username: string): string {
  return `\u2068${username}\u2069`;
}

export const LOADING_ACCOUNT: AccountState = {
  status: "loading",
  signupOpen: false,
  user: null,
  newAddress: null,
  reachable: true,
};

let state = LOADING_ACCOUNT;
let started = false;
let retry: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setState(next: AccountState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function setUnreachable() {
  const status = state.status === "loading" ? "off" : state.status;
  setState({ ...state, status, reachable: false });
  retry = setTimeout(refreshAccount, RETRY_MS);
}

export async function refreshAccount(): Promise<void> {
  clearTimeout(retry);
  try {
    const response = await fetch("/api/auth/session", { cache: "no-store" });
    if (response.status === 503) {
      setState({ ...LOADING_ACCOUNT, status: "unreachable" });
      return;
    }
    const body = await response.json();
    void rememberContact();
    if (!response.ok || !body.enabled) {
      const newAddress = typeof body.newAddress === "string" ? body.newAddress : null;
      setState({ ...LOADING_ACCOUNT, status: "off", newAddress });
      return;
    }
    setState({
      status: body.user ? "signed-in" : "signed-out",
      signupOpen: body.signupOpen,
      user: body.user,
      newAddress: null,
      reachable: true,
    });
  } catch {
    setUnreachable();
  }
}

export function getAccount(): AccountState {
  return state;
}

export function subscribeAccount(listener: () => void): () => void {
  listeners.add(listener);
  if (!started) {
    started = true;
    void refreshAccount();
    window.addEventListener("online", refreshAccount);
    window.addEventListener("offline", refreshAccount);
  }
  return () => {
    listeners.delete(listener);
  };
}

const MESSAGES: Record<string, string> = {
  wrong_credentials: "نام کاربری یا رمز درست نیست.",
  wrong_password: "رمز فعلی درست نیست.",
  wrong_recovery_code: "نام کاربری یا کد بازیابی درست نیست، یا کد قبلاً استفاده شده.",
  wrong_invite: "کد دعوت درست نیست. آن را از کسی که دعوتت کرده بپرس.",
  signup_closed: "ثبت‌نام فعلاً بسته است.",
  username_format:
    "نام کاربری باید ۳ تا ۲۰ نویسه و بدون فاصله باشد، با حرف شروع شود و فقط حرف فارسی، عربی یا انگلیسی، عدد یا _ داشته باشد.",
  username_taken: "این نام کاربری گرفته شده. یکی دیگر انتخاب کن.",
  password_short: "رمز باید دست‌کم ۱۰ نویسه باشد.",
  password_long: "رمز خیلی بلند است.",
  password_common: "این رمز را راحت می‌شود حدس زد. چند کلمه بی‌ربط کنار هم بگذار.",
  password_is_username: "رمز نباید همان نام کاربری باشد.",
  signed_out: "از حسابت خارج شده‌ای. دوباره وارد شو.",
  busy: "سرور شلوغ است. چند ثانیه دیگر دوباره امتحان کن.",
};

const FALLBACK = "الان به سرور وصل نمی‌شویم. کمی بعد دوباره امتحان کن.";

function messageFor(code: string | undefined, retryAfter: number | undefined): string {
  if (code === "too_many_attempts") {
    const minutes = Math.max(1, Math.ceil((retryAfter ?? 60) / 60)).toLocaleString("fa-IR");
    return `تلاش‌ها زیاد شد. ${minutes} دقیقه دیگر دوباره امتحان کن.`;
  }
  return MESSAGES[code ?? ""] ?? FALLBACK;
}

export type AccountAnswer = { user?: AccountUser; recoveryCode?: string };

/** Sends an account request. Throws an Error whose message can be shown as it is. */
export async function accountRequest(path: string, body: object = {}): Promise<AccountAnswer> {
  let response: Response;
  let answer: AccountAnswer & { error?: string; retryAfter?: number };
  try {
    response = await fetch(`/api/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    answer = await response.json();
  } catch {
    throw new Error(FALLBACK);
  }
  if (!response.ok) {
    if (answer.error === "signed_out") void refreshAccount();
    throw new Error(messageFor(answer.error, answer.retryAfter));
  }
  return answer;
}
