"use client";

import { memo, useEffect, useRef, useState } from "react";
import { FoodSymbol } from "@/components/food-symbol";
import { Spinner } from "@/components/spinner";
import { formatNumberFa } from "@/lib/calories";
import type { FoodItem } from "@/lib/types";

const PAGE_SIZE = 40;

type CatalogListProps = {
  items: FoodItem[];
  actionLabel: string;
  savingId: string | null;
  disabled: boolean;
  onPick: (food: FoodItem) => void;
  onSearchAll?: () => void;
};

/**
 * Renders the first rows and adds more near the end of the scroll, so typing stays
 * fast on phones. Give it a `key` per search to restart from the top.
 */
export const CatalogList = memo(function CatalogList({
  items,
  actionLabel,
  savingId,
  disabled,
  onPick,
  onSearchAll,
}: CatalogListProps) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const scrollRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const hasMore = limit < items.length;

  useEffect(() => {
    const target = moreRef.current;
    if (!hasMore || !target) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLimit((n) => n + PAGE_SIZE);
      },
      { root: scrollRef.current, rootMargin: "600px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  const visible = items.slice(0, limit);

  return (
    <div className="log-scroll" ref={scrollRef}>
      <div className="list">
        {items.length === 0 ? (
          <div className="empty-state">
            <div className="empty-orb" aria-hidden />
            <h3>چیزی پیدا نشد</h3>
            <p className="muted">عبارت دیگری امتحان کن یا از ثبت دستی استفاده کن.</p>
            {onSearchAll ? (
              <div className="empty-actions">
                <button type="button" className="btn btn-ghost btn-sm" onClick={onSearchAll}>
                  جستجو در همه دسته‌ها
                </button>
              </div>
            ) : null}
          </div>
        ) : (
          visible.map((food) => {
            const saving = savingId === food.id;
            return (
              <div key={food.id} className="list-item catalog-item">
                <FoodSymbol name={food.nameFa} category={food.category} />
                <div className="catalog-copy">
                  <div className="item-title">{food.nameFa}</div>
                  <div className="muted">
                    {food.estimated ? "حدود " : ""}
                    {formatNumberFa(food.calories)} کالری · {food.servingLabel}
                  </div>
                </div>
                <button
                  type="button"
                  className={saving ? "btn btn-ghost btn-sm is-busy" : "btn btn-ghost btn-sm"}
                  disabled={disabled}
                  aria-busy={saving}
                  onClick={() => onPick(food)}
                >
                  {saving ? (
                    <span className="btn-busy">
                      <Spinner size="sm" />
                      در حال ثبت…
                    </span>
                  ) : (
                    actionLabel
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
      {hasMore ? <div ref={moreRef} className="log-more" aria-hidden /> : null}
      {!hasMore && items.some((food) => food.estimated) ? (
        <p className="muted log-catalog-note">
          «حدود» یعنی عدد از دستور پخت معمول یا نزدیک‌ترین غذای مشابه حساب شده و بسته به پخت تو فرق می‌کند.
        </p>
      ) : null}
    </div>
  );
});
