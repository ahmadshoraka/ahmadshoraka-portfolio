// Plain JavaScript, because the server command in scripts/db uses it without a build.

// English letters, and the Arabic-script letters of Persian and Arabic, in the one form
// that normalizeUsername leaves. Everything else is refused, including other scripts
// whose letters look like these (Cyrillic а, Urdu ہ) and every invisible character.
const LETTER =
  "a-z\\u0621-\\u063A\\u0641\\u0642\\u0644-\\u0648\\u067E\\u0686\\u0698\\u06A9\\u06AF\\u06C0\\u06CC";
const USERNAME = new RegExp(`^[${LETTER}][${LETTER}0-9_]{2,19}$`);

/**
 * The form a username is stored, compared and rate-limited in, so a name looks one
 * way and is one account however a keyboard typed it. Also for names that are not valid.
 * @param {string} typed
 * @returns {string}
 */
export function normalizeUsername(typed) {
  return (
    typed
      // Presentation forms (ﻻ), full-width Latin and composed hamza (ا + ٔ = أ).
      .normalize("NFKC")
      // Vowel marks, kashida and the half-space (نیم‌فاصله) change only the look,
      // and are typed one time and left out the next.
      .replace(/[\u064B-\u0652\u0670\u0640\u200C]/g, "")
      .replace(/[\u064A\u0649]/g, "\u06CC")
      .replace(/\u0643/g, "\u06A9")
      .replace(/\u06CC\u0654/g, "\u0626")
      .replace(/\u0647\u0654/g, "\u06C0")
      .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
      .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
      .trim()
      .toLowerCase()
  );
}

/**
 * The stored form, or null when the name is not allowed.
 * @param {string} typed
 * @returns {string | null}
 */
export function parseUsername(typed) {
  const username = normalizeUsername(typed);
  return USERNAME.test(username) ? username : null;
}
