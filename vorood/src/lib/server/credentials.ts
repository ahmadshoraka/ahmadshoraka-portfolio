import { toAsciiDigits } from "@/lib/foods/normalize";
import commonPasswords from "./common-passwords.json";
import { normalizeUsername } from "./username.mjs";

export { normalizeUsername, parseUsername } from "./username.mjs";

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

export type PasswordProblem =
  | "password_short"
  | "password_long"
  | "password_common"
  | "password_is_username";

// Entries of 10+ characters from the 100,000 most used passwords in SecLists (MIT):
// Passwords/Common-Credentials/xato-net-10-million-passwords-100000.txt
const common = new Set<string>(commonPasswords);
const SEQUENCES = [
  "01234567890123456789",
  "abcdefghijklmnopqrstuvwxyz",
  "qwertyuiopasdfghjklzxcvbnm",
].flatMap((text) => [text, [...text].reverse().join("")]);

function isEasyToGuess(password: string): boolean {
  const text = toAsciiDigits(password).toLowerCase();
  return (
    common.has(text) ||
    new Set(text).size <= 3 ||
    SEQUENCES.some((sequence) => sequence.includes(text)) ||
    // An Iranian mobile number, a frequent choice that acquaintances know.
    /^(\+98|0098|0)?9\d{9}$/.test(text)
  );
}

/** The username may be null when it was not valid; the other rules still apply. */
export function findPasswordProblem(
  password: string,
  username: string | null,
): PasswordProblem | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) return "password_short";
  if (password.length > MAX_PASSWORD_LENGTH) return "password_long";
  // Also catches the username with only digits or signs added.
  const letters = (text: string) => normalizeUsername(text).replace(/[^\p{L}]/gu, "");
  if (username && letters(password) === letters(username)) return "password_is_username";
  return isEasyToGuess(password) ? "password_common" : null;
}
