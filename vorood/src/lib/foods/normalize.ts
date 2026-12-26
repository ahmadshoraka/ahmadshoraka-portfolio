export function toAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** Fold Persian/Arabic letter variants so catalog search can match typed queries. */
export function normalizeFa(text: string): string {
  return toAsciiDigits(text)
    .replace(/[\u200c\u0640\u064b-\u065f\u0670]/g, "")
    .replace(/[يىئ]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[ةۀ]/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/[أإآ]/g, "ا")
    .replace(/ء/g, "")
    .replace(/خورشت(?!ی)/g, "خورش")
    .replace(/[()،,.«»؟?!:؛;\-_/]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Spaces and half-spaces are typed inconsistently, so compare without them. */
export function joinedKey(text: string): string {
  return normalizeFa(text).replace(/ /g, "");
}

/** Folds letters that sound alike and colloquial endings: قرمه/غرمه, فسنجان/فسنجون, بادام/بادوم. */
export function soundKey(text: string): string {
  return joinedKey(text)
    .replace(/غ/g, "ق")
    .replace(/ط/g, "ت")
    .replace(/[صث]/g, "س")
    .replace(/[ذضظ]/g, "ز")
    .replace(/ح/g, "ه")
    .replace(/ع/g, "ا")
    .replace(/ا([نم])/g, "و$1")
    .replace(/(.)\1+/g, "$1");
}
