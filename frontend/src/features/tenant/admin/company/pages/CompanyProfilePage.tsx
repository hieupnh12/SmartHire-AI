import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Building2,
  Check,
  ExternalLink,
  Globe,
  ImageIcon,
  Loader2,
  MapPin,
  Pencil,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { companyApi } from "@/api/tenant/companyApi";
import { Button } from "@/components/ux/Button";
import { Card } from "@/components/ux/Card";
import { Skeleton } from "@/components/ux/Skeleton";
import { getApiErrorMessage } from "@/lib/axios";
import { toast } from "@/stores/toastStore";
import { useT, type TranslateFn } from "@/i18n";
import { CompanyDirectoryCard } from "../components/CompanyDirectoryCard";

const HTTP_URL = /^https?:\/\/\S+$/;

type CompanyProfileForm = {
  companyName: string;
  industry: string;
  companySize: string;
  website: string;
  logoUrl: string;
  address: string;
  description: string;
};

const EMPTY_FORM: CompanyProfileForm = {
  companyName: "",
  industry: "",
  companySize: "",
  website: "",
  logoUrl: "",
  address: "",
  description: "",
};

/* Comfortable, well-proportioned enterprise input classes */
const inputClass =
  "h-10 sm:h-11 w-full rounded-lg border border-[var(--color-border-default)] bg-surface-card px-3.5 text-sm text-[var(--color-text-primary)] outline-none transition-all duration-150 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15 placeholder:text-[var(--color-text-secondary)]/50";

const textareaClass =
  "w-full rounded-lg border border-[var(--color-border-default)] bg-surface-card px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] outline-none transition-all duration-150 focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/15 placeholder:text-[var(--color-text-secondary)]/50 resize-y";

/* ───────── Profile completeness calculator ────────── */
function computeCompleteness(values: CompanyProfileForm, t: TranslateFn): {
  pct: number;
  filled: number;
  total: number;
  missing: string[];
} {
  const fields: Array<{ key: keyof CompanyProfileForm; label: string }> = [
    { key: "companyName", label: t("tenantAdmin.companyProfile.completenessFields.companyName") },
    { key: "industry", label: t("tenantAdmin.companyProfile.completenessFields.industry") },
    { key: "companySize", label: t("tenantAdmin.companyProfile.completenessFields.companySize") },
    { key: "website", label: t("tenantAdmin.companyProfile.completenessFields.website") },
    { key: "logoUrl", label: t("tenantAdmin.companyProfile.completenessFields.logoUrl") },
    { key: "address", label: t("tenantAdmin.companyProfile.completenessFields.address") },
    { key: "description", label: t("tenantAdmin.companyProfile.completenessFields.description") },
  ];
  const missing: string[] = [];
  let filled = 0;
  for (const f of fields) {
    if (values[f.key]?.trim()) filled++;
    else missing.push(f.label);
  }
  return {
    pct: Math.round((filled / fields.length) * 100),
    filled,
    total: fields.length,
    missing,
  };
}

/* ───────── Field component ────────── */
function FieldItem({
  label,
  htmlFor,
  required,
  error,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label
        className="mb-1.5 flex items-center justify-between text-xs sm:text-sm font-medium text-[var(--color-text-primary)]"
        htmlFor={htmlFor}
      >
        <span>
          {label}
          {required && <span className="ml-1 text-red-500">*</span>}
        </span>
        {error && (
          <span className="flex items-center gap-0.5 text-xs font-normal text-status-danger" role="alert">
            <X className="size-3" />
            {error}
          </span>
        )}
      </label>
      {children}
    </div>
  );
}

/* ═══════════════════════════════════════════
   Main CompanyProfilePage
   ═══════════════════════════════════════════ */
export function CompanyProfilePage() {
  const t = useT();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const companyProfileSchema = useMemo(() => {
    const optionalUrl = (max: number, maxMessage: string) =>
      z
        .string()
        .trim()
        .max(max, maxMessage)
        .refine((value) => value === "" || HTTP_URL.test(value), t("companyProfile.urlInvalid"));

    return z.object({
      companyName: z.string().trim().min(1, t("companyProfile.nameRequired")).max(255, t("companyProfile.max255")),
      industry: z.string().trim().max(128, t("companyProfile.max128")),
      companySize: z.string().trim().max(64, t("companyProfile.max64")),
      website: optionalUrl(255, t("companyProfile.max255")),
      logoUrl: optionalUrl(512, t("companyProfile.max512")),
      address: z.string().trim().max(512, t("companyProfile.max512")),
      description: z.string().trim().max(5000, t("companyProfile.max5000")),
    });
  }, [t]);

  const profileQuery = useQuery({
    queryKey: ["tenant", "company", "profile"],
    queryFn: companyApi.getProfile,
  });
  const profile = profileQuery.data?.data;

  // Prefetch directory in parallel so CompanyDirectoryCard has no sequential waterfall
  useEffect(() => {
    void queryClient.prefetchQuery({
      queryKey: ["tenant", "company", "directory"],
      queryFn: companyApi.getDirectory,
    });
  }, [queryClient]);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isDirty },
  } = useForm<CompanyProfileForm>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: EMPTY_FORM,
  });

  useEffect(() => {
    if (!profile) return;
    reset({
      companyName: profile.companyName ?? "",
      industry: profile.industry ?? "",
      companySize: profile.companySize ?? "",
      website: profile.website ?? "",
      logoUrl: profile.logoUrl ?? "",
      address: profile.address ?? "",
      description: profile.description ?? "",
    });
  }, [profile, reset]);

  const mutation = useMutation({
    mutationFn: companyApi.updateProfile,
    onSuccess: (res) => {
      if (!res.success || !res.data) throw new Error(res.message || t("common.errorGeneric"));
      queryClient.setQueryData(["tenant", "company", "profile"], res);
      toast.success(t("companyProfile.updated"));
      setEditing(false);
    },
    onError: (err) => toast.danger(getApiErrorMessage(err, t("common.errorGeneric"))),
  });

  const watchAll = watch();
  const logoPreview = watchAll.logoUrl;
  const completeness = computeCompleteness(watchAll, t);

  const handleCancel = useCallback(() => {
    reset();
    setEditing(false);
  }, [reset]);

  const handleLogoFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.danger("Kích thước logo tối đa 5MB.");
      return;
    }
    setUploadingLogo(true);
    try {
      const res = await companyApi.uploadLogo(file);
      const url = res.data?.url;
      if (url) {
        setValue("logoUrl", url, { shouldDirty: true, shouldValidate: true });
        toast.success("Đã tải logo lên Cloudinary. Nhấn Lưu để áp dụng.");
      }
    } catch (error) {
      toast.danger(getApiErrorMessage(error, t("common.errorGeneric")));
    } finally {
      setUploadingLogo(false);
    }
  };

  if (profileQuery.isLoading) return <CompanyProfileSkeleton />;

  if (profileQuery.isError) {
    return (
      <section className="space-y-4">
        <h1 className="font-display text-2xl font-bold text-[var(--color-text-primary)]">{t("companyProfile.title")}</h1>
        <p className="text-sm text-status-danger" role="alert">
          {getApiErrorMessage(profileQuery.error, t("common.errorGeneric"))}
        </p>
        <Button variant="secondary" size="sm" onClick={() => profileQuery.refetch()}>
          {t("common.retry")}
        </Button>
      </section>
    );
  }

  return (
    <section className="space-y-3 w-full">
      {/* ──── Prominent, Balanced Header Bar ──── */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-[var(--color-border-default)] bg-surface-card p-4 sm:p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="grid size-12 sm:size-14 shrink-0 place-items-center rounded-xl border border-[var(--color-border-default)] bg-surface-muted overflow-hidden shadow-sm">
            {profile?.logoUrl && HTTP_URL.test(profile.logoUrl) ? (
              <img
                src={profile.logoUrl}
                alt={t("companyProfile.logoAlt")}
                className="size-full object-contain p-2"
              />
            ) : (
              <Building2 className="size-6 text-brand-primary" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="truncate font-display text-lg sm:text-xl font-bold text-[var(--color-text-primary)]">
                {profile?.companyName || t("companyProfile.title")}
              </h1>
            </div>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)] max-w-2xl leading-relaxed">
              {profile?.subdomain ? <span className="font-semibold text-[var(--color-text-primary)]">{profile.subdomain} · </span> : ""}
              {t("companyProfile.subtitle")}
            </p>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-2.5 self-end sm:self-center shrink-0">
          {!editing ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => setEditing(true)}
              className="gap-2 h-10 px-5 text-sm font-semibold shadow-sm"
            >
              <Pencil className="size-4" aria-hidden="true" />
              {t("common.edit")}
            </Button>
          ) : (
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={handleCancel}
                className="h-10 text-sm px-4"
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={mutation.isPending || !isDirty}
                onClick={() => reset()}
                className="h-10 text-sm gap-1.5 px-4"
              >
                <RotateCcw className="size-3.5" />
                {t("common.undo")}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={mutation.isPending || !isDirty}
                onClick={handleSubmit((values) => mutation.mutate(values))}
                className="h-10 text-sm font-semibold gap-2 px-5 shadow-sm"
              >
                <Save className="size-4" />
                {mutation.isPending ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* ──── Content Area ──── */}
      {!editing ? (
        /* ──── READ MODE ──── */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Main Info Column: Profile Info + Company Directory (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            <Card className="p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-primary">
                  <Building2 className="size-4" />
                  {t("companyProfile.companySection")}
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--color-text-secondary)]">
                  <span className="inline-block size-2.5 rounded-full bg-emerald-500" />
                  {t("tenantAdmin.companyProfile.completenessCount", {
                    filled: completeness.filled,
                    total: completeness.total,
                  })}
                </div>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                <ReadItem label={t("companyProfile.companyName")} value={profile?.companyName} />
                <ReadItem label={t("companyProfile.industry")} value={profile?.industry} />
                <ReadItem label={t("companyProfile.companySize")} value={profile?.companySize} icon={Users} />
                <ReadItem label={t("companyProfile.website")} value={profile?.website} isLink icon={Globe} />
                <ReadItem label={t("companyProfile.address")} value={profile?.address} className="sm:col-span-2" icon={MapPin} />
              </dl>

              <div className="border-t border-[var(--color-border-default)] pt-3">
                <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-secondary)]">
                  <Sparkles className="size-4 text-brand-primary" />
                  {t("companyProfile.description")}
                </dt>
                <dd className="mt-1.5 text-sm leading-relaxed text-[var(--color-text-primary)]">
                  {profile?.description?.trim() ? (
                    <p className="whitespace-pre-line">{profile.description}</p>
                  ) : (
                    <span className="italic text-[var(--color-text-secondary)]">
                      {t("tenantAdmin.companyProfile.noDescription")}
                    </span>
                  )}
                </dd>
              </div>
            </Card>

            <CompanyDirectoryCard />
          </div>

          {/* Side Column: Logo & System Info */}
          <div className="lg:col-span-5 space-y-3">
            {/* Logo Card */}
            <Card className="p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-primary">
                  <ImageIcon className="size-4" />
                  {t("companyProfile.logoSection")}
                </div>
              </div>
              <div className="grid place-items-center h-36 sm:h-40 rounded-xl border border-dashed border-[var(--color-border-default)] bg-surface-muted/50 p-3">
                {profile?.logoUrl && HTTP_URL.test(profile.logoUrl) ? (
                  <img
                    src={profile.logoUrl}
                    alt={t("companyProfile.logoAlt")}
                    className="max-h-36 sm:max-h-40 max-w-full object-contain drop-shadow-sm"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-[var(--color-text-secondary)]">
                    <ImageIcon className="size-8 opacity-30" />
                    <span className="text-xs">{t("companyProfile.noLogo")}</span>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-4 space-y-2.5 text-sm">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--color-text-primary)] border-b border-[var(--color-border-default)] pb-3">
                <ShieldCheck className="size-4 text-brand-primary" />
                {t("tenantAdmin.companyProfile.systemInfo")}
              </div>
              <div className="flex justify-between py-1.5 border-b border-[var(--color-border-default)]/60">
                <span className="text-[var(--color-text-secondary)]">{t("companyProfile.workspace")}</span>
                <span className="font-mono font-medium text-[var(--color-text-primary)]">{profile?.subdomain || "—"}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-[var(--color-text-secondary)]">{t("companyProfile.tenantCode")}</span>
                <span className="font-mono font-medium text-[var(--color-text-primary)]">{profile?.tenantId || "—"}</span>
              </div>
            </Card>
          </div>
        </div>
      ) : (
        /* ──── EDIT MODE ──── */
        <form
          onSubmit={handleSubmit((values) => mutation.mutate(values))}
          noValidate
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
        >
          {/* Main Column: Core Company Info + Directory (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <Card className="p-6 sm:p-7 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
                <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-brand-primary">
                  <Building2 className="size-4 sm:size-5" />
                  {t("companyProfile.companySection")}
                </div>
                <span className="text-xs text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.companyProfile.requiredFieldsHint")}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                <FieldItem
                  label={t("companyProfile.companyName")}
                  htmlFor="companyName"
                  required
                  error={errors.companyName?.message}
                  className="sm:col-span-2"
                >
                  <input
                    id="companyName"
                    aria-invalid={!!errors.companyName}
                    {...register("companyName")}
                    className={inputClass}
                    placeholder={t("tenantAdmin.companyProfile.companyNamePlaceholder")}
                  />
                </FieldItem>

                <FieldItem
                  label={t("companyProfile.industry")}
                  htmlFor="industry"
                  error={errors.industry?.message}
                >
                  <input
                    id="industry"
                    placeholder={t("companyProfile.industryPlaceholder")}
                    aria-invalid={!!errors.industry}
                    {...register("industry")}
                    className={inputClass}
                  />
                </FieldItem>

                <FieldItem
                  label={t("companyProfile.companySize")}
                  htmlFor="companySize"
                  error={errors.companySize?.message}
                >
                  <input
                    id="companySize"
                    placeholder={t("companyProfile.companySizePlaceholder")}
                    aria-invalid={!!errors.companySize}
                    {...register("companySize")}
                    className={inputClass}
                  />
                </FieldItem>

                <FieldItem
                  label={t("companyProfile.website")}
                  htmlFor="website"
                  error={errors.website?.message}
                >
                  <div className="relative">
                    <Globe className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                    <input
                      id="website"
                      placeholder={t("companyProfile.websitePlaceholder")}
                      aria-invalid={!!errors.website}
                      {...register("website")}
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                </FieldItem>

                <FieldItem
                  label={t("companyProfile.address")}
                  htmlFor="address"
                  error={errors.address?.message}
                >
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--color-text-secondary)]" />
                    <input
                      id="address"
                      placeholder={t("companyProfile.addressPlaceholder")}
                      aria-invalid={!!errors.address}
                      {...register("address")}
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                </FieldItem>

                <FieldItem
                  label={t("companyProfile.description")}
                  htmlFor="description"
                  error={errors.description?.message}
                  className="sm:col-span-2"
                >
                  <textarea
                    id="description"
                    rows={4}
                    placeholder={t("companyProfile.descriptionPlaceholder")}
                    aria-invalid={!!errors.description}
                    {...register("description")}
                    className={`${textareaClass} min-h-[105px] leading-relaxed`}
                  />
                </FieldItem>
              </div>
            </Card>

            <CompanyDirectoryCard />
          </div>

          {/* Right Column: Logo & Branding Preview (5 cols) */}
          <div className="lg:col-span-5 space-y-5">
            <Card className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
                <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-brand-primary">
                  <ImageIcon className="size-4 sm:size-5" />
                  {t("companyProfile.logoSection")}
                </div>
                <span className="text-xs text-[var(--color-text-secondary)]">{t("tenantAdmin.companyProfile.preview")}</span>
              </div>

              {/* Logo Preview box */}
              <div className="grid place-items-center h-40 rounded-xl border border-dashed border-[var(--color-border-default)] bg-surface-muted/50 p-3">
                {logoPreview && HTTP_URL.test(logoPreview) ? (
                  <img
                    src={logoPreview}
                    alt={t("companyProfile.logoAlt")}
                    className="max-h-32 max-w-full object-contain drop-shadow-sm"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <ImageIcon className="size-7 opacity-30" />
                    <span className="text-xs">{t("companyProfile.noLogo")}</span>
                  </div>
                )}
              </div>

              <FieldItem
                label="Tải lên logo công ty"
                htmlFor="logoFileUpload"
                error={errors.logoUrl?.message}
              >
                <input type="hidden" {...register("logoUrl")} />
                <input
                  ref={logoInputRef}
                  id="logoFileUpload"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  className="hidden"
                  onChange={handleLogoFileChange}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={uploadingLogo || mutation.isPending}
                    onClick={() => logoInputRef.current?.click()}
                    className="gap-2"
                  >
                    {uploadingLogo ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Upload className="size-4" />
                    )}
                    {uploadingLogo
                      ? "Đang tải lên..."
                      : logoPreview
                        ? "Đổi logo"
                        : "Tải logo lên"}
                  </Button>
                  {logoPreview && (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={uploadingLogo || mutation.isPending}
                      onClick={() => setValue("logoUrl", "", { shouldDirty: true, shouldValidate: true })}
                      className="gap-1.5 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    >
                      <Trash2 className="size-4" />
                      Xóa logo
                    </Button>
                  )}
                </div>
              </FieldItem>
              <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                Hỗ trợ PNG, JPG, WEBP, GIF, SVG tối đa 5MB. Ảnh được lưu trực tiếp lên Cloudinary.
              </p>
            </Card>

            {/* Quick Completion Helper */}
            <Card className="p-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--color-text-primary)]">
                  {t("tenantAdmin.companyProfile.completenessTitle")}
                </span>
                <span className="text-sm font-bold text-brand-primary">{completeness.pct}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted border border-[var(--color-border-default)]">
                <div
                  className="h-full bg-brand-primary transition-all duration-300"
                  style={{ width: `${completeness.pct}%` }}
                />
              </div>
              {completeness.missing.length > 0 ? (
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {t("tenantAdmin.companyProfile.missingLabel")}{" "}
                  <span className="text-amber-500 font-medium">{completeness.missing.join(", ")}</span>
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <Check className="size-4" /> {t("tenantAdmin.companyProfile.allCompleted")}
                </p>
              )}
            </Card>
          </div>
        </form>
      )}
    </section>
  );
}

/* ──── Layout-matched page skeleton ──── */
function CompanyProfileSkeleton() {
  return (
    <section className="w-full space-y-3" role="status" aria-busy="true">
      <div className="flex flex-col gap-3 rounded-xl border border-[var(--color-border-default)] bg-surface-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <Skeleton className="size-12 shrink-0 rounded-xl sm:size-14" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-5 w-48 max-w-full" />
            <Skeleton className="h-3.5 w-80 max-w-full" />
          </div>
        </div>
        <Skeleton className="h-10 w-28 shrink-0 rounded-lg self-end sm:self-center" />
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <Card className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between border-b border-[var(--color-border-default)] pb-3">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-40 max-w-full" />
                </div>
              ))}
              <div className="space-y-2 sm:col-span-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </div>
            <div className="space-y-2 border-t border-[var(--color-border-default)] pt-3">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-4/5" />
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <Skeleton className="size-9 shrink-0 rounded-lg" />
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-5 w-28 rounded-full" />
                </div>
              </div>
              <Skeleton className="h-9 w-28 shrink-0 rounded-lg" />
            </div>
          </Card>
        </div>

        <div className="space-y-3 lg:col-span-5">
          <Card className="space-y-3 p-4">
            <div className="border-b border-[var(--color-border-default)] pb-3">
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-36 w-full rounded-xl sm:h-40" />
          </Card>

          <Card className="space-y-3 p-4">
            <div className="border-b border-[var(--color-border-default)] pb-3">
              <Skeleton className="h-4 w-36" />
            </div>
            <div className="flex justify-between py-1">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3.5 w-20" />
            </div>
            <div className="flex justify-between py-1">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3.5 w-28" />
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}

/* ──── Read item component ──── */
function ReadItem({
  label,
  value,
  isLink,
  icon: Icon,
  className,
}: {
  label: string;
  value?: string | null;
  isLink?: boolean;
  icon?: typeof Building2;
  className?: string;
}) {
  const display = value?.trim() || "—";
  return (
    <div className={className}>
      <dt className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-[var(--color-text-secondary)]">
        {Icon && <Icon className="size-3.5 text-brand-primary/80" aria-hidden="true" />}
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-[var(--color-text-primary)] break-words">
        {isLink && value?.trim() ? (
          <a
            href={value}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-brand-primary hover:underline"
          >
            {display}
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        ) : (
          display
        )}
      </dd>
    </div>
  );
}
