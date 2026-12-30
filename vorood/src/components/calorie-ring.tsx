"use client";

import { useEffect, useState } from "react";
import { formatNumberFa } from "@/lib/calories";

const SIZE = 168;
const STROKE = 12;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function CalorieRing({
  eaten,
  target,
  remaining,
  overBudget,
}: {
  eaten: number;
  target: number;
  remaining: number;
  overBudget: boolean;
}) {
  const ratio = Math.min(1, eaten / Math.max(1, target));
  const offset = CIRCUMFERENCE * (1 - ratio);
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setDrawn(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div
      className={overBudget ? "calorie-ring over" : "calorie-ring"}
      role="img"
      aria-label={
        overBudget
          ? `${formatNumberFa(Math.abs(remaining))} کالری بیش از هدف`
          : `${formatNumberFa(remaining)} کالری مانده`
      }
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        <circle
          className="calorie-ring-track"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
        />
        <circle
          className="calorie-ring-value"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={drawn ? offset : CIRCUMFERENCE}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </svg>
      <div className="calorie-ring-copy">
        <strong>
          {formatNumberFa(overBudget ? Math.abs(remaining) : remaining)}
        </strong>
        <span>{overBudget ? "بیش از هدف" : "کالری مانده"}</span>
      </div>
    </div>
  );
}
