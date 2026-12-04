import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  MoreVertical,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { api, type PayrollMonthBreakdown } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalSalary } from "@/lib/portal-format";
import { cn } from "@/lib/utils";

type Props = {
  token: string;
  employeeId: string;
  locale: "ar" | "fr";
  employeeName: string;
};

type SalaryRow = PayrollMonthBreakdown & { label: string };

const MONTHS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

const MONTHS_AR = [
  "يناير",
  "فبراير",
  "مارس",
  "أبريل",
  "مايو",
  "يونيو",
  "يوليو",
  "أغسطس",
  "سبتمبر",
  "أكتوبر",
  "نوفمبر",
  "ديسمبر",
];

function lineItemLabel(label: string, fr: boolean) {
  const map: Record<string, { fr: string; ar: string }> = {
    base_salary: { fr: "Salaire de base", ar: "الأجر الأساسي" },
    bonus: { fr: "Prime", ar: "منحة" },
    allowance: { fr: "Indemnité", ar: "بدل" },
    transport: { fr: "Transport", ar: "نقل" },
    meal: { fr: "Repas", ar: "وجبات" },
    performance: { fr: "Performance", ar: "أداء" },
    eid_bonus: { fr: "Prime Aïd", ar: "منحة العيد" },
    occasional_bonus: { fr: "Prime occasionnelle", ar: "منحة عرضية" },
    holiday_worked_premium: { fr: "Jour(s) férié(s) travaillé(s)", ar: "عطلة رسمية مُشتغلة" },
    deduction: { fr: "Retenue", ar: "خصم" },
    absence_deduction: { fr: "Absences", ar: "الغيابات" },
    advance_installments: { fr: "Avances / prêts", ar: "السلفات / القروض" },
    employee_cnss: { fr: "CNSS salarié", ar: "CNSS الموظف" },
    irpp: { fr: "IRPP", ar: "IRPP" },
    css: { fr: "CSS", ar: "CSS" },
    net_payable: { fr: "Net à payer", ar: "الصافي للدفع" },
  };
  return map[label]?.[fr ? "fr" : "ar"] || label;
}

function SalaryDetailsDialog({
  open,
  onOpenChange,
  row,
  locale,
  year,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: SalaryRow | null;
  locale: "ar" | "fr";
  year: number;
}) {
  const fr = locale === "fr";
  const lines = row?.lineItems ?? [];
  const earnings = lines.filter((l) => l.amount > 0 && l.label !== "net_payable");
  const deductions = lines.filter((l) => l.amount < 0);
  const earningsTotal = earnings.reduce((sum, l) => sum + l.amount, 0);
  const deductionsTotal = deductions.reduce((sum, l) => sum + Math.abs(l.amount), 0);
  const netAmount = row?.netPay ?? lines.find((l) => l.label === "net_payable")?.amount ?? 0;

  function LineRow({
    label,
    amount,
    tone = "neutral",
    strong = false,
  }: {
    label: string;
    amount: number;
    tone?: "gain" | "deduction" | "net" | "neutral";
    strong?: boolean;
  }) {
    const negative = amount < 0 || tone === "deduction";
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-3 py-1.5 text-xs",
          strong && "border-t border-line pt-2",
        )}
      >
        <span
          className={cn(
            "font-semibold text-slate-600",
            strong && "font-bold text-ink",
          )}
        >
          {label}
        </span>
        <span
          className={cn(
            "shrink-0 font-extrabold tabular-nums",
            tone === "net" || strong
              ? "text-petrol"
              : tone === "deduction" || negative
                ? "text-rose-600"
                : tone === "gain"
                  ? "text-emerald-700"
                  : "text-ink",
          )}
          dir="ltr"
        >
          {tone === "deduction" || negative ? "−" : tone === "gain" ? "+" : ""}
          {formatPortalSalary(Math.abs(amount), locale)}
        </span>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-none max-w-md gap-2 overflow-hidden rounded-xl border-line p-4 sm:rounded-[16px]">
        <DialogHeader className="space-y-0.5 pe-6 text-start">
          <DialogTitle className="font-display text-base font-extrabold text-ink">
            {row?.label ?? (fr ? "Détail" : "التفاصيل")}
          </DialogTitle>
          <DialogDescription className="text-[11px] text-slate-500">
            {fr ? `Bulletin — ${year}` : `كشف — ${year}`}
          </DialogDescription>
        </DialogHeader>

        {row ? (
          <div className="space-y-2">
            {earnings.length > 0 ? (
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  {fr ? "Gains" : "المكاسب"}
                </p>
                {earnings.map((line, i) => (
                  <LineRow
                    key={`e-${line.code}-${i}`}
                    label={lineItemLabel(line.label, fr)}
                    amount={line.amount}
                    tone="gain"
                  />
                ))}
                <LineRow
                  label={fr ? "Total gains" : "مجموع المكاسب"}
                  amount={earningsTotal}
                  tone="gain"
                  strong
                />
              </div>
            ) : null}

            {deductions.length > 0 ? (
              <div className="rounded-xl border border-rose-100 bg-rose-50/40 px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wide text-rose-600">
                  {fr ? "Retenues" : "الخصوم"}
                </p>
                {deductions.map((line, i) => (
                  <LineRow
                    key={`d-${line.code}-${i}`}
                    label={lineItemLabel(line.label, fr)}
                    amount={-Math.abs(line.amount)}
                    tone="deduction"
                  />
                ))}
                <LineRow
                  label={fr ? "Total retenues" : "مجموع الخصوم"}
                  amount={-deductionsTotal}
                  tone="deduction"
                  strong
                />
              </div>
            ) : null}

            <div className="rounded-xl border border-petrol/20 bg-petrol/5 px-3 py-2.5">
              <LineRow
                label={fr ? "Net à payer" : "الصافي للدفع"}
                amount={netAmount}
                tone="net"
                strong
              />
            </div>

            {earnings.length === 0 && deductions.length === 0 ? (
              <p className="py-3 text-center text-xs text-slate-400">
                {fr ? "Aucun détail disponible." : "لا توجد تفاصيل."}
              </p>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function EmployeeSalaryPanel({ token, employeeId, locale, employeeName }: Props) {
  const fr = locale === "fr";
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [page, setPage] = useState(1);
  const [detailRow, setDetailRow] = useState<SalaryRow | null>(null);
  const pageSize = 10;

  const payroll = useQuery({
    queryKey: ["portal-payroll", token, employeeId, year],
    queryFn: () => api.companyPortalEmployeePayroll(token, employeeId, year),
  });

  const rows = useMemo(() => {
    const months = fr ? MONTHS_FR : MONTHS_AR;
    return (payroll.data?.months || []).map((row: PayrollMonthBreakdown) => ({
      ...row,
      label: months[row.month - 1] || String(row.month),
    }));
  }, [payroll.data?.months, fr]);

  const annual = payroll.data?.annual ?? {
    baseSalary: 0,
    additionsTotal: 0,
    absenceDeductionTotal: 0,
    variableDeductionTotal: 0,
    advanceDeductionTotal: 0,
    netPay: 0,
  };

  const yearOptions = useMemo(() => {
    const years = new Set<number>([currentYear, currentYear - 1, year]);
    return [...years].sort((a, b) => b - a);
  }, [currentYear, year]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pageItems = rows.slice((page - 1) * pageSize, page * pageSize);

  function exportCsv() {
    const header = fr
      ? ["Mois", "Salaire de base", "Primes", "Avances / prêts", "Net"]
      : ["الشهر", "الأجر الأساسي", "المنح", "السلفات / القروض", "المجموع الصافي"];
    const lines = [
      header.join(";"),
      ...rows.map((row) =>
        [
          row.label,
          row.baseSalary,
          row.additionsTotal,
          row.advanceDeductionTotal,
          row.netPay,
        ].join(";"),
      ),
      [
        fr ? "Total annuel" : "المجموع السنوي",
        annual.baseSalary,
        annual.additionsTotal,
        annual.advanceDeductionTotal,
        annual.netPay,
      ].join(";"),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `salary-${employeeName.replace(/\s+/g, "-")}-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (payroll.isLoading) {
    return (
      <p className="text-sm text-slate-500">{fr ? "Chargement…" : "جار التحميل…"}</p>
    );
  }

  if (payroll.isError) {
    return (
      <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
        {translatePortalApiError(payroll.error, locale)}
      </p>
    );
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-ink">
            {fr ? "Historique des salaires" : "سجل الرواتب"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {fr
              ? "Détail calculé côté serveur : base, primes, avances et net."
              : "تفاصيل محسوبة من الخادم: الأساسي والمنح والسلف والصافي."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink">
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
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-bold text-ink hover:border-teal hover:text-teal"
          >
            <Download className="h-3.5 w-3.5" />
            {fr ? "Exporter" : "تصدير"}
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { fr: "Base annuelle", ar: "الأساسي السنوي", value: annual.baseSalary },
            { fr: "Primes", ar: "المنح", value: annual.additionsTotal },
            { fr: "Avances", ar: "السلفات", value: annual.advanceDeductionTotal },
            { fr: "Net annuel", ar: "الصافي السنوي", value: annual.netPay },
          ] as const
        ).map((kpi) => (
          <div key={kpi.fr} className="rounded-xl border border-line bg-white px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              {fr ? kpi.fr : kpi.ar}
            </p>
            <p className="mt-1 text-sm font-extrabold text-ink">
              <PortalLtrValue>{formatPortalSalary(kpi.value, locale)}</PortalLtrValue>
            </p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        <div className="space-y-3 p-3 lg:hidden">
          {pageItems.map((row) => (
            <article key={row.month} className="rounded-[12px] border border-line bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-extrabold text-ink">{row.label}</p>
                <button
                  type="button"
                  onClick={() => setDetailRow(row)}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[11px] font-bold text-ink-soft hover:border-teal hover:text-teal"
                >
                  <Info className="h-3 w-3" />
                  {fr ? "Détail" : "تفاصيل"}
                </button>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="font-semibold text-slate-500">
                    {fr ? "Salaire de base" : "الأجر الأساسي"}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.baseSalary, locale)}</PortalLtrValue>
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">{fr ? "Primes" : "المنح"}</dt>
                  <dd className="mt-0.5 font-semibold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.additionsTotal, locale)}</PortalLtrValue>
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">
                    {fr ? "Avances / prêts" : "السلفات / القروض"}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-ink">
                    <PortalLtrValue>
                      {formatPortalSalary(row.advanceDeductionTotal, locale)}
                    </PortalLtrValue>
                  </dd>
                </div>
                <div>
                  <dt className="font-semibold text-slate-500">{fr ? "Net" : "الصافي"}</dt>
                  <dd className="mt-0.5 text-sm font-extrabold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.netPay, locale)}</PortalLtrValue>
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
        <div className="hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[640px] text-xs">
            <thead>
              <tr className="border-b border-line bg-slate-50 text-slate-500">
                <th className="px-3 py-2.5 text-start font-semibold">{fr ? "Mois" : "الشهر"}</th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {fr ? "Salaire de base" : "الأجر الأساسي"}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {fr ? "Primes" : "المنح"}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {fr ? "Avances / prêts" : "السلفات / القروض"}
                </th>
                <th className="px-3 py-2.5 text-start font-semibold">
                  {fr ? "Total net" : "المجموع الصافي"}
                </th>
                <th className="w-10 px-3 py-2.5 text-start font-semibold">
                  {fr ? "Actions" : "إجراءات"}
                </th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((row) => (
                <tr key={row.month} className="border-b border-line/70 last:border-0">
                  <td className="px-3 py-2.5 font-semibold text-ink">{row.label}</td>
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.baseSalary, locale)}</PortalLtrValue>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.additionsTotal, locale)}</PortalLtrValue>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-ink">
                    <PortalLtrValue>
                      {formatPortalSalary(row.advanceDeductionTotal, locale)}
                    </PortalLtrValue>
                  </td>
                  <td className="px-3 py-2.5 font-extrabold text-ink">
                    <PortalLtrValue>{formatPortalSalary(row.netPay, locale)}</PortalLtrValue>
                  </td>
                  <td className="px-3 py-2.5">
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
                        className="z-[80] w-56 rounded-xl border-line bg-white p-1 shadow-lg"
                      >
                        <DropdownMenuItem
                          className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
                          onSelect={() => setDetailRow(row)}
                        >
                          <Info className="h-4 w-4 text-slate-400" />
                          {fr ? "Voir le détail" : "عرض التفاصيل"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-3 py-2.5 text-[11px] text-slate-500">
          <p className="font-semibold">
            {fr
              ? `Affichage de ${pageItems.length} sur ${rows.length} mois`
              : `إظهار ${pageItems.length} من ${rows.length} شهر`}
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
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPage(p)}
                className={cn(
                  "grid h-7 min-w-7 place-items-center rounded-full px-2 text-[11px] font-bold",
                  p === page
                    ? "bg-petrol text-white"
                    : "border border-line text-ink hover:border-teal",
                )}
              >
                {p}
              </button>
            ))}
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
      </div>

      <SalaryDetailsDialog
        open={Boolean(detailRow)}
        onOpenChange={(open) => {
          if (!open) setDetailRow(null);
        }}
        row={detailRow}
        locale={locale}
        year={year}
      />
    </section>
  );
}
