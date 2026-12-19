export function Spinner({
  size = "md",
  label,
}: {
  size?: "sm" | "md";
  label?: string;
}) {
  return (
    <span
      className={size === "sm" ? "spinner spinner-sm" : "spinner"}
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
