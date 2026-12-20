export function toAsciiDigits(input: string): string {
  return input.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

/** Fold Persian/Arabic letter variants so catalog search can match typed queries. */
export function normalizeFa(text: string): string {
  return toAsciiDigits(text)
    .replace(/\u200c/g, "")
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/ة/g, "ه")
    .replace(/[أإآ]/g, "ا")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
