"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { NumberInput, numberOr, type NumberValue } from "@/components/number-input";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";
import { FOOD_CATALOG, searchFoods } from "@/lib/foods/seed-ir";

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

export default function LogPage() {
  const router = useRouter();
  const { ready, profile, remainingCalories, addEntry } = useVorood();
  const [tab, setTab] = useState<Tab>("catalog");
  const [query, setQuery] = useState("");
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

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  const foods = useMemo(() => searchFoods(query), [query]);
  const catalogItems = query ? foods : FOOD_CATALOG;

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
    return <div className="loading-screen">در حال آماده‌سازی ثبت غذا…</div>;
  }

  const overBudget = remainingCalories < 0;
  const showMacros = profile.level !== "beginner";

  return (
    <AppShell title="ثبت غذا" variant="log">
      <section className="panel log-panel">
        <div className="log-sticky">
          <p className={overBudget ? "budget-note warn" : "muted"} style={{ marginTop: 0 }}>
            {overBudget
              ? `${formatNumberFa(Math.abs(remainingCalories))} کالری بیش از هدف`
              : `مانده امروز: ${formatNumberFa(remainingCalories)} کالری`}
          </p>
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
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="q">جستجو در غذاهای آماده</label>
              <input
                id="q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="مثلاً قیمه، نان، تخم‌مرغ"
              />
            </div>
          ) : null}

          {tab === "ingredients" ? (
            <p className="muted" style={{ margin: 0 }}>
              مواد را خط‌به‌خط بنویس؛ مقدار تقریبی هم می‌توانی بگذاری.
            </p>
          ) : null}

          {tab === "ai" ? (
            <div className="stack-gap log-ai-controls">
              <p className="muted" style={{ margin: 0 }}>
                پیشنهاد بر اساس کالری مانده و سطح تو.
              </p>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                onClick={() => void loadAiSuggestions()}
                disabled={aiLoading}
              >
                {aiLoading ? "در حال پیشنهاد…" : "تازه‌سازی پیشنهادها"}
              </button>
              {error && tab === "ai" ? <p className="budget-note warn">{error}</p> : null}
              {aiSummary ? <p className="muted">{aiSummary}</p> : null}
            </div>
          ) : null}
        </div>

        <div className="log-scroll">
          {tab === "catalog" ? (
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
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        addEntry({
                          name: f.nameFa,
                          calories: f.calories,
                          proteinG: f.proteinG,
                          carbG: f.carbG,
                          fatG: f.fatG,
                          source: "catalog",
                        });
                        router.push("/today");
                      }}
                    >
                      افزودن
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : null}

          {tab === "manual" ? (
            <form
              className="stack-gap"
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualName.trim()) return;
                addEntry({
                  name: manualName.trim(),
                  calories: numberOr(manualCal, 0),
                  proteinG: numberOr(manualP, 0),
                  carbG: numberOr(manualC, 0),
                  fatG: numberOr(manualF, 0),
                  source: "manual",
                });
                router.push("/today");
              }}
            >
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
              <button type="submit" className="btn btn-primary btn-block">
                ثبت دستی
              </button>
            </form>
          ) : null}

          {tab === "ingredients" ? (
            <div className="stack-gap">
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
                  rows={6}
                  value={ingredientsText}
                  onChange={(e) => {
                    setIngredientsText(e.target.value);
                    setHasEstimate(false);
                  }}
                  placeholder={"برنج ۱ بشقاب\nسینه مرغ ۱۵۰ گرم\nروغن ۱ قاشق\nپیاز"}
                />
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-block"
                disabled={ingredientsLoading}
                onClick={() => void estimateIngredients()}
              >
                {ingredientsLoading ? "در حال محاسبه…" : "محاسبه کالری و ماکرو"}
              </button>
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

                  <form
                    className="stack-gap"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const name = estName.trim() || "غذای خانگی";
                      addEntry({
                        name,
                        calories: numberOr(estCal, 0),
                        proteinG: numberOr(estP, 0),
                        carbG: numberOr(estC, 0),
                        fatG: numberOr(estF, 0),
                        source: "ingredients",
                      });
                      router.push("/today");
                    }}
                  >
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
                    <button type="submit" className="btn btn-primary btn-block">
                      ثبت این وعده
                    </button>
                  </form>
                </>
              ) : null}
            </div>
          ) : null}

          {tab === "ai" ? (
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
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        addEntry({
                          name: s.name,
                          calories: s.calories,
                          proteinG: s.proteinG,
                          carbG: s.carbG,
                          fatG: s.fatG,
                          source: "ai",
                        });
                        router.push("/today");
                      }}
                    >
                      افزودن
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : null}
        </div>
      </section>
    </AppShell>
  );
}
