"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { computeDailyTargets, shiftDateKey, todayKey } from "@/lib/calories";
import { applyProfileEdit, type ProfileInput } from "@/lib/profile";
import { startOffline } from "@/lib/offline/client";
import {
  getLocalSnapshot,
  SERVER_SNAPSHOT,
  subscribeLocalData,
  updateLocalData,
} from "@/lib/storage/local-store";
import { startSync } from "@/lib/sync/engine";
import type { ChatMessage, DiaryEntry, DiaryEntrySource, UserProfile } from "@/lib/types";

type OnboardingInput = ProfileInput;

type VoroodContextValue = {
  ready: boolean;
  saveFailed: boolean;
  hasDamagedData: boolean;
  profile: UserProfile | null;
  diaryCount: number;
  entriesToday: DiaryEntry[];
  entriesYesterday: DiaryEntry[];
  eatenCalories: number;
  remainingCalories: number;
  eatenProteinG: number;
  eatenCarbG: number;
  eatenFatG: number;
  chat: ChatMessage[];
  completeOnboarding: (input: OnboardingInput) => void;
  updateProfile: (input: ProfileInput) => void;
  addEntry: (entry: Omit<DiaryEntry, "id" | "dateKey" | "createdAt"> & { dateKey?: string }) => void;
  updateEntry: (
    id: string,
    patch: Pick<DiaryEntry, "name" | "calories" | "proteinG" | "carbG" | "fatG"> & {
      source?: DiaryEntrySource;
    },
  ) => void;
  copyYesterday: () => number;
  removeEntry: (id: string) => void;
  appendChat: (role: ChatMessage["role"], content: string) => void;
};

const VoroodContext = createContext<VoroodContextValue | null>(null);

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
}

export function VoroodProvider({ children }: { children: ReactNode }) {
  const { ready, profile, diary, chat, saveFailed, hasDamagedData } = useSyncExternalStore(
    subscribeLocalData,
    getLocalSnapshot,
    () => SERVER_SNAPSHOT,
  );

  useEffect(() => startSync(), []);
  useEffect(() => startOffline(), []);

  const dateKey = todayKey();
  const yesterdayKey = shiftDateKey(dateKey, -1);
  const entriesToday = useMemo(
    () => diary.filter((e) => e.dateKey === dateKey),
    [diary, dateKey],
  );
  const entriesYesterday = useMemo(
    () => diary.filter((e) => e.dateKey === yesterdayKey),
    [diary, yesterdayKey],
  );

  const eatenCalories = entriesToday.reduce((s, e) => s + e.calories, 0);
  const eatenProteinG = entriesToday.reduce((s, e) => s + e.proteinG, 0);
  const eatenCarbG = entriesToday.reduce((s, e) => s + e.carbG, 0);
  const eatenFatG = entriesToday.reduce((s, e) => s + e.fatG, 0);
  const remainingCalories = (profile?.dailyCalorieTarget ?? 0) - eatenCalories;

  const completeOnboarding = useCallback((input: OnboardingInput) => {
    const targets = computeDailyTargets(input);
    const now = new Date().toISOString();
    updateLocalData(() => ({
      profile: { id: uid("usr"), ...input, ...targets, createdAt: now, updatedAt: now },
    }));
  }, []);

  const updateProfile = useCallback((input: ProfileInput) => {
    updateLocalData((current) =>
      current.profile ? { profile: applyProfileEdit(current.profile, input) } : {},
    );
  }, []);

  const addEntry = useCallback(
    (
      entry: Omit<DiaryEntry, "id" | "dateKey" | "createdAt"> & {
        dateKey?: string;
        source: DiaryEntrySource;
      },
    ) => {
      const next: DiaryEntry = {
        id: uid("ent"),
        dateKey: entry.dateKey ?? todayKey(),
        name: entry.name,
        calories: entry.calories,
        proteinG: entry.proteinG,
        carbG: entry.carbG,
        fatG: entry.fatG,
        source: entry.source,
        createdAt: new Date().toISOString(),
      };
      updateLocalData((current) => ({ diary: [next, ...current.diary] }));
    },
    [],
  );

  const updateEntry = useCallback(
    (
      id: string,
      patch: Pick<DiaryEntry, "name" | "calories" | "proteinG" | "carbG" | "fatG"> & {
        source?: DiaryEntrySource;
      },
    ) => {
      updateLocalData((current) => ({
        diary: current.diary.map((entry) =>
          entry.id === id
            ? {
                ...entry,
                name: patch.name,
                calories: patch.calories,
                proteinG: patch.proteinG,
                carbG: patch.carbG,
                fatG: patch.fatG,
                source: patch.source ?? entry.source,
              }
            : entry,
        ),
      }));
    },
    [],
  );

  const copyYesterday = useCallback(() => {
    const today = todayKey();
    const sourceKey = shiftDateKey(today, -1);
    let copied = 0;
    updateLocalData((current) => {
      const yesterday = current.diary.filter((entry) => entry.dateKey === sourceKey);
      copied = yesterday.length;
      if (copied === 0) return {};
      const now = new Date().toISOString();
      const copies = yesterday.map((entry) => ({
        ...entry,
        id: uid("ent"),
        dateKey: today,
        createdAt: now,
      }));
      return { diary: [...copies, ...current.diary] };
    });
    return copied;
  }, []);

  const removeEntry = useCallback((id: string) => {
    updateLocalData((current) => ({ diary: current.diary.filter((e) => e.id !== id) }));
  }, []);

  const appendChat = useCallback((role: ChatMessage["role"], content: string) => {
    const message = { id: uid("msg"), role, content, createdAt: new Date().toISOString() };
    updateLocalData((current) => ({ chat: [...current.chat, message] }));
  }, []);

  const value: VoroodContextValue = {
    ready,
    saveFailed,
    hasDamagedData,
    profile,
    diaryCount: diary.length,
    entriesToday,
    entriesYesterday,
    eatenCalories,
    remainingCalories,
    eatenProteinG,
    eatenCarbG,
    eatenFatG,
    chat,
    completeOnboarding,
    updateProfile,
    addEntry,
    updateEntry,
    copyYesterday,
    removeEntry,
    appendChat,
  };

  return <VoroodContext.Provider value={value}>{children}</VoroodContext.Provider>;
}

export function useVorood(): VoroodContextValue {
  const ctx = useContext(VoroodContext);
  if (!ctx) throw new Error("useVorood must be used within VoroodProvider");
  return ctx;
}
