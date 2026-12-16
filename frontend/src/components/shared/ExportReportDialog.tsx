import { useEffect, useMemo, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Table2,
  X,
} from "lucide-react";
import { useT } from "@/i18n";
import { extractBlobErrorMessage } from "@/lib/downloadBlob";
import { getTenantIdFromWindow } from "@/lib/tenant";
import { getTenantTheme, getTenantThemeStyle } from "@/lib/tenantTheme";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";

export type ExportReportFormat = "PDF" | "XLSX" | "CSV";

export type ExportSectionOption<T extends string = string> = {
  id: T;
  label: string;
  description?: string;
  sheetName?: string;
  disabled?: boolean;
};

export type ExportSubmitOptions<T extends string = string> = {
  format: ExportReportFormat;
  sections: T[];
  anonymizePii: boolean;
};

type Props<T extends string = string> = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  scopeLabel: string;
  rangeLabel: string;
  sections: Array<ExportSectionOption<T>>;
  defaultSections?: T[];
  allowAnonymizeToggle?: boolean;
  anonymizeTitle?: string;
  anonymizeOnHint?: string;
  anonymizeOffHint?: string;
  onExport: (options: ExportSubmitOptions<T>) => Promise<void>;
};

const FORMAT_OPTIONS: Array<{
  id: ExportReportFormat;
  titleKey: string;
  descKey: string;
  extLabel: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  {
    id: "PDF",
    titleKey: "export.formats.pdfTitle",
    descKey: "export.formats.pdfDesc",
    extLabel: "PDF",
    icon: FileText,
  },
  {
    id: "XLSX",
    titleKey: "export.formats.xlsxTitle",
    descKey: "export.formats.xlsxDesc",
    extLabel: "XLSX",
    icon: FileSpreadsheet,
  },
  {
    id: "CSV",
    titleKey: "export.formats.csvTitle",
    descKey: "export.formats.csvDesc",
    extLabel: "CSV",
    icon: Table2,
  },
];

export function ExportReportDialog<T extends string = string>({
  open,
  onClose,
  title,
  subtitle,
  scopeLabel,
  rangeLabel,
  sections,
  defaultSections,
  allowAnonymizeToggle = true,
  anonymizeTitle,
  anonymizeOnHint,
  anonymizeOffHint,
  onExport,
}: Props<T>) {
  const t = useT();
  const enabledSections = useMemo(
    () => sections.filter((s) => !s.disabled),
    [sections],
  );
  const [format, setFormat] = useState<ExportReportFormat>("PDF");
  const [selectedSections, setSelectedSections] = useState<T[]>(
    () => defaultSections ?? enabledSections.map((s) => s.id),
  );
  const [anonymizePii, setAnonymizePii] = useState(true);
  const [exporting, setExporting] = useState(false);

  const tenantTheme = getTenantTheme(getTenantIdFromWindow() ?? "acme");
  const tenantThemeStyle = getTenantThemeStyle(tenantTheme);

  useEffect(() => {
    if (!open) return;
    setSelectedSections(defaultSections ?? enabledSections.map((s) => s.id));
    setAnonymizePii(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !exporting) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, exporting, onClose]);

  const activeSections = useMemo(
    () => enabledSections.filter((s) => selectedSections.includes(s.id)),
    [enabledSections, selectedSections],
  );

  const uniqueSheetNames = useMemo(
    () => Array.from(new Set(activeSections.map((s) => s.sheetName ?? s.label))),
    [activeSections],
  );

  if (!open) return null;

  const allSelected =
    enabledSections.length > 0 && activeSections.length === enabledSections.length;

  const toggleSection = (id: T) => {
    setSelectedSections((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAllSections = () => {
    setSelectedSections(allSelected ? [] : enabledSections.map((s) => s.id));
  };

  const handleSubmit = async () => {
    if (activeSections.length === 0) {
      toast.warning(t("export.selectAtLeastOneSection"));
      return;
    }
    setExporting(true);
    try {
      await onExport({
        format,
        sections: activeSections.map((s) => s.id),
        anonymizePii,
      });
      toast.success(t("export.successToast"));
      onClose();
    } catch (err) {
      const msg = await extractBlobErrorMessage(err, t("export.errorToast"));
      toast.error(msg);
    } finally {
      setExporting(false);
    }
  };

  const formatMetaCount =
    format === "XLSX"
      ? t("export.sheetCountMeta", { count: uniqueSheetNames.length })
      : t("export.sectionCountMeta", { count: activeSections.length });

  return createPortal(
    <div
      className="tenant-workspace-theme fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px] sm:p-6"
      style={tenantThemeStyle}
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-report-dialog-title"
      data-lenis-prevent
      onClick={() => {
        if (!exporting) onClose();
      }}
    >
      <div
        className="flex max-h-[calc(100vh-32px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-16px_rgba(15,23,42,0.24)]"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Header */}
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div className="min-w-0">
            <h2
              id="export-report-dialog-title"
              className="text-base font-semibold leading-6 text-[#101828]"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs leading-5 text-[#667085]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            aria-label={t("common.close")}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 cursor-pointer"
          >
            <X className="size-4 stroke-[1.5]" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-100 overflow-y-auto md:grid-cols-[1.22fr_0.78fr] md:divide-x md:divide-y-0">
          {/* Left: Configuration */}
          <div className="space-y-5 p-5 sm:p-6">
            {/* Format Selection */}
            <section aria-label={t("export.formatStepLabel")}>
              <p className="text-xs font-medium text-[#475467]">
                {t("export.formatStepLabel")}
              </p>
              <div className="mt-2 grid grid-cols-3 gap-2.5">
                {FORMAT_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormat(opt.id)}
                      className={cn(
                        "flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
                        active
                          ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)]"
                          : "border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70",
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <Icon
                          className={cn(
                            "size-4 stroke-[1.5]",
                            active ? "text-[var(--color-primary)]" : "text-slate-500",
                          )}
                          aria-hidden="true"
                        />
                        <span
                          className={cn(
                            "font-mono text-[11px] font-medium",
                            active ? "text-[var(--color-primary)]" : "text-slate-400",
                          )}
                        >
                          {opt.extLabel}
                        </span>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[#101828]">
                        {t(opt.titleKey)}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-4 text-[#667085]">
                        {t(opt.descKey)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Sections Checklist */}
            <section aria-label={t("export.sectionsStepLabel")}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#475467]">
                  {t("export.sectionsStepLabel")}
                </p>
                <div className="flex items-center gap-3 text-xs">
                  <span className="tabular-nums text-[#667085]">
                    {t("export.selectedRatio", {
                      selected: activeSections.length,
                      total: enabledSections.length,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={toggleAllSections}
                    className="font-medium text-[var(--color-primary)] hover:underline cursor-pointer"
                  >
                    {allSelected ? t("export.deselectAll") : t("export.selectAll")}
                  </button>
                </div>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {sections.map((section) => {
                  const checked =
                    !section.disabled && selectedSections.includes(section.id);
                  return (
                    <label
                      key={section.id}
                      className={cn(
                        "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors",
                        section.disabled
                          ? "cursor-not-allowed border-slate-100 bg-slate-50/60 opacity-50"
                          : checked
                            ? "cursor-pointer border-[var(--color-primary)]/45 bg-[var(--color-primary-soft)]/40"
                            : "cursor-pointer border-slate-200/80 bg-white hover:border-slate-300",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={section.disabled}
                        onChange={() => toggleSection(section.id)}
                        className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-[var(--color-primary)]"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-[#101828]">
                          {section.label}
                        </span>
                        {section.description && (
                          <span className="mt-0.5 block text-[11px] leading-4 text-[#667085]">
                            {section.description}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Privacy Toggle (quiet hairline neutral surface) */}
            {allowAnonymizeToggle && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  {anonymizePii ? (
                    <ShieldCheck
                      className="mt-0.5 size-4 shrink-0 stroke-[1.5] text-slate-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <ShieldAlert
                      className="mt-0.5 size-4 shrink-0 stroke-[1.5] text-amber-600"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#101828]">
                      {anonymizeTitle ?? t("export.anonymizeTitle")}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-4 text-[#667085]">
                      {anonymizePii
                        ? (anonymizeOnHint ?? t("export.anonymizeOnHint"))
                        : (anonymizeOffHint ?? t("export.anonymizeOffHint"))}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={anonymizePii}
                  onClick={() => setAnonymizePii((v) => !v)}
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
                    anonymizePii ? "bg-[var(--color-primary)]" : "bg-slate-300",
                  )}
                >
                  <span
                    className={cn(
                      "inline-block size-3.5 transform rounded-full bg-white shadow-2xs transition-transform",
                      anonymizePii ? "translate-x-[18px]" : "translate-x-[3px]",
                    )}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Right: Document Structure Preview */}
          <aside className="bg-[#f8f9ff] p-5 sm:p-6">
            <p className="text-xs font-medium text-[#475467]">
              {t("export.previewTitle")}
            </p>

            <div className="mt-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
              <div className="h-1 w-full bg-[var(--color-primary)]" />
              <div className="p-4">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono font-medium text-[#475467]">
                    {format === "PDF" ? "PDF · A4" : format}
                  </span>
                  <span className="text-[#667085]">
                    {anonymizePii
                      ? t("export.badgeAnonymized")
                      : t("export.badgeInternal")}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-[#101828]">
                  {scopeLabel}
                </p>
                <p className="mt-0.5 text-xs text-[#667085]">{rangeLabel}</p>

                <div className="mt-3.5 border-t border-slate-100 pt-3">
                  {activeSections.length === 0 ? (
                    <p className="text-xs text-[#667085]">
                      {t("export.emptyPreview")}
                    </p>
                  ) : format === "PDF" ? (
                    <ul className="space-y-1.5">
                      {activeSections.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center gap-2 text-xs text-[#344054]"
                        >
                          <Check
                            className="size-3.5 shrink-0 stroke-[1.75] text-[var(--color-primary)]"
                            aria-hidden="true"
                          />
                          <span className="truncate">{s.label}</span>
                        </li>
                      ))}
                    </ul>
                  ) : format === "XLSX" ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-[#344054]">
                        {t("export.xlsxSheetsPreview")}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {uniqueSheetNames.map((name) => (
                          <span
                            key={name}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-1 font-mono text-[11px] text-[#344054]"
                          >
                            <Table2
                              className="size-3 stroke-[1.5] text-slate-400"
                              aria-hidden="true"
                            />
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-[#344054]">
                        {t("export.csvTablePreview")}
                      </p>
                      <p className="text-xs text-[#475467]">
                        {(activeSections.find((s) => s.id === "CANDIDATES") ?? activeSections[0]).label}
                      </p>
                      <p className="text-[11px] leading-4 text-[#667085]">
                        {t("export.csvBomHint")}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Pinned Footer (Always Visible) */}
        <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-100 bg-white px-6 py-3.5">
          <span className="font-mono text-xs tabular-nums text-[#667085]">
            {formatMetaCount}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="inline-flex h-9 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-[#344054] transition-colors hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={exporting || activeSections.length === 0}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[var(--color-primary)] px-4 text-xs font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-55 cursor-pointer"
            >
              {exporting ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-3.5 stroke-[1.75]" aria-hidden="true" />
              )}
              {exporting
                ? t("export.exportingBtn")
                : t("export.downloadBtn", { format })}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
