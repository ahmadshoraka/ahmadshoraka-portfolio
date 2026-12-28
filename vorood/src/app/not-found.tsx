import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "صفحه پیدا نشد | ورود" };

function EmptyPlate() {
  return (
    <svg className="not-found-art" viewBox="0 0 160 112" fill="none" aria-hidden>
      <ellipse className="not-found-shadow" cx="80" cy="100" rx="44" ry="6" />
      <circle className="not-found-plate" cx="80" cy="54" r="38" />
      <circle className="not-found-well" cx="80" cy="54" r="25" />
      <path
        className="not-found-line"
        d="M20 22v18a6 6 0 0 0 6 6h0a6 6 0 0 0 6-6V22M26 22v18M26 46v46"
      />
      <path className="not-found-line" d="M134 92V50" />
      <ellipse className="not-found-line" cx="134" cy="34" rx="7.5" ry="12" />
      <g transform="matrix(-1 0 0 1 160 0)">
        <path className="not-found-mark" d="M74 47.5a6 6 0 1 1 9 5.2c-2 1.2-3 2.4-3 4.8M80 64v.5" />
      </g>
    </svg>
  );
}

export default function NotFound() {
  return (
    <div className="app-frame form-screen">
      <header className="topbar">
        <Link href="/" className="brand-mark">
          ورود
        </Link>
        <p className="topbar-title">صفحه پیدا نشد</p>
      </header>
      <main className="not-found">
        <section className="panel panel-hero not-found-card" aria-labelledby="not-found-title">
          <EmptyPlate />
          <p className="not-found-code" aria-hidden>
            ۴۰۴
          </p>
          <h1 id="not-found-title">این صفحه پیدا نشد</h1>
          <p className="muted">
            شاید نشانی اشتباه نوشته شده یا این صفحه دیگر وجود ندارد. وعده‌هایت سر جایشان هستند.
          </p>
        </section>
        <div className="not-found-actions">
          <Link href="/today" className="btn btn-primary btn-block">
            برو به امروز
          </Link>
          <Link href="/log" className="btn btn-ghost btn-block">
            ثبت غذا
          </Link>
        </div>
      </main>
    </div>
  );
}
