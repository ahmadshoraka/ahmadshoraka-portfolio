import { foodSymbolId, type FoodSymbolId } from "@/lib/foods/food-symbol";
import type { FoodCategory } from "@/lib/types";

function Glyph({ id }: { id: FoodSymbolId }) {
  switch (id) {
    case "bread":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <ellipse cx="16" cy="18" rx="11" ry="7.2" fill="#e8c36a" />
          <path d="M7.5 16.2c2.4-5.4 14.6-5.4 17 0" stroke="#c4923a" strokeWidth="1.6" />
          <path d="M11 16.6h2.2M15 15.8h2.4M19.2 16.6H21" stroke="#c4923a" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case "egg":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <ellipse cx="16" cy="17" rx="9.4" ry="7.4" fill="#f4efe4" stroke="#e4d7bf" strokeWidth="1.2" />
          <circle cx="16.4" cy="17.2" r="3.5" fill="#f0c14a" />
        </svg>
      );
    case "tea":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M8.5 12.5h12.2v7.2A4.4 4.4 0 0 1 16.3 24h-3.4A4.4 4.4 0 0 1 8.5 19.7v-7.2Z" fill="#d7efe4" stroke="#6ea37a" strokeWidth="1.3" />
          <path d="M20.7 14.4h2.1a2.6 2.6 0 0 1 0 5.2h-2.1" stroke="#6ea37a" strokeWidth="1.3" />
          <path d="M12.2 9.2c.4 1.2.4 2 0 3.1M16 8.6c.4 1.3.4 2.2 0 3.4" stroke="#8fb89a" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "stew":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M6.8 14.2h18.4c-.4 6.4-3.8 10.2-9.2 10.2s-8.8-3.8-9.2-10.2Z" fill="#f0d3a0" stroke="#c4923a" strokeWidth="1.2" />
          <ellipse cx="16" cy="14.2" rx="9.2" ry="2.4" fill="#e8b56a" />
          <path d="M12 9.4c.6 1.4.6 2.3 0 3.4M16 8.6c.6 1.5.6 2.5 0 3.7M20 9.4c.6 1.4.6 2.3 0 3.4" stroke="#c4923a" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "rice":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M7 15.4h18c-.3 5.8-3.6 9.2-9 9.2s-8.7-3.4-9-9.2Z" fill="#f6f1e4" stroke="#d7c7a4" strokeWidth="1.2" />
          <ellipse cx="16" cy="15.2" rx="9" ry="2.6" fill="#fffaf0" />
          <path d="M12 14.2c1.2-3.4 6.8-3.4 8 0" stroke="#e4d3ae" strokeWidth="1.2" />
        </svg>
      );
    case "kebab":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M8 22.5 23.5 8.2" stroke="#b08958" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="10.2" y="16.4" width="4.2" height="3.2" rx="1.4" transform="rotate(-42 10.2 16.4)" fill="#c47a4a" />
          <rect x="14.4" y="12.6" width="4.2" height="3.2" rx="1.4" transform="rotate(-42 14.4 12.6)" fill="#a85b38" />
          <rect x="18.6" y="8.8" width="4.2" height="3.2" rx="1.4" transform="rotate(-42 18.6 8.8)" fill="#c47a4a" />
        </svg>
      );
    case "soup":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M7 14.6h18c-.3 6-3.6 9.6-9 9.6s-8.7-3.6-9-9.6Z" fill="#f3d7b0" stroke="#c4923a" strokeWidth="1.2" />
          <ellipse cx="16" cy="14.6" rx="9" ry="2.3" fill="#e7b56c" />
          <path d="M12.2 10c.5 1.2.5 2 0 3M16 9.2c.5 1.3.5 2.2 0 3.3M19.8 10c.5 1.2.5 2 0 3" stroke="#c4923a" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "dairy":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M10 11.5h12l-1.2 12.2H11.2L10 11.5Z" fill="#f7f4ee" stroke="#8aa392" strokeWidth="1.3" />
          <path d="M10 11.5c.8-2.6 11.2-2.6 12 0" fill="#e7f0ea" stroke="#8aa392" strokeWidth="1.3" />
        </svg>
      );
    case "fruit":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <circle cx="16" cy="17.4" r="7.2" fill="#e37b6a" />
          <path d="M16 10.4c.2-2 1.6-3.4 3.4-3.8" stroke="#6ea37a" strokeWidth="1.3" strokeLinecap="round" />
          <path d="M16.2 10.6c1.6.2 2.8 1.2 3.3 2.6" stroke="#6ea37a" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "veg":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M16 24.5c-6.4-1.4-9-7.4-7.2-12.4 3.4 1.6 5.6 1.4 7.2-1.6 1.6 3 3.8 3.2 7.2 1.6 1.8 5 .8 11-7.2 12.4Z" fill="#8fcaa0" />
          <path d="M16 22.8V12.4" stroke="#4e8a5c" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "protein":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <ellipse cx="16.4" cy="17" rx="8.4" ry="6.2" fill="#e0a06a" />
          <path d="M11.2 14.6c1.6 1.8 3.6 2.6 6.2 2.4" stroke="#c47a4a" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );
    case "drink":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M11 9.5h10l-1.4 14.2H12.4L11 9.5Z" fill="#d7efe8" stroke="#6ea37a" strokeWidth="1.2" />
          <path d="M12.2 15.4h7.6" stroke="#8fcaa0" strokeWidth="1.2" />
        </svg>
      );
    case "sweet":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M8.5 18.2 16 10.4l7.5 7.8H8.5Z" fill="#f0c9d4" stroke="#d48aa0" strokeWidth="1.1" />
          <rect x="9.2" y="18.2" width="13.6" height="5.2" rx="1.4" fill="#f6dce4" stroke="#d48aa0" strokeWidth="1.1" />
        </svg>
      );
    case "snack":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <circle cx="12.2" cy="16.4" r="3.1" fill="#d4a05a" />
          <circle cx="18.8" cy="14.6" r="2.6" fill="#c4923a" />
          <circle cx="17.4" cy="19.6" r="2.8" fill="#e0b56a" />
        </svg>
      );
    case "bowl":
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <path d="M7 14.8h18c-.4 6.2-3.8 9.8-9 9.8s-8.6-3.6-9-9.8Z" fill="#e7f0e8" stroke="#8fcaa0" strokeWidth="1.2" />
          <ellipse cx="16" cy="14.8" rx="9" ry="2.3" fill="#f4faf5" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 32 32" fill="none" aria-hidden>
          <circle cx="16" cy="16.4" r="8.4" fill="#f6f1e4" stroke="#d7c7a4" strokeWidth="1.2" />
          <circle cx="16" cy="16.4" r="4.6" fill="#efe6d4" />
        </svg>
      );
  }
}

export function FoodSymbol({
  name,
  category,
}: {
  name: string;
  category?: FoodCategory;
}) {
  const id = foodSymbolId(name, category);
  return (
    <span className="food-symbol" aria-hidden>
      <Glyph id={id} />
    </span>
  );
}
