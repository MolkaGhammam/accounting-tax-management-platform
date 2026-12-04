import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  AlertTriangle,
  Building2,
  ChevronDown,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { DashboardMetrics, AttentionItem } from "@/lib/dashboard-metrics";
import type { WorkspaceLocale } from "@/lib/workspace-config";
import { cn } from "@/lib/utils";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

export type DashboardKpiFilter = "all" | "company" | "incomplete" | "individual" | "case";

type OverviewCopy = {
  kpis: {
    companies: string;
    employees: string;
    incomplete: string;
    individuals: string;
  };
  attention: string;
  attentionEmpty: string;
  attentionCount: (n: number) => string;
  completion: (n: number) => string;
  loading: string;
  columns: {
    company: string;
    matricule: string;
    legalForm: string;
    fiscalStatus: string;
    completion: string;
    missing: string;
  };
  fiscalStatuses: {
    draft: string;
    active: string;
    unknown: string;
  };
  fieldLabels: Record<string, string>;
};

const overviewCopy: Record<WorkspaceLocale, OverviewCopy> = {
  ar: {
    kpis: {
      companies: "شركات",
      employees: "موظفون",
      incomplete: "ناقصة",
      individuals: "أفراد",
    },
    attention: "يحتاج إلى إكمال",
    attentionEmpty: "لا توجد ملفات ناقصة.",
    attentionCount: (n) => `${n} ملف`,
    completion: (n) => `${n}%`,
    loading: "جاري التحميل...",
    columns: {
      company: "الشركة",
      matricule: "المعرّف الجبائي",
      legalForm: "الشكل القانوني",
      fiscalStatus: "الوضع الجبائي",
      completion: "الاكتمال",
      missing: "الحقول الناقصة",
    },
    fiscalStatuses: {
      draft: "مسودة",
      active: "مفعّل",
      unknown: "—",
    },
    fieldLabels: {
      name: "الاسم",
      legal_form: "الشكل القانوني",
      matricule_fiscal: "المعرّف الجبائي",
      vat_code: "رمز أ.ق.م",
      category_code: "رمز الصنف",
      fiscal_regime: "النظام",
      fiscal_status: "الوضع الجبائي",
      vat_status: "وضعية أ.ق.م",
      cnss_employer_number: "ضمان اجتماعي",
      legal_representative_name: "الممثل القانوني",
      accounting: "المحاسبة",
      employee_count: "عدد الموظفين",
      sector: "النشاط",
      location: "المقر",
    },
  },
  fr: {
    kpis: {
      companies: "Sociétés",
      employees: "Employés",
      incomplete: "Incomplets",
      individuals: "Individus",
    },
    attention: "À compléter",
    attentionEmpty: "Aucun dossier incomplet.",
    attentionCount: (n) => `${n} dossier${n > 1 ? "s" : ""}`,
    completion: (n) => `${n}%`,
    loading: "Chargement...",
    columns: {
      company: "Société",
      matricule: "Matricule fiscal",
      legalForm: "Forme juridique",
      fiscalStatus: "Statut fiscal",
      completion: "Complétion",
      missing: "Champs manquants",
    },
    fiscalStatuses: {
      draft: "Brouillon",
      active: "Actif",
      unknown: "—",
    },
    fieldLabels: {
      name: "Nom",
      legal_form: "Forme juridique",
      matricule_fiscal: "Matricule fiscal",
      vat_code: "Code TVA",
      category_code: "Code catégorie",
      fiscal_regime: "Régime",
      fiscal_status: "Statut fiscal",
      vat_status: "Statut TVA",
      cnss_employer_number: "CNSS",
      legal_representative_name: "Représentant légal",
      accounting: "Comptabilité",
      employee_count: "Effectif",
      sector: "Activité",
      location: "Siège",
    },
  },
};

type MetricTile = {
  key: string;
  filter: DashboardKpiFilter;
  label: string;
  value: number;
  icon: LucideIcon;
  warn?: boolean;
};

type Props = {
  locale: WorkspaceLocale;
  metrics: DashboardMetrics;
  attention: AttentionItem[];
  activeFilter: DashboardKpiFilter;
  loading?: boolean;
  onFilterChange: (filter: DashboardKpiFilter) => void;
};

function fiscalStatusLabel(
  status: AttentionItem["workspace"]["fiscal_status"],
  c: OverviewCopy,
) {
  if (status === "active") return c.fiscalStatuses.active;
  if (status === "draft") return c.fiscalStatuses.draft;
  return c.fiscalStatuses.unknown;
}

function formatMissing(reasons: string[], c: OverviewCopy) {
  if (!reasons.length) return "—";
  return reasons
    .slice(0, 4)
    .map((key) => c.fieldLabels[key] || key)
    .join(", ");
}

export function AccountantDashboardOverview({
  locale,
  metrics,
  attention,
  activeFilter,
  loading,
  onFilterChange,
}: Props) {
  const c = overviewCopy[locale];
  const navigate = useNavigate();
  const [open, setOpen] = useState(true);
  const tiles: MetricTile[] = [
    {
      key: "companies",
      filter: "company",
      label: c.kpis.companies,
      value: metrics.activeCompanies,
      icon: Building2,
    },
    {
      key: "employees",
      filter: "company",
      label: c.kpis.employees,
      value: metrics.totalEmployees,
      icon: UsersRound,
    },
    {
      key: "incomplete",
      filter: "incomplete",
      label: c.kpis.incomplete,
      value: metrics.incompleteCompanies,
      icon: AlertTriangle,
      warn: true,
    },
    {
      key: "individuals",
      filter: "individual",
      label: c.kpis.individuals,
      value: metrics.individuals,
      icon: UsersRound,
    },
  ];

  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[4.5rem] animate-pulse rounded-xl border border-line bg-white" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          const isActive = activeFilter === tile.filter;
          return (
            <button
              key={tile.key}
              type="button"
              onClick={() => onFilterChange(activeFilter === tile.filter ? "all" : tile.filter)}
              className={cn(
                "flex items-center gap-3 rounded-xl border bg-white px-3.5 py-3 text-start transition",
                isActive
                  ? "border-petrol bg-petrol text-white"
                  : "border-line hover:border-teal/40",
              )}
            >
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-lg",
                  isActive
                    ? "bg-white/15 text-white"
                    : tile.warn
                      ? "bg-amber-50 text-amber-700"
                      : "bg-petrol/10 text-petrol",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span
                  className={cn(
                    "block text-xs font-medium",
                    isActive ? "text-white/75" : "text-ink-soft",
                  )}
                >
                  {tile.label}
                </span>
                <span className="mt-0.5 block text-xl font-extrabold leading-none tracking-tight">
                  {tile.value}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {attention.length > 0 ? (
        <Collapsible open={open} onOpenChange={setOpen}>
          <section className="overflow-hidden rounded-xl border border-amber-200/80 bg-white">
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition hover:bg-amber-50/60"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-ink">{c.attention}</h2>
                    <p className="text-xs text-ink-soft">{c.attentionCount(attention.length)}</p>
                  </div>
                </div>
                <ChevronDown
                  className={cn(
                    "h-4 w-4 shrink-0 text-ink-soft transition-transform",
                    open ? "rotate-180" : "rotate-0",
                  )}
                  aria-hidden
                />
              </button>
            </CollapsibleTrigger>

            <CollapsibleContent>
              <div className="overflow-x-auto border-t border-line">
                <table className="w-full min-w-[720px] border-collapse text-sm">
                  <thead>
                    <tr className="bg-surface-2/70 text-start text-xs font-bold uppercase tracking-wide text-ink-soft">
                      <th className="px-4 py-2.5 font-bold">{c.columns.company}</th>
                      <th className="px-3 py-2.5 font-bold">{c.columns.matricule}</th>
                      <th className="px-3 py-2.5 font-bold">{c.columns.legalForm}</th>
                      <th className="px-3 py-2.5 font-bold">{c.columns.fiscalStatus}</th>
                      <th className="px-3 py-2.5 font-bold">{c.columns.completion}</th>
                      <th className="px-4 py-2.5 font-bold">{c.columns.missing}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {attention.map((item) => {
                      const w = item.workspace;
                      const missingLabel = formatMissing(item.reasons, c);
                      return (
                        <tr
                          key={w.id}
                          role="link"
                          tabIndex={0}
                          className="cursor-pointer transition hover:bg-teal/5 focus-visible:bg-teal/5 focus-visible:outline-none"
                          onClick={() =>
                            navigate({
                              to: "/workspaces/$workspaceId",
                              params: { workspaceId: w.id },
                              search: { tab: "info" },
                            })
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              navigate({
                                to: "/workspaces/$workspaceId",
                                params: { workspaceId: w.id },
                                search: { tab: "info" },
                              });
                            }
                          }}
                        >
                          <td className="px-4 py-3 font-semibold text-ink">{w.name}</td>
                          <td className="px-3 py-3 font-mono text-xs text-ink-soft" dir="ltr">
                            {w.matricule_fiscal || "—"}
                          </td>
                          <td className="px-3 py-3 text-ink-soft">{w.legal_form || "—"}</td>
                          <td className="px-3 py-3">
                            <span
                              className={cn(
                                "inline-flex rounded-md px-2 py-0.5 text-xs font-semibold",
                                w.fiscal_status === "active"
                                  ? "bg-teal/10 text-teal"
                                  : "bg-amber-50 text-amber-800",
                              )}
                            >
                              {fiscalStatusLabel(w.fiscal_status, c)}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2">
                                <span
                                  className={cn(
                                    "block h-full rounded-full",
                                    item.completion < 50 ? "bg-amber-500" : "bg-teal",
                                  )}
                                  style={{ width: `${Math.max(8, item.completion)}%` }}
                                />
                              </span>
                              <span className="text-xs font-semibold text-ink-soft">
                                {c.completion(item.completion)}
                              </span>
                            </div>
                          </td>
                          <td
                            className="max-w-[280px] px-4 py-3"
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                          >
                            <div className="flex flex-wrap gap-1.5">
                              {(item.missing?.length
                                ? item.missing
                                : item.reasons.map((key) => ({
                                    key,
                                    step: 2 as const,
                                    focus: key,
                                    critical: false,
                                  }))
                              )
                                .slice(0, 4)
                                .map((field) => (
                                  <button
                                    key={field.key}
                                    type="button"
                                    className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 transition hover:border-teal hover:bg-teal/10 hover:text-teal"
                                    onClick={() =>
                                      navigate({
                                        to: "/workspaces/$workspaceId",
                                        params: { workspaceId: w.id },
                                        search: {
                                          tab: "info",
                                          edit: "1",
                                          step: field.step,
                                          focus: field.focus,
                                        },
                                      })
                                    }
                                  >
                                    {c.fieldLabels[field.key] || field.key}
                                  </button>
                                ))}
                              {item.missingCount > 4 ? (
                                <button
                                  type="button"
                                  className="rounded-md border border-line px-2 py-0.5 text-[11px] font-semibold text-ink-soft hover:border-teal hover:text-teal"
                                  onClick={() =>
                                    navigate({
                                      to: "/workspaces/$workspaceId",
                                      params: { workspaceId: w.id },
                                      search: { tab: "info", edit: "1" },
                                    })
                                  }
                                >
                                  +{item.missingCount - 4}
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CollapsibleContent>
          </section>
        </Collapsible>
      ) : null}
    </div>
  );
}
