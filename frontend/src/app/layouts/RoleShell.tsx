import { ArrowRight, Bell, CheckCheck, ChevronRight, CircleHelp, Home, LogOut, Search, Sparkles, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { NavArcContext, type DockedArcBounds, type NavLinkRect, type SubPillSnapshot } from "@/components/ux/NavArcContext";
import { workspaceOf } from "@/features/tenant/auth/workspace";
import { Button } from "@/components/ux/Button";
import { HeaderActionsMenu } from "@/components/ux/HeaderActionsMenu";
import { LanguageSwitcher } from "@/components/ux/LanguageSwitcher";
import { Tooltip } from "@/components/ux/Tooltip";
import { authApi } from "@/api/tenant/authApi";
import { companyApi } from "@/api/tenant/companyApi";
import { jobApi } from "@/api/tenant/jobApi";
import { landingApi } from "@/api/tenant/landingApi";
import { notificationApi } from "@/api/tenant/notificationApi";
import type { Notification } from "@/api/types/notification";
import { localizeNotification } from "@/features/tenant/candidate/shared/utils/localizeNotification";
import { notificationPath } from "@/features/tenant/candidate/shared/utils/notificationPath";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";
import { hasRecruiterFeature, recruiterHomePath, visibleRecruiterNav } from "@/features/tenant/recruiter/permissions";
import { JobNavigationDrawer } from "@/features/tenant/recruiter/jobs/components/JobNavigationDrawer";
import { AdminGlobalSearch } from "@/features/tenant/admin/components/AdminGlobalSearch";
import { RecruiterGlobalSearch } from "@/features/tenant/recruiter/components/RecruiterGlobalSearch";
import { formatDateTime, useLocale, useT } from "@/i18n";
import { queryKeys } from "@/lib/query-keys";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getLandingThemeStyle, getTenantTheme } from "@/lib/tenantTheme";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/uiStore";
import { useNotifications } from "@/hooks/useNotifications";
import { Skeleton } from "@/components/ux/Skeleton";
import { ThemeAtmosphericOverlay } from "@/features/theme-fx/ThemeAtmosphericOverlay";

type NavItem = {
  to: string;
  labelKey: string;
  icon?: LucideIcon;
  descriptionKey?: string;
  groupId?: string;
  groupLabelKey?: string;
  groupDescriptionKey?: string;
  groupIcon?: LucideIcon;
};

type RoleShellProps = {
  brandKey: "roles.candidate" | "roles.recruiter" | "roles.admin";
  basePath: string;
  links: readonly NavItem[];
};

export function RoleShell({ brandKey, basePath, links }: RoleShellProps) {
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const accessToken = useAuthStore((s) => s.accessToken);
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const openShortcuts = useUiStore((s) => s.openShortcuts);
  const askConfirm = useUiStore((s) => s.askConfirm);
  const queryClient = useQueryClient();
  const [isAdminNotificationsOpen, setIsAdminNotificationsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [openAdminGroup, setOpenAdminGroup] = useState<string | null>(null);
  const [failedTenantLogoUrl, setFailedTenantLogoUrl] = useState<string | null>(null);
  const userInitial = user?.fullName.trim().charAt(0).toLocaleUpperCase();
  const isCandidateWorkspace = brandKey === "roles.candidate";
  const isRecruiterWorkspace = basePath === "/recruiter";
  const isTenantAdminWorkspace = basePath === "/internal/admin";
  const inbox = useNotifications(isCandidateWorkspace || isRecruiterWorkspace || isTenantAdminWorkspace);
  const unreadCount = inbox.data?.filter(item => !item.readAt).length ?? 0;
  const markRead = useMutation({
    mutationFn: (id: number | string) => notificationApi.markRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const markAllRead = useMutation({
    mutationFn: () => notificationApi.markAllRead(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
  });
  const isRecruiterDashboard = isRecruiterWorkspace && /^\/recruiter\/?$/.test(location.pathname);
  const isRecruiterQuestionBank = isRecruiterWorkspace && /^\/recruiter\/question-bank(?:\/|$)/.test(location.pathname);
  const isRecruiterJobCreate = isRecruiterWorkspace && /^\/recruiter\/jobs\/new\/?$/.test(location.pathname);
  const isRecruiterJobEdit = isRecruiterWorkspace && /^\/recruiter\/jobs\/\d+\/edit\/?$/.test(location.pathname);
  const isRecruiterJobForm = isRecruiterJobCreate || isRecruiterJobEdit;
  const isRecruiterBoard = isRecruiterWorkspace && /\/jobs\/\d+\/applicants\/?$/.test(location.pathname) && new URLSearchParams(location.search).get("view") === "board";
  const useWorkspaceHeader = isCandidateWorkspace || isRecruiterWorkspace;
  const rawTenantCode = getTenantIdFromWindow() ?? "acme";
  const tenantTheme = useMemo(() => getTenantTheme(rawTenantCode), [rawTenantCode]);
  const themeCacheKey = `smarthire_theme_${rawTenantCode}`;
  const cachedTheme = useMemo(() => {
    try {
      const raw = localStorage.getItem(themeCacheKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [themeCacheKey]);
  const publicLandingQuery = useQuery({
    queryKey: ["public-landing", rawTenantCode],
    queryFn: () => landingApi.getPublicLanding(),
    staleTime: 60_000,
    retry: false,
  });
  const customLanding = publicLandingQuery.data?.data;
  useEffect(() => {
    if (!customLanding?.theme) return;
    try {
      localStorage.setItem(themeCacheKey, JSON.stringify(customLanding.theme));
    } catch {
      // Ignore storage quota/access errors.
    }
  }, [customLanding?.theme, themeCacheKey]);
  const tenantThemeStyle = useMemo(
    () => getLandingThemeStyle(tenantTheme, customLanding ?? (cachedTheme ? { theme: cachedTheme } : undefined)),
    [tenantTheme, customLanding, cachedTheme],
  );
  const profileQuery = useQuery({
    queryKey: ["tenant-auth-profile", accessToken],
    queryFn: authApi.me,
    enabled: !!accessToken,
    retry: false,
    staleTime: 60_000,
  });
  const companyProfileQuery = useQuery({
    queryKey: ["tenant", "company", "profile"],
    queryFn: companyApi.getProfile,
    enabled: isTenantAdminWorkspace && !!accessToken,
    retry: false,
  });
  const companyProfile = companyProfileQuery.data?.data;
  const tenantLogoUrl = companyProfile?.logoUrl?.trim() || null;
  const tenantDisplayName = companyProfile?.companyName?.trim() || tenantTheme.name;
  const showTenantLogo = !!tenantLogoUrl && failedTenantLogoUrl !== tenantLogoUrl;
  const recruiterJobId = isRecruiterWorkspace ? location.pathname.match(/^\/recruiter\/jobs\/(\d+)(?:\/|$)/)?.[1] : undefined;
  const recruiterJobQuery = useQuery({
    queryKey: queryKeys.jobs.detail(Number(recruiterJobId ?? 0)),
    queryFn: () => jobApi.get(Number(recruiterJobId!)),
    enabled: isRecruiterWorkspace && Boolean(recruiterJobId) && !!accessToken,
    staleTime: 30_000,
    retry: false,
  });
  const recruiterJobStages = recruiterJobQuery.data?.data?.stages;
  const navStageRequirement: Record<string, string> = {
    "/assessments": "ASSESSMENT",
    "/ai-interviews": "INTERVIEW",
    "/interviews": "HUMAN_INTERVIEW",
  };
  // Recruitment modules use the selected job.
  const jobScopedNav = new Set([
    "/applicants",
    "/cvs",
    "/rank",
    "/analytics",
    "/assessments",
    "/ai-interviews",
    "/interviews",
    "/schedules",
    "/notifications",
  ]);
  const displayedLinks = isRecruiterWorkspace
    ? isRecruiterJobForm || (accessToken && !user) || !recruiterJobId
      ? []
      : visibleRecruiterNav(user?.permissions)
          .filter((item) => {
            if (item.to === "") return false;
            const requiredStage = navStageRequirement[item.to];
            if (requiredStage && recruiterJobStages && recruiterJobStages.length > 0) {
              return recruiterJobStages.some((s) => s.stageCode === requiredStage && s.active);
            }
            return true;
          })
          .map((item) => {
          let to: string = item.to;
          if (item.to === "/jobs") {
            to = `/jobs/${recruiterJobId}`;
          } else if (jobScopedNav.has(item.to)) {
            to = `/jobs/${recruiterJobId}${item.to}`;
          }
          return { ...item, to };
        })
    : links;
  const showRecruiterNotifications =
    !isRecruiterWorkspace || hasRecruiterFeature(user?.permissions, "NOTIFICATIONS");
  const showAdminBackBanner =
    isRecruiterWorkspace && !!user && workspaceOf(user.role, user.workspace) === "ADMIN";
  const canDockWithTopNav =
    !isRecruiterDashboard &&
    !isRecruiterQuestionBank &&
    !isRecruiterJobForm &&
    !isRecruiterBoard &&
    displayedLinks.length > 0 &&
    !(showAdminBackBanner && !isRecruiterQuestionBank);
  const isWaitingRecruiterNav =
    isRecruiterWorkspace &&
    !isRecruiterDashboard &&
    !isRecruiterQuestionBank &&
    !isRecruiterJobForm &&
    !!recruiterJobId &&
    !!accessToken &&
    !user;

  const navScrollRef = useRef<HTMLElement>(null);
  const navTrackRef = useRef<HTMLDivElement>(null);
  const lastSubArcLeftRef = useRef<number | null>(null);
  const lastSubPillByGroupRef = useRef<Record<string, SubPillSnapshot>>({});
  const prevActiveHrefRef = useRef<string | null>(null);
  const [activePillRect, setActivePillRect] = useState<{ left: number; width: number } | null>(null);
  const [activePillIndex, setActivePillIndex] = useState(0);
  const [hoverPillRect, setHoverPillRect] = useState<{ left: number; width: number } | null>(null);
  const [activeMainRect, setActiveMainRect] = useState<NavLinkRect | null>(null);
  const [dockedArcBounds, setDockedArcBounds] = useState<DockedArcBounds | null>(null);
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const [navSheenKey, setNavSheenKey] = useState(0);

  const measureMainNav = useCallback(() => {
    const scrollEl = navScrollRef.current;
    const trackEl = navTrackRef.current;
    if (!scrollEl || !trackEl) {
      setActivePillRect(null);
      setActiveMainRect(null);
      return;
    }
    const activeEl = trackEl.querySelector<HTMLElement>('[aria-current="page"]');
    if (!activeEl) {
      setActivePillRect(null);
      setActiveMainRect(null);
      prevActiveHrefRef.current = null;
      return;
    }

    const navEls = Array.from(trackEl.querySelectorAll<HTMLElement>("a[href]"));
    const idx = navEls.indexOf(activeEl);
    if (idx >= 0) setActivePillIndex(idx);

    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    const visibleLeft = left - scrollEl.scrollLeft;
    const centerX = visibleLeft + width / 2;
    const href = activeEl.getAttribute("href");

    if (prevActiveHrefRef.current !== null && prevActiveHrefRef.current !== href) {
      setNavSheenKey((prev) => prev + 1);
    }
    prevActiveHrefRef.current = href;

    setActivePillRect((prev) =>
      prev && Math.abs(prev.left - left) < 0.5 && Math.abs(prev.width - width) < 0.5
        ? prev
        : { left, width },
    );
    setActiveMainRect((prev) =>
      prev &&
      Math.abs(prev.left - visibleLeft) < 0.5 &&
      Math.abs(prev.width - width) < 0.5 &&
      Math.abs(prev.centerX - centerX) < 0.5
        ? prev
        : { left: visibleLeft, width, centerX },
    );
  }, []);

  useLayoutEffect(() => {
    measureMainNav();
    const scrollEl = navScrollRef.current;
    if (!scrollEl) return;

    const handleScroll = () => measureMainNav();
    scrollEl.addEventListener("scroll", handleScroll, { passive: true });

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measureMainNav());
      ro.observe(scrollEl);
      if (navTrackRef.current) ro.observe(navTrackRef.current);
    }

    let cancelled = false;
    void document.fonts?.ready.then(() => {
      if (!cancelled) measureMainNav();
    });

    return () => {
      cancelled = true;
      scrollEl.removeEventListener("scroll", handleScroll);
      ro?.disconnect();
    };
  }, [measureMainNav, location.pathname, displayedLinks.length, canDockWithTopNav]);

  useEffect(() => {
    const onWindowScroll = () => setIsHeaderScrolled(window.scrollY > 8);
    onWindowScroll();
    window.addEventListener("scroll", onWindowScroll, { passive: true });
    return () => window.removeEventListener("scroll", onWindowScroll);
  }, []);

  const navArcContextValue = useMemo(
    () => ({
      activeMainRect,
      canDockWithTopNav,
      setDockedArcBounds,
      lastSubArcLeftRef,
      lastSubPillByGroupRef,
    }),
    [activeMainRect, canDockWithTopNav],
  );
  useEffect(() => {
    if (profileQuery.data?.success && profileQuery.data.data) setUser(profileQuery.data.data);
  }, [profileQuery.data, setUser]);
  const handleLogout = () => askConfirm({
    title: t("shell.logoutConfirmTitle"),
    confirmLabel: t("common.logout"),
    danger: true,
    onConfirm: () => {
      logout();
      navigate("/", { replace: true });
    },
  });
  const submitWorkspaceSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get("workspace-search")?.toString().trim();
    const target = isCandidateWorkspace
      ? "/jobs"
      : hasRecruiterFeature(user?.permissions, "APPLICANTS")
        ? recruiterJobId ? `/recruiter/jobs/${recruiterJobId}/applicants` : "/recruiter"
        : recruiterHomePath(user?.permissions);
    navigate(query ? `${target}?q=${encodeURIComponent(query)}` : target);
  };

  if (isTenantAdminWorkspace) {
    const overviewItem = links.find((item) => item.to === "");
    const OverviewIcon = overviewItem?.icon;
    const adminGroups = links.reduce<Array<{ id: string; labelKey: string; descriptionKey?: string; icon: LucideIcon; items: NavItem[] }>>((groups, item) => {
      if (!item.groupId || !item.groupLabelKey || !item.groupIcon) return groups;
      const existingGroup = groups.find((group) => group.id === item.groupId);
      if (existingGroup) existingGroup.items.push(item);
      else groups.push({ id: item.groupId, labelKey: item.groupLabelKey, descriptionKey: item.groupDescriptionKey, icon: item.groupIcon, items: [item] });
      return groups;
    }, []);

    const isSingleViewportAdmin = location.pathname.endsWith("/recruiter-assignments");

    return (
      <div className={cn("tenant-workspace-theme bg-surface-page", isSingleViewportAdmin ? "h-screen overflow-hidden" : "min-h-screen")} style={tenantThemeStyle}>
        <aside
          className="fixed inset-y-0 left-0 z-40 flex w-20 flex-col border-r border-[var(--color-border-default)] bg-white/95 p-3 shadow-sm backdrop-blur-md"
          aria-label={t("a11y.mainNav")}
        >
          <Tooltip content={tenantDisplayName} side="right" className="w-full">
            <button
              type="button"
              onClick={() => navigate(basePath)}
              className={cn(
                "mb-5 grid min-h-12 w-full place-items-center overflow-hidden rounded-xl text-lg font-semibold shadow-[0_10px_20px_-10px_var(--color-primary-shadow)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                showTenantLogo ? "border border-[var(--color-border-default)] bg-white p-1 hover:bg-[var(--color-surface-alt)]" : "bg-brand-primary text-[var(--color-on-primary)] hover:bg-brand-primary-hover",
              )}
              aria-label={`${tenantDisplayName} · ${t(brandKey)}`}
            >
              {showTenantLogo ? (
                <img
                  src={tenantLogoUrl}
                  alt=""
                  className="size-10 object-contain"
                  onError={() => setFailedTenantLogoUrl(tenantLogoUrl)}
                />
              ) : tenantTheme.code.charAt(0).toLocaleUpperCase()}
            </button>
          </Tooltip>

          <nav className="flex min-h-0 flex-1 flex-col justify-center gap-2 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label={t("a11y.mainNav")}>
            {overviewItem && OverviewIcon && (
              <Tooltip content={`${t(overviewItem.labelKey)} · ${t(overviewItem.descriptionKey ?? overviewItem.labelKey)}`} side="right" className="order-3 w-full">
                <NavLink
                  to={basePath}
                  end
                  onClick={() => setOpenAdminGroup(null)}
                  className={({ isActive }) => cn(
                    "flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                    isActive ? "bg-[var(--color-primary-soft)] text-brand-primary ring-1 ring-inset ring-brand-primary/15" : "text-[var(--color-on-surface-variant)] hover:bg-[var(--color-primary-subtle)] hover:text-brand-primary",
                  )}
                >
                  <OverviewIcon className="size-6" aria-hidden="true" />
                  <span className="max-w-full truncate">{t(overviewItem.labelKey)}</span>
                </NavLink>
              </Tooltip>
            )}

            {adminGroups.map((group, index) => {
              const GroupIcon = group.icon;
              const groupIsActive =
                openAdminGroup === group.id ||
                group.items.some((item) => location.pathname === `${basePath}${item.to}`);
              return (
                <div key={group.id} className="relative" style={{ order: index < 2 ? index + 1 : index + 2 }}>
                  <Tooltip content={`${t(group.labelKey)} · ${t(group.descriptionKey ?? group.labelKey)}`} side="right" disabled={openAdminGroup === group.id} className="w-full">
                    <button
                      type="button"
                      onClick={() => setOpenAdminGroup((current) => current === group.id ? null : group.id)}
                      className={cn(
                        "flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                        groupIsActive ? "bg-[var(--color-primary-soft)] text-brand-primary ring-1 ring-inset ring-brand-primary/15" : "text-[var(--color-on-surface-variant)] hover:bg-[var(--color-primary-subtle)] hover:text-brand-primary",
                      )}
                      aria-label={t(group.labelKey)}
                      aria-haspopup="menu"
                      aria-expanded={openAdminGroup === group.id}
                    >
                      <GroupIcon className="size-6" aria-hidden="true" />
                      <span className="max-w-full truncate">{t(group.labelKey)}</span>
                    </button>
                  </Tooltip>

                  {openAdminGroup === group.id && (
                    <div role="menu" aria-label={t(group.labelKey)} className="fixed left-[5.5rem] top-1/2 z-50 w-[min(22rem,calc(100vw-6.5rem))] -translate-y-1/2 rounded-3xl border border-[var(--color-border-default)] bg-white p-3 shadow-[0_20px_50px_-16px_rgba(15,23,42,0.28)]">
                      <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-outline)]">{t(group.labelKey)}</p>
                      <div className="space-y-1.5">
                        {group.items.map((item) => {
                          const ItemIcon = item.icon;
                          const label = t(item.labelKey);
                          const targetTo = `${basePath}${item.to}`;
                          return (
                            <NavLink key={item.to} to={targetTo} role="menuitem" onClick={() => setOpenAdminGroup(null)} className={({ isActive }) => cn("flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary", isActive ? "border-brand-primary/30 bg-[var(--color-primary-soft)] text-brand-primary" : "border-transparent hover:border-[var(--color-border-default)] hover:bg-[var(--color-surface-alt)]")}>
                              {ItemIcon && <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-[var(--color-border-default)] bg-white"><ItemIcon className="size-5" aria-hidden="true" /></span>}
                              <span className="truncate text-sm font-semibold">{label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="space-y-2 border-t border-[var(--color-border-default)] pt-3">
            <Tooltip content={`${t("common.shortcuts")} (?)`} side="right" className="w-full">
              <button
                type="button"
                onClick={openShortcuts}
                className="grid min-h-11 w-full place-items-center rounded-xl text-[var(--color-on-surface-variant)] transition-colors hover:bg-[var(--color-primary-subtle)] hover:text-brand-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-primary"
                aria-label={t("common.shortcuts")}
              >
                <CircleHelp className="size-5" aria-hidden="true" />
              </button>
            </Tooltip>
            <div className="flex justify-center">
              <HeaderActionsMenu
                userInitial={userInitial}
                userName={user?.fullName}
                loadingUser={!!accessToken && !user && profileQuery.isPending}
                variant="icon"
                menuSide="right"
                accountPath="/internal/admin/account"
                showHomeLink={false}
                onLogout={handleLogout}
              />
            </div>
          </div>
        </aside>

        <div className={cn("ml-20", isSingleViewportAdmin ? "flex h-screen flex-col overflow-hidden" : "min-h-screen")}>
          <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--color-border-default)] bg-white/90 shadow-sm backdrop-blur-md">
            <div className="flex min-h-14 w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
              <span aria-hidden="true" className="w-10 shrink-0" />
              <div className="mx-auto w-full max-w-xl">
                <AdminGlobalSearch basePath={basePath} />
              </div>

              <div className="flex shrink-0 items-center gap-2 justify-self-end">
                <LanguageSwitcher variant="icon" className="size-10 min-h-10 rounded-xl" />
                <div
                  className="relative"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsAdminNotificationsOpen(false);
                  }}
                >
                <Tooltip content={t("nav.notifications")} side="bottom" disabled={isAdminNotificationsOpen}>
                  <button
                    type="button"
                    onClick={() => setIsAdminNotificationsOpen((open) => !open)}
                    className={cn(
                      "relative grid size-10 place-items-center rounded-xl border border-[var(--color-border-default)] bg-white text-[var(--color-on-surface-variant)] shadow-sm transition-colors hover:border-brand-primary/40 hover:bg-[var(--color-primary-subtle)] hover:text-brand-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                      isAdminNotificationsOpen && "border-brand-primary bg-[var(--color-primary-subtle)] text-brand-primary",
                    )}
                    aria-label={unreadCount ? t("shell.notificationsUnreadAria", { label: t("nav.notifications"), count: unreadCount }) : t("nav.notifications")}
                    aria-haspopup="dialog"
                    aria-expanded={isAdminNotificationsOpen}
                  >
                    <Bell className="size-5" aria-hidden="true" />
                    {unreadCount > 0 && (
                      <span
                        className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-[var(--color-error)] px-1 text-[10px] font-bold leading-5 text-white shadow-sm"
                        aria-hidden="true"
                      >
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>
                </Tooltip>

                {isAdminNotificationsOpen && (
                  <NotificationPreviewDialog
                    items={inbox.data ?? []}
                    loading={inbox.isPending}
                    unreadCount={unreadCount}
                    targetPath="/internal/admin/billing"
                    emptyDescription={t("shell.adminSubscriptionNotificationsEmptyDesc")}
                    footerLabel={t("shell.adminSubscriptionNotificationsViewAll")}
                    onClose={() => setIsAdminNotificationsOpen(false)}
                    onMarkAllRead={() => markAllRead.mutate()}
                    onOpen={(item) => {
                      if (!item.readAt) markRead.mutate(item.id);
                      setIsAdminNotificationsOpen(false);
                      const target = notificationPath(item.payloadJson) ?? "/internal/admin/billing";
                      navigate(target);
                    }}
                  />
                )}
              </div>
            </div>
          </div>
        </header>

          <main
            id="main-content"
            className={cn(
              "px-4 pt-3 pb-8 sm:px-6 sm:pt-3.5 sm:pb-10 lg:px-10",
              isSingleViewportAdmin && "flex flex-1 min-h-0 flex-col overflow-hidden px-4 py-2.5 sm:px-6 sm:py-3 lg:px-8",
            )}
          >
            <div className={cn("mx-auto max-w-[1456px]", isSingleViewportAdmin && "flex h-full w-full min-h-0 flex-col")}>
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (isCandidateWorkspace && location.pathname === "/interviews/demo") {
    return <div className="tenant-workspace-theme min-h-screen bg-surface-page" style={tenantThemeStyle}>
      <main id="main-content" className="mx-auto max-w-[1600px] p-4 sm:p-6"><Outlet /></main>
    </div>;
  }

  const hasArcBridge =
    !isHeaderScrolled && !!dockedArcBounds && canDockWithTopNav && !isRecruiterDashboard && displayedLinks.length > 0;

  return (
    <NavArcContext.Provider value={navArcContextValue}>
      <div className={cn("tenant-workspace-theme min-h-screen bg-surface-page", isRecruiterBoard && "h-dvh overflow-hidden", isRecruiterJobForm && "xl:h-dvh xl:overflow-hidden")} style={tenantThemeStyle}>
        {!isRecruiterQuestionBank && <header className={cn("sticky top-0 z-40 bg-white/95 backdrop-blur-md transition-shadow duration-300", hasArcBridge ? "shadow-none" : "shadow-[0_1px_3px_rgba(15,23,42,0.05)]")}>
          <div className="mx-auto flex min-h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              {isRecruiterWorkspace && <JobNavigationDrawer />}
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-primary text-[var(--color-on-primary)] shadow-[0_8px_18px_-8px_var(--color-primary-shadow)]">
                <Sparkles className="size-[17px]" aria-hidden="true" />
              </span>
              <div className="min-w-0 leading-tight">
                <span className="block truncate font-[var(--font-family)] text-base font-semibold tracking-[-0.02em] text-[var(--color-on-surface)] sm:text-lg">
                  {t("brand.name")}
                </span>
                <span className="block truncate text-[11px] font-medium tracking-[0.02em] text-[var(--color-on-surface-variant)]">
                  {t(brandKey)}
                </span>
              </div>
            </div>

            {useWorkspaceHeader && (
              isRecruiterWorkspace ? (
                <RecruiterGlobalSearch />
              ) : (
                <form
                  className="relative mx-auto hidden min-w-0 max-w-xl flex-1 md:block"
                  role="search"
                  onSubmit={submitWorkspaceSearch}
                >
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[17px] -translate-y-1/2 text-[var(--color-outline)]" aria-hidden="true" />
                  <input
                    data-search-input
                    name="workspace-search"
                    type="search"
                    placeholder={isCandidateWorkspace ? t("shell.workspaceCandidateSearchPlaceholder", { search: t("common.search") }) : t("shell.workspaceRecruiterSearchPlaceholder", { search: t("common.search") })}
                    aria-label={t("common.search")}
                    className="min-h-10 w-full rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] py-1.5 pl-10 pr-20 text-sm text-[var(--color-on-surface)] outline-none transition-colors placeholder:text-[var(--color-outline)] focus:border-brand-primary focus:bg-white focus:ring-2 focus:ring-brand-primary/15"
                  />
                  <button
                    type="submit"
                    className="absolute right-1.5 top-1/2 min-h-7 -translate-y-1/2 rounded-lg bg-brand-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-primary"
                  >
                    {t("common.search")}
                  </button>
                </form>
              )
            )}

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <LanguageSwitcher variant="icon" className="size-9 min-h-9 rounded-xl" />
              <Tooltip content={`${t("common.shortcuts")} (?)`} side="bottom">
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={t("common.shortcuts")}
                  onClick={openShortcuts}
                  className="size-9 px-0"
                >
                  <CircleHelp className="size-[18px]" aria-hidden="true" />
                </Button>
              </Tooltip>
              {useWorkspaceHeader && showRecruiterNotifications && (
                <div
                  className="relative"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setNotificationsOpen(false);
                  }}
                >
                  <Tooltip content={t("nav.notifications")} side="bottom" disabled={notificationsOpen}>
                    <button
                      type="button"
                      onClick={() => setNotificationsOpen((v) => !v)}
                      className={cn(
                        "relative grid size-9 place-items-center rounded-xl border border-[var(--color-border-default)] bg-white text-[var(--color-on-surface-variant)] shadow-sm transition-colors hover:border-brand-primary/40 hover:bg-[var(--color-primary-subtle)] hover:text-brand-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary",
                        notificationsOpen && "border-brand-primary bg-[var(--color-primary-subtle)] text-brand-primary",
                      )}
                      aria-label={unreadCount ? t("shell.notificationsUnreadAria", { label: t("nav.notifications"), count: unreadCount }) : t("nav.notifications")}
                      aria-haspopup="dialog"
                      aria-expanded={notificationsOpen}
                    >
                      <Bell className="size-[18px]" aria-hidden="true" />
                      {unreadCount > 0 && (
                        <span
                          className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-[var(--color-error)] px-1 text-[10px] font-bold leading-5 text-white shadow-sm"
                          aria-hidden="true"
                        >
                          {unreadCount > 9 ? "9+" : unreadCount}
                        </span>
                      )}
                    </button>
                  </Tooltip>

                  {notificationsOpen && (
                    <NotificationPreviewDialog
                      items={inbox.data ?? []}
                      loading={inbox.isPending}
                      unreadCount={unreadCount}
                      targetPath={isRecruiterWorkspace ? "/recruiter/notifications" : "/notifications"}
                      onClose={() => setNotificationsOpen(false)}
                      onMarkAllRead={() => markAllRead.mutate()}
                      onOpen={(item) => {
                        if (!item.readAt) markRead.mutate(item.id);
                        setNotificationsOpen(false);
                        const target = notificationPath(item.payloadJson) ?? (isRecruiterWorkspace ? "/recruiter/notifications" : "/notifications");
                        navigate(target);
                      }}
                    />
                  )}
                </div>
              )}
              {user && !useWorkspaceHeader && (
                <span
                  className="hidden size-9 place-items-center rounded-full bg-[var(--container-blue)] text-sm font-semibold text-brand-primary ring-1 ring-inset ring-brand-primary/15 lg:grid"
                  aria-label={user.fullName}
                  title={user.fullName}
                >
                  {userInitial}
                </span>
              )}
              {useWorkspaceHeader ? (
                <HeaderActionsMenu
                  userInitial={userInitial}
                  userName={user?.fullName}
                  loadingUser={!!accessToken && !user && profileQuery.isPending}
                  accountPath={isRecruiterWorkspace ? "/recruiter/account" : "/account"}
                  notificationsPath={isRecruiterWorkspace ? "/recruiter/notifications?tab=settings" : "/notifications?tab=settings"}
                  onLogout={handleLogout}
                />
              ) : (
                <div className="flex items-center gap-1">
                  <LanguageSwitcher />
                  <NavLink to="/" className="hidden min-h-9 items-center gap-2 rounded-[var(--radius-default)] px-3 text-sm font-medium md:inline-flex">
                    <Home className="size-4" aria-hidden="true" />
                    {t("common.welcome")}
                  </NavLink>
                  <Button variant="primary" size="sm" onClick={handleLogout}>
                    <LogOut className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">{t("common.logout")}</span>
                  </Button>
                </div>
              )}
            </div>
          </div>

          {!isRecruiterDashboard && (displayedLinks.length > 0 || isWaitingRecruiterNav) && (
            <div className="border-t border-slate-200/75 bg-gradient-to-b from-slate-50/85 via-slate-50/40 to-white">
              {isWaitingRecruiterNav && displayedLinks.length === 0 ? (
                <div
                  aria-hidden="true"
                  className="mx-auto flex max-w-[1440px] items-center gap-1.5 overflow-hidden px-4 py-1.5 sm:px-6 lg:px-10"
                >
                  {[76, 84, 96, 98, 102, 82, 88, 78, 84, 88].map((width, index) => (
                    <span
                      key={index}
                      style={{ width: `${width}px`, animationDelay: `${index * 45}ms` }}
                      className="h-9 shrink-0 animate-pulse rounded-full bg-slate-200/55"
                    />
                  ))}
                </div>
              ) : (
                <nav
                  ref={navScrollRef}
                  className="mx-auto max-w-[1440px] overflow-x-auto overflow-y-hidden px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 lg:px-10"
                  aria-label={t("a11y.mainNav")}
                >
                  <div
                    ref={navTrackRef}
                    onMouseLeave={() => setHoverPillRect(null)}
                    className="relative inline-flex min-w-full items-center gap-1 py-1.5"
                  >
                    {hoverPillRect && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: hoverPillRect.left,
                          width: hoverPillRect.width,
                        }}
                        className="pointer-events-none absolute top-1.5 bottom-1.5 rounded-full bg-slate-200/55 transition-[left,width,opacity] duration-200 ease-out"
                      />
                    )}
                    {activePillRect && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: activePillRect.left,
                          width: activePillRect.width,
                          animationDelay: `${Math.min(activePillIndex * 32 + 20, 260)}ms`,
                          transition:
                            "left 420ms cubic-bezier(0.34, 1.38, 0.64, 1), width 360ms cubic-bezier(0.22, 1.28, 0.36, 1)",
                        }}
                        className="animate-nav-pill-in pointer-events-none absolute top-1.5 bottom-1.5 overflow-hidden rounded-full bg-white shadow-[0_3px_12px_-3px_var(--color-primary-shadow),0_1px_2px_rgba(15,23,42,0.06)] ring-1 ring-[var(--color-primary)]/25"
                      >
                        <span
                          key={navSheenKey}
                          className="animate-nav-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-[var(--color-primary-soft)] to-transparent"
                        />
                      </div>
                    )}
                    {hasArcBridge && activePillRect && (
                      <div
                        aria-hidden="true"
                        style={{
                          left: activePillRect.left + 10,
                          width: Math.max(12, activePillRect.width - 20),
                          animationDelay: `${Math.min(activePillIndex * 32 + 40, 280)}ms`,
                          transition:
                            "left 420ms cubic-bezier(0.34, 1.38, 0.64, 1), width 360ms cubic-bezier(0.22, 1.28, 0.36, 1)",
                        }}
                        className="animate-nav-pill-in pointer-events-none absolute bottom-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[var(--color-primary)]/55 to-transparent"
                      />
                    )}
                    {displayedLinks.map((l, index) => (
                      <NavLink
                        key={`${l.labelKey}:${l.to}`}
                        to={`${basePath}${l.to}`}
                        end={l.to === "" || (isRecruiterWorkspace && !!recruiterJobId && l.to === `/jobs/${recruiterJobId}`)}
                        style={{ animationDelay: `${Math.min(index * 32, 320)}ms` }}
                        onMouseEnter={(event) => {
                          const target = event.currentTarget;
                          setHoverPillRect({ left: target.offsetLeft, width: target.offsetWidth });
                        }}
                        className={({ isActive }) =>
                          cn(
                            "animate-nav-item-in relative z-10 inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-[13px] transition-all duration-200 active:scale-[0.97]",
                            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-primary)]",
                            isActive
                              ? "font-semibold text-brand-primary"
                              : "font-medium text-slate-600 hover:text-slate-900",
                          )
                        }
                      >
                        {t(l.labelKey)}
                      </NavLink>
                    ))}
                  </div>
                </nav>
              )}
            </div>
          )}

          <div aria-hidden="true" className="pointer-events-none relative h-px w-full bg-[var(--color-border-default)]">
            {hasArcBridge && dockedArcBounds && (
              <div className="mx-auto h-full max-w-[1440px] px-4 sm:px-6 lg:px-10">
                <div className="relative h-full">
                  <div
                    style={{
                      left: Math.max(0, dockedArcBounds.left + 1),
                      width: Math.max(0, dockedArcBounds.width - 2),
                      transition: "left 480ms cubic-bezier(0.22, 1.2, 0.36, 1), width 360ms ease-out",
                    }}
                    className="absolute inset-y-[-0.5px] bg-white"
                  />
                </div>
              </div>
            )}
          </div>
        </header>}
        {showAdminBackBanner && !isRecruiterQuestionBank && (
          <div
            className="border-b border-[var(--color-border-default)] bg-[var(--color-primary-soft)]/60 px-4 py-2 text-center text-sm text-[var(--color-on-surface)] sm:px-6 lg:px-10"
            role="status"
          >
            {t("shell.adminBackBanner")}{" "}
            <Link
              to="/internal/admin"
              className="font-semibold text-brand-primary underline underline-offset-2 hover:text-brand-primary-hover"
            >
              {t("shell.adminBackLink")}
            </Link>
          </div>
        )}
        <main id="main-content" className={cn("mx-auto", isRecruiterDashboard ? "w-full max-w-none p-0" : isRecruiterJobForm ? "w-full max-w-[1440px] px-4 py-4 sm:px-5 sm:py-5 lg:px-6 xl:h-[calc(100dvh-4rem)] xl:overflow-hidden" : isRecruiterBoard ? "flex h-[calc(100dvh-7.5rem)] w-full min-w-0 max-w-full flex-col overflow-hidden px-4 sm:px-6 lg:px-10" : "max-w-[1440px] px-4 pt-3 pb-8 sm:px-6 sm:pt-3.5 sm:pb-10 lg:px-10")}>
          <Outlet />
        </main>
        <ThemeAtmosphericOverlay
          theme={customLanding?.theme ?? cachedTheme}
          workspace={isCandidateWorkspace ? "career" : "internal"}
        />
      </div>
    </NavArcContext.Provider>
  );
}

function NotificationPreviewDialog({
  items,
  loading,
  unreadCount,
  targetPath,
  onClose,
  onOpen,
  onMarkAllRead,
  emptyDescription,
  footerLabel,
}: {
  items: Notification[];
  loading: boolean;
  unreadCount: number;
  targetPath: string;
  onClose: () => void;
  onOpen: (item: Notification) => void;
  onMarkAllRead: () => void;
  emptyDescription?: string;
  footerLabel?: string;
}) {
  const t = useT();
  const locale = useLocale();
  const recent = items.slice(0, 5);
  return (
    <div
      role="dialog"
      aria-label={t("shell.notificationsRecentAria")}
      className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(400px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_18px_48px_rgba(15,23,42,0.18)]"
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="font-semibold text-slate-900">{t("nav.notifications")}</h2>
          <p className="mt-0.5 text-xs">
            {unreadCount > 0 ? (
              <span className="font-bold text-[var(--color-error)]">{t("shell.notificationsUnreadCount", { count: unreadCount })}</span>
            ) : (
              <span className="text-slate-500">{t("shell.notificationsAllRead")}</span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)]"
              title={t("shell.notificationsMarkAllReadTitle")}
            >
              <CheckCheck className="size-3.5" aria-hidden="true" />
              {t("shell.notificationsMarkAllRead")}
            </button>
          )}
          <span className="grid size-9 place-items-center rounded-full bg-[var(--color-primary-subtle)] text-[var(--color-primary)]">
            <Bell className="size-4" aria-hidden="true" />
          </span>
        </div>
      </div>

      <div className="max-h-[min(60vh,420px)] overflow-y-auto">
        {loading && (
          <div className="space-y-3 p-4" role="status" aria-busy="true">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="flex gap-3">
                <Skeleton className="mt-2 size-2 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
            <span className="sr-only">{t("shell.notificationsLoading")}</span>
          </div>
        )}
        {!loading && recent.length === 0 && (
          <div className="px-5 py-10 text-center">
            <Bell className="mx-auto size-7 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-slate-700">{t("shell.notificationsEmptyTitle")}</p>
            <p className="mt-1 text-xs text-slate-500">{emptyDescription ?? t("shell.notificationsEmptyDesc")}</p>
          </div>
        )}
        {recent.map((item) => {
          const unread = !item.readAt;
          const { title, body, jobTitle } = localizeNotification(item, t);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpen(item)}
              className={cn(
                "relative block w-full border-b border-slate-100 px-5 py-4 text-left transition-colors last:border-b-0 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/30",
                unread ? "bg-red-50/40" : "bg-white",
              )}
            >
              <div className="flex gap-3">
                {unread && <span className="mt-2 size-2 shrink-0 rounded-full bg-[var(--color-error)]" aria-hidden="true" />}
                <div className="min-w-0 flex-1">
                  {jobTitle && (
                    <span className="mb-1 inline-block max-w-full truncate rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {jobTitle}
                    </span>
                  )}
                  <h3 className={cn("line-clamp-1 text-sm leading-5", unread ? "font-bold text-[var(--color-error)]" : "font-semibold text-slate-800")}>
                    {unread && <span className="sr-only">{t("shell.notificationsUnreadSr")} </span>}
                    {title}
                  </h3>
                  {body && <p className="mt-1 line-clamp-2 whitespace-pre-line text-xs leading-5 text-slate-600">{body}</p>}
                  <time className="mt-2 block text-[11px] text-slate-400" dateTime={item.createdAt}>
                    {formatDateTime(item.createdAt, { dateStyle: "short", timeStyle: "short" }, locale)}
                  </time>
                </div>
                <ChevronRight className="mt-1 size-4 shrink-0 text-slate-400" aria-hidden="true" />
              </div>
            </button>
          );
        })}
      </div>

      <div className="border-t border-slate-100 p-3">
        <Link
          to={targetPath}
          onClick={onClose}
          className="flex min-h-10 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-[var(--color-primary)] hover:bg-[var(--color-primary-subtle)]"
        >
          {footerLabel ?? t("shell.notificationsViewAll")}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
