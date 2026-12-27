import { createHash, randomBytes } from "node:crypto";

// Plain JavaScript, because the server command in scripts/db uses it without a build.

// No I, L, O or U, which are easy to misread. 32 symbols, so each byte maps evenly.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20;

/** 100 random bits as XXXXX-XXXXX-XXXXX-XXXXX. */
export function createRecoveryCode() {
  const symbols = Array.from(randomBytes(LENGTH), (byte) => ALPHABET[byte % 32]).join("");
  return symbols.match(/.{5}/g)?.join("-") ?? "";
}

/**
 * A fast hash is enough here: unlike a password, the code is too random to guess.
 * @param {string} typed
 */
export function hashRecoveryCode(typed) {
  const symbols = typed
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1")
    .replace(/[^0-9A-Z]/g, "");
  return createHash("sha256").update(symbols).digest("hex");
}
