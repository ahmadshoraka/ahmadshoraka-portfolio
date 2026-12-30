"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Spinner } from "@/components/spinner";

type MealActionsProps = {
  name: string;
  editHref: string;
  deleting: boolean;
  disabled: boolean;
  onDelete: () => void;
};

export function MealActions({
  name,
  editHref,
  deleting,
  disabled,
  onDelete,
}: MealActionsProps) {
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);

  useEffect(() => {
    if (!open) return;

    const menu = wrapRef.current?.querySelector<HTMLElement>("[role='menu']");
    const items = () =>
      [...(menu?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];

    items()[0]?.focus();

    function onPointerDown(event: PointerEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      const current = items();
      const index = current.indexOf(document.activeElement as HTMLElement);

      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (current.length === 0) return;
        const next =
          event.key === "ArrowDown"
            ? current[(index + 1 + current.length) % current.length]
            : current[(index - 1 + current.length) % current.length];
        next?.focus();
        return;
      }

      if (event.key === "Home") {
        event.preventDefault();
        current[0]?.focus();
        return;
      }

      if (event.key === "End") {
        event.preventDefault();
        current[current.length - 1]?.focus();
        return;
      }

      if (event.key === "Tab") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggleMenu() {
    if (disabled) return;
    setOpen((wasOpen) => {
      if (wasOpen) return false;
      const box = buttonRef.current?.getBoundingClientRect();
      setOpenUp(Boolean(box && window.innerHeight - box.bottom < 132));
      return true;
    });
  }

  return (
    <div className="meal-actions" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={deleting ? "icon-action is-busy" : "icon-action"}
        aria-label={`کارهای ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        aria-busy={deleting}
        onClick={toggleMenu}
      >
        {deleting ? (
          <Spinner size="sm" />
        ) : (
          <svg viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="12" cy="6.5" r="1.7" fill="currentColor" />
            <circle cx="12" cy="12" r="1.7" fill="currentColor" />
            <circle cx="12" cy="17.5" r="1.7" fill="currentColor" />
          </svg>
        )}
      </button>
      {open ? (
        <div
          id={menuId}
          className={openUp ? "meal-menu is-up" : "meal-menu"}
          role="menu"
          aria-label={`کارهای ${name}`}
        >
          <Link
            href={editHref}
            className="meal-menu-item"
            role="menuitem"
            aria-label={`ویرایش ${name}`}
            onClick={() => setOpen(false)}
          >
            ویرایش
          </Link>
          <button
            type="button"
            className="meal-menu-item danger"
            role="menuitem"
            aria-label={`حذف ${name}`}
            disabled={disabled}
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            حذف
          </button>
        </div>
      ) : null}
    </div>
  );
}
