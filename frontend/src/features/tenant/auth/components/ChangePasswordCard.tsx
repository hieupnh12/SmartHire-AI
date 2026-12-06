import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { authApi } from "@/api/tenant/authApi";
import { Button } from "@/components/ux/Button";
import { useT, type TranslateFn } from "@/i18n";
import { getApiErrorMessage } from "@/lib/axios";
import { cn } from "@/lib/utils";
import { toast } from "@/stores/toastStore";

function createChangePasswordSchema(t: TranslateFn) {
  return z
    .object({
      currentPassword: z.string().min(1, t("accountSecurity.currentRequired")),
      newPassword: z.string().min(6, t("accountSecurity.newMin6")),
      confirmPassword: z.string(),
    })
    .refine((value) => value.newPassword !== value.currentPassword, {
      path: ["newPassword"],
      message: t("accountSecurity.newSameAsCurrent"),
    })
    .refine((value) => value.newPassword === value.confirmPassword, {
      path: ["confirmPassword"],
      message: t("accountSecurity.confirmMismatch"),
    });
}

type ChangePasswordFormValues = z.infer<ReturnType<typeof createChangePasswordSchema>>;

type PasswordFieldProps = {
  label: string;
  placeholder: string;
  autoComplete: string;
  error?: string;
  showLabel: string;
  hideLabel: string;
  registration: ReturnType<ReturnType<typeof useForm<ChangePasswordFormValues>>["register"]>;
};

function PasswordField({
  label,
  placeholder,
  autoComplete,
  error,
  showLabel,
  hideLabel,
  registration,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <label className="block space-y-1.5 text-sm">
      <span className="font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      <div className="relative">
        <input
          {...registration}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          className={cn(
            "h-10 w-full rounded-xl border bg-white pl-3.5 pr-10 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/15 dark:bg-slate-900 dark:text-white",
            error ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15" : "border-slate-300 dark:border-slate-700",
          )}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? hideLabel : showLabel}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          {visible ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
        </button>
      </div>
      {error && (
        <span role="alert" className="block text-xs font-medium text-rose-600 dark:text-rose-400">
          {error}
        </span>
      )}
    </label>
  );
}

export function ChangePasswordCard({ className }: { className?: string }) {
  const t = useT();
  const schema = useMemo(() => createChangePasswordSchema(t), [t]);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const mutation = useMutation({
    mutationFn: (values: { currentPassword: string; newPassword: string }) => authApi.changePassword(values),
    onSuccess: () => {
      reset();
      toast.success(t("accountSecurity.successTitle"), t("accountSecurity.successDesc"));
    },
    onError: (err) => {
      toast.error(t("accountSecurity.errorTitle"), getApiErrorMessage(err));
    },
  });

  return (
    <section
      aria-labelledby="change-password-heading"
      className={cn(
        "rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900",
        className,
      )}
    >
      <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
          <KeyRound className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="change-password-heading" className="text-base font-bold text-slate-900 dark:text-white">
            {t("accountSecurity.passwordTitle")}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t("accountSecurity.passwordSubtitle")}
          </p>
        </div>
      </div>

      <form
        noValidate
        onSubmit={handleSubmit((values) =>
          mutation.mutate({
            currentPassword: values.currentPassword,
            newPassword: values.newPassword,
          }),
        )}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <PasswordField
            label={t("accountSecurity.currentPasswordLabel")}
            placeholder={t("accountSecurity.currentPasswordPlaceholder")}
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            showLabel={t("accountSecurity.showPasswordAria")}
            hideLabel={t("accountSecurity.hidePasswordAria")}
            registration={register("currentPassword")}
          />
          <PasswordField
            label={t("accountSecurity.newPasswordLabel")}
            placeholder={t("accountSecurity.newPasswordPlaceholder")}
            autoComplete="new-password"
            error={errors.newPassword?.message}
            showLabel={t("accountSecurity.showPasswordAria")}
            hideLabel={t("accountSecurity.hidePasswordAria")}
            registration={register("newPassword")}
          />
          <PasswordField
            label={t("accountSecurity.confirmPasswordLabel")}
            placeholder={t("accountSecurity.confirmPasswordPlaceholder")}
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            showLabel={t("accountSecurity.showPasswordAria")}
            hideLabel={t("accountSecurity.hidePasswordAria")}
            registration={register("confirmPassword")}
          />
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-800/40">
          <p className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>{t("accountSecurity.tipsBody")}</span>
          </p>
          <Button type="submit" variant="primary" size="sm" disabled={mutation.isPending} className="shrink-0">
            {mutation.isPending ? t("accountSecurity.submittingBtn") : t("accountSecurity.submitBtn")}
          </Button>
        </div>
      </form>
    </section>
  );
}
