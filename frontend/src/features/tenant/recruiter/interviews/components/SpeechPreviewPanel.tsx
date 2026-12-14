import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { Loader2, Square, Volume2 } from "lucide-react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import {
  getBrowserVoices,
  prepareCleanSpeechText,
  resolveBestVoice,
} from "@/features/tenant/candidate/interviews/utils/speechVoiceUtils";

const SAMPLE_TEXTS: Record<string, string> = {
  Vietnamese:
    "Xin chào bạn, chào mừng bạn đến với buổi phỏng vấn kỹ thuật cùng SmartHire AI. Hôm nay chúng ta sẽ cùng trao đổi về kinh nghiệm thiết kế hệ thống backend với Java Spring Boot, tối ưu hóa truy vấn cơ sở dữ liệu MySQL, xử lý bất đồng bộ qua RabbitMQ và cách bạn đảm bảo tính toàn vẹn dữ liệu trong môi trường đa người dùng.",
  English:
    "Hello and welcome to your technical interview with SmartHire AI. Today we will discuss your experience designing scalable backend services, optimizing SQL queries, handling asynchronous workflows with message queues, and how you ensure data consistency and reliability in production.",
  Japanese:
    "こんにちは、SmartHire AIの技術面接へようこそ。本日はバックエンドシステムの設計経験、データベースのクエリ最適化、非同期処理の設計、そして本番環境でのデータ整合性と信頼性の確保についてお伺いします。",
};

function sampleForLanguage(language?: string) {
  const lower = (language || "Vietnamese").trim().toLowerCase();
  if (lower.includes("japan") || lower === "ja") return SAMPLE_TEXTS.Japanese;
  if (lower.includes("eng") || lower === "en") return SAMPLE_TEXTS.English;
  return SAMPLE_TEXTS.Vietnamese;
}

export function SpeechPreviewPanel() {
  const [language, setLanguage] = useState<"Vietnamese" | "English" | "Japanese">("Vietnamese");
  const [text, setText] = useState(() => sampleForLanguage("Vietnamese"));
  const [mode, setMode] = useState<"idle" | "loading-cloud" | "playing-cloud" | "playing-browser">("idle");
  const [voiceLabel, setVoiceLabel] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setText(sampleForLanguage(language));
  }, [language]);

  const stopAll = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setMode("idle");
  };

  useEffect(() => stopAll, []);

  const playCloud = async () => {
    const clean = text.trim();
    if (!clean) {
      toast.warning("Vui lòng nhập đoạn văn bản để test giọng đọc.");
      return;
    }
    stopAll();
    setMode("loading-cloud");
    setVoiceLabel("Cloud TTS (INTERVIEW_TTS)");
    try {
      const blob = await aiInterviewApi.speechPreview({ text: clean, language });
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const player = new Audio(url);
      audioRef.current = player;
      player.onended = () => stopAll();
      player.onerror = () => {
        stopAll();
        toast.error("Không thể phát tệp âm thanh từ Cloud TTS.");
      };
      setMode("playing-cloud");
      await player.play();
    } catch (err) {
      stopAll();
      let msg = getApiErrorMessage(err, "Cloud TTS (INTERVIEW_TTS) chưa sẵn sàng hoặc cấu hình model không hợp lệ.");
      if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
        try {
          const raw = await err.response.data.text();
          const parsed = JSON.parse(raw) as { message?: string };
          if (parsed?.message) msg = parsed.message;
        } catch {
          // ignore non-JSON blob error
        }
      }
      toast.error(msg);
    }
  };

  const playBrowser = async () => {
    const clean = prepareCleanSpeechText(text);
    if (!clean) {
      toast.warning("Vui lòng nhập đoạn văn bản để test giọng đọc.");
      return;
    }
    if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      toast.error("Trình duyệt hiện tại không hỗ trợ Web Speech API.");
      return;
    }
    stopAll();
    const voices = await getBrowserVoices();
    const resolved = resolveBestVoice(language, voices);
    setVoiceLabel(
      resolved.voice
        ? `Trình duyệt: ${resolved.voice.name} (${resolved.voice.lang})`
        : `Trình duyệt mặc định (${resolved.lang})`,
    );
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = resolved.lang;
    if (resolved.voice) utterance.voice = resolved.voice;
    utterance.rate = resolved.rate;
    utterance.onend = () => setMode("idle");
    utterance.onerror = (ev) => {
      if (ev.error !== "canceled" && ev.error !== "interrupted") {
        toast.error("Trình duyệt không phát được giọng đọc.");
      }
      setMode("idle");
    };
    setMode("playing-browser");
    window.speechSynthesis.speak(utterance);
  };

  const busy = mode !== "idle";

  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 p-4 dark:border-slate-800 dark:bg-slate-900/40 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
          <Volume2 className="size-3.5 text-[var(--color-primary)]" aria-hidden="true" />
          <span>Kiểm tra âm thanh &amp; Giọng đọc AI (Test TTS)</span>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Ngôn ngữ test giọng đọc"
            value={language}
            onChange={(e) => setLanguage(e.target.value as "Vietnamese" | "English" | "Japanese")}
            className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 outline-none focus:border-[var(--color-primary)] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="Vietnamese">Tiếng Việt</option>
            <option value="English">English</option>
            <option value="Japanese">日本語</option>
          </select>
          {voiceLabel && (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600 border border-slate-200 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-300">
              {voiceLabel}
            </span>
          )}
        </div>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Nghe thử cách AI đọc đoạn văn bản dài theo ngôn ngữ đã chọn để kiểm tra độ liền mạch giữa Cloud TTS (Gemini `INTERVIEW_TTS`) và giọng dự phòng trên trình duyệt.
      </p>

      <textarea
        rows={3}
        maxLength={1500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Nhập đoạn văn bản dài để kiểm tra giọng đọc AI..."
        className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-800 outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={mode === "loading-cloud"}
          onClick={() => void playCloud()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--color-primary-hover)] transition-colors cursor-pointer disabled:opacity-60"
        >
          {mode === "loading-cloud" ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Volume2 className="size-3.5" aria-hidden="true" />
          )}
          <span>{mode === "loading-cloud" ? "Đang tạo âm thanh..." : "Nghe thử Cloud TTS"}</span>
        </button>

        <button
          type="button"
          onClick={() => void playBrowser()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Volume2 className="size-3.5 text-slate-500" aria-hidden="true" />
          <span>Nghe thử giọng trình duyệt</span>
        </button>

        {busy && mode !== "loading-cloud" && (
          <button
            type="button"
            onClick={stopAll}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer"
          >
            <Square className="size-3 fill-current" aria-hidden="true" />
            <span>Dừng</span>
          </button>
        )}
      </div>
    </div>
  );
}

