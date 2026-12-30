"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { CalorieRing } from "@/components/calorie-ring";
import { EmptyPlate } from "@/components/empty-plate";
import { FoodSymbol } from "@/components/food-symbol";
import { LoadingScreen } from "@/components/loading-screen";
import { MealActions } from "@/components/meal-actions";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";
import { formatNumberFa } from "@/lib/calories";

function levelLabel(level: string): string {
  if (level === "beginner") return "مبتدی";
  if (level === "intermediate") return "متوسط";
  return "حرفه‌ای";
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
    copyYesterday,
    removeEntry,
  } = useVorood();
  const [copyNote, setCopyNote] = useState("");
  const [copying, setCopying] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  if (!ready || !profile) {
    return <LoadingScreen message="در حال آماده‌سازی امروز…" />;
  }

  const overBudget = remainingCalories < 0;
  const ratio = Math.min(
    100,
    Math.round((eatenCalories / Math.max(1, profile.dailyCalorieTarget)) * 100),
  );

  function copyMealsFromYesterday() {
    if (copying || entriesYesterday.length === 0) return;
    if (
      entriesToday.length > 0 &&
      !confirm("وعده‌های دیروز به فهرست امروز اضافه شود؟")
    ) {
      return;
    }
    setCopying(true);
    window.setTimeout(() => {
      const copied = copyYesterday();
      setCopyNote(
        copied > 0
          ? `${formatNumberFa(copied)} وعده از دیروز به امروز اضافه شد.`
          : "دیروز وعده‌ای برای کپی نبود.",
      );
      setCopying(false);
    }, 280);
  }

  function deleteMeal(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    window.setTimeout(() => {
      removeEntry(id);
      setDeletingId(null);
    }, 220);
  }

  return (
    <AppShell
      title={`سلام ${profile.name}`}
      action={
        <Link href="/profile" className="link-action topbar-action">
          پروفایل
        </Link>
      }
    >
      <div className="today-layout">
        <section className="panel panel-hero calorie-hero" aria-labelledby="today-budget-title">
          <h2 id="today-budget-title" className="sr-only">
            بودجه کالری امروز
          </h2>
          <CalorieRing
            eaten={eatenCalories}
            target={profile.dailyCalorieTarget}
            remaining={remainingCalories}
            overBudget={overBudget}
          />
          <div className="stat-row calorie-stats">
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

        <section className="panel today-meals">
          <div className="section-head">
            <h2>وعده‌های امروز</h2>
            <div className="meal-head-actions">
              {entriesYesterday.length > 0 ? (
                <button
                  type="button"
                  className={copying ? "link-action is-busy" : "link-action"}
                  onClick={copyMealsFromYesterday}
                  disabled={copying}
                  aria-busy={copying}
                >
                  {copying ? (
                    <span className="btn-busy">
                      <Spinner size="sm" />
                      در حال کپی…
                    </span>
                  ) : (
                    "کپی از دیروز"
                  )}
                </button>
              ) : null}
              <Link href="/log" className="link-action meal-add-link">
                + ثبت غذا
              </Link>
            </div>
          </div>
          {copyNote ? <p className="muted meal-copy-note">{copyNote}</p> : null}
          {entriesToday.length === 0 ? (
            <div className="empty-state today-empty">
              <EmptyPlate />
              <div className="today-empty-copy">
                <h3>هنوز وعده‌ای ثبت نشده</h3>
                <p className="muted">
                  {entriesYesterday.length > 0
                    ? "می‌توانی وعده‌های دیروز را کپی کنی یا اولین غذا را ثبت کنی."
                    : "اولین غذا را اضافه کن تا بودجه امروز زنده شود."}
                </p>
              </div>
              <div className="empty-actions">
                {entriesYesterday.length > 0 ? (
                  <button
                    type="button"
                    className={
                      copying ? "btn btn-ghost btn-sm is-busy" : "btn btn-ghost btn-sm"
                    }
                    onClick={copyMealsFromYesterday}
                    disabled={copying}
                    aria-busy={copying}
                  >
                    {copying ? (
                      <span className="btn-busy">
                        <Spinner size="sm" />
                        در حال کپی…
                      </span>
                    ) : (
                      "کپی وعده‌های دیروز"
                    )}
                  </button>
                ) : null}
                <Link href="/log" className="btn btn-primary btn-sm">
                  ثبت اولین وعده
                </Link>
              </div>
            </div>
          ) : (
            <div className="list">
              {entriesToday.map((e, index) => (
                <div
                  key={e.id}
                  className="list-item meal-item"
                  style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}
                >
                  <FoodSymbol name={e.name} />
                  <div className="meal-copy">
                    <div className="item-title">{e.name}</div>
                  </div>
                  <span className="calorie-pill">
                    {formatNumberFa(e.calories)} کالری
                  </span>
                  <MealActions
                    name={e.name}
                    editHref={`/log?edit=${encodeURIComponent(e.id)}`}
                    deleting={deletingId === e.id}
                    disabled={Boolean(deletingId)}
                    onDelete={() => deleteMeal(e.id)}
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="form-actions today-actions">
          <Link href="/chat" className="btn btn-primary btn-block">
            بپرس از دستیار: شام چی بخورم؟
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
