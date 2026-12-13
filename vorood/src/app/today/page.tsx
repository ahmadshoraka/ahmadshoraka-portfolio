"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { NumberInput, numberOr, type NumberValue } from "@/components/number-input";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";
import type { DiaryEntry } from "@/lib/types";

function levelLabel(level: string): string {
  if (level === "beginner") return "مبتدی";
  if (level === "intermediate") return "متوسط";
  return "حرفه‌ای";
}

function sourceLabel(source: string): string {
  if (source === "manual") return "دستی";
  if (source === "catalog") return "کاتالوگ";
  if (source === "ingredients") return "مواد";
  return "AI";
}

type EditDraft = {
  name: string;
  calories: NumberValue;
  proteinG: NumberValue;
  carbG: NumberValue;
  fatG: NumberValue;
};

function draftFromEntry(entry: DiaryEntry): EditDraft {
  return {
    name: entry.name,
    calories: entry.calories,
    proteinG: entry.proteinG,
    carbG: entry.carbG,
    fatG: entry.fatG,
  };
}

export default function TodayPage() {
  const router = useRouter();
  const {
    ready,
    profile,
    entriesToday,
    entriesYesterday,
    eatenCalories,
    remainingCalories,
    eatenProteinG,
    eatenCarbG,
    eatenFatG,
    updateEntry,
    copyYesterday,
    removeEntry,
    resetAll,
  } = useVorood();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [editError, setEditError] = useState("");
  const [copyNote, setCopyNote] = useState("");

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  if (!ready || !profile) {
    return <div className="loading-screen">در حال آماده‌سازی امروز…</div>;
  }

  const overBudget = remainingCalories < 0;
  const ratio = Math.min(
    100,
    Math.round((eatenCalories / Math.max(1, profile.dailyCalorieTarget)) * 100),
  );
  const showMacros = profile.level !== "beginner";

  function startEdit(entry: DiaryEntry) {
    setEditingId(entry.id);
    setDraft(draftFromEntry(entry));
    setEditError("");
    setCopyNote("");
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(null);
    setEditError("");
  }

  function saveEdit() {
    if (!editingId || !draft) return;
    const name = draft.name.trim();
    const calories = numberOr(draft.calories, Number.NaN);
    if (!name) {
      setEditError("نام وعده را بنویس.");
      return;
    }
    if (!Number.isFinite(calories) || calories <= 0) {
      setEditError("کالری باید بیشتر از صفر باشد.");
      return;
    }
    updateEntry(editingId, {
      name,
      calories: Math.round(calories),
      proteinG: Math.max(0, Math.round(numberOr(draft.proteinG, 0))),
      carbG: Math.max(0, Math.round(numberOr(draft.carbG, 0))),
      fatG: Math.max(0, Math.round(numberOr(draft.fatG, 0))),
    });
    cancelEdit();
  }

  function copyMealsFromYesterday() {
    if (entriesYesterday.length === 0) return;
    if (
      entriesToday.length > 0 &&
      !confirm("وعده‌های دیروز به فهرست امروز اضافه شود؟")
    ) {
      return;
    }
    const copied = copyYesterday();
    setCopyNote(
      copied > 0
        ? `${formatNumberFa(copied)} وعده از دیروز به امروز اضافه شد.`
        : "دیروز وعده‌ای برای کپی نبود.",
    );
  }

  return (
    <AppShell title={`سلام ${profile.name}`}>
      <div className="today-layout">
        <section className="panel panel-hero">
          <h2>بودجه کالری امروز</h2>
          <div className="stat-row">
            <div className="stat">
              <strong>{formatNumberFa(profile.dailyCalorieTarget)}</strong>
              <span>هدف</span>
            </div>
            <div className="stat">
              <strong>{formatNumberFa(eatenCalories)}</strong>
              <span>خورده</span>
            </div>
            <div className={`stat emphasis ${overBudget ? "danger" : ""}`}>
              <strong>
                {formatNumberFa(overBudget ? Math.abs(remainingCalories) : remainingCalories)}
              </strong>
              <span>{overBudget ? "بیش از هدف" : "مانده"}</span>
            </div>
          </div>
          <div
            className={overBudget ? "progress over" : "progress"}
            style={{ marginTop: "0.9rem" }}
            aria-hidden
          >
            <span style={{ width: `${ratio}%` }} />
          </div>
          <p className={overBudget ? "budget-note warn" : "budget-note"}>
            {overBudget
              ? "از بودجه امروز رد شدی؛ برای وعده بعدی سراغ گزینه‌های سبک‌تر برو."
              : `وزن هدف ${formatNumberFa(profile.targetWeightKg)} کیلو · سطح ${levelLabel(profile.level)}`}
          </p>
        </section>

        {showMacros ? (
          <section className="panel today-macros">
            <h2>ماکرو امروز</h2>
            <div className="stat-row">
              <div className="stat">
                <strong>
                  {formatNumberFa(eatenProteinG)}/{formatNumberFa(profile.proteinTargetG)}
                </strong>
                <span>پروتئین</span>
              </div>
              <div className="stat">
                <strong>
                  {formatNumberFa(eatenCarbG)}/{formatNumberFa(profile.carbTargetG)}
                </strong>
                <span>کرب</span>
              </div>
              <div className="stat">
                <strong>
                  {formatNumberFa(eatenFatG)}/{formatNumberFa(profile.fatTargetG)}
                </strong>
                <span>چربی</span>
              </div>
            </div>
          </section>
        ) : null}

        <section className="panel today-meals">
          <div className="section-head">
            <h2>وعده‌های امروز</h2>
            <div className="meal-head-actions">
              {entriesYesterday.length > 0 ? (
                <button
                  type="button"
                  className="link-action"
                  onClick={copyMealsFromYesterday}
                >
                  کپی از دیروز
                </button>
              ) : null}
              <Link href="/log" className="link-action">
                + ثبت غذا
              </Link>
            </div>
          </div>
          {copyNote ? <p className="muted meal-copy-note">{copyNote}</p> : null}
          {entriesToday.length === 0 ? (
            <div className="empty-state">
              <div className="empty-orb" aria-hidden />
              <h3>هنوز وعده‌ای ثبت نشده</h3>
              <p className="muted">
                {entriesYesterday.length > 0
                  ? "می‌توانی وعده‌های دیروز را کپی کنی یا اولین غذا را ثبت کنی."
                  : "اولین غذا را اضافه کن تا بودجه امروز زنده شود."}
              </p>
              <div className="empty-actions">
                {entriesYesterday.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={copyMealsFromYesterday}
                  >
                    کپی وعده‌های دیروز
                  </button>
                ) : null}
                <Link href="/log" className="btn btn-primary btn-sm">
                  ثبت اولین وعده
                </Link>
              </div>
            </div>
          ) : (
            <div className="list">
              {entriesToday.map((e) => (
                <div
                  key={e.id}
                  className={editingId === e.id ? "list-item meal-item editing" : "list-item meal-item"}
                >
                  {editingId === e.id && draft ? (
                    <form
                      className="meal-edit stack-gap"
                      onSubmit={(event) => {
                        event.preventDefault();
                        saveEdit();
                      }}
                    >
                      <div className="field">
                        <label htmlFor={`edit-name-${e.id}`}>نام وعده</label>
                        <input
                          id={`edit-name-${e.id}`}
                          value={draft.name}
                          onChange={(event) =>
                            setDraft((prev) =>
                              prev ? { ...prev, name: event.target.value } : prev,
                            )
                          }
                        />
                      </div>
                      <div className="field">
                        <label htmlFor={`edit-cal-${e.id}`}>کالری</label>
                        <NumberInput
                          id={`edit-cal-${e.id}`}
                          min={1}
                          value={draft.calories}
                          onChange={(value) =>
                            setDraft((prev) => (prev ? { ...prev, calories: value } : prev))
                          }
                          inputMode="numeric"
                        />
                      </div>
                      {showMacros ? (
                        <div className="meal-edit-macros">
                          <div className="field">
                            <label htmlFor={`edit-p-${e.id}`}>پروتئین</label>
                            <NumberInput
                              id={`edit-p-${e.id}`}
                              min={0}
                              value={draft.proteinG}
                              onChange={(value) =>
                                setDraft((prev) => (prev ? { ...prev, proteinG: value } : prev))
                              }
                              inputMode="numeric"
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`edit-c-${e.id}`}>کرب</label>
                            <NumberInput
                              id={`edit-c-${e.id}`}
                              min={0}
                              value={draft.carbG}
                              onChange={(value) =>
                                setDraft((prev) => (prev ? { ...prev, carbG: value } : prev))
                              }
                              inputMode="numeric"
                            />
                          </div>
                          <div className="field">
                            <label htmlFor={`edit-f-${e.id}`}>چربی</label>
                            <NumberInput
                              id={`edit-f-${e.id}`}
                              min={0}
                              value={draft.fatG}
                              onChange={(value) =>
                                setDraft((prev) => (prev ? { ...prev, fatG: value } : prev))
                              }
                              inputMode="numeric"
                            />
                          </div>
                        </div>
                      ) : null}
                      {editError ? <p className="budget-note warn">{editError}</p> : null}
                      <div className="meal-edit-actions">
                        <button type="submit" className="btn btn-primary btn-sm">
                          ذخیره
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={cancelEdit}
                        >
                          انصراف
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div>
                        <div className="item-title">{e.name}</div>
                        <div className="muted">
                          {formatNumberFa(e.calories)} کالری
                          <span className="badge">{sourceLabel(e.source)}</span>
                        </div>
                      </div>
                      <div className="meal-actions">
                        <button
                          type="button"
                          className="link-action"
                          aria-label={`ویرایش ${e.name}`}
                          onClick={() => startEdit(e)}
                        >
                          ویرایش
                        </button>
                        <button
                          type="button"
                          className="danger-text"
                          aria-label={`حذف ${e.name}`}
                          onClick={() => {
                            if (editingId === e.id) cancelEdit();
                            removeEntry(e.id);
                          }}
                        >
                          حذف
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="form-actions today-actions">
          <Link href="/chat" className="btn btn-primary btn-block">
            بپرس از دستیار: شام چی بخورم؟
          </Link>
          <button
            type="button"
            className="quiet-link"
            onClick={() => {
              if (confirm("پروفایل و داده‌های این دستگاه پاک شود؟")) {
                resetAll();
                router.replace("/");
              }
            }}
          >
            ریست داده‌های این دستگاه
          </button>
        </div>
      </div>
    </AppShell>
  );
}
