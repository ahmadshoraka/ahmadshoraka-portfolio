"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getUpdateReady } from "@/lib/offline/client";

const NAV_START_EVENT = "vorood:nav-start";

export function startNavigationProgress() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(NAV_START_EVENT));
}

function isInternalNav(anchor: HTMLAnchorElement): boolean {
  if (anchor.target && anchor.target !== "_self") return false;
  if (anchor.hasAttribute("download")) return false;
  const href = anchor.getAttribute("href");
  if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
    return false;
  }
  try {
    const url = new URL(anchor.href, window.location.href);
    if (url.origin !== window.location.origin) return false;
    return url.pathname !== window.location.pathname || url.search !== window.location.search;
  } catch {
    return false;
  }
}

export function NavigationProgress() {
  const pathname = usePathname();
  const [active, setActive] = useState(false);
  const shownAt = useRef(0);
  const hideTimer = useRef<number | null>(null);

  function show() {
    if (hideTimer.current) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
    shownAt.current = Date.now();
    setActive(true);
  }

  function hide() {
    const elapsed = Date.now() - shownAt.current;
    const wait = Math.max(0, 320 - elapsed);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setActive(false);
      hideTimer.current = null;
    }, wait);
  }

  useEffect(() => {
    hide();
    // pathname change means the destination rendered
  }, [pathname]);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (!isInternalNav(anchor)) return;
      show();
      if (getUpdateReady()) {
        // Next.js may have this page of the old version ready; a full load gets the new one.
        event.preventDefault();
        window.location.assign(anchor.href);
      }
    }

    function onPopState() {
      show();
    }

    function onNavStart() {
      show();
    }

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    window.addEventListener(NAV_START_EVENT, onNavStart);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener(NAV_START_EVENT, onNavStart);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const startHref = window.location.href;
    const poll = window.setInterval(() => {
      if (window.location.href !== startHref) hide();
    }, 50);
    const timer = window.setTimeout(() => setActive(false), 8000);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(timer);
    };
  }, [active]);

  return (
    <div
      className={active ? "nav-progress is-active" : "nav-progress"}
      role={active ? "progressbar" : undefined}
      aria-hidden={!active}
      aria-busy={active}
      aria-label={active ? "در حال جابه‌جایی صفحه" : undefined}
    />
  );
}
