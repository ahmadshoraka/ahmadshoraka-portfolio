"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { LoadingScreen } from "@/components/loading-screen";
import { Spinner } from "@/components/spinner";
import { useVorood } from "@/components/vorood-provider";

const QUICK = ["شام چی بخورم؟", "هدف کالری‌ام چقدر است؟", "پروتئین چی؟"] as const;

export default function ChatPage() {
  const router = useRouter();
  const {
    ready,
    profile,
    chat,
    appendChat,
    remainingCalories,
    eatenCalories,
  } = useVorood();
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);
  const [voiceHint, setVoiceHint] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (ready && !profile) router.replace("/onboarding");
  }, [ready, profile, router]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat, loading]);

  function autoGrow() {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }

  async function send(text: string) {
    if (!profile || loading) return;
    const trimmed = text.trim();
    const payload = attachmentName
      ? `${trimmed}${trimmed ? "\n" : ""}📎 ${attachmentName}`
      : trimmed;
    if (!payload) return;

    setMessage("");
    setAttachmentName(null);
    setVoiceHint("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    appendChat("user", payload);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: payload,
          remainingCalories,
          eatenCalories,
          profile: {
            name: profile.name,
            level: profile.level,
            dailyCalorieTarget: profile.dailyCalorieTarget,
            weightKg: profile.weightKg,
            targetWeightKg: profile.targetWeightKg,
          },
        }),
      });
      const data = await res.json();
      appendChat(
        "assistant",
        res.ok
          ? data.reply
          : res.status === 429
            ? "درخواست‌ها زیاد شد. یک دقیقه صبر کن و دوباره بفرست."
            : "الان نتوانستم پاسخ بدهم. کمی بعد دوباره امتحان کن.",
      );
    } catch {
      appendChat("assistant", "ارتباط برقرار نشد. اتصال اینترنت را بررسی کن.");
    } finally {
      setLoading(false);
    }
  }

  function onPickFile(file: File | undefined) {
    if (!file) return;
    setAttachmentName(file.name);
    setVoiceHint("");
  }

  function onVoiceTap() {
    if (message.trim() || attachmentName) {
      void send(message);
      return;
    }
    setVoiceHint("ضبط صوت به‌زودی فعال می‌شود — فعلاً متن بفرست.");
  }

  if (!ready || !profile) {
    return <LoadingScreen message="در حال آماده‌سازی دستیار…" />;
  }

  const canSend = Boolean(message.trim() || attachmentName);

  return (
    <AppShell title="دستیار تغذیه" variant="chat">
      <div className="chat-thread" aria-live="polite">
        <p className="chat-disclaimer">
          فقط درباره ورودی غذا و کالری — جایگزین پزشک نیست.
        </p>

        {chat.length === 0 ? (
          <div className="bubble assistant">
            سلام {profile.name}. مثل یک گفتگوی واقعی بپرس؛ مثلاً شام با کالری مانده.
          </div>
        ) : (
          chat.map((m) => (
            <div key={m.id} className={`bubble ${m.role}`}>
              {m.content}
            </div>
          ))
        )}
        {loading ? (
          <div className="bubble assistant muted chat-thinking" role="status" aria-live="polite">
            <Spinner size="sm" />
            در حال فکر…
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      <div className="chat-composer-dock">
        <div className="chat-suggestions">
          {QUICK.map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              disabled={loading}
              onClick={() => void send(q)}
            >
              {q}
            </button>
          ))}
        </div>

        {attachmentName ? (
          <div className="chat-attach-chip">
            <span>📎 {attachmentName}</span>
            <button
              type="button"
              className="danger-text"
              aria-label="حذف پیوست"
              onClick={() => setAttachmentName(null)}
            >
              ×
            </button>
          </div>
        ) : null}
        {voiceHint ? <p className="chat-voice-hint">{voiceHint}</p> : null}

        <form
          className="chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send(message);
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf,.txt"
            className="sr-only"
            onChange={(e) => onPickFile(e.target.files?.[0])}
          />
          <button
            type="button"
            className="composer-icon-btn"
            aria-label="پیوست فایل"
            disabled={loading}
            onClick={() => fileRef.current?.click()}
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M8 12.5 14.5 6a3.2 3.2 0 1 1 4.5 4.5L9.8 19.7a4.6 4.6 0 0 1-6.5-6.5L13 3.5"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <textarea
            ref={inputRef}
            id="msg"
            rows={1}
            value={message}
            disabled={loading}
            placeholder="پیام…"
            aria-label="پیام"
            onChange={(e) => {
              setMessage(e.target.value);
              autoGrow();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(message);
              }
            }}
          />

          <button
            type={canSend || loading ? "submit" : "button"}
            className={canSend || loading ? "composer-send-btn" : "composer-icon-btn"}
            aria-label={loading ? "در حال ارسال" : canSend ? "ارسال" : "پیام صوتی"}
            disabled={loading}
            aria-busy={loading}
            onClick={canSend && !loading ? undefined : onVoiceTap}
          >
            {loading ? (
              <Spinner size="sm" />
            ) : canSend ? (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M20 12H8M12 6l-6 6 6 6"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" aria-hidden>
                <rect
                  x="9"
                  y="3.5"
                  width="6"
                  height="11"
                  rx="3"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <path
                  d="M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V20"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
