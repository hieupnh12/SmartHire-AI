import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Sliders, SlidersHorizontal } from "lucide-react";
import { aiInterviewApi } from "@/api/tenant/aiInterviewApi";
import { jobApi } from "@/api/tenant/jobApi";
import { SkeletonCard } from "@/components/ux/Skeleton";
import { AssessmentError } from "@/components/ux/assessmentUi";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { InterviewConfigurationTabs } from "./InterviewConfigurationTabs";

export type ConfigSection = "general" | "exercise";

type Props = {
  jobId: number;
  onOpenDetail?: (interviewId: number) => void;
};

export function AiInterviewConfigPanel({ jobId }: Props) {
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const sectionParam = searchParams.get("section") as ConfigSection | null;
  const activeSection: ConfigSection =
    sectionParam && ["general", "exercise"].includes(sectionParam)
      ? sectionParam
      : "general";

  const configNavGroups = [
    {
      id: "config",
      groupTitle: t("recruiter.interviews.ai.configPanel.groupConfig"),
      items: [
        {
          id: "general" as const,
          title: t("recruiter.interviews.ai.configPanel.general"),
          icon: Sliders,
        },
        {
          id: "exercise" as const,
          title: t("recruiter.interviews.ai.configPanel.exercise"),
          icon: SlidersHorizontal,
        },
      ],
    },
  ];

  const setSection = (section: ConfigSection) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("section", section);
        return next;
      },
      { replace: true }
    );
  };

  const config = useQuery({
    queryKey: ["ai-interview-config", jobId],
    queryFn: () => aiInterviewApi.config(jobId),
  });

  const skills = useQuery({
    queryKey: ["job-skills", jobId, "names"],
    queryFn: () => jobApi.skills(jobId).then((r) => (r.data ?? []).map((s) => s.name)).catch(() => []),
  });

  return (
    <div className="flex flex-col md:flex-row items-start gap-6 text-[#101828] dark:text-slate-100">
      {/* Menu điều hướng dọc bên trái (Left Sidebar) */}
      <aside
        className={cn(
          "w-full md:w-52 lg:w-56 shrink-0",
          "md:sticky md:top-[128px] md:self-start md:max-h-[calc(100vh-9.5rem)] md:overflow-y-auto md:scrollbar-thin"
        )}
      >
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          {configNavGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              <div className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                {group.groupTitle}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeSection === item.id;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSection(item.id)}
                      className={cn(
                        "relative w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-[color,background-color,transform] duration-150 active:scale-[0.98] cursor-pointer group",
                        isActive
                          ? "bg-[var(--color-primary-subtle)] text-[var(--color-primary-hover)] font-medium"
                          : "text-[#475467] hover:bg-slate-50 hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white"
                      )}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--color-primary)] animate-nav-panel-left"
                        />
                      )}
                      <Icon
                        className={cn(
                          "size-4 shrink-0 transition-colors",
                          isActive
                            ? "text-[var(--color-primary)] animate-nav-icon-pop"
                            : "text-[#667085] group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-300"
                        )}
                      />
                      <span className="flex-1 text-sm leading-tight">{item.title}</span>
                      {isActive && (
                        <ChevronRight className="size-3.5 shrink-0 text-[var(--color-primary)] self-center ml-auto" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      {/* Khung nội dung chi tiết bên phải (Main Detail Panel) */}
      <main className="flex-1 min-w-0 w-full">
        <AssessmentError
          error={config.error ?? skills.error}
          retry={() => {
            void config.refetch();
            void skills.refetch();
          }}
        />

        {(config.isPending || skills.isPending) && (
          <SkeletonCard className="h-64 rounded-2xl border border-slate-200/80" />
        )}

        {/* Cấu hình chung & Cấu hình bài tập */}
        <div>
          {config.data && (
            <div key={activeSection} className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 animate-nav-panel-right">
              <InterviewConfigurationTabs
                key={jobId}
                jobId={jobId}
                config={config.data}
                jobSkills={Array.isArray(skills.data) ? skills.data : []}
                activeSubTab={activeSection === "exercise" ? "exercise" : "general"}
                onSubTabChange={(tab) => setSection(tab)}
                hideInternalTabs
              />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
