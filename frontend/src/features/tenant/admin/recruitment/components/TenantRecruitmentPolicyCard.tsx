import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GitBranch, Loader2, RotateCcw, Save, ShieldCheck } from "lucide-react";
import { companyApi } from "@/api/tenant/companyApi";
import type { StageItemInput } from "@/api/types/job";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { Skeleton } from "@/components/ux/Skeleton";
import {
  normalizeStageInputs,
  StageWorkflowConfigurator,
} from "@/features/tenant/shared/components/StageWorkflowConfigurator";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";

export function TenantRecruitmentPolicyCard() {
  const queryClient = useQueryClient();

  const policyQuery = useQuery({
    queryKey: ["tenant", "company", "recruitment-policy"],
    queryFn: companyApi.getRecruitmentPolicy,
  });

  const subscriptionQuery = useQuery({
    queryKey: ["tenant", "company", "subscription"],
    queryFn: companyApi.getSubscription,
    retry: false,
  });

  const initialStages = useMemo(
    () => normalizeStageInputs(policyQuery.data?.data?.stages),
    [policyQuery.data?.data?.stages],
  );
  const initialAllowOverride = policyQuery.data?.data?.allowJobOverride ?? true;

  const [stages, setStages] = useState<StageItemInput[]>(initialStages);
  const [allowJobOverride, setAllowJobOverride] = useState<boolean>(initialAllowOverride);

  useEffect(() => {
    if (!policyQuery.data?.data) return;
    setStages(normalizeStageInputs(policyQuery.data.data.stages));
    setAllowJobOverride(policyQuery.data.data.allowJobOverride);
  }, [policyQuery.data]);

  const dirty =
    JSON.stringify(normalizeStageInputs(stages)) !== JSON.stringify(initialStages) ||
    allowJobOverride !== initialAllowOverride;

  const saveMutation = useMutation({
    mutationFn: () =>
      companyApi.updateRecruitmentPolicy({
        stages: normalizeStageInputs(stages),
        allowJobOverride,
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(["tenant", "company", "recruitment-policy"], res);
      void queryClient.invalidateQueries({ queryKey: ["jobs"] });
      toast.success("Đã lưu cấu hình quy trình tuyển dụng mặc định của doanh nghiệp.");
    },
    onError: (err) => toast.error(getApiErrorMessage(err, "Không thể lưu cấu hình quy trình tuyển dụng.")),
  });

  if (policyQuery.isLoading) {
    return (
      <Card className="p-6 space-y-4">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-48 w-full" />
      </Card>
    );
  }

  if (policyQuery.isError) {
    return (
      <Card className="p-6">
        <p role="alert" className="text-sm text-status-danger">
          {getApiErrorMessage(policyQuery.error)}
        </p>
      </Card>
    );
  }

  const aiInterviewQuotaAvailable = subscriptionQuery.data?.data?.aiInterviewEnabled ?? true;

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-col gap-3 border-b border-[var(--color-border-default)] pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--color-primary-soft)] text-brand-primary">
            <GitBranch className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--color-text-primary)]">
              Quy trình tuyển dụng mặc định của công ty
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              Vòng Nộp hồ sơ → Sàng lọc CV và Offer → Trúng tuyển được giữ cố định cho mọi vị trí. Chọn bật/tắt và kéo thả để sắp xếp 3 vòng đánh giá (Bài kiểm tra kỹ thuật, Phỏng vấn AI, Phỏng vấn trực tiếp) cho các tin tuyển dụng mới.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {dirty && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saveMutation.isPending}
              onClick={() => {
                setStages(initialStages);
                setAllowJobOverride(initialAllowOverride);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Hoàn tác
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!dirty || saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-4" aria-hidden="true" />
            )}
            {saveMutation.isPending ? "Đang lưu..." : "Lưu quy trình"}
          </Button>
        </div>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-alt)] p-4 cursor-pointer">
        <input
          type="checkbox"
          checked={allowJobOverride}
          onChange={(e) => setAllowJobOverride(e.target.checked)}
          className="mt-0.5 size-4 rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-text-primary)]">
            <ShieldCheck className="size-4 text-brand-primary" aria-hidden="true" />
            Cho phép Primary Recruiter tùy chỉnh vòng tuyển dụng riêng trên từng Job
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
            Khi bật, cấu hình bên dưới đóng vai trò mẫu mặc định khi tạo Job mới và Recruiter phụ trách có thể bật/tắt hoặc sắp xếp lại cho từng vị trí. Khi tắt, mọi Job mới bắt buộc áp dụng đúng quy trình chuẩn này.
          </p>
        </div>
      </label>

      <StageWorkflowConfigurator
        value={stages}
        onChange={setStages}
        editable
        aiInterviewQuotaAvailable={aiInterviewQuotaAvailable}
      />

      <p className="text-xs text-[var(--color-text-secondary)]">
        Lưu ý: Thay đổi tại đây áp dụng mặc định cho các tin tuyển dụng tạo mới; các tin đã đăng và ứng viên đang tham gia thi/phỏng vấn không bị gián đoạn giữa chừng.
      </p>
    </Card>
  );
}

