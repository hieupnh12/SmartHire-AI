import { api } from "@/lib/axios";
import type { ApiResponse } from "@/types/api";
import type { CheckoutResponseData } from "@/api/master/checkoutApi";
import type { StageItemInput } from "@/api/types/job";
import type {
  CompanyDirectory,
  CompanyEmailSetting,
  CompanyProfile,
  SaveCompanyEmailSettingRequest,
  TestEmailConnectionRequest,
  UpdateCompanyProfileRequest,
} from "@/features/tenant/admin/company/types";

export interface TenantInvoiceItem {
  id: number;
  invoiceNumber: string;
  amount: number;
  currency: string;
  status: string;
  dueDate?: string | null;
  paidAt?: string | null;
  billingPeriodStart?: string | null;
  billingPeriodEnd?: string | null;
  planCode?: string | null;
  planName?: string | null;
  invoiceType?: "UPGRADE" | "RENEWAL" | "SUBSCRIPTION" | "B2B_CONTRACT" | string | null;
  paymentGateway?: string | null;
  notes?: string | null;
}

export interface TenantSubscriptionQuota {
  tenantCode: string;
  planCode: string;
  planName: string;
  planVersion?: number;
  description: string;
  priceYearly: number;
  subscriptionStatus: string;
  hasExplicitSubscription?: boolean;
  autoRenew: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  daysRemaining: number;
  gracePeriodEndsAt?: string | null;
  nextPlanCode?: string | null;
  nextPlanName?: string | null;
  proratedCreditAmount?: number;

  // 1. Active Jobs (max_jobs)
  usedJobs: number;
  maxJobs: number;
  jobsUsagePercent: number;
  jobsEnabled: boolean;
  jobsAllowed: boolean;

  // 2. CV Parses (max_cv_parses)
  usedCvParses: number;
  maxCvParses: number;
  cvParsesUsagePercent: number;
  cvParseEnabled: boolean;
  cvParseAllowed: boolean;

  // 3. AI Voice Interview (max_ai_interview_hours)
  usedAiInterviewSeconds: number;
  maxAiInterviewHours: number;
  maxAiInterviewSeconds: number;
  aiInterviewUsagePercent: number;
  aiInterviewEnabled: boolean;
  aiInterviewAllowed: boolean;

  // 4. Proctoring (max_proctoring_hours)
  usedProctoringSeconds: number;
  maxProctoringHours: number;
  maxProctoringSeconds: number;
  proctoringUsagePercent: number;
  proctoringEnabled: boolean;
  proctoringAllowed: boolean;

  // 5. Storage (max_storage_gb)
  usedStorageBytes: number;
  maxStorageGb: number;
  maxStorageBytes: number;
  storageUsagePercent: number;
  storageEnabled: boolean;
  storageAllowed: boolean;

  // 6. Video/Audio Retention (video_retention_days)
  videoRetentionDays: number;
  videoRetentionEnabled: boolean;

  features: string[];
  invoices: TenantInvoiceItem[];
}

export interface SubscriptionChangePreview {
  changeType: "UPGRADE" | "DOWNGRADE" | "SAME_PLAN";
  currentPlanCode: string;
  currentPlanName: string;
  currentContractedPriceYearly: number;
  targetPlanCode: string;
  targetPlanName: string;
  targetPriceYearly: number;
  totalCycleDays: number;
  remainingDays: number;
  proratedCreditAmount: number;
  netAmountDue: number;
  effectiveTiming: "IMMEDIATE" | "END_OF_CYCLE" | "NONE";
  effectiveDate: string;
  allowed: boolean;
  warnings: string[];
}

export type AiLanguageCode = "vi" | "en" | "ja";

export interface TenantAiSettings {
  aiLanguage: AiLanguageCode;
}

export interface TenantRecruitmentPolicy {
  stages: StageItemInput[];
  allowJobOverride: boolean;
}

export const companyApi = {
  getProfile: () =>
    api.get<ApiResponse<CompanyProfile>>("/tenant/company/profile").then((r) => r.data),
  updateProfile: (body: UpdateCompanyProfileRequest) =>
    api.put<ApiResponse<CompanyProfile>>("/tenant/company/profile", body).then((r) => r.data),
  uploadLogo: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return api
      .post<ApiResponse<{ url: string; filename: string; size: number; contentType: string }>>(
        "/tenant/company/profile/logo",
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      )
      .then((r) => r.data);
  },
  getDirectory: () =>
    api.get<ApiResponse<CompanyDirectory>>("/tenant/company/directory").then((r) => r.data),
  updateDirectory: (body: CompanyDirectory) =>
    api.put<ApiResponse<CompanyDirectory>>("/tenant/company/directory", body).then((r) => r.data),
  getMailSettings: () =>
    api.get<ApiResponse<CompanyEmailSetting>>("/tenant/company/mail-settings").then((r) => r.data),
  saveMailSettings: (body: SaveCompanyEmailSettingRequest) =>
    api.put<ApiResponse<CompanyEmailSetting>>("/tenant/company/mail-settings", body).then((r) => r.data),
  testMailConnection: (body: TestEmailConnectionRequest) =>
    api.post<ApiResponse<string>>("/tenant/company/mail-settings/test", body).then((r) => r.data),
  getSubscription: () =>
    api.get<ApiResponse<TenantSubscriptionQuota>>("/tenant/company/subscription").then((r) => r.data),
  previewSubscriptionChange: (targetPlanCode: string) =>
    api
      .get<ApiResponse<SubscriptionChangePreview>>(
        `/tenant/company/subscription/change-preview?targetPlanCode=${encodeURIComponent(targetPlanCode)}`
      )
      .then((r) => r.data),
  changeSubscriptionPlan: (targetPlanCode: string, notes?: string) =>
    api
      .post<ApiResponse<TenantSubscriptionQuota>>("/tenant/company/subscription/change-plan", {
        targetPlanCode,
        notes,
      })
      .then((r) => r.data),
  renewSubscription: (years: number = 1, notes?: string) =>
    api
      .post<ApiResponse<TenantSubscriptionQuota>>("/tenant/company/subscription/renew", {
        years,
        notes,
      })
      .then((r) => r.data),
  updateAutoRenew: (autoRenew: boolean) =>
    api
      .patch<ApiResponse<TenantSubscriptionQuota>>("/tenant/company/subscription/auto-renew", {
        autoRenew,
      })
      .then((r) => r.data),
  getSubscriptionInvoiceCheckout: (invoiceId: number) =>
    api
      .get<ApiResponse<CheckoutResponseData>>(`/tenant/company/subscription/invoices/${invoiceId}/checkout`)
      .then((r) => r.data),
  cancelPendingInvoice: (invoiceId: number) =>
    api
      .post<ApiResponse<TenantSubscriptionQuota>>(`/tenant/company/subscription/invoices/${invoiceId}/cancel`)
      .then((r) => r.data),
  cancelScheduledDowngrade: () =>
    api
      .delete<ApiResponse<TenantSubscriptionQuota>>("/tenant/company/subscription/scheduled-downgrade")
      .then((r) => r.data),
  getAiSettings: () =>
    api.get<ApiResponse<TenantAiSettings>>("/tenant/company/ai-settings").then((r) => r.data),
  updateAiSettings: (aiLanguage: AiLanguageCode) =>
    api.put<ApiResponse<TenantAiSettings>>("/tenant/company/ai-settings", { aiLanguage }).then((r) => r.data),
  getRecruitmentPolicy: () =>
    api.get<ApiResponse<TenantRecruitmentPolicy>>("/tenant/company/recruitment-policy").then((r) => r.data),
  updateRecruitmentPolicy: (body: TenantRecruitmentPolicy) =>
    api.put<ApiResponse<TenantRecruitmentPolicy>>("/tenant/company/recruitment-policy", body).then((r) => r.data),
};
