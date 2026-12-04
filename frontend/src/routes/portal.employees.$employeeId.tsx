import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  Building2,
  CalendarDays,
  CalendarX2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Gift,
  Mail,
  MoreVertical,
  Pencil,
  Phone,
  Plus,
  Trash2,
  UserRound,
  Wallet,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  EmployeeRecordFormDialog,
  type RecordEditSeed,
  type RecordFormKind,
} from "@/components/company/EmployeeRecordFormDialog";
import { EmployeeAdvancesPanel } from "@/components/company/EmployeeAdvancesPanel";
import { EmployeeBonusesPanel } from "@/components/company/EmployeeBonusesPanel";
import { EmployeeConventionAllowancesPanel } from "@/components/company/EmployeeConventionAllowancesPanel";
import { EmployeeHolidayWorkedPanel } from "@/components/company/EmployeeHolidayWorkedPanel";
import { EmployeeSalaryPanel } from "@/components/company/EmployeeSalaryPanel";
import {
  PortalEmployeeFormDialog,
  portalEmployeeFormFromDetail,
} from "@/components/company/PortalEmployeeFormDialog";
import { usePortal } from "@/components/company/portal-context";
import {
  filterEmployeeActions,
  type EmployeeTabId,
} from "@/components/company/portal-nav";
import {
  EmptyState,
  PortalDeleteConfirmDialog,
  PortalPermissionGate,
} from "@/components/company/portal-ui";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  api,
  type CompanyPermission,
  type PortalAbsence,
  type PortalDocument,
} from "@/lib/api";
import { isPortalSubmissionMutable, requirePortalPermission } from "@/lib/portal-guards";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import {
  formatPortalContractType,
  formatPortalDate,
  formatPortalPosition,
  formatPortalSalary,
} from "@/lib/portal-format";
import { cn } from "@/lib/utils";

const EMPLOYEE_TABS = [
  "profile",
  "absences",
  "holidays",
  "bonuses",
  "convention",
  "salary",
  "advances",
] as const;

type TabId = (typeof EMPLOYEE_TABS)[number];

function parseEmployeeSearch(search: Record<string, unknown>) {
  const rawTab = typeof search.tab === "string" ? search.tab : "profile";
  const tab = (EMPLOYEE_TABS as readonly string[]).includes(rawTab)
    ? (rawTab as TabId)
    : "profile";
  const add =
    search.add === true ||
    search.add === 1 ||
    search.add === "1" ||
    search.add === "true";
  return { tab, add };
}

export const Route = createFileRoute("/portal/employees/$employeeId")({
  validateSearch: parseEmployeeSearch,
  beforeLoad: async ({ context }) => {
    await requirePortalPermission(context.queryClient, ["view_employees"]);
  },
  component: () => (
    <PortalPermissionGate anyOf={["view_employees"]}>
      <EmployeeDetailPage />
    </PortalPermissionGate>
  ),
});

type UnifiedRecord = {
  id: string;
  sourceId: string;
  kind: "absence";
  date: string;
  details: string;
  value: string;
  notes: string;
  documentLabel: string | null;
  reviewStatus?: string | null;
};

function initials(first: string, last: string) {
  return `${(first || "?").charAt(0)}${(last || "?").charAt(0)}`.toUpperCase();
}

function statusMeta(status: string, fr: boolean) {
  if (status === "active") {
    return { label: fr ? "Actif" : "نشط", className: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" };
  }
  if (status === "suspended") {
    return { label: fr ? "Suspendu" : "معلق", className: "bg-amber-50 text-amber-800", dot: "bg-amber-500" };
  }
  return { label: fr ? "Parti" : "مغادر", className: "bg-slate-100 text-slate-600", dot: "bg-slate-400" };
}

function maritalStatusLabel(value: string | null | undefined, fr: boolean) {
  if (!value) return null;
  const map: Record<string, { fr: string; ar: string }> = {
    single: { fr: "Célibataire", ar: "أعزب" },
    married: { fr: "Marié(e)", ar: "متزوج" },
    divorced: { fr: "Divorcé(e)", ar: "مطلق" },
    widowed: { fr: "Veuf(ve)", ar: "أرمل" },
    family_head: { fr: "Chef de famille", ar: "رب عائلة" },
  };
  const hit = map[value];
  return hit ? (fr ? hit.fr : hit.ar) : value;
}

function payUnitLabel(value: string | null | undefined, fr: boolean) {
  if (value === "hourly") return fr ? "Horaire" : "ساعي";
  if (value === "daily") return fr ? "Journalier" : "يومي";
  if (value === "monthly") return fr ? "Mensuel" : "شهري";
  return value || null;
}

function yesNo(value: boolean | null | undefined, fr: boolean) {
  if (value == null) return null;
  return value ? (fr ? "Oui" : "نعم") : fr ? "Non" : "لا";
}

function formatNumber(value: number | null | undefined) {
  if (value == null || Number.isNaN(Number(value))) return null;
  return String(value);
}

type ProfileRow = {
  label: string;
  value: string | null | undefined;
  ltr?: boolean;
};

function ProfileSection({
  title,
  rows,
  defaultOpen = false,
  children,
}: {
  title: string;
  rows?: ProfileRow[];
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section className="overflow-hidden rounded-xl border border-line bg-white">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-start transition hover:bg-slate-50/80"
          >
            <h2 className="text-sm font-bold text-ink">{title}</h2>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="border-t border-line px-3.5 pb-2">
            {children ?? (
              <dl>
                {(rows || []).map((row) => {
                  const display =
                    row.value != null && String(row.value).trim() !== ""
                      ? String(row.value)
                      : "—";
                  return (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-xs last:border-b-0"
                    >
                      <dt className="shrink-0 text-slate-400">{row.label}</dt>
                      <dd
                        className={cn(
                          "min-w-0 text-end font-semibold text-ink",
                          display === "—" && "font-normal text-slate-300",
                        )}
                        dir={row.ltr ? "ltr" : undefined}
                      >
                        {display}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

function kindMeta(kind: UnifiedRecord["kind"], fr: boolean) {
  const map = {
    absence: {
      fr: "Absence",
      ar: "غياب",
      className: "bg-rose-50 text-rose-700",
      icon: CalendarX2,
    },
  } as const;
  const item = map[kind];
  return { ...item, label: fr ? item.fr : item.ar };
}

function inclusiveDays(start: string | null | undefined, end: string | null | undefined) {
  if (!start || !end) return null;
  const a = new Date(start.includes("T") ? start.slice(0, 10) : start);
  const b = new Date(end.includes("T") ? end.slice(0, 10) : end);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  const diff = Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1;
  return Math.max(1, diff);
}

function labelFromMap(value: string | null | undefined, map: Record<string, { fr: string; ar: string }>, fr: boolean) {
  if (!value) return "—";
  const hit = map[value];
  if (hit) return fr ? hit.fr : hit.ar;
  return value;
}

const absenceTypeLabels: Record<string, { fr: string; ar: string }> = {
  sick: { fr: "Maladie", ar: "مرض" },
  authorized: { fr: "Autorisée", ar: "مبرّر" },
  unjustified: { fr: "Non justifiée", ar: "غير مبرّر" },
  other: { fr: "Autre", ar: "أخرى" },
};

function buildRecords(
  data: {
    absences: PortalAbsence[];
    documents: PortalDocument[];
  },
  locale: "ar" | "fr",
): UnifiedRecord[] {
  const fr = locale === "fr";
  const rows: UnifiedRecord[] = [];

  for (const row of data.absences) {
    const typeLabel = labelFromMap(row.absenceType, absenceTypeLabels, fr);
    const days = inclusiveDays(row.startDate, row.endDate);
    const support = row.supportingDocumentId
      ? data.documents.find((d) => d.id === row.supportingDocumentId)
      : null;
    rows.push({
      id: `abs-${row.id}`,
      sourceId: row.id,
      kind: "absence",
      date: row.startDate,
      details: row.justified
        ? fr
          ? `${typeLabel} (justifiée)`
          : `${typeLabel} (مبرّر)`
        : typeLabel,
      value: days
        ? fr
          ? `${days} j. · ${formatPortalDate(row.startDate, locale)} → ${formatPortalDate(row.endDate, locale)}`
          : `${days} ي · ${formatPortalDate(row.startDate, locale)} → ${formatPortalDate(row.endDate, locale)}`
        : `${formatPortalDate(row.startDate, locale)} → ${formatPortalDate(row.endDate, locale)}`,
      notes: row.reason || "—",
      reviewStatus: row.reviewStatus,
      documentLabel: (() => {
        if (support?.fileName || support?.title) return support.fileName || support.title;
        if (row.supportingDocumentId) return fr ? "Justificatif joint" : "مبرر مرفق";
        if (row.justified) return fr ? "Sans fichier" : "بدون ملف";
        return null;
      })(),
    });
  }

  return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function EmployeeDetailPage() {
  const { employeeId } = Route.useParams();
  const search = Route.useSearch();
  const { token, locale, hasPermission, portal } = usePortal();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const fr = locale === "fr";
  const [tab, setTab] = useState<TabId>(search.tab || "profile");
  const [page, setPage] = useState(1);
  const [formKind, setFormKind] = useState<RecordFormKind | null>(null);
  const [editingRecord, setEditingRecord] = useState<RecordEditSeed | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UnifiedRecord | null>(null);
  const pageSize = 10;

  useEffect(() => {
    setTab(search.tab || "profile");
    setPage(1);
    setEditingRecord(null);
    setEditOpen(false);
  }, [employeeId]);

  useEffect(() => {
    const nextTab: TabId = (EMPLOYEE_TABS as readonly string[]).includes(search.tab)
      ? (search.tab as TabId)
      : "profile";
    setTab(nextTab);
    setPage(1);
    if (!search.add) return;

    const map: Partial<Record<TabId, RecordFormKind>> = {
      absences: "absence",
      advances: "advance",
      bonuses: "bonus",
    };
    const kind = map[nextTab];
    if (kind) {
      setEditingRecord(null);
      setFormKind(kind);
    }
    void navigate({
      to: "/portal/employees/$employeeId",
      params: { employeeId },
      search: { tab: nextTab },
      replace: true,
    });
  }, [search.tab, search.add, employeeId, navigate]);

  const query = useQuery({
    queryKey: ["portal-employee", token, employeeId],
    queryFn: () => api.companyPortalEmployee(token, employeeId),
  });

  const updateEmployee = useMutation({
    mutationFn: (body: Parameters<typeof api.updateCompanyPortalEmployee>[2]) =>
      api.updateCompanyPortalEmployee(token, employeeId, body),
    onSuccess: () => {
      toast.success(fr ? "Profil mis à jour" : "تم تحديث الملف");
      setEditOpen(false);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-employees", token] });
      qc.invalidateQueries({ queryKey: ["portal-employees-preview", token] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const deleteRecord = useMutation({
    mutationFn: async (row: UnifiedRecord) => {
      if (row.kind !== "absence") {
        throw new Error(
          fr
            ? "Suppression non disponible pour ce type."
            : "الحذف غير متاح لهذا النوع.",
        );
      }
      return api.deleteCompanyPortalAbsence(token, row.sourceId);
    },
    onSuccess: () => {
      toast.success(fr ? "Enregistrement supprimé" : "تم حذف السجل");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  function openRecordEdit(row: UnifiedRecord) {
    const detail = query.data;
    if (!detail) return;
    if (row.kind !== "absence" || !canAdd("absence")) {
      toast.error(fr ? "Permission insuffisante." : "صلاحية غير كافية.");
      return;
    }

    const src = detail.absences.find((r) => r.id === row.sourceId);
    if (!src) return;

    setEditingRecord({
      id: src.id,
      startDate: src.startDate,
      endDate: src.endDate,
      absenceType: src.absenceType,
      justified: src.justified,
      notes: src.reason,
    });
    setFormKind("absence");
  }

  const tabDefs: Array<{
    id: TabId;
    fr: string;
    ar: string;
    icon: typeof UserRound;
    permission?: CompanyPermission[];
    formKind?: RecordFormKind;
  }> = [
    { id: "profile", fr: "Profil", ar: "الملف الشخصي", icon: UserRound },
    {
      id: "absences",
      fr: "Absences",
      ar: "الغيابات",
      icon: CalendarX2,
      permission: ["manage_absences"],
      formKind: "absence",
    },
    {
      id: "holidays",
      fr: "Jours fériés",
      ar: "العطل الرسمية",
      icon: CalendarDays,
      permission: ["manage_absences"],
    },
    {
      id: "bonuses",
      fr: "Primes",
      ar: "المنح",
      icon: Gift,
      permission: ["submit_payroll_variables"],
      formKind: "bonus",
    },
    {
      id: "convention",
      fr: "Primes convention",
      ar: "منح الاتفاقية",
      icon: Gift,
      permission: ["view_employees"],
    },
    {
      id: "salary",
      fr: "Salaire",
      ar: "الراتب",
      icon: Wallet,
      permission: ["submit_salary_advances", "submit_payroll_variables"],
    },
    {
      id: "advances",
      fr: "Avances et prêts",
      ar: "السلفات والقروض",
      icon: Banknote,
      permission: ["submit_salary_advances"],
      formKind: "advance",
    },
  ];

  const visibleTabs = useMemo(
    () =>
      tabDefs.filter((t) => !t.permission || hasPermission(...t.permission)),
    // tabDefs is stable inline; depend on permissions via hasPermission + token
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, locale],
  );

  useEffect(() => {
    if (!visibleTabs.some((t) => t.id === tab)) {
      setTab("profile");
      setPage(1);
    }
  }, [tab, visibleTabs]);

  function canAdd(kind: RecordFormKind) {
    const map: Record<RecordFormKind, CompanyPermission[]> = {
      absence: ["manage_absences"],
      advance: ["submit_salary_advances"],
      bonus: ["submit_payroll_variables"],
    };
    return hasPermission(...map[kind]);
  }

  function canViewKind(kind: UnifiedRecord["kind"]) {
    const map: Record<UnifiedRecord["kind"], CompanyPermission[]> = {
      absence: ["manage_absences"],
    };
    return hasPermission(...map[kind]);
  }

  function openAddForTab(target: TabId = tab) {
    if (
      target === "profile" ||
      target === "salary" ||
      target === "holidays" ||
      target === "convention"
    ) {
      return;
    }
    const def = visibleTabs.find((t) => t.id === target) || tabDefs.find((t) => t.id === target);
    if (!def?.formKind) return;
    if (!canAdd(def.formKind)) {
      toast.message(
        fr
          ? "Permission non accordée pour cette action."
          : "ليست لديكم صلاحية لهذا الإجراء.",
      );
      return;
    }
    setEditingRecord(null);
    setFormKind(def.formKind);
  }

  const records = useMemo(() => {
    if (!query.data) return [];
    return buildRecords(query.data, locale).filter((r) => canViewKind(r.kind));
  }, [query.data, fr, token]);

  const filtered = useMemo(() => {
    if (tab !== "absences") return [];
    return records.filter((r) => r.kind === "absence");
  }, [records, tab]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  if (query.isLoading) {
    return <p className="text-sm text-ink-soft">{fr ? "Chargement…" : "جار التحميل…"}</p>;
  }
  if (query.isError) {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {translatePortalApiError(query.error, locale)}
      </p>
    );
  }
  if (!query.data) {
    return <EmptyState message={fr ? "Employé introuvable." : "الموظف غير موجود."} />;
  }

  const { employee, navigation } = query.data;
  const status = statusMeta(employee.status, fr);

  const actionItems = filterEmployeeActions(portal.permissions).filter(
    (a) => a.id !== "profile",
  );

  const metaItems = [
    { icon: Phone, value: employee.phone || "—", label: null as string | null },
    { icon: Mail, value: employee.email || "—", label: null },
    { icon: Building2, value: employee.department || "—", label: null },
    {
      icon: FileText,
      value: formatPortalContractType(employee.contractType, locale),
      label: null,
    },
    {
      icon: CalendarDays,
      value: formatPortalDate(employee.startDate, locale),
      label: fr ? "Date d'entrée" : "تاريخ الانضمام",
    },
    {
      icon: Banknote,
      value: formatPortalSalary(employee.baseSalary, locale),
      label: fr ? "Salaire de base" : "الأجر الأساسي",
    },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link to="/portal/employees" className="font-semibold text-teal hover:underline">
            {fr ? "Employés" : "الموظفون"}
          </Link>
          <span className="text-slate-400">/</span>
          <button
            type="button"
            onClick={() => setTab("profile")}
            className={cn(
              "font-semibold hover:underline",
              tab === "profile" ? "text-ink" : "text-teal",
            )}
          >
            {employee.firstName} {employee.lastName}
          </button>
          {tab === "advances" ? (
            <>
              <span className="text-slate-400">/</span>
              <span className="font-semibold text-ink">
                {fr ? "Avances et prêts" : "السلفات والقروض"}
              </span>
            </>
          ) : null}
          {tab === "salary" ? (
            <>
              <span className="text-slate-400">/</span>
              <span className="font-semibold text-ink">
                {fr ? "Salaire" : "الراتب"}
              </span>
            </>
          ) : null}
          {tab === "bonuses" ? (
            <>
              <span className="text-slate-400">/</span>
              <span className="font-semibold text-ink">{fr ? "Primes" : "المنح"}</span>
            </>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500">
          <button
            type="button"
            disabled={!navigation.prevId}
            onClick={() =>
              navigation.prevId &&
              navigate({
                to: "/portal/employees/$employeeId",
                params: { employeeId: navigation.prevId },
                search: { tab: "profile" },
              })
            }
            className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
          >
            {locale === "ar" ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
          </button>
          <span>
            {navigation.index} / {navigation.total}
          </span>
          <button
            type="button"
            disabled={!navigation.nextId}
            onClick={() =>
              navigation.nextId &&
              navigate({
                to: "/portal/employees/$employeeId",
                params: { employeeId: navigation.nextId },
                search: { tab: "profile" },
              })
            }
            className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
          >
            {locale === "ar" ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-line bg-white p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal/10 text-sm font-bold text-teal">
              {initials(employee.firstName, employee.lastName)}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-base font-bold text-ink">
                  {employee.firstName} {employee.lastName}
                </h1>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                    status.className,
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
                  {status.label}
                </span>
              </div>
              <p className="truncate text-xs text-slate-500">
                {formatPortalPosition(employee.position, locale)}
              </p>
            </div>
          </div>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-bold text-ink hover:border-teal"
              >
                <MoreVertical className="h-3.5 w-3.5" />
                {fr ? "Actions" : "إجراءات"}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="z-[80] w-52 rounded-xl border-line bg-white p-1 shadow-lg"
            >
              <DropdownMenuItem
                className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
                onSelect={() => setTab("profile")}
              >
                <UserRound className="h-4 w-4 text-slate-400" />
                {fr ? "Voir le profil" : "عرض الملف الشخصي"}
              </DropdownMenuItem>
              {actionItems.map((item) => {
                const Icon = item.icon;
                return (
                  <DropdownMenuItem
                    key={item.id}
                    className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
                    onSelect={() => {
                      setTab(item.id as TabId);
                      setPage(1);
                      void navigate({
                        to: "/portal/employees/$employeeId",
                        params: { employeeId },
                        search: { tab: item.id, add: undefined },
                        replace: true,
                      });
                      if (item.openAdd) {
                        const map: Partial<Record<EmployeeTabId, RecordFormKind>> = {
                          absences: "absence",
                          advances: "advance",
                          bonuses: "bonus",
                        };
                        const kind = map[item.id];
                        if (kind && canAdd(kind)) {
                          setEditingRecord(null);
                          setFormKind(kind);
                        }
                      } else {
                        setFormKind(null);
                      }
                    }}
                  >
                    <Icon className="h-4 w-4 text-slate-400" />
                    {fr ? item.fr : item.ar}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs text-ink">
          {metaItems.map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="inline-flex max-w-full items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate font-medium" dir="ltr">
                  {item.label ? `${item.label} ` : ""}
                  {item.value}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="overflow-x-auto border-b border-line">
        <div className="flex min-w-max">
          {visibleTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setPage(1);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 border-b-2 px-2.5 py-2 text-xs font-semibold transition",
                  active
                    ? "border-teal text-teal"
                    : "border-transparent text-slate-500 hover:text-ink",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {fr ? item.fr : item.ar}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "profile" ? (
        <div className="space-y-3">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-bold text-ink transition hover:border-teal/40 hover:text-teal"
            >
              <Pencil className="h-3.5 w-3.5" />
              {fr ? "Modifier" : "تعديل"}
            </button>
          </div>

          <ProfileSection
            title={fr ? "Informations personnelles" : "المعلومات الشخصية"}
            defaultOpen
            rows={[
              {
                label: fr ? "Nom complet" : "الاسم الكامل",
                value: `${employee.firstName} ${employee.lastName}`,
              },
              { label: fr ? "N° CIN" : "رقم بطاقة التعريف", value: employee.cin, ltr: true },
              {
                label: fr ? "Date de naissance" : "تاريخ الميلاد",
                value: employee.birthDate ? formatPortalDate(employee.birthDate, locale) : null,
                ltr: true,
              },
              { label: fr ? "Lieu de naissance" : "مكان الميلاد", value: employee.birthPlace },
              { label: fr ? "Nationalité" : "الجنسية", value: employee.nationality },
              { label: fr ? "Adresse" : "العنوان", value: employee.address },
              { label: fr ? "Téléphone" : "رقم الهاتف", value: employee.phone, ltr: true },
              { label: fr ? "E-mail" : "البريد الإلكتروني", value: employee.email, ltr: true },
            ]}
          />

          <ProfileSection
            title={fr ? "Informations professionnelles" : "المعلومات المهنية"}
            rows={[
              {
                label: fr ? "Poste" : "المنصب",
                value: employee.position
                  ? formatPortalPosition(employee.position, locale)
                  : null,
              },
              { label: fr ? "Catégorie" : "الفئة", value: employee.category },
              { label: fr ? "Département" : "القسم", value: employee.department },
              { label: fr ? "Lieu de travail" : "مكان العمل", value: employee.workLocation },
              { label: fr ? "Responsable" : "المسؤول", value: employee.managerName },
              {
                label: fr ? "Type de contrat" : "نوع العقد",
                value: employee.contractType
                  ? formatPortalContractType(employee.contractType, locale)
                  : null,
              },
              {
                label: fr ? "Date d'entrée" : "تاريخ الانضمام",
                value: employee.startDate ? formatPortalDate(employee.startDate, locale) : null,
                ltr: true,
              },
              {
                label: fr ? "Date de sortie" : "تاريخ المغادرة",
                value: employee.endDate ? formatPortalDate(employee.endDate, locale) : null,
                ltr: true,
              },
              { label: fr ? "Motif de départ" : "سبب المغادرة", value: employee.leaveReason },
            ]}
          />

          <ProfileSection
            title={fr ? "Salaire et paiements" : "الأجر والحسابات"}
            rows={[
              {
                label: fr ? "Unité de paie" : "وحدة الأجر",
                value: payUnitLabel(employee.payUnit, fr),
              },
              {
                label: fr ? "Salaire de base" : "الأجر الأساسي",
                value:
                  employee.baseSalary == null
                    ? null
                    : formatPortalSalary(employee.baseSalary, locale),
                ltr: true,
              },
              {
                label: fr ? "Total indemnités" : "مجموع المنح",
                value:
                  employee.allowancesTotal == null
                    ? null
                    : formatPortalSalary(employee.allowancesTotal, locale),
                ltr: true,
              },
              {
                label: fr ? "Avances" : "السلف",
                value:
                  employee.advances == null
                    ? null
                    : formatPortalSalary(employee.advances, locale),
                ltr: true,
              },
              {
                label: fr ? "Jours / mois" : "أيام / شهر",
                value: formatNumber(employee.workDaysPerMonth),
                ltr: true,
              },
              {
                label: fr ? "Heures / mois" : "ساعات / شهر",
                value: formatNumber(employee.hoursPerMonth),
                ltr: true,
              },
              {
                label: fr ? "Heures / semaine" : "ساعات / أسبوع",
                value: formatNumber(employee.weeklyHours),
                ltr: true,
              },
              {
                label: fr ? "Mode de paiement" : "طريقة الدفع",
                value: employee.paymentMethod,
              },
              { label: fr ? "Banque" : "البنك", value: employee.bankName },
              { label: "RIB", value: employee.rib, ltr: true },
              { label: "IBAN", value: employee.iban, ltr: true },
            ]}
          />

          <ProfileSection
            title={
              fr ? "IRPP & bulletin (art. 40 / 143)" : "الضريبة والخصم العائلي (فصل 40)"
            }
            rows={[
              {
                label: fr ? "Matricule" : "الرقم الوظيفي",
                value: employee.employeeNumber,
                ltr: true,
              },
              { label: fr ? "N° CNSS" : "رقم CNSS", value: employee.cnssNumber, ltr: true },
              {
                label: fr ? "Identifiant fiscal" : "المعرّف الجبائي",
                value: employee.taxIdentifier,
                ltr: true,
              },
              {
                label: fr ? "Situation familiale" : "الحالة العائلية",
                value: maritalStatusLabel(employee.maritalStatus, fr),
              },
              {
                label: fr ? "Chef de famille (art. 5)" : "رب عائلة (فصل 5)",
                value: yesNo(employee.isHeadOfFamily, fr),
              },
              {
                label: fr ? "Nombre d'enfants" : "عدد الأطفال",
                value: formatNumber(employee.childrenCount),
              },
              {
                label: fr ? "Enfants à charge < 20 ans" : "أطفال في الكفالة < 20",
                value: formatNumber(employee.dependentChildrenCount),
              },
              {
                label: fr ? "Étudiants sans bourse" : "طلبة دون منحة",
                value: formatNumber(employee.studentChildrenCount),
              },
              {
                label: fr ? "Enfants infirmes" : "أطفال ذوو إعاقة",
                value: formatNumber(employee.disabledChildrenCount),
              },
              {
                label: fr ? "Parents à charge" : "أولياء في الكفالة",
                value: formatNumber(employee.dependentParentsCount),
              },
              {
                label: fr ? "Salarié handicapé" : "الموظف ذو إعاقة",
                value: yesNo(employee.disabledPerson, fr),
              },
            ]}
          />

          <ProfileSection
            title={fr ? "Convention et grille" : "الاتفاقية وجدول الأجور"}
            rows={[
              { label: fr ? "Régime sectoriel" : "النظام القطاعي", value: employee.sectorRegime },
              {
                label: fr ? "Convention collective" : "الاتفاقية الجماعية",
                value: employee.collectiveAgreementTitle,
              },
              {
                label: fr ? "Table de salaires" : "جدول الأجور",
                value: employee.wageTableId,
                ltr: true,
              },
              { label: fr ? "Classe" : "الصنف", value: employee.classLabel },
              { label: fr ? "Degré" : "الدرجة", value: employee.degree },
              {
                label: fr ? "Ancienneté (années)" : "الأقدمية (سنوات)",
                value: formatNumber(employee.seniorityYears),
                ltr: true,
              },
              {
                label: fr ? "Taux accident (%)" : "نسبة حوادث الشغل (%)",
                value: formatNumber(employee.accidentRate),
                ltr: true,
              },
            ]}
          />

          <ProfileSection title={fr ? "Notes administratives" : "ملاحظات إدارية"}>
            <dl>
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 text-xs">
                <dt className="shrink-0 text-slate-400">{fr ? "Statut" : "الحالة"}</dt>
                <dd>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                      status.className,
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", status.dot)} />
                    {status.label}
                  </span>
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3 py-2 text-xs">
                <dt className="shrink-0 text-slate-400">{fr ? "Notes" : "ملاحظات"}</dt>
                <dd
                  className={cn(
                    "min-w-0 whitespace-pre-wrap text-end font-semibold text-ink",
                    !(employee.notes && employee.notes.trim()) && "font-normal text-slate-300",
                  )}
                >
                  {employee.notes?.trim() || "—"}
                </dd>
              </div>
            </dl>
          </ProfileSection>
        </div>
      ) : tab === "salary" ? (
        <EmployeeSalaryPanel
          token={token}
          employeeId={employeeId}
          locale={locale}
          employeeName={`${employee.firstName} ${employee.lastName}`}
        />
      ) : tab === "holidays" ? (
        <EmployeeHolidayWorkedPanel
          token={token}
          employeeId={employeeId}
          locale={locale}
          items={query.data.holidayWorked || []}
          dailyRate={query.data.holidayDailyRate ?? 0}
          canAdd={hasPermission("manage_absences")}
        />
      ) : tab === "advances" ? (
        <EmployeeAdvancesPanel
          advances={query.data.advances || []}
          employeeId={employeeId}
          token={token}
          locale={locale}
          canAdd={canAdd("advance")}
          onAdd={() => openAddForTab("advances")}
        />
      ) : tab === "bonuses" ? (
        <EmployeeBonusesPanel
          items={query.data.payrollVariables || []}
          employeeId={employeeId}
          token={token}
          locale={locale}
          canAdd={canAdd("bonus")}
          onAdd={() => openAddForTab("bonuses")}
          baseSalary={employee.baseSalary}
          workDaysPerMonth={employee.workDaysPerMonth}
          hoursPerDay={
            employee.hoursPerMonth && employee.workDaysPerMonth
              ? employee.hoursPerMonth / employee.workDaysPerMonth
              : employee.weeklyHours
                ? employee.weeklyHours / 5
                : null
          }
        />
      ) : tab === "convention" ? (
        <EmployeeConventionAllowancesPanel
          employeeId={employeeId}
          locale={locale}
          portalToken={token}
          canManage={hasPermission("submit_payroll_variables")}
        />
      ) : (
        <section className="rounded-xl border border-line bg-white">
          <div className="flex flex-col gap-2 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-bold text-ink">
              {fr
                ? tabDefs.find((t) => t.id === tab)?.fr
                : tabDefs.find((t) => t.id === tab)?.ar}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openAddForTab(tab)}
                className="inline-flex items-center gap-1 rounded-lg bg-petrol px-2.5 py-1.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                {fr ? "Ajouter" : "إضافة"}
              </button>
            </div>
          </div>

          <div className="p-3">
          {pageItems.length === 0 ? (
            <EmptyState message={fr ? "Aucun enregistrement." : "لا توجد سجلات."} />
          ) : (
            <div className="overflow-hidden rounded-lg border border-line">
              <div className="space-y-3 p-3 lg:hidden">
                {pageItems.map((row) => {
                  const meta = kindMeta(row.kind, fr);
                  const Icon = meta.icon;
                  return (
                    <article
                      key={row.id}
                      className="rounded-[12px] border border-line bg-white p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            meta.className,
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          {meta.label}
                        </span>
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="grid h-7 w-7 place-items-center rounded-full text-slate-400 hover:bg-slate-100"
                              aria-label={fr ? "Actions" : "إجراءات"}
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="z-[80] w-48 rounded-xl border-line bg-white p-1 shadow-lg"
                          >
                            {canAdd(row.kind) && isPortalSubmissionMutable(row.reviewStatus) ? (
                              <>
                                <DropdownMenuItem
                                  className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
                                  onSelect={() => openRecordEdit(row)}
                                >
                                  <Pencil className="h-4 w-4" />
                                  {fr ? "Modifier" : "تعديل"}
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-rose-700 focus:text-rose-700"
                                  disabled={deleteRecord.isPending}
                                  onSelect={() => setDeleteTarget(row)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  {fr ? "Supprimer" : "حذف"}
                                </DropdownMenuItem>
                              </>
                            ) : (
                              <div className="px-2.5 py-2 text-xs text-slate-400">
                                {fr
                                  ? isPortalSubmissionMutable(row.reviewStatus)
                                    ? "Aucune action disponible"
                                    : "Validée — non modifiable"
                                  : isPortalSubmissionMutable(row.reviewStatus)
                                    ? "لا توجد إجراءات"
                                    : "مصادق عليها — غير قابلة للتعديل"}
                              </div>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-ink-soft">
                        <PortalLtrValue>{formatPortalDate(row.date, locale)}</PortalLtrValue>
                      </p>
                      <p className="mt-1 text-sm font-semibold text-ink">{row.details}</p>
                      <p className="mt-1 text-sm font-bold text-ink" dir="ltr">
                        {row.value}
                      </p>
                      {row.notes ? (
                        <p className="mt-2 text-xs text-slate-500">{row.notes}</p>
                      ) : null}
                      {row.documentLabel ? (
                        <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-teal">
                          <FileText className="h-3 w-3" />
                          {row.documentLabel}
                        </p>
                      ) : null}
                    </article>
                  );
                })}
              </div>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[760px] text-xs">
                  <thead>
                    <tr className="border-b border-line bg-slate-50 text-slate-500">
                      <th className="px-3 py-2 text-start font-semibold">{fr ? "Date" : "التاريخ"}</th>
                      <th className="px-3 py-2 text-start font-semibold">{fr ? "Type" : "النوع"}</th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {fr ? "Détails" : "التفاصيل"}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {fr ? "Valeur / durée" : "القيمة / المدة"}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {fr ? "Notes" : "ملاحظات"}
                      </th>
                      <th className="px-3 py-2 text-start font-semibold">
                        {fr ? "Documents" : "المستندات"}
                      </th>
                      <th className="w-10 px-3 py-2 text-start font-semibold">
                        {fr ? "Actions" : "إجراءات"}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageItems.map((row) => {
                      const meta = kindMeta(row.kind, fr);
                      const Icon = meta.icon;
                      return (
                        <tr key={row.id} className="border-b border-line/70 last:border-0">
                          <td className="px-3 py-2 font-semibold">
                            <PortalLtrValue>{formatPortalDate(row.date, locale)}</PortalLtrValue>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                                meta.className,
                              )}
                            >
                              <Icon className="h-3 w-3" />
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-ink">{row.details}</td>
                          <td className="px-3 py-2 font-semibold text-ink" dir="ltr">
                            {row.value}
                          </td>
                          <td className="px-3 py-2 text-slate-500">{row.notes}</td>
                          <td className="px-3 py-2 text-slate-500">
                            {row.documentLabel ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal">
                                <FileText className="h-3 w-3" />
                                {row.documentLabel}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <DropdownMenu modal={false}>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="grid h-7 w-7 place-items-center rounded-full text-slate-400 hover:bg-slate-100"
                                  aria-label={fr ? "Actions" : "إجراءات"}
                                >
                                  <MoreVertical className="h-3.5 w-3.5" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="z-[80] w-48 rounded-xl border-line bg-white p-1 shadow-lg"
                              >
                                {canAdd(row.kind) && isPortalSubmissionMutable(row.reviewStatus) ? (
                                  <>
                                    <DropdownMenuItem
                                      className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
                                      onSelect={() => openRecordEdit(row)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                      {fr ? "Modifier" : "تعديل"}
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-rose-700 focus:text-rose-700"
                                      disabled={deleteRecord.isPending}
                                      onSelect={() => setDeleteTarget(row)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                      {fr ? "Supprimer" : "حذف"}
                                    </DropdownMenuItem>
                                  </>
                                ) : (
                                  <div className="px-2.5 py-2 text-xs text-slate-400">
                                    {fr
                                      ? isPortalSubmissionMutable(row.reviewStatus)
                                        ? "Aucune action disponible"
                                        : "Validée — non modifiable"
                                      : isPortalSubmissionMutable(row.reviewStatus)
                                        ? "لا توجد إجراءات"
                                        : "مصادق عليها — غير قابلة للتعديل"}
                                  </div>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line px-3 py-2 text-[11px] text-slate-500">
                <p className="font-semibold">
                  {filtered.length} {fr ? "enregistrements" : "سجلات"}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
                  >
                    {locale === "ar" ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
                  </button>
                  <span className="grid h-7 min-w-7 place-items-center rounded-full bg-petrol px-2 text-[11px] font-bold text-white">
                    {page}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
                  >
                    {locale === "ar" ? <ChevronLeft className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </section>
      )}

      <PortalEmployeeFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        locale={locale}
        mode="edit"
        pending={updateEmployee.isPending}
        initial={portalEmployeeFormFromDetail(employee)}
        onSubmit={(payload) => updateEmployee.mutate(payload)}
      />

      {formKind ? (
        <EmployeeRecordFormDialog
          open={Boolean(formKind)}
          onOpenChange={(open) => {
            if (!open) {
              setFormKind(null);
              setEditingRecord(null);
            }
          }}
          kind={formKind}
          employeeId={employeeId}
          token={token}
          locale={locale}
          editing={editingRecord}
          baseSalary={employee.baseSalary}
          workDaysPerMonth={employee.workDaysPerMonth}
          hoursPerDay={
            employee.hoursPerMonth && employee.workDaysPerMonth
              ? employee.hoursPerMonth / employee.workDaysPerMonth
              : employee.weeklyHours
                ? employee.weeklyHours / 5
                : null
          }
          existingAbsenceStartDates={
            query.data?.absences
              .filter((row) => row.id !== editingRecord?.id)
              .map((row) => row.startDate.slice(0, 10)) ?? []
          }
        />
      ) : null}

      <PortalDeleteConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteRecord.isPending) setDeleteTarget(null);
        }}
        title={fr ? "Supprimer l'absence ?" : "حذف الغياب؟"}
        description={
          deleteTarget
            ? fr
              ? `Cette action est définitive. L'absence du ${formatPortalDate(deleteTarget.date, locale)} sera supprimée.`
              : `هذا الإجراء نهائي. سيتم حذف غياب ${formatPortalDate(deleteTarget.date, locale)}.`
            : ""
        }
        confirmLabel={fr ? "Supprimer" : "حذف"}
        cancelLabel={fr ? "Annuler" : "إلغاء"}
        pendingLabel={fr ? "Suppression…" : "جار الحذف…"}
        pending={deleteRecord.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteRecord.mutate(deleteTarget);
        }}
      />
    </div>
  );
}
