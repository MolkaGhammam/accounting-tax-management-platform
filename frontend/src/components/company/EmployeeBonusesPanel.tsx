import {
  Bus,
  CalendarDays,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Filter,
  Gift,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { useMemo, useState, type ComponentType } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { api, type PortalPayrollVariable } from "@/lib/api";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalDate, formatPortalSalary } from "@/lib/portal-format";
import { isPortalSubmissionMutable } from "@/lib/portal-guards";
import { cn, sanitizeDecimal } from "@/lib/utils";
import { EmptyState, PortalDeleteConfirmDialog } from "@/components/company/portal-ui";

export const BONUS_TYPE_KEYS = [
  "transport",
  "meal",
  "performance",
  "occasional",
  "overtime_25",
  "overtime_50",
  "overtime_75",
  "rappel",
  "salary_increase",
  "regularisation",
  "other",
] as const;

export type BonusTypeKey = (typeof BONUS_TYPE_KEYS)[number];

export const OVERTIME_TYPE_KEYS = ["overtime_25", "overtime_50", "overtime_75", "overtime"] as const;

export const OVERTIME_PREMIUM: Record<string, number> = {
  overtime: 0.25,
  overtime_25: 0.25,
  overtime_50: 0.5,
  overtime_75: 0.75,
};

export function isOvertimePayrollType(type: string) {
  return type in OVERTIME_PREMIUM;
}

export const BONUS_TYPE_META: Record<
  BonusTypeKey,
  {
    fr: string;
    ar: string;
    className: string;
    icon: ComponentType<{ className?: string }>;
  }
> = {
  transport: {
    fr: "Prime de transport",
    ar: "منحة نقل",
    className: "bg-sky-50 text-sky-700",
    icon: Bus,
  },
  meal: {
    fr: "Prime de repas",
    ar: "منحة وجبة",
    className: "bg-emerald-50 text-emerald-700",
    icon: UtensilsCrossed,
  },
  performance: {
    fr: "Prime de productivité",
    ar: "منحة إنتاجية",
    className: "bg-violet-50 text-violet-700",
    icon: ChartColumn,
  },
  occasional: {
    fr: "Prime occasionnelle",
    ar: "منحة ظرفية",
    className: "bg-orange-50 text-orange-700",
    icon: Gift,
  },
  overtime_25: {
    fr: "Heures supp. +25 %",
    ar: "ساعات إضافية +25٪",
    className: "bg-amber-50 text-amber-800",
    icon: Clock3,
  },
  overtime_50: {
    fr: "Heures supp. +50 %",
    ar: "ساعات إضافية +50٪",
    className: "bg-amber-50 text-amber-800",
    icon: Clock3,
  },
  overtime_75: {
    fr: "Heures supp. +75 %",
    ar: "ساعات إضافية +75٪",
    className: "bg-amber-50 text-amber-800",
    icon: Clock3,
  },
  rappel: {
    fr: "Rappel de salaire",
    ar: "متخلدات أجر",
    className: "bg-indigo-50 text-indigo-800",
    icon: FileText,
  },
  salary_increase: {
    fr: "Augmentation",
    ar: "ترفيع في الأجر",
    className: "bg-cyan-50 text-cyan-800",
    icon: ChartColumn,
  },
  regularisation: {
    fr: "Régularisation",
    ar: "تسوية",
    className: "bg-rose-50 text-rose-800",
    icon: FileText,
  },
  other: {
    fr: "Autre",
    ar: "أخرى",
    className: "bg-slate-100 text-slate-700",
    icon: FileText,
  },
};

const LEGACY_BONUS_TYPES = new Set([
  "bonus",
  "prime",
  "allowance",
  "eid",
  "other_allowance",
  "overtime",
]);

export function isBonusPayrollType(type: string) {
  return (
    (BONUS_TYPE_KEYS as readonly string[]).includes(type) ||
    LEGACY_BONUS_TYPES.has(type) ||
    isOvertimePayrollType(type)
  );
}

export function normalizeBonusType(type: string): BonusTypeKey {
  if ((BONUS_TYPE_KEYS as readonly string[]).includes(type)) return type as BonusTypeKey;
  if (type === "overtime") return "overtime_25";
  if (type === "eid") return "occasional";
  if (type === "allowance" || type === "other_allowance") return "other";
  if (type === "prime" || type === "bonus") return "other";
  return "other";
}

/** Estimation montant HS = heures × (base / jours / h·jour) × (1 + majoration). */
export function estimateOvertimeAmount(
  hours: number,
  baseSalary: number,
  premiumRate: number,
  workDaysPerMonth = 22,
  hoursPerDay = 8,
) {
  if (!(hours > 0) || !(baseSalary > 0) || !(workDaysPerMonth > 0) || !(hoursPerDay > 0)) {
    return 0;
  }
  const hourly = baseSalary / (workDaysPerMonth * hoursPerDay);
  return Math.round(hours * hourly * (1 + premiumRate) * 1000) / 1000;
}

function BonusRowActions({
  fr,
  removePending,
  mutable,
  onEdit,
  onRemove,
}: {
  fr: boolean;
  removePending: boolean;
  mutable: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  if (!mutable) return null;
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100"
          aria-label={fr ? "Actions" : "إجراءات"}
        >
          <MoreVertical className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="z-[80] w-48 rounded-xl border-line bg-white p-1 shadow-lg"
      >
        <DropdownMenuItem
          className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
          onSelect={onEdit}
        >
          <Pencil className="h-4 w-4 text-slate-400" />
          {fr ? "Modifier" : "تعديل"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-rose-700 focus:text-rose-700"
          disabled={removePending}
          onSelect={onRemove}
        >
          <Trash2 className="h-4 w-4" />
          {fr ? "Supprimer" : "حذف"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function yearOf(value: string | null | undefined) {
  if (!value) return null;
  const y = Number(value.slice(0, 4));
  return Number.isFinite(y) ? y : null;
}

type Props = {
  items: PortalPayrollVariable[];
  employeeId: string;
  token: string;
  locale: "ar" | "fr";
  canAdd: boolean;
  onAdd: () => void;
  baseSalary?: number | null;
  workDaysPerMonth?: number | null;
  hoursPerDay?: number | null;
};

export function EmployeeBonusesPanel({
  items,
  employeeId,
  token,
  locale,
  canAdd,
  onAdd,
  baseSalary = null,
  workDaysPerMonth = null,
  hoursPerDay = null,
}: Props) {
  const fr = locale === "fr";
  const qc = useQueryClient();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [typeFilter, setTypeFilter] = useState<BonusTypeKey | "all">("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PortalPayrollVariable | null>(null);
  const [editType, setEditType] = useState<BonusTypeKey>("transport");
  const [editAmount, setEditAmount] = useState("");
  const [editQuantity, setEditQuantity] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<PortalPayrollVariable | null>(null);
  const pageSize = 8;
  const editOvertime = isOvertimePayrollType(editType);
  const editOvertimeEstimate =
    editOvertime && editQuantity
      ? estimateOvertimeAmount(
          Number(editQuantity),
          Number(baseSalary) || 0,
          OVERTIME_PREMIUM[editType] ?? 0.25,
          Number(workDaysPerMonth) || 22,
          Number(hoursPerDay) || 8,
        )
      : 0;

  function openEdit(row: PortalPayrollVariable) {
    setEditing(row);
    setEditType(normalizeBonusType(row.type));
    setEditAmount(String(row.amount ?? ""));
    setEditQuantity(row.quantity != null ? String(row.quantity) : "");
    setEditDate((row.date || row.createdAt || "").slice(0, 10));
    setEditNotes(row.description || "");
  }

  const save = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error(fr ? "Enregistrement introuvable." : "السجل غير موجود.");
      const hours = editOvertime ? Number(editQuantity) || 0 : null;
      const amount =
        editOvertime && hours != null && hours > 0 && editOvertimeEstimate > 0
          ? editOvertimeEstimate
          : Number(editAmount);
      return api.updateCompanyPortalPayrollVariable(token, editing.id, {
        type: editType,
        amount,
        quantity: hours,
        date: editDate || null,
        description: editNotes.trim() || null,
      });
    },
    onSuccess: () => {
      toast.success(fr ? "Prime mise à jour" : "تم تحديث المنحة");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCompanyPortalPayrollVariable(token, id),
    onSuccess: () => {
      toast.success(fr ? "Prime supprimée" : "تم حذف المنحة");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const bonuses = useMemo(
    () =>
      items
        .filter((row) => isBonusPayrollType(row.type))
        .sort((a, b) =>
          String(b.date || b.createdAt || "").localeCompare(String(a.date || a.createdAt || "")),
        ),
    [items],
  );

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1]);
    for (const row of bonuses) {
      const y = yearOf(row.date || row.createdAt);
      if (y) years.add(y);
    }
    return [...years].sort((a, b) => b - a);
  }, [bonuses, currentYear]);

  const filtered = useMemo(
    () =>
      bonuses.filter((row) => {
        const y = yearOf(row.date || row.createdAt);
        if (y !== year) return false;
        if (typeFilter === "all") return true;
        return normalizeBonusType(row.type) === typeFilter;
      }),
    [bonuses, year, typeFilter],
  );

  function bonusActionsFor(row: PortalPayrollVariable) {
    return {
      mutable: isPortalSubmissionMutable(row.reviewStatus),
      onEdit: () => openEdit(row),
      onRemove: () => setDeleteTarget(row),
    };
  }

  const totals = useMemo(() => {
    const totalAmount = filtered.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    const count = filtered.length;
    return {
      totalAmount,
      count,
      average: count ? Math.round((totalAmount / count) * 1000) / 1000 : 0,
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  const kpis = [
    {
      key: "total",
      label: fr ? `Total des primes (${year})` : `إجمالي المنح (${year})`,
      value: formatPortalSalary(totals.totalAmount, locale),
      icon: Gift,
      iconClass: "bg-emerald-50 text-emerald-600",
    },
    {
      key: "count",
      label: fr ? `Nombre de primes (${year})` : `عدد المنح (${year})`,
      value: String(totals.count),
      icon: CalendarDays,
      iconClass: "bg-violet-50 text-violet-600",
    },
    {
      key: "avg",
      label: fr ? "Prime moyenne" : "متوسط المنحة",
      value: formatPortalSalary(totals.average, locale),
      icon: Clock3,
      iconClass: "bg-sky-50 text-sky-600",
    },
  ];

  return (
    <section className="space-y-3">
      <div className="grid gap-2.5 sm:grid-cols-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.key}
              className="rounded-xl border border-line bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(15,27,45,0.04)]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-500">{kpi.label}</p>
                <span className={cn("grid h-7 w-7 place-items-center rounded-lg", kpi.iconClass)}>
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-2 text-lg font-extrabold tracking-tight text-ink" dir="ltr">
                {kpi.value}
              </p>
            </div>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-3">
          <h2 className="text-sm font-bold text-ink">{fr ? "Primes" : "المنح"}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {canAdd ? (
              <button
                type="button"
                onClick={onAdd}
                className="inline-flex items-center gap-1.5 rounded-lg bg-petrol px-3 py-1.5 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                {fr ? "Ajouter une prime" : "إضافة منحة جديدة"}
              </button>
            ) : null}
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold">
              <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={year}
                onChange={(e) => {
                  setYear(Number(e.target.value));
                  setPage(1);
                }}
                className="bg-transparent outline-none"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <Popover open={filterOpen} onOpenChange={setFilterOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={cn(
                    "relative grid h-8 w-8 place-items-center rounded-lg border transition",
                    typeFilter === "all"
                      ? "border-line text-slate-400 hover:bg-slate-50 hover:text-slate-600"
                      : "border-teal/40 bg-teal/10 text-teal",
                  )}
                  aria-label={fr ? "Filtrer par type" : "تصفية حسب النوع"}
                  title={fr ? "Filtrer par type" : "تصفية حسب النوع"}
                >
                  <Filter className="h-3.5 w-3.5" />
                  {typeFilter !== "all" ? (
                    <span className="absolute -end-0.5 -top-0.5 h-2 w-2 rounded-full bg-teal" />
                  ) : null}
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="w-56 rounded-xl border-line bg-white p-2 shadow-lg"
              >
                <p className="px-2 pb-1.5 text-[11px] font-bold text-slate-500">
                  {fr ? "Type de prime" : "نوع المنحة"}
                </p>
                <div className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTypeFilter("all");
                      setPage(1);
                      setFilterOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center rounded-lg px-2.5 py-2 text-start text-xs font-semibold transition",
                      typeFilter === "all"
                        ? "bg-petrol/10 text-petrol"
                        : "text-ink hover:bg-slate-50",
                    )}
                  >
                    {fr ? "Tous les types" : "كل الأنواع"}
                  </button>
                  {BONUS_TYPE_KEYS.map((key) => {
                    const meta = BONUS_TYPE_META[key];
                    const Icon = meta.icon;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setTypeFilter(key);
                          setPage(1);
                          setFilterOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-start text-xs font-semibold transition",
                          typeFilter === key
                            ? "bg-petrol/10 text-petrol"
                            : "text-ink hover:bg-slate-50",
                        )}
                      >
                        <span
                          className={cn(
                            "grid h-6 w-6 place-items-center rounded-md",
                            meta.className,
                          )}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {fr ? meta.fr : meta.ar}
                      </button>
                    );
                  })}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-4">
            <EmptyState
              message={
                typeFilter !== "all"
                  ? fr
                    ? "Aucune prime pour ce type et cette année."
                    : "لا توجد منح لهذا النوع وهذه السنة."
                  : fr
                    ? "Aucune prime pour cette année."
                    : "لا توجد منح لهذه السنة."
              }
            />
          </div>
        ) : (
          <>
            <div className="space-y-3 p-3 lg:hidden">
              {pageItems.map((row, index) => {
                const type = normalizeBonusType(row.type);
                const meta = BONUS_TYPE_META[type];
                const Icon = meta.icon;
                const rowNumber = (page - 1) * pageSize + index + 1;
                return (
                  <article key={row.id} className="rounded-[12px] border border-line bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-500" dir="ltr">
                          #{rowNumber}
                        </span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                            meta.className,
                          )}
                        >
                          <Icon className="h-3 w-3" />
                          {fr ? meta.fr : meta.ar}
                        </span>
                      </div>
                      <BonusRowActions
                        fr={fr}
                        removePending={remove.isPending}
                        {...bonusActionsFor(row)}
                      />
                    </div>
                    <p className="mt-2 text-sm font-extrabold text-ink">
                      <PortalLtrValue>{formatPortalSalary(row.amount, locale)}</PortalLtrValue>
                    </p>
                    <p className="mt-1 text-xs font-semibold text-ink" dir="ltr">
                      <PortalLtrValue>
                        {formatPortalDate(row.date || row.createdAt, locale)}
                      </PortalLtrValue>
                    </p>
                    {isOvertimePayrollType(row.type) && row.quantity != null ? (
                      <p className="mt-2 text-xs text-slate-500">
                        {fr ? `${row.quantity} h` : `${row.quantity} س`}
                        {row.description ? ` — ${row.description}` : ""}
                      </p>
                    ) : row.description ? (
                      <p className="mt-2 text-xs text-slate-500">{row.description}</p>
                    ) : null}
                  </article>
                );
              })}
            </div>
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full min-w-[860px] text-xs">
                <thead>
                  <tr className="border-b border-line bg-slate-50 text-slate-500">
                    <th className="px-3 py-2.5 text-start font-semibold">#</th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Type de prime" : "نوع المنحة"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Valeur (DT)" : "القيمة (د.ت)"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Date d'attribution" : "تاريخ المنح"}
                    </th>
                    <th className="px-3 py-2.5 text-start font-semibold">
                      {fr ? "Notes" : "ملاحظات"}
                    </th>
                    <th className="w-10 px-3 py-2.5 text-start font-semibold">
                      {fr ? "Actions" : "إجراءات"}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((row, index) => {
                    const type = normalizeBonusType(row.type);
                    const meta = BONUS_TYPE_META[type];
                    const Icon = meta.icon;
                    const rowNumber = (page - 1) * pageSize + index + 1;
                    return (
                      <tr key={row.id} className="border-b border-line/70 last:border-0">
                        <td className="px-3 py-2.5 font-semibold text-slate-500" dir="ltr">
                          {rowNumber}
                        </td>
                        <td className="px-3 py-2.5">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                              meta.className,
                            )}
                          >
                            <Icon className="h-3 w-3" />
                            {fr ? meta.fr : meta.ar}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-ink">
                          <PortalLtrValue>
                            {formatPortalSalary(row.amount, locale)}
                          </PortalLtrValue>
                        </td>
                        <td className="px-3 py-2.5 font-semibold" dir="ltr">
                          <PortalLtrValue>
                            {formatPortalDate(row.date || row.createdAt, locale)}
                          </PortalLtrValue>
                        </td>
                        <td className="px-3 py-2.5 text-slate-500">
                          {isOvertimePayrollType(row.type) && row.quantity != null
                            ? fr
                              ? `${row.quantity} h${row.description ? ` — ${row.description}` : ""}`
                              : `${row.quantity} س${row.description ? ` — ${row.description}` : ""}`
                            : row.description || "—"}
                        </td>
                        <td className="px-3 py-2.5">
                          <BonusRowActions
                            fr={fr}
                            removePending={remove.isPending}
                            {...bonusActionsFor(row)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2.5 text-[11px] text-slate-500">
              <p className="font-semibold">
                {fr
                  ? `Affichage de ${pageItems.length} sur ${filtered.length} enregistrements`
                  : `إظهار ${pageItems.length} من ${filtered.length} سجلات`}
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
                >
                  {locale === "ar" ? (
                    <ChevronRight className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronLeft className="h-3.5 w-3.5" />
                  )}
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
                  {locale === "ar" ? (
                    <ChevronLeft className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="rounded-xl border-line sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              {fr ? "Modifier la prime" : "تعديل المنحة"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {fr ? "Modifiez les informations de la prime." : "عدّل معلومات المنحة."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (editOvertime) {
                if (!editQuantity || Number(editQuantity) <= 0) {
                  toast.error(fr ? "Nombre d'heures invalide." : "عدد الساعات غير صالح.");
                  return;
                }
              } else if (!editAmount || Number(editAmount) <= 0) {
                toast.error(fr ? "Montant invalide." : "المبلغ غير صالح.");
                return;
              }
              save.mutate();
            }}
          >
            <label className="text-sm">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Type de prime" : "نوع المنحة"}
              </span>
              <select
                value={editType}
                onChange={(e) => setEditType(e.target.value as BonusTypeKey)}
                className="w-full rounded-[10px] border border-line px-3 py-2"
              >
                {BONUS_TYPE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {fr ? BONUS_TYPE_META[key].fr : BONUS_TYPE_META[key].ar}
                  </option>
                ))}
              </select>
            </label>
            {editOvertime ? (
              <>
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-bold text-ink-soft">
                    {fr ? "Heures" : "الساعات"}
                  </span>
                  <input
                    inputMode="decimal"
                    required
                    value={editQuantity}
                    onChange={(e) => setEditQuantity(sanitizeDecimal(e.target.value, 2))}
                    className="w-full rounded-[10px] border border-line px-3 py-2"
                    dir="ltr"
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-bold text-ink-soft">
                    {fr ? "Montant estimé (DT)" : "المبلغ التقديري (د.ت)"}
                  </span>
                  <input
                    type="text"
                    readOnly
                    value={
                      editOvertimeEstimate > 0
                        ? formatPortalSalary(editOvertimeEstimate, locale)
                        : "—"
                    }
                    className="w-full rounded-[10px] border border-line bg-slate-50 px-3 py-2 text-ink-soft"
                    dir="ltr"
                  />
                </label>
              </>
            ) : (
              <label className="text-sm">
                <span className="mb-1 block text-xs font-bold text-ink-soft">
                  {fr ? "Montant (DT)" : "المبلغ (د.ت)"}
                </span>
                <input
                  inputMode="decimal"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(sanitizeDecimal(e.target.value, 3))}
                  className="w-full rounded-[10px] border border-line px-3 py-2"
                  dir="ltr"
                />
              </label>
            )}
            <label className="text-sm">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Date d'attribution" : "تاريخ المنح"}
              </span>
              <LocalizedDateInput
                locale={locale}
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full rounded-[10px] border border-line px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Notes" : "ملاحظات"}
              </span>
              <textarea
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                rows={2}
                className="w-full rounded-[10px] border border-line px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold"
              >
                {fr ? "Annuler" : "إلغاء"}
              </button>
              <button
                type="submit"
                disabled={save.isPending}
                className="rounded-lg bg-petrol px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
              >
                {fr ? "Enregistrer" : "حفظ"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <PortalDeleteConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !remove.isPending) setDeleteTarget(null);
        }}
        title={fr ? "Supprimer cette prime ?" : "حذف هذه المنحة؟"}
        description={
          deleteTarget
            ? fr
              ? `Cette action est définitive. La prime de ${formatPortalSalary(deleteTarget.amount, locale)} sera supprimée.`
              : `هذا الإجراء نهائي. سيتم حذف المنحة بقيمة ${formatPortalSalary(deleteTarget.amount, locale)}.`
            : ""
        }
        confirmLabel={fr ? "Supprimer" : "حذف"}
        cancelLabel={fr ? "Annuler" : "إلغاء"}
        pendingLabel={fr ? "Suppression…" : "جار الحذف…"}
        pending={remove.isPending}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget.id);
        }}
      />
    </section>
  );
}
