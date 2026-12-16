import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileCheck, Gavel, Info, PauseCircle, Send, Trash2, Upload, XCircle } from "lucide-react";
import { workflowApi, type HiringDecisionType } from "@/api/tenant/workflowApi";
import type { ApplicationDetail } from "@/api/types/applicant";
import { formatDateTime, useLocale, useT } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { cn } from "@/lib/utils";
import { useUiStore } from "@/stores/uiStore";
import { toast } from "@/stores/toastStore";
import { button, primary } from "@/features/tenant/recruiter/matching/components/rankingUi";

const DECIDABLE = new Set(["HUMAN_INTERVIEW", "OFFER"]);

function defaultStartDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 14);
  return d.toISOString().split("T")[0];
}

/** WF-03: formal hiring decision with Formal Offer Package and decision history. */
export function HiringDecisionPanel({ detail, onChanged }: { detail: ApplicationDetail; onChanged: () => void }) {
  const t = useT();
  const locale = useLocale();
  const client = useQueryClient();
  const askConfirm = useUiStore((s) => s.askConfirm);

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [proposedTitle, setProposedTitle] = useState(detail.jobTitle || "");
  const [proposedSalary, setProposedSalary] = useState("");
  const [proposedStartDate, setProposedStartDate] = useState(defaultStartDate);
  const [offerPdf, setOfferPdf] = useState<File | null>(null);
  const [packageError, setPackageError] = useState<string | null>(null);

  const queryKey = ["applicants", "decisions", detail.id];
  const history = useQuery({ queryKey, queryFn: () => workflowApi.decisions(detail.id).then((r) => r.data) });
  const decide = useMutation({
    mutationFn: (payload: { decision: HiringDecisionType; reason?: string }) =>
      workflowApi.decide(detail.id, payload),
    onSuccess: (_response, payload) => {
      toast.success(t(`recruiter.ops.applicants.hiringDecision.toasts.${payload.decision}`));
      setReason("");
      setOfferPdf(null);
      setPackageError(null);
      void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: ["applicants"] });
      onChanged();
    },
    onError: (error) => toast.error(getApiErrorMessage(error)),
  });

  const alreadyOffered = detail.status === "OFFER";
  const isHired = detail.status === "HIRED";
  const canDecide = (Boolean(detail.canOffer) || DECIDABLE.has(detail.status)) && !detail.archived && !isHired;
  const rows = history.data ?? [];
  if (!canDecide && rows.length === 0) return null;

  const buildOfferReason = () => {
    const title = (proposedTitle || detail.jobTitle || "").trim();
    const salary = proposedSalary.trim();
    const lines = [
      "[FORMAL OFFER PACKAGE]",
      `- Vị trí đề xuất: ${title}`,
      `- Mức lương cơ bản: ${salary}`,
      `- Ngày bắt đầu dự kiến: ${proposedStartDate}`,
    ];
    if (offerPdf) {
      lines.push(`- Văn bản đính kèm: ${offerPdf.name} (${(offerPdf.size / 1024).toFixed(1)} KB)`);
    }
    if (reason.trim()) {
      lines.push(`- Ghi chú: ${reason.trim()}`);
    }
    return lines.join("\n").slice(0, 2000);
  };

  const submit = (decision: HiringDecisionType) => {
    if (decision === "HIRE") {
      const title = (proposedTitle || detail.jobTitle || "").trim();
      if (!title || !proposedSalary.trim() || !proposedStartDate) {
        setPackageError("Vui lòng điền đầy đủ Chức danh đề xuất, Mức lương cơ bản và Ngày dự kiến nhận việc.");
        return;
      }
      setPackageError(null);
      setReasonError(null);
      const finalReason = buildOfferReason();
      askConfirm({
        title: t("recruiter.ops.applicants.hiringDecision.confirmHireTitle"),
        description: t("recruiter.ops.applicants.hiringDecision.confirmHireDesc", { name: detail.candidateName }),
        confirmLabel: t("recruiter.ops.applicants.hiringDecision.confirmHireBtn"),
        onConfirm: async () => {
          await decide.mutateAsync({ decision: "HIRE", reason: finalReason });
        },
      });
      return;
    }

    setPackageError(null);
    if (!reason.trim()) {
      setReasonError(t("recruiter.ops.applicants.hiringDecision.reasonRequired"));
      return;
    }
    setReasonError(null);
    if (decision === "HOLD") {
      decide.mutate({ decision, reason: reason.trim() });
      return;
    }
    askConfirm({
      title: t("recruiter.ops.applicants.hiringDecision.confirmRejectTitle"),
      description: t("recruiter.ops.applicants.hiringDecision.confirmRejectDesc", { name: detail.candidateName }),
      danger: true,
      confirmLabel: t("recruiter.ops.applicants.hiringDecision.confirmRejectBtn"),
      onConfirm: async () => {
        await decide.mutateAsync({ decision: "REJECT", reason: reason.trim() });
      },
    });
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--color-border-default)] bg-[var(--color-surface-card)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
            <Gavel className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">{t("recruiter.ops.applicants.hiringDecision.title")}</h3>
            <p className="text-xs text-[var(--color-on-surface-variant)]">
              {alreadyOffered
                ? t("recruiter.ops.applicants.hiringDecision.offerSentHint")
                : t("recruiter.ops.applicants.hiringDecision.permissionHint")}
            </p>
          </div>
        </div>
        {alreadyOffered && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="size-3.5" aria-hidden="true" />
            Đã gửi Offer
          </span>
        )}
      </div>

      {canDecide && (
        <>
          {!alreadyOffered && (
            <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-[var(--color-surface-alt)]/60 p-4">
              <div className="flex items-center gap-2 border-b border-emerald-100 pb-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                <FileCheck className="size-4 text-emerald-600" aria-hidden="true" />
                <span>Gói thư mời nhận việc (Formal Offer Package)</span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-700">
                    Proposed Job Title (Chức danh công việc đề xuất) *
                  </span>
                  <input
                    type="text"
                    value={proposedTitle}
                    onChange={(e) => setProposedTitle(e.target.value)}
                    placeholder="VD: Senior Backend Engineer (Java / Spring)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-700">
                    Base Salary (Mức lương cơ bản thỏa thuận) *
                  </span>
                  <input
                    type="text"
                    value={proposedSalary}
                    onChange={(e) => setProposedSalary(e.target.value)}
                    placeholder="VD: 25,000,000 VNĐ / tháng (Gross)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="block text-[11px] font-semibold text-slate-700">
                  Start Date (Ngày dự kiến nhận việc) *
                </span>
                <input
                  type="date"
                  value={proposedStartDate}
                  onChange={(e) => setProposedStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15"
                />
              </label>

              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-700">
                  Formal Offer Letter PDF (Tải lên văn bản Offer Letter chính thức)
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-[var(--color-primary)] hover:bg-slate-50">
                    <Upload className="size-4 text-[var(--color-primary)]" aria-hidden="true" />
                    <span>{offerPdf ? offerPdf.name : "Tải lên Offer Letter (.PDF)..."}</span>
                    <input
                      type="file"
                      accept=".pdf,application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) setOfferPdf(f);
                      }}
                    />
                  </label>
                  {offerPdf && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden="true" />
                      <span>{(offerPdf.size / 1024).toFixed(1)} KB</span>
                      <button
                        type="button"
                        onClick={() => setOfferPdf(null)}
                        className="ml-1 cursor-pointer text-slate-400 hover:text-rose-600"
                        title="Xóa tệp"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  )}
                </div>
              </div>

              {detail.candidateEmail && (
                <div className="flex items-start gap-2 rounded-lg border border-sky-200/80 bg-sky-50/80 px-3 py-2 text-xs text-sky-900">
                  <Info className="mt-0.5 size-3.5 shrink-0 text-sky-600" aria-hidden="true" />
                  <span>
                    <strong>Thông báo tự động:</strong> Thư mời nhận việc sẽ được gửi tới email ứng viên ({detail.candidateEmail}).
                  </span>
                </div>
              )}

              {packageError && (
                <p role="alert" className="text-xs font-medium text-red-700">
                  {packageError}
                </p>
              )}
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--color-on-surface-variant)]">
              {t("recruiter.ops.applicants.hiringDecision.reasonLabel")}
            </span>
            <textarea
              value={reason}
              maxLength={2000}
              rows={2}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={reasonError ? true : undefined}
              className="w-full rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15"
            />
          </label>
          {reasonError && <p role="alert" className="text-xs text-red-700">{reasonError}</p>}

          <div className="flex flex-wrap gap-2">
            {!alreadyOffered && (
              <button type="button" className={primary} disabled={decide.isPending} onClick={() => submit("HIRE")}>
                <Send className="size-4" aria-hidden="true" />
                {t("recruiter.ops.applicants.hiringDecision.sendOfferAction")}
              </button>
            )}
            <button type="button" className={button} disabled={decide.isPending} onClick={() => submit("HOLD")}>
              <PauseCircle className="size-4" aria-hidden="true" />
              {t("recruiter.ops.applicants.hiringDecision.holdAction")}
            </button>
            <button
              type="button"
              disabled={decide.isPending}
              onClick={() => submit("REJECT")}
              className={cn(button, "hover:border-[var(--color-error)] hover:bg-[var(--color-error-container)] hover:text-[var(--color-on-error-container)]")}
            >
              <XCircle className="size-4" aria-hidden="true" />
              {t("recruiter.ops.applicants.hiringDecision.rejectAction")}
            </button>
          </div>
        </>
      )}

      {rows.length > 0 && (
        <ol className="space-y-2 border-t border-[var(--color-border-default)] pt-3">
          {rows.map((row) => (
            <li key={row.id} className="text-xs">
              <p className="font-semibold">
                {t(`recruiter.ops.applicants.hiringDecision.labels.${row.decision}`)} · {row.decidedByName ?? `#${row.decidedBy}`}
              </p>
              {row.reason && (
                <p className="mt-0.5 whitespace-pre-line text-[var(--color-on-surface-variant)]">{row.reason}</p>
              )}
              <p className="mt-0.5 text-[11px] text-[var(--color-outline)]">
                {formatDateTime(row.createdAt, { dateStyle: "short", timeStyle: "short" }, locale)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
