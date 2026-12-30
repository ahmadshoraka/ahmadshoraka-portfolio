export function EmptyPlate() {
  return (
    <svg className="empty-plate" viewBox="0 0 120 88" fill="none" aria-hidden>
      <ellipse className="empty-plate-shadow" cx="60" cy="78" rx="28" ry="4.5" />
      <circle className="empty-plate-rim" cx="60" cy="44" r="28" />
      <circle className="empty-plate-well" cx="60" cy="44" r="18" />
      <path
        className="empty-plate-leaf"
        d="M78 28c6.5 1.2 10.4 6.2 9.2 11.4-5.4.4-10.2-2.8-11.6-8.2 1.2-.8 1.8-2 2.4-3.2Z"
      />
      <path className="empty-plate-stem" d="M76.4 36.6c1.6 2.4 2.2 4.6 1.8 7.2" />
    </svg>
  );
}
