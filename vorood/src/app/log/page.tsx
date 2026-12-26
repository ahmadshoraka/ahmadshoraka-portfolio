"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { startNavigationProgress } from "@/components/navigation-progress";
import { NumberInput, numberOr, type NumberValue } from "@/components/number-input";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";
import { FOOD_CATEGORY_FILTERS, FOOD_CATALOG, searchFoods } from "@/lib/foods/seed-ir";
import type { DiaryEntry, DiaryEntrySource, FoodCategory } from "@/lib/types";

type Tab = "catalog" | "manual" | "ingredients" | "ai";

type AiSuggestion = {
  id: string;
  name: string;
  calories: number;
  proteinG: number;
  carbG: number;
  fatG: number;
  servingLabel: string;
  reason: string;
};

type IngredientLineView = {
  raw: string;
  matched: boolean;
  name: string;
  assumption: string;
  calories: number;
};

function sourceToTab(source: DiaryEntrySource): Tab {
  if (source === "manual") return "manual";
  if (source === "ingredients") return "ingredients";
  if (source === "ai") return "ai";
  return "catalog";
}

function LogPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const { ready, profile, remainingCalories, entriesToday, addEntry, updateEntry } = useVorood();
  const editingEntry = useMemo(
    () => (editId ? entriesToday.find((entry) => entry.id === editId) ?? null : null),
    [editId, entriesToday],
  );
  const isEditing = Boolean(editId);
  const [tab, setTab] = useState<Tab>("catalog");
  const [editHydrated, setEditHydrated] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | "all">("all");
  const [manualName, setManualName] = useState("");
  const [manualCal, setManualCal] = useState<NumberValue>(200);
  const [manualP, setManualP] = useState<NumberValue>("");
  const [manualC, setManualC] = useState<NumberValue>("");
  const [manualF, setManualF] = useState<NumberValue>("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState("");
  const [aiItems, setAiItems] = useState<AiSuggestion[]>([]);
  const [error, setError] = useState("");
  const [ingredientsText, setIngredientsText] = useState("");
  const [ingredientsName, setIngredientsName] = useState("");
  const [ingredientsLoading, setIngredientsLoading] = useState(false);
  const [ingredientLines, setIngredientLines] = useState<IngredientLineView[]>([]);
  const [estName, setEstName] = useState("");
  const [estCal, setEstCal] = useState<NumberValue>("");
  const [estP, setEstP] = useState<NumberValue>("");
  const [estC, setEstC] = useState<NumberValue>("");
  const [estF, setEstF] = useState<NumberValue>("");
  const [hasEstimate, setHasEstimate] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  useEffect(() => {
    setEditHydrated(false);
  }, [editId]);

  useEffect(() => {
    if (!ready || !editId || editHydrated) return;
    if (!editingEntry) {
      setError("این وعده برای ویرایش پیدا نشد.");
      setEditHydrated(true);
      return;
    }
    const nextTab = sourceToTab(editingEntry.source);
    setTab(nextTab);
    setError("");
    if (nextTab === "manual") {
      setManualName(editingEntry.name);
      setManualCal(editingEntry.calories);
      setManualP(editingEntry.proteinG);
      setManualC(editingEntry.carbG);
      setManualF(editingEntry.fatG);
    }
    if (nextTab === "ingredients") {
      setIngredientsName(editingEntry.name);
      setEstName(editingEntry.name);
      setEstCal(editingEntry.calories);
      setEstP(editingEntry.proteinG);
      setEstC(editingEntry.carbG);
      setEstF(editingEntry.fatG);
      setIngredientLines([]);
      setIngredientsText("");
      setHasEstimate(true);
    }
    if (nextTab === "catalog") {
      setQuery(editingEntry.name);
    }
    setEditHydrated(true);
  }, [ready, editId, editingEntry, editHydrated]);

  function finishSave() {
    startNavigationProgress();
    router.push("/today");
  }

  function saveEntryValues(
    values: Pick<DiaryEntry, "name" | "calories" | "proteinG" | "carbG" | "fatG">,
    source: DiaryEntrySource,
    key: string,
  ) {
    if (savingKey) return;
    setSavingKey(key);
    if (editingEntry) {
      updateEntry(editingEntry.id, { ...values, source });
    } else {
      addEntry({ ...values, source });
    }
    finishSave();
  }

  const catalogItems = useMemo(
    () => searchFoods(query, category),
    [query, category],
  );

  async function loadAiSuggestions() {
    if (!profile) return;
    setAiLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ai/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          remainingCalories: Math.max(0, remainingCalories),
          level: profile.level,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "failed");
      setAiSummary(data.summary ?? "");
      setAiItems(data.suggestions ?? []);
    } catch {
      setError("پیشنهاد AI الان در دسترس نیست. از کاتالوگ یا ثبت دستی استفاده کن.");
    } finally {
      setAiLoading(false);
    }
  }

  useEffect(() => {
    if (tab === "ai" && profile && aiItems.length === 0 && !aiLoading) {
      void loadAiSuggestions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, profile]);

  async function estimateIngredients() {
    if (!ingredientsText.trim()) {
      setError("حداقل یک ماده بنویس.");
      return;
    }
    setIngredientsLoading(true);
    setError("");
    try {
      const res = await fetch("/api/ai/ingredients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: ingredientsText,
          mealName: ingredientsName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "failed");
      setIngredientLines(
        (data.lines ?? []).map(
          (l: {
            raw: string;
            matched: boolean;
            name: string;
            assumption: string;
            calories: number;
          }) => ({
            raw: l.raw,
            matched: l.matched,
            name: l.name,
            assumption: l.assumption,
            calories: l.calories,
          }),
        ),
      );
      setEstName(data.suggestedName || ingredientsName || "غذای خانگی");
      setEstCal(data.totals?.calories ?? 0);
      setEstP(data.totals?.proteinG ?? 0);
      setEstC(data.totals?.carbG ?? 0);
      setEstF(data.totals?.fatG ?? 0);
      setHasEstimate(true);
      if ((data.unmatchedCount ?? 0) > 0) {
        setError(
          `${data.unmatchedCount} ماده پیدا نشد و از جمع حذف شد. مقدار را دقیق‌تر بنویس یا بعداً اعداد را ویرایش کن.`,
        );
      }
    } catch {
      setError("محاسبه الان در دسترس نیست. بعداً دوباره امتحان کن یا ثبت دستی بزن.");
      setHasEstimate(false);
    } finally {
      setIngredientsLoading(false);
    }
  }

  if (!ready || !profile) {
    return <LoadingScreen message="در حال آماده‌سازی ثبت غذا…" />;
  }

  const overBudget = remainingCalories < 0;
  const showMacros = profile.level !== "beginner";
  const isFormTab = tab === "manual" || tab === "ingredients";

  function submitManual(e: FormEvent) {
    e.preventDefault();
    if (!manualName.trim()) return;
    saveEntryValues(
      {
        name: manualName.trim(),
        calories: numberOr(manualCal, 0),
        proteinG: numberOr(manualP, 0),
        carbG: numberOr(manualC, 0),
        fatG: numberOr(manualF, 0),
      },
      "manual",
      "manual",
    );
  }

  function submitIngredients(e: FormEvent) {
    e.preventDefault();
    const name = estName.trim() || "غذای خانگی";
    saveEntryValues(
      {
        name,
        calories: numberOr(estCal, 0),
        proteinG: numberOr(estP, 0),
        carbG: numberOr(estC, 0),
        fatG: numberOr(estF, 0),
      },
      "ingredients",
      "ingredients",
    );
  }

  return (
    <AppShell title={isEditing ? "ویرایش وعده" : "ثبت غذا"} variant="log">
      <section className={isFormTab ? "panel log-panel log-form-mode" : "panel log-panel"}>
        <div className="log-sticky">
          <p className={overBudget ? "budget-note warn" : "muted"} style={{ marginTop: 0 }}>
            {overBudget
              ? `${formatNumberFa(Math.abs(remainingCalories))} کالری بیش از هدف`
              : `مانده امروز: ${formatNumberFa(remainingCalories)} کالری`}
          </p>
          {isEditing ? (
            <div className="edit-banner">
              <p className="muted" style={{ margin: 0 }}>
                {editingEntry
                  ? `در حال ویرایش «${editingEntry.name}». از همین تب‌ها مقدار را عوض کن یا جایگزین انتخاب کن.`
                  : "وعده برای ویرایش پیدا نشد."}
              </p>
              <Link href="/today" className="link-action">
                انصراف
              </Link>
            </div>
          ) : null}
          <div className="tabs" role="tablist">
            {(
              [
                ["catalog", "کاتالوگ"],
                ["manual", "دستی"],
                ["ingredients", "مواد"],
                ["ai", "AI"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? "tab active" : "tab"}
                onClick={() => {
                  setTab(id);
                  setError("");
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "catalog" ? (
            <>
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="q">جستجو در غذاهای آماده</label>
                <input
                  id="q"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="مثلاً قیمه، بربری، تخم‌مرغ"
                />
              </div>
              <div className="log-catalog-filters" role="group" aria-label="دسته غذا">
                {FOOD_CATEGORY_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={category === item.id ? "chip active" : "chip"}
                    aria-pressed={category === item.id}
                    onClick={() => setCategory(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <p className="muted log-catalog-count">
                {catalogItems.length === FOOD_CATALOG.length && !query && category === "all"
                  ? `${formatNumberFa(catalogItems.length)} غذا در بانک`
                  : `${formatNumberFa(catalogItems.length)} نتیجه`}
              </p>
            </>
          ) : null}

          {tab === "manual" ? (
            <div className="form-intro">
              <h2>ثبت دستی</h2>
              <p className="muted">نام و کالری را خودت وارد کن.</p>
            </div>
          ) : null}

          {tab === "ingredients" ? (
            <div className="form-intro">
              <h2>از روی مواد</h2>
              <p className="muted">
                مواد را خط‌به‌خط بنویس؛ مقدار تقریبی هم می‌توانی بگذاری.
              </p>
            </div>
          ) : null}

          {tab === "ai" ? (
            <div className="stack-gap log-ai-controls">
              <p className="muted" style={{ margin: 0 }}>
                پیشنهاد بر اساس کالری مانده و سطح تو.
              </p>
              {error && tab === "ai" ? <p className="budget-note warn">{error}</p> : null}
              {aiSummary ? <p className="muted">{aiSummary}</p> : null}
            </div>
          ) : null}
        </div>

        {tab === "catalog" ? (
          <div className="log-scroll">
            <div className="list">
              {catalogItems.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-orb" aria-hidden />
                  <h3>چیزی پیدا نشد</h3>
                  <p className="muted">عبارت دیگری امتحان کن یا از ثبت دستی استفاده کن.</p>
                </div>
              ) : (
                catalogItems.map((f) => (
                  <div key={f.id} className="list-item">
                    <div>
                      <div className="item-title">{f.nameFa}</div>
                      <div className="muted">
                        {formatNumberFa(f.calories)} کالری · {f.servingLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={
                        savingKey === `catalog:${f.id}`
                          ? "btn btn-ghost btn-sm is-busy"
                          : "btn btn-ghost btn-sm"
                      }
                      disabled={Boolean(savingKey)}
                      aria-busy={savingKey === `catalog:${f.id}`}
                      onClick={() => {
                        saveEntryValues(
                          {
                            name: f.nameFa,
                            calories: f.calories,
                            proteinG: f.proteinG,
                            carbG: f.carbG,
                            fatG: f.fatG,
                          },
                          "catalog",
                          `catalog:${f.id}`,
                        );
                      }}
                    >
                      {savingKey === `catalog:${f.id}` ? (
                        <span className="btn-busy">
                          <Spinner size="sm" />
                          در حال ثبت…
                        </span>
                      ) : isEditing ? (
                        "جایگزین"
                      ) : (
                        "افزودن"
                      )}
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}

        {tab === "manual" ? (
          <>
            <div className="form-screen-body log-form-body">
              <form id="manual-form" className="panel form-panel" onSubmit={submitManual}>
                <div className="field">
                  <label htmlFor="mname">نام غذا</label>
                  <input
                    id="mname"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="غذای خانگی یا بیرون"
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="mcal">کالری</label>
                  <NumberInput
                    id="mcal"
                    min={0}
                    value={manualCal}
                    onChange={setManualCal}
                    inputMode="numeric"
                    required
                  />
                </div>
                {showMacros ? (
                  <>
                    <div className="field">
                      <label htmlFor="mp">پروتئین (g)</label>
                      <NumberInput
                        id="mp"
                        min={0}
                        value={manualP}
                        onChange={setManualP}
                        inputMode="numeric"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="mc">کربوهیدرات (g)</label>
                      <NumberInput
                        id="mc"
                        min={0}
                        value={manualC}
                        onChange={setManualC}
                        inputMode="numeric"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="mf">چربی (g)</label>
                      <NumberInput
                        id="mf"
                        min={0}
                        value={manualF}
                        onChange={setManualF}
                        inputMode="numeric"
                      />
                    </div>
                  </>
                ) : null}
              </form>
            </div>
            <div className="form-actions log-form-actions">
              <button
                type="submit"
                form="manual-form"
                className={
                  savingKey === "manual"
                    ? "btn btn-primary btn-block is-busy"
                    : "btn btn-primary btn-block"
                }
                disabled={Boolean(savingKey)}
                aria-busy={savingKey === "manual"}
              >
                {savingKey === "manual" ? (
                  <span className="btn-busy">
                    <Spinner size="sm" />
                    در حال ثبت…
                  </span>
                ) : isEditing ? (
                  "ذخیره تغییرات"
                ) : (
                  "ثبت دستی"
                )}
              </button>
            </div>
          </>
        ) : null}

        {tab === "ingredients" ? (
          <>
            <div className="form-screen-body log-form-body">
              <div className="panel form-panel">
                <div className="field">
                  <label htmlFor="iname">نام وعده (اختیاری)</label>
                  <input
                    id="iname"
                    value={ingredientsName}
                    onChange={(e) => setIngredientsName(e.target.value)}
                    placeholder="مثلاً ناهار خانگی"
                  />
                </div>
                <div className="field">
                  <label htmlFor="iingredients">مواد تشکیل‌دهنده</label>
                  <textarea
                    id="iingredients"
                    rows={5}
                    value={ingredientsText}
                    onChange={(e) => {
                      setIngredientsText(e.target.value);
                      setHasEstimate(false);
                    }}
                    placeholder={"برنج ۱ بشقاب\nسینه مرغ ۱۵۰ گرم\nروغن ۱ قاشق\nپیاز"}
                  />
                </div>
                {error && tab === "ingredients" ? (
                  <p className="budget-note warn">{error}</p>
                ) : null}

                {hasEstimate ? (
                  <>
                    <div className="ingredient-lines" aria-live="polite">
                      {ingredientLines.map((line, idx) => (
                        <div
                          key={`${line.raw}-${idx}`}
                          className={
                            line.matched ? "ingredient-line" : "ingredient-line unmatched"
                          }
                        >
                          <strong>
                            {line.matched ? line.name : line.raw}
                            {line.matched
                              ? ` · ${formatNumberFa(line.calories)} کالری`
                              : ""}
                          </strong>
                          <span className="muted">{line.assumption}</span>
                        </div>
                      ))}
                    </div>

                    <form id="ingredients-form" className="stack-gap" onSubmit={submitIngredients}>
                      <div className="field">
                        <label htmlFor="ename">نام نهایی</label>
                        <input
                          id="ename"
                          value={estName}
                          onChange={(e) => setEstName(e.target.value)}
                          required
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="ecal">کالری (قابل ویرایش)</label>
                        <NumberInput
                          id="ecal"
                          min={0}
                          value={estCal}
                          onChange={setEstCal}
                          inputMode="numeric"
                          required
                        />
                      </div>
                      {showMacros ? (
                        <>
                          <div className="field">
                            <label htmlFor="ep">پروتئین (g)</label>
                            <NumberInput
                              id="ep"
                              min={0}
                              value={estP}
                              onChange={setEstP}
                              inputMode="numeric"
                            />
                          </div>
                          <div className="field">
                            <label htmlFor="ec">کربوهیدرات (g)</label>
                            <NumberInput
                              id="ec"
                              min={0}
                              value={estC}
                              onChange={setEstC}
                              inputMode="numeric"
                            />
                          </div>
                          <div className="field">
                            <label htmlFor="ef">چربی (g)</label>
                            <NumberInput
                              id="ef"
                              min={0}
                              value={estF}
                              onChange={setEstF}
                              inputMode="numeric"
                            />
                          </div>
                        </>
                      ) : null}
                    </form>
                  </>
                ) : null}
              </div>
            </div>
            <div className="form-actions log-form-actions">
              <button
                type="button"
                className={
                  ingredientsLoading
                    ? "btn btn-ghost btn-block is-busy"
                    : "btn btn-ghost btn-block"
                }
                disabled={ingredientsLoading || Boolean(savingKey)}
                aria-busy={ingredientsLoading}
                onClick={() => void estimateIngredients()}
              >
                {ingredientsLoading ? (
                  <span className="btn-busy">
                    <Spinner size="sm" />
                    در حال محاسبه…
                  </span>
                ) : (
                  "محاسبه کالری و ماکرو"
                )}
              </button>
              {hasEstimate ? (
                <button
                  type="submit"
                  form="ingredients-form"
                  className={
                    savingKey === "ingredients"
                      ? "btn btn-primary btn-block is-busy"
                      : "btn btn-primary btn-block"
                  }
                  disabled={Boolean(savingKey) || ingredientsLoading}
                  aria-busy={savingKey === "ingredients"}
                >
                  {savingKey === "ingredients" ? (
                    <span className="btn-busy">
                      <Spinner size="sm" />
                      در حال ثبت…
                    </span>
                  ) : isEditing ? (
                    "ذخیره تغییرات"
                  ) : (
                    "ثبت این وعده"
                  )}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {tab === "ai" ? (
          <>
            <div className="log-scroll">
              <div className="list">
                {aiItems.length === 0 && !aiLoading ? (
                  <div className="empty-state">
                    <div className="empty-orb" aria-hidden />
                    <h3>پیشنهادی آماده نیست</h3>
                    <p className="muted">تازه‌سازی را بزن یا از کاتالوگ انتخاب کن.</p>
                  </div>
                ) : (
                  aiItems.map((s) => (
                    <div key={s.id} className="list-item">
                      <div>
                        <div className="item-title">{s.name}</div>
                        <div className="muted">
                          {formatNumberFa(s.calories)} کالری · {s.servingLabel}
                        </div>
                        <div className="muted">{s.reason}</div>
                      </div>
                      <button
                        type="button"
                        className={
                          savingKey === `ai:${s.id}`
                            ? "btn btn-ghost btn-sm is-busy"
                            : "btn btn-ghost btn-sm"
                        }
                        disabled={Boolean(savingKey) || aiLoading}
                        aria-busy={savingKey === `ai:${s.id}`}
                        onClick={() => {
                          saveEntryValues(
                            {
                              name: s.name,
                              calories: s.calories,
                              proteinG: s.proteinG,
                              carbG: s.carbG,
                              fatG: s.fatG,
                            },
                            "ai",
                            `ai:${s.id}`,
                          );
                        }}
                      >
                        {savingKey === `ai:${s.id}` ? (
                          <span className="btn-busy">
                            <Spinner size="sm" />
                            در حال ثبت…
                          </span>
                        ) : isEditing ? (
                          "جایگزین"
                        ) : (
                          "افزودن"
                        )}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
            <div className="form-actions log-form-actions">
              <button
                type="button"
                className={
                  aiLoading ? "btn btn-ghost btn-block is-busy" : "btn btn-ghost btn-block"
                }
                onClick={() => void loadAiSuggestions()}
                disabled={aiLoading || Boolean(savingKey)}
                aria-busy={aiLoading}
              >
                {aiLoading ? (
                  <span className="btn-busy">
                    <Spinner size="sm" />
                    در حال پیشنهاد…
                  </span>
                ) : (
                  "تازه‌سازی پیشنهادها"
                )}
              </button>
            </div>
          </>
        ) : null}
      </section>
    </AppShell>
  );
}

export default function LogPage() {
  return (
    <Suspense fallback={<LoadingScreen message="در حال آماده‌سازی ثبت غذا…" />}>
      <LogPageInner />
    </Suspense>
  );
}
