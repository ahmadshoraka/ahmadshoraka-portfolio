const split = (aliases) => aliases.split("|").map((a) => a.trim()).filter(Boolean);

/** Single food: one source record scaled to the serving weight. */
export const s = (id, name, aliases, source, grams, label) => ({
  kind: "single", id, name, aliases: split(aliases), source, grams, label, estimated: false,
});

/** Proxy: the closest published record for a food that has no record of its own. */
export const p = (...args) => ({ ...s(...args), estimated: true });

/** Mixed dish: sum of ingredient grams, then the served weight. Always an estimate. */
export const m = (id, name, aliases, recipe, grams, label) => ({
  kind: "mixed", id, name, aliases: split(aliases), recipe, grams, label, estimated: true,
});
