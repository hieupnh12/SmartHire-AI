import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Languages, Loader2, Save, Sparkles } from "lucide-react";
import { companyApi, type AiLanguageCode } from "@/api/tenant/companyApi";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { PageSkeleton } from "@/components/ux/Skeleton";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import { cn } from "@/lib/utils";

const AI_LANGUAGE_OPTIONS: Array<{
  code: AiLanguageCode;
  label: string;
  nativeName: string;
  description: string;
}> = [
  {
    code: "vi",
    label: "Tiếng Việt",
    nativeName: "Vietnamese",
    description: "AI phân tích CV, đánh giá bài thi và phỏng vấn bằng tiếng Việt tự nhiên.",
  },
  {
    code: "en",
    label: "English",
    nativeName: "English",
    description: "AI screening verdicts, interview questions, and grading comments in English.",
  },
  {
    code: "ja",
    label: "日本語",
    nativeName: "Japanese",
    description: "履歴書分析・面接質問・評価コメントを日本語で出力します。",
  },
];

export function AiSystemSettingsPage() {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<AiLanguageCode>("vi");

  const settingsQuery = useQuery({
    queryKey: ["tenant", "company", "ai-settings"],
    queryFn: companyApi.getAiSettings,
  });

  useEffect(() => {
    const lang = settingsQuery.data?.data?.aiLanguage;
    if (lang === "vi" || lang === "en" || lang === "ja") {
      setSelected(lang);
    }
  }, [settingsQuery.data]);

  const mutation = useMutation({
    mutationFn: (lang: AiLanguageCode) => companyApi.updateAiSettings(lang),
    onSuccess: (res) => {
      queryClient.setQueryData(["tenant", "company", "ai-settings"], res);
      toast.success("Đã lưu cấu hình ngôn ngữ AI cho hệ thống.");
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, "Không thể lưu cấu hình AI.")),
  });

  if (settingsQuery.isLoading) return <PageSkeleton />;

  const currentSaved = settingsQuery.data?.data?.aiLanguage ?? "vi";
  const isDirty = selected !== currentSaved;

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--color-text-primary)]">
            Cấu hình AI
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Thiết lập ngôn ngữ đầu ra mặc định cho các tính năng AI trong workspace của doanh nghiệp.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          disabled={!isDirty || mutation.isPending}
          onClick={() => mutation.mutate(selected)}
          className="gap-2 self-start sm:self-auto"
        >
          {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {mutation.isPending ? "Đang lưu..." : "Lưu cấu hình"}
        </Button>
      </div>

      <Card className="p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-[var(--color-border-default)] pb-3">
          <Languages className="size-5 text-brand-primary" />
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-brand-primary">
              Ngôn ngữ đầu ra của AI
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)]">
              Áp dụng cho sàng lọc CV, phân tích GitHub, sinh câu hỏi, chấm bài đánh giá và phỏng vấn AI mặc định.
            </p>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          {AI_LANGUAGE_OPTIONS.map((opt) => {
            const active = selected === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setSelected(opt.code)}
                className={cn(
                  "relative flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all",
                  active
                    ? "border-brand-primary bg-brand-primary/5 ring-2 ring-brand-primary/20"
                    : "border-[var(--color-border-default)] bg-surface-card hover:bg-surface-muted/60",
                )}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-display text-base font-bold text-[var(--color-text-primary)]">
                    {opt.label}
                  </span>
                  {active && (
                    <span className="inline-flex size-5 items-center justify-center rounded-full bg-brand-primary text-white">
                      <Check className="size-3.5" />
                    </span>
                  )}
                </div>
                <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--color-text-secondary)]">
                  {opt.nativeName} ({opt.code})
                </span>
                <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-teal-200/70 bg-teal-50/70 p-3.5 text-xs text-teal-900 dark:border-teal-900/50 dark:bg-teal-950/30 dark:text-teal-200">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-teal-600" />
          <p className="leading-relaxed">
            Thay đổi có hiệu lực ngay cho các lượt phân tích CV, sinh câu hỏi và phỏng vấn AI mới. Các kết quả AI đã lưu trước đó vẫn giữ nguyên trừ khi chạy lại hoặc dùng tính năng dịch.
          </p>
        </div>
      </Card>
    </section>
  );
}
