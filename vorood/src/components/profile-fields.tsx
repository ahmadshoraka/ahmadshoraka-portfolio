"use client";

import { NumberInput, type NumberValue } from "@/components/number-input";
import {
  PROFILE_ACTIVITY,
  PROFILE_LEVELS,
  PROFILE_LIMITS,
  PROFILE_SEX,
} from "@/lib/profile";
import type { ActivityLevel, Sex, UserLevel } from "@/lib/types";

export type ProfileDraft = {
  name: string;
  sex: Sex;
  age: NumberValue;
  heightCm: NumberValue;
  weightKg: NumberValue;
  targetWeightKg: NumberValue;
  activity: ActivityLevel;
  level: UserLevel;
};

export function ProfileFields({
  draft,
  onChange,
}: {
  draft: ProfileDraft;
  onChange: (draft: ProfileDraft) => void;
}) {
  const set = <K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) =>
    onChange({ ...draft, [key]: value });

  return (
    <>
      <div className="field">
        <label htmlFor="name">نام</label>
        <input
          id="name"
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="مثلاً سارا"
          autoComplete="nickname"
        />
      </div>
      <div className="field">
        <label>جنسیت</label>
        <div className="chip-row">
          {PROFILE_SEX.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              className={draft.sex === id ? "chip active" : "chip"}
              onClick={() => set("sex", id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="row-2">
        <div className="field">
          <label htmlFor="age">سن</label>
          <NumberInput
            id="age"
            min={PROFILE_LIMITS.age.min}
            max={PROFILE_LIMITS.age.max}
            value={draft.age}
            onChange={(age) => set("age", age)}
            inputMode="numeric"
          />
        </div>
        <div className="field">
          <label htmlFor="height">قد (سانتی‌متر)</label>
          <NumberInput
            id="height"
            min={PROFILE_LIMITS.heightCm.min}
            max={PROFILE_LIMITS.heightCm.max}
            value={draft.heightCm}
            onChange={(heightCm) => set("heightCm", heightCm)}
            inputMode="numeric"
          />
        </div>
      </div>
      <div className="row-2">
        <div className="field">
          <label htmlFor="weight">وزن فعلی</label>
          <NumberInput
            id="weight"
            min={PROFILE_LIMITS.weightKg.min}
            max={PROFILE_LIMITS.weightKg.max}
            step={0.1}
            value={draft.weightKg}
            onChange={(weightKg) => set("weightKg", weightKg)}
            inputMode="decimal"
          />
        </div>
        <div className="field">
          <label htmlFor="target">وزن هدف</label>
          <NumberInput
            id="target"
            min={PROFILE_LIMITS.targetWeightKg.min}
            max={PROFILE_LIMITS.targetWeightKg.max}
            step={0.1}
            value={draft.targetWeightKg}
            onChange={(targetWeightKg) => set("targetWeightKg", targetWeightKg)}
            inputMode="decimal"
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="activity">سطح فعالیت روزانه</label>
        <select
          id="activity"
          value={draft.activity}
          onChange={(e) => set("activity", e.target.value as ActivityLevel)}
        >
          {PROFILE_ACTIVITY.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>سطح</label>
        <div className="chip-row">
          {PROFILE_LEVELS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={draft.level === item.id ? "chip active" : "chip"}
              onClick={() => set("level", item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="muted">{PROFILE_LEVELS.find((item) => item.id === draft.level)?.hint}</p>
      </div>
    </>
  );
}
