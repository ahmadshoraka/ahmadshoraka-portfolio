"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { numberOr } from "@/components/number-input";
import { ProfileFields, type ProfileDraft } from "@/components/profile-fields";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";
import { computeDailyTargets, formatNumberFa } from "@/lib/calories";
import {
  activityLabel,
  levelLabel,
  PROFILE_LIMITS,
  sexLabel,
  type ProfileInput,
} from "@/lib/profile";
import type { UserProfile } from "@/lib/types";

function draftFrom(profile: UserProfile): ProfileDraft {
  return {
    name: profile.name,
    sex: profile.sex,
    age: profile.age,
    heightCm: profile.heightCm,
    weightKg: profile.weightKg,
    targetWeightKg: profile.targetWeightKg,
    activity: profile.activity,
    level: profile.level,
  };
}

function inputFromDraft(draft: ProfileDraft): ProfileInput {
  return {
    name: draft.name,
    sex: draft.sex,
    age: numberOr(draft.age, PROFILE_LIMITS.age.fallback),
    heightCm: numberOr(draft.heightCm, PROFILE_LIMITS.heightCm.fallback),
    weightKg: numberOr(draft.weightKg, PROFILE_LIMITS.weightKg.fallback),
    targetWeightKg: numberOr(draft.targetWeightKg, PROFILE_LIMITS.targetWeightKg.fallback),
    activity: draft.activity,
    level: draft.level,
  };
}

export default function ProfilePage() {
  const router = useRouter();
  const { ready, profile, updateProfile } = useVorood();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState("");

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  const preview = useMemo(
    () => (draft ? computeDailyTargets(inputFromDraft(draft)) : null),
    [draft],
  );

  if (!ready || !profile) {
    return <LoadingScreen message="در حال آماده‌سازی پروفایل…" />;
  }

  const current = profile;

  function startEdit() {
    setDraft(draftFrom(current));
    setEditing(true);
    setSavedNote("");
  }

  function cancelEdit() {
    setEditing(false);
    setDraft(null);
  }

  function save() {
    if (!draft || saving) return;
    setSaving(true);
    updateProfile(inputFromDraft(draft));
    setEditing(false);
    setDraft(null);
    setSavedNote("پروفایل ذخیره شد و هدف کالری به‌روز شد.");
    setSaving(false);
  }

  return (
    <AppShell title="پروفایل">
      {editing && draft && preview ? (
        <>
          <section className="panel form-panel">
            <h2>ویرایش اطلاعات</h2>
            <p className="muted">همان خانه‌های ساخت پروفایل؛ با ذخیره، هدف روزانه دوباره حساب می‌شود.</p>
            <ProfileFields draft={draft} onChange={setDraft} />
            <div className="panel form-preview" style={{ boxShadow: "none" }}>
              <p className="muted" style={{ marginTop: 0 }}>
                هدف پیشنهادی امروز
              </p>
              <div className="preview-pill">
                {formatNumberFa(preview.dailyCalorieTarget)} کالری
              </div>
              {draft.level !== "beginner" ? (
                <p className="muted" style={{ marginTop: "0.65rem", marginBottom: 0 }}>
                  پروتئین {formatNumberFa(preview.proteinTargetG)}g · کرب{" "}
                  {formatNumberFa(preview.carbTargetG)}g · چربی{" "}
                  {formatNumberFa(preview.fatTargetG)}g
                </p>
              ) : null}
            </div>
          </section>
          <div className="form-actions profile-actions">
            <button
              type="button"
              className={saving ? "btn btn-primary btn-block is-busy" : "btn btn-primary btn-block"}
              onClick={save}
              disabled={saving}
              aria-busy={saving}
            >
              {saving ? (
                <span className="btn-busy">
                  <Spinner size="sm" />
                  در حال ذخیره…
                </span>
              ) : (
                "ذخیره تغییرات"
              )}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={cancelEdit} disabled={saving}>
              انصراف
            </button>
          </div>
        </>
      ) : (
        <>
          <section className="panel">
            <div className="section-head">
              <h2>اطلاعات فعلی</h2>
              <button type="button" className="link-action" onClick={startEdit}>
                ویرایش
              </button>
            </div>
            {savedNote ? (
              <p className="settings-notice" role="status">
                {savedNote}
              </p>
            ) : null}
            <dl className="profile-facts">
              <div className="profile-fact">
                <dt>نام</dt>
                <dd>{profile.name}</dd>
              </div>
              <div className="profile-fact">
                <dt>جنسیت</dt>
                <dd>{sexLabel(profile.sex)}</dd>
              </div>
              <div className="profile-fact">
                <dt>سن</dt>
                <dd>{formatNumberFa(profile.age)} سال</dd>
              </div>
              <div className="profile-fact">
                <dt>قد</dt>
                <dd>{formatNumberFa(profile.heightCm)} سانتی‌متر</dd>
              </div>
              <div className="profile-fact">
                <dt>وزن فعلی</dt>
                <dd>{formatNumberFa(profile.weightKg)} کیلو</dd>
              </div>
              <div className="profile-fact">
                <dt>وزن هدف</dt>
                <dd>{formatNumberFa(profile.targetWeightKg)} کیلو</dd>
              </div>
              <div className="profile-fact">
                <dt>سطح فعالیت</dt>
                <dd>{activityLabel(profile.activity)}</dd>
              </div>
              <div className="profile-fact">
                <dt>سطح</dt>
                <dd>{levelLabel(profile.level)}</dd>
              </div>
            </dl>
          </section>

          <section className="panel panel-hero">
            <h2>هدف روزانه</h2>
            <div className="stat-row">
              <div className="stat">
                <strong>{formatNumberFa(profile.dailyCalorieTarget)}</strong>
                <span>کالری</span>
              </div>
              <div className="stat">
                <strong>{formatNumberFa(profile.proteinTargetG)}</strong>
                <span>پروتئین</span>
              </div>
              <div className="stat">
                <strong>{formatNumberFa(profile.carbTargetG)}</strong>
                <span>کرب</span>
              </div>
            </div>
            <p className="budget-note">
              چربی {formatNumberFa(profile.fatTargetG)} گرم · این عددها از همین اطلاعات حساب می‌شوند.
            </p>
          </section>

          <div className="form-actions profile-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={startEdit}>
              ویرایش اطلاعات
            </button>
            <Link href="/today" className="btn btn-ghost btn-block">
              برو به امروز
            </Link>
          </div>
        </>
      )}
    </AppShell>
  );
}
