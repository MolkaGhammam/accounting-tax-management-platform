import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpLeft,
  Banknote,
  CalendarRange,
  FileText,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { usePortal } from "@/components/company/portal-context";
import { api } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalSalary } from "@/lib/portal-format";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/portal/")({
  component: PortalOverviewPage,
});

type Metric = {
  key: string;
  label: string;
  display: ReactNode;
  hint?: string;
  icon: LucideIcon;
  to?: "/portal/employees" | "/portal/documents";
};

function MetricTile({ metric, fr }: { metric: Metric; fr: boolean }) {
  const Icon = metric.icon;
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-petrol/[0.08] text-petrol">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        {metric.to ? (
          <span className="grid h-7 w-7 place-items-center rounded-full text-slate-300 transition group-hover:bg-teal/10 group-hover:text-teal">
            <ArrowUpLeft className="h-3.5 w-3.5 rtl:-scale-x-100" aria-hidden />
          </span>
        ) : (
          <span className="h-7 w-7" aria-hidden />
        )}
      </div>
      <div className="mt-auto min-w-0 pt-4">
        <p className="text-[11px] font-semibold text-slate-500">{metric.label}</p>
        <p className="mt-1 truncate text-[1.35rem] font-extrabold leading-none tracking-tight text-ink sm:text-2xl">
          {metric.display}
        </p>
        <p className={cn("mt-1.5 text-[11px] font-medium", metric.hint ? "text-slate-400" : "invisible")}>
          {metric.hint || (fr ? "—" : "—")}
        </p>
      </div>
    </>
  );

  const className = cn(
    "group flex min-h-[8.5rem] flex-col rounded-[14px] border border-line bg-white p-3.5 shadow-[0_1px_2px_rgba(15,27,45,0.03)] transition sm:min-h-[9.25rem] sm:p-4",
    metric.to && "hover:border-teal/35 hover:shadow-[0_8px_24px_rgba(15,27,45,0.06)]",
  );

  if (metric.to) {
    return (
      <Link to={metric.to} className={className}>
        {inner}
      </Link>
    );
  }

  return <div className={className}>{inner}</div>;
}

function MetricsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <div
          key={i}
          className="min-h-[8.5rem] animate-pulse rounded-[14px] border border-line bg-white p-4 sm:min-h-[9.25rem]"
        >
          <div className="h-9 w-9 rounded-[10px] bg-slate-100" />
          <div className="mt-8 h-3 w-16 rounded bg-slate-100" />
          <div className="mt-2 h-6 w-24 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function PortalOverviewPage() {
  const { portal, token, locale } = usePortal();
  const fr = locale === "fr";

  const overview = useQuery({
    queryKey: ["portal-overview", token],
    queryFn: () => api.companyPortalOverview(token),
  });

  const modules = overview.data?.modules;
  const kpis = overview.data?.kpis;

  const labels = fr
    ? {
        greeting: "Bonjour",
        dashboard: "Vue d'ensemble",
        employees: "Effectif",
        salaryMonth: "Masse salariale / mois",
        salaryYear: "Masse salariale / an",
        documents: "Documents",
        activeHint: (n: number) => `${n} actifs`,
        noEmployeesPerm: "Permission « voir les employés » requise.",
        noDocsPerm: "Permission documents requise.",
        emptyEmployees: "Aucun employé pour le moment.",
        addEmployee: "Ajouter un employé",
        noData: "Aucune donnée",
      }
    : {
        greeting: "مرحبًا",
        dashboard: "نظرة عامة",
        employees: "عدد الموظفين",
        salaryMonth: "كتلة الأجور / شهر",
        salaryYear: "كتلة الأجور / سنة",
        documents: "المستندات",
        activeHint: (n: number) => `${n} نشط`,
        noEmployeesPerm: "صلاحية عرض الموظفين مطلوبة.",
        noDocsPerm: "صلاحية المستندات مطلوبة.",
        emptyEmployees: "لا يوجد موظفون بعد.",
        addEmployee: "إضافة موظف",
        noData: "لا توجد بيانات",
      };

  const metrics: Metric[] = [
    modules?.employees
      ? {
          key: "employees",
          label: labels.employees,
          display: String(kpis?.employeesTotal ?? 0),
          hint: labels.activeHint(kpis?.employeesActive ?? 0),
          icon: UsersRound,
          to: "/portal/employees",
        }
      : null,
    modules?.employees
      ? {
          key: "salaryMonth",
          label: labels.salaryMonth,
          display: <PortalLtrValue>{formatPortalSalary(kpis?.salaryMass, locale)}</PortalLtrValue>,
          icon: Banknote,
          to: "/portal/employees",
        }
      : null,
    modules?.employees
      ? {
          key: "salaryYear",
          label: labels.salaryYear,
          display: (
            <PortalLtrValue>
              {formatPortalSalary(
                kpis?.salaryMassAnnual ?? (kpis?.salaryMass != null ? kpis.salaryMass * 12 : null),
                locale,
              )}
            </PortalLtrValue>
          ),
          icon: CalendarRange,
          to: "/portal/employees",
        }
      : null,
    modules?.documents
      ? {
          key: "documents",
          label: labels.documents,
          display: String(kpis?.documentsTotal ?? 0),
          hint:
            kpis?.documentsPending != null && kpis.documentsPending > 0
              ? fr
                ? `${kpis.documentsPending} en attente`
                : `${kpis.documentsPending} قيد الانتظار`
              : undefined,
          icon: FileText,
          to: "/portal/documents",
        }
      : null,
  ].filter(Boolean) as Metric[];

  const hasAnyMetric = metrics.length > 0;
  const showEmptyEmployees =
    Boolean(modules?.employees) && (kpis?.employeesTotal ?? 0) === 0 && hasAnyMetric;

  return (
    <div className="space-y-5">
      <header className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-teal">
          {labels.dashboard}
        </p>
        <h1 className="mt-1 truncate font-display text-xl font-extrabold text-ink sm:text-2xl">
          {labels.greeting}
          <span className="text-slate-300"> · </span>
          {portal.company.name}
        </h1>
      </header>

      {overview.isLoading ? (
        <MetricsSkeleton />
      ) : overview.isError ? (
        <p className="rounded-[14px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {translatePortalApiError(overview.error, locale)}
        </p>
      ) : !hasAnyMetric ? (
        <section className="rounded-[14px] border border-dashed border-line bg-slate-50/80 px-4 py-10 text-center text-sm text-slate-500">
          {!modules?.employees && !modules?.documents
            ? `${labels.noEmployeesPerm} ${labels.noDocsPerm}`
            : labels.noData}
        </section>
      ) : (
        <>
          <div
            className={cn(
              "grid gap-2.5 sm:gap-3",
              metrics.length === 1 && "grid-cols-1",
              metrics.length === 2 && "grid-cols-1 sm:grid-cols-2",
              metrics.length === 3 && "grid-cols-1 sm:grid-cols-3",
              metrics.length >= 4 && "grid-cols-2 lg:grid-cols-4",
            )}
          >
            {metrics.map((metric) => (
              <MetricTile key={metric.key} metric={metric} fr={fr} />
            ))}
          </div>

          {showEmptyEmployees ? (
            <section className="rounded-[14px] border border-dashed border-line bg-slate-50/60 px-4 py-5 text-center text-sm text-slate-500">
              {labels.emptyEmployees}{" "}
              <Link to="/portal/employees" className="font-bold text-teal hover:underline">
                {labels.addEmployee}
              </Link>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
