import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  ChevronRight,
  Settings2,
  Sliders,
  Users,
} from "lucide-react";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { AssessmentSubNav } from "../components/AssessmentSubNav";
import { useRecruitmentJob } from "../../jobs/components/JobRecruitmentWorkspace";
import { AutomaticAssessmentCandidateAssigner } from "../components/AutomaticAssessmentCandidateAssigner";
import { JobAssessmentConfiguration } from "../components/JobAssessmentConfiguration";

export type ConfigSection = "general" | "exercise" | "assign";

const configNavGroups = [
  {
    groupTitleKey: "recruiter.assessments.config.nav.groupConfig",
    items: [
      {
        id: "general" as const,
        titleKey: "recruiter.assessments.config.nav.general",
        icon: Settings2,
      },
      {
        id: "exercise" as const,
        titleKey: "recruiter.assessments.config.nav.exercise",
        icon: Sliders,
      },
    ],
  },
  {
    groupTitleKey: "recruiter.assessments.config.nav.groupCandidates",
    items: [
      {
        id: "assign" as const,
        titleKey: "recruiter.assessments.config.nav.assign",
        icon: Users,
      },
    ],
  },
];

export function AssessmentCreationPage() {
  const t = useT();
  const job = useRecruitmentJob();
  const [searchParams, setSearchParams] = useSearchParams();

  const sectionParam = searchParams.get("section") as ConfigSection | null;
  const activeSection: ConfigSection =
    sectionParam && ["general", "exercise", "assign"].includes(sectionParam)
      ? sectionParam
      : "general";

  const setSection = (section: ConfigSection) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("section", section);
        return next;
      },
      { replace: true },
    );
  };

  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 60);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <section className="space-y-4 text-[#101828] dark:text-slate-100">
      {/* Tầng 1: Sub-nav chính của Job */}
      <AssessmentSubNav jobId={job.id} activeTab="config" />

      {/* Tầng 2: Master-Detail Setting Layout (Chuẩn SaaS Google / Notion) */}
      <div className="flex flex-col md:flex-row items-start gap-4 lg:gap-5">
        {/* Menu điều hướng dọc bên trái (Left Sidebar) - Di chuyển mượt mà đi theo màn hình khi cuộn */}
        <aside
          className={cn(
            "w-full md:w-52 lg:w-56 shrink-0",
            "md:sticky md:top-[128px] md:self-start md:max-h-[calc(100vh-9.5rem)] md:overflow-y-auto md:scrollbar-thin",
          )}
        >
          <div
            className={cn(
              "space-y-3 rounded-2xl border bg-white p-3 transition-colors dark:bg-slate-900",
              isScrolled
                ? "border-slate-300/90 dark:border-slate-700"
                : "border-slate-200/80 dark:border-slate-800",
            )}
          >
            {configNavGroups.map((group) => (
              <div key={group.groupTitleKey} className="space-y-1">
                <div className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {t(group.groupTitleKey)}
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
                          "relative w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-[color,background-color,transform] duration-150 active:scale-[0.98] cursor-pointer group",
                          isActive
                            ? "bg-[var(--color-primary-soft)] text-[var(--color-primary-hover)] font-medium"
                            : "text-[#475467] hover:bg-slate-50 hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white",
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
                              : "text-[#667085] group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-300",
                          )}
                        />
                        <span className="flex-1 text-sm leading-tight">{t(item.titleKey)}</span>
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
          {/* Cấu hình chung & Cấu hình bài tập */}
          <div
            key={activeSection === "exercise" ? "exercise" : "general"}
            className={cn(activeSection !== "general" && activeSection !== "exercise" ? "hidden" : "animate-nav-panel-right")}
          >
            <JobAssessmentConfiguration
              activeSubTab={activeSection === "exercise" ? "exercise" : "general"}
              onSubTabChange={(tab) => setSection(tab)}
              hideInternalTabs
            />
          </div>

          {/* Giao đề cho ứng viên */}
          {activeSection === "assign" && (
            <div className="space-y-4 animate-nav-panel-right">
              <AutomaticAssessmentCandidateAssigner />
            </div>
          )}
        </main>
      </div>
    </section>
  );
}
