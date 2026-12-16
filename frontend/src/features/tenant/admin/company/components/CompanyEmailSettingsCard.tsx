import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Mail,
  Send,
  ShieldCheck,
} from "lucide-react";
import { companyApi } from "@/api/tenant/companyApi";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { SkeletonCard } from "@/components/ux/Skeleton";
import { useT, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import { useAuthStore } from "@/features/tenant/auth/stores/authStore";

function createEmailSettingSchema(t: TranslateFn) {
  return z.object({
    mailUsername: z.string().trim().email(t("tenantAdmin.companyEmail.validation.invalidGmail")),
    mailPassword: z.string().trim().optional(),
    fromName: z.string().trim().max(128, t("tenantAdmin.companyEmail.validation.fromNameMax")).optional(),
  });
}

type EmailSettingFormData = z.infer<ReturnType<typeof createEmailSettingSchema>>;

const inputClass =
  "h-10 w-full !rounded-[8px] border border-[var(--color-border-default)] bg-surface-card px-3.5 text-sm text-[var(--color-text-primary)] outline-none transition-colors duration-150 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15 placeholder:text-[var(--color-text-secondary)]/50";

export function CompanyEmailSettingsCard() {
  const t = useT();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const [showPassword, setShowPassword] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [testRecipient, setTestRecipient] = useState(currentUser?.email || "");

  const emailSettingSchema = useMemo(() => createEmailSettingSchema(t), [t]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["tenant", "company", "mail-settings"],
    queryFn: companyApi.getMailSettings,
  });

  const mailSetting = data?.data;

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<EmailSettingFormData>({
    resolver: zodResolver(emailSettingSchema),
    defaultValues: {
      mailUsername: "",
      mailPassword: "",
      fromName: "",
    },
  });

  useEffect(() => {
    if (mailSetting) {
      reset({
        mailUsername: mailSetting.mailUsername || "",
        mailPassword: "",
        fromName: mailSetting.fromName || "",
      });
    }
  }, [mailSetting, reset]);

  const saveMutation = useMutation({
    mutationFn: companyApi.saveMailSettings,
    onSuccess: (res) => {
      queryClient.setQueryData(["tenant", "company", "mail-settings"], res);
      toast.success(t("tenantAdmin.companyEmail.toasts.saveSuccess"));
    },
    onError: (err) => {
      toast.danger(getApiErrorMessage(err, t("tenantAdmin.companyEmail.toasts.saveError")));
    },
  });

  const testMutation = useMutation({
    mutationFn: companyApi.testMailConnection,
    onSuccess: () => {
      toast.success(t("tenantAdmin.companyEmail.toasts.testSuccess", { recipient: testRecipient }));
    },
    onError: (err) => {
      toast.danger(getApiErrorMessage(err, t("tenantAdmin.companyEmail.toasts.testError")));
    },
  });

  const onSubmit = (formData: EmailSettingFormData) => {
    if (!mailSetting?.configured && !formData.mailPassword) {
      toast.danger(t("tenantAdmin.companyEmail.toasts.passwordRequiredFirstTime"));
      return;
    }
    saveMutation.mutate({
      mailUsername: formData.mailUsername,
      mailPassword: formData.mailPassword || undefined,
      fromName: formData.fromName || undefined,
      isActive: true,
    });
  };

  const handleTestConnection = () => {
    const values = watch();
    if (!values.mailUsername) {
      toast.danger(t("tenantAdmin.companyEmail.toasts.usernameRequiredForTest"));
      return;
    }
    if (!mailSetting?.configured && !values.mailPassword) {
      toast.danger(t("tenantAdmin.companyEmail.toasts.passwordRequiredForTest"));
      return;
    }
    if (!testRecipient || !testRecipient.includes("@")) {
      toast.danger(t("tenantAdmin.companyEmail.toasts.recipientInvalid"));
      return;
    }

    testMutation.mutate({
      mailUsername: values.mailUsername,
      mailPassword: values.mailPassword || undefined,
      fromName: values.fromName || undefined,
      testRecipientEmail: testRecipient,
    });
  };

  if (isLoading) {
    return <SkeletonCard className="min-h-72" />;
  }

  if (isError) {
    return (
      <Card className="p-6 space-y-3">
        <div className="flex items-center gap-2 text-status-danger text-sm">
          <AlertCircle className="size-5" />
          <span>{getApiErrorMessage(error, t("tenantAdmin.companyEmail.loadError"))}</span>
        </div>
      </Card>
    );
  }

  const isConfigured = Boolean(mailSetting?.configured);

  return (
    <Card id="email-settings" className="space-y-4 p-5">
      {/* ──── Header & Status ──── */}
      <div className="flex flex-col gap-3 border-b border-[var(--color-border-default)] pb-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)] text-brand-primary">
            <Mail className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              {t("tenantAdmin.companyEmail.title")}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-secondary)]">
              {t("tenantAdmin.companyEmail.subtitle")}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          {isConfigured ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="size-3.5" aria-hidden="true" />
              {t("tenantAdmin.companyEmail.statusConnected", { email: mailSetting?.mailUsername ?? "" })}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              <AlertCircle className="size-3.5" aria-hidden="true" />
              {t("tenantAdmin.companyEmail.statusNotConfigured")}
            </span>
          )}
        </div>
      </div>

      {/* ──── Warning Banner if not configured ──── */}
      {!isConfigured && (
        <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden="true" />
          <div className="space-y-0.5 leading-relaxed">
            <p className="font-semibold">{t("tenantAdmin.companyEmail.warningTitle")}</p>
            <p>
              {t("tenantAdmin.companyEmail.warningBodyPrefix")}
              <strong>{t("tenantAdmin.companyEmail.warningBodyAction")}</strong>
              {t("tenantAdmin.companyEmail.warningBodySuffix")}
            </p>
          </div>
        </div>
      )}

      {/* ──── Form Fields ──── */}
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Gmail Username */}
          <div className="space-y-1.5">
            <label htmlFor="mailUsername" className="text-xs sm:text-sm font-medium text-[var(--color-text-primary)]">
              {t("tenantAdmin.companyEmail.mailUsernameLabel")} <span className="text-red-500">*</span>
            </label>
            <input
              id="mailUsername"
              type="email"
              placeholder={t("tenantAdmin.companyEmail.mailUsernamePlaceholder")}
              aria-invalid={!!errors.mailUsername}
              {...register("mailUsername")}
              className={inputClass}
            />
            {errors.mailUsername && (
              <p className="text-xs text-status-danger">{errors.mailUsername.message}</p>
            )}
          </div>

          {/* From Name */}
          <div className="space-y-1.5">
            <label htmlFor="fromName" className="text-xs sm:text-sm font-medium text-[var(--color-text-primary)]">
              {t("tenantAdmin.companyEmail.fromNameLabel")}
            </label>
            <input
              id="fromName"
              type="text"
              placeholder={t("tenantAdmin.companyEmail.fromNamePlaceholder")}
              aria-invalid={!!errors.fromName}
              {...register("fromName")}
              className={inputClass}
            />
            {errors.fromName && (
              <p className="text-xs text-status-danger">{errors.fromName.message}</p>
            )}
          </div>
        </div>

        {/* Gmail App Password */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="mailPassword" className="text-xs sm:text-sm font-medium text-[var(--color-text-primary)]">
              {t("tenantAdmin.companyEmail.appPasswordLabel")}{" "}
              {!isConfigured && <span className="text-red-500">*</span>}
            </label>
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline"
            >
              <HelpCircle className="size-3.5" />
              {t("tenantAdmin.companyEmail.guideToggle")}
            </button>
          </div>

          <div className="relative">
            <input
              id="mailPassword"
              type={showPassword ? "text" : "password"}
              placeholder={
                isConfigured
                  ? t("tenantAdmin.companyEmail.passwordConfiguredPlaceholder")
                  : t("tenantAdmin.companyEmail.passwordPlaceholder")
              }
              {...register("mailPassword")}
              className={`${inputClass} pr-10 font-mono`}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              aria-label={showPassword ? t("tenantAdmin.companyEmail.hidePasswordAria") : t("tenantAdmin.companyEmail.showPasswordAria")}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            {t("tenantAdmin.companyEmail.passwordHintPrefix")}
            <strong>{t("tenantAdmin.companyEmail.passwordHintStrong")}</strong>
            {t("tenantAdmin.companyEmail.passwordHintSuffix")}
          </p>
        </div>

        {/* ──── Help Guide Accordion ──── */}
        {showGuide && (
          <div className="rounded-lg border border-[var(--color-border-default)] bg-surface-muted p-4 space-y-2 text-xs sm:text-sm text-[var(--color-text-secondary)]">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--color-text-primary)]">
              <ShieldCheck className="size-4 text-brand-primary" />
              <span>{t("tenantAdmin.companyEmail.guideTitle")}</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 pl-1 leading-relaxed">
              <li>
                {t("tenantAdmin.companyEmail.guideStep1Prefix")}
                <strong>{t("tenantAdmin.companyEmail.guideStep1Strong")}</strong>
                {t("tenantAdmin.companyEmail.guideStep1Suffix")}
              </li>
              <li>
                {t("tenantAdmin.companyEmail.guideStep2Prefix")}
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-brand-primary hover:underline inline-flex items-center gap-0.5"
                >
                  myaccount.google.com/apppasswords
                  <ExternalLink className="size-3" />
                </a>
              </li>
              <li>
                {t("tenantAdmin.companyEmail.guideStep3Part1")}
                <code>{t("tenantAdmin.companyEmail.guideStep3AppName")}</code>
                {t("tenantAdmin.companyEmail.guideStep3Part2")}
                <strong>{t("tenantAdmin.companyEmail.guideStep3Create")}</strong>
                {t("tenantAdmin.companyEmail.guideStep3Part3")}
                <code>{t("tenantAdmin.companyEmail.guideStep3Pattern")}</code>
                {t("tenantAdmin.companyEmail.guideStep3Part4")}
              </li>
            </ol>
          </div>
        )}

        {/* ──── Test Connection Section ──── */}
        <div className="rounded-xl border border-[var(--color-border-default)] bg-[var(--color-surface-container-low)]/50 p-3.5 space-y-2.5">
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-[var(--color-text-primary)]">
              {t("tenantAdmin.companyEmail.testTitle")}
            </span>
            <p className="text-[11px] text-[var(--color-text-secondary)]">
              {t("tenantAdmin.companyEmail.testDesc")}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder={t("tenantAdmin.companyEmail.testRecipientPlaceholder")}
              className={`${inputClass} flex-1`}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={handleTestConnection}
              disabled={testMutation.isPending || saveMutation.isPending}
              className="gap-2 shrink-0 whitespace-nowrap !rounded-[8px]"
            >
              {testMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  {t("tenantAdmin.companyEmail.testing")}
                </>
              ) : (
                <>
                  <Send className="size-4" />
                  {t("tenantAdmin.companyEmail.testButton")}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* ──── Submit Action ──── */}
        <div className="flex justify-end border-t border-[var(--color-border-default)] pt-3.5">
          <Button
            type="submit"
            disabled={saveMutation.isPending || testMutation.isPending}
            className="min-w-[140px] gap-2 !rounded-[8px]"
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                {t("tenantAdmin.companyEmail.saving")}
              </>
            ) : (
              t("tenantAdmin.companyEmail.saveButton")
            )}
          </Button>
        </div>
      </form>
    </Card>
  );
}
