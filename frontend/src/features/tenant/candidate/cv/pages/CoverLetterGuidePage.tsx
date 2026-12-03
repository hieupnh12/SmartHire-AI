import { Link } from "react-router-dom";
import {
  BookOpenCheck,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  LayoutTemplate,
  ListChecks,
  X,
} from "lucide-react";
import { Breadcrumb } from "@/components/ux/Breadcrumb";
import { useLocale } from "@/i18n";
import { toast } from "@/stores/toastStore";
import { getCoverLetterGuideCopy } from "../constants/coverLetterGuide";

const tint = (percent: number) => `color-mix(in srgb, var(--color-primary) ${percent}%, white)`;

export function CoverLetterGuidePage() {
  const locale = useLocale();
  const copy = getCoverLetterGuideCopy(locale);

  const handleCopyTemplate = async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success(copy.copiedToast);
    } catch {
      toast.error(copy.copiedToast);
    }
  };

  return (
    <div className="space-y-8">
      <section
        className="overflow-hidden rounded-3xl border border-slate-200 px-6 py-8 sm:px-10 sm:py-10"
        style={{ background: `linear-gradient(135deg, ${tint(10)} 0%, #ffffff 70%)` }}
      >
        <Breadcrumb
          size="md"
          items={[{ label: copy.breadcrumbHome, to: "/" }, { label: copy.breadcrumbCurrent }]}
        />
        <div className="mt-4 max-w-3xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[var(--color-primary)] shadow-sm">
            <BookOpenCheck className="size-4" aria-hidden="true" />
            {copy.badge}
          </span>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            {copy.title}
          </h1>
          <p className="mt-3 text-base leading-7 text-slate-600">{copy.subtitle}</p>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="#templates"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--color-primary)] px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[var(--color-primary-hover)]"
          >
            <LayoutTemplate className="size-4" aria-hidden="true" />
            {copy.viewTemplatesBtn}
          </a>
          <Link
            to="/cv"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
          >
            <FileText className="size-4" aria-hidden="true" />
            {copy.manageCvBtn}
          </Link>
        </div>

        <dl className="mt-8 grid gap-3 sm:grid-cols-3">
          {copy.stats.map((stat) => (
            <div key={stat.value} className="rounded-2xl border border-slate-200/80 bg-white/90 p-4">
              <dt className="text-lg font-bold text-[var(--color-primary)]">{stat.value}</dt>
              <dd className="mt-1 text-xs leading-5 text-slate-600">{stat.label}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <nav
            aria-label={copy.tocAria}
            className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-4"
          >
            <p className="px-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {copy.tocTitle}
            </p>
            <ol className="mt-2 space-y-0.5">
              {copy.sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm text-slate-600 transition-colors hover:bg-[var(--color-primary-subtle)] hover:text-[var(--color-primary)]"
                  >
                    <span className="w-5 text-xs font-semibold text-slate-400">{index + 1}</span>
                    {section.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <div className="space-y-8">
          <section id="structure" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">{copy.structureHeading}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{copy.structureIntro}</p>
            <div className="mt-6 space-y-4">
              {copy.parts.map((part) => (
                <article
                  key={part.step}
                  className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary-subtle)] font-mono text-xs font-bold text-[var(--color-primary)]">
                      {part.step}
                    </span>
                    <h3 className="text-base font-semibold text-slate-900">{part.title}</h3>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{part.summary}</p>
                  <p className="mt-2 text-xs leading-5 text-slate-500">
                    <strong className="text-slate-700">{copy.tipLabel}:</strong> {part.tip}
                  </p>
                  <blockquote className="mt-3 rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-6 text-slate-700">
                    <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-[var(--color-primary)]">
                      {copy.exampleLabel}
                    </span>
                    {part.example}
                  </blockquote>
                </article>
              ))}
            </div>
          </section>

          <section id="templates" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">{copy.templatesHeading}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">{copy.templatesIntro}</p>
            <div className="mt-6 space-y-5">
              {copy.templates.map((tpl) => (
                <article
                  key={tpl.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="inline-block rounded-full bg-[var(--color-primary-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--color-primary)]">
                        {tpl.badge}
                      </span>
                      <h3 className="mt-2 text-base font-semibold text-slate-900">{tpl.title}</h3>
                      <p className="mt-1 text-xs text-slate-500">{tpl.bestFor}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyTemplate(tpl.content)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] cursor-pointer"
                    >
                      <Copy className="size-3.5" aria-hidden="true" />
                      {copy.copyBtn}
                    </button>
                  </div>
                  <pre className="mt-4 whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-4 font-sans text-xs leading-6 text-slate-700">
                    {tpl.content}
                  </pre>
                </article>
              ))}
            </div>
          </section>

          <section id="principles" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">{copy.dosDontsHeading}</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                  <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                  {copy.dosHeading}
                </h3>
                <ul className="mt-3 space-y-2.5 text-sm text-emerald-950">
                  {copy.dos.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
                <h3 className="flex items-center gap-2 text-sm font-bold text-rose-900">
                  <X className="size-4 text-rose-600" aria-hidden="true" />
                  {copy.dontsHeading}
                </h3>
                <ul className="mt-3 space-y-2.5 text-sm text-rose-950">
                  {copy.donts.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <X className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section id="formatting" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">{copy.formattingHeading}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {copy.formattingRules.map((rule) => (
                <div key={rule.label} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-sm font-semibold text-slate-900">{rule.label}</p>
                  <p className="mt-1 text-xs leading-5 text-slate-600">{rule.detail}</p>
                </div>
              ))}
            </div>
          </section>

          <section id="checklist" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
              <ListChecks className="size-5 text-[var(--color-primary)]" aria-hidden="true" />
              {copy.checklistHeading}
            </h2>
            <ul className="mt-4 space-y-2.5">
              {copy.checklist.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/50 px-4 py-3 text-sm text-slate-700"
                >
                  <Check className="mt-0.5 size-4 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="sources" className="scroll-mt-24 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-900">{copy.sourcesHeading}</h2>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-600">
              {copy.sources.map((src) => (
                <li key={src.id} className="flex items-start gap-2">
                  <ExternalLink className="mt-0.5 size-3.5 shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
                  <span>
                    <strong className="text-slate-800">{src.name}:</strong> {src.note}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}

