import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coins,
  FileText,
  HandCoins,
  Info,
  MoreVertical,
  Pencil,
  Plus,
  RefreshCw,
  Clock3,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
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
import { api, type PortalAdvance } from "@/lib/api";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalDate, formatPortalSalary } from "@/lib/portal-format";
import { isPortalSubmissionMutable } from "@/lib/portal-guards";
import { cn, sanitizeDecimal, sanitizeDigits } from "@/lib/utils";
import { EmptyState, PortalDeleteConfirmDialog } from "@/components/company/portal-ui";

type Props = {
  advances: PortalAdvance[];
  employeeId: string;
  token: string;
  locale: "ar" | "fr";
  canAdd: boolean;
  onAdd: () => void;
};

function kindMeta(kind: PortalAdvance["kind"], fr: boolean) {
  if (kind === "loan") {
    return {
      label: fr ? "Prêt" : "قرض",
      className: "bg-sky-50 text-sky-700",
      icon: HandCoins,
    };
  }
  return {
    label: fr ? "Avance" : "سلفة",
    className: "bg-violet-50 text-violet-700",
    icon: Banknote,
  };
}

function statusMeta(status: PortalAdvance["repaymentStatus"], fr: boolean) {
  if (status === "paid") {
    return {
      label: fr ? "Soldé" : "مسدد",
      className: "bg-slate-100 text-slate-600",
    };
  }
  if (status === "cancelled") {
    return {
      label: fr ? "Annulé" : "ملغى",
      className: "bg-rose-50 text-rose-700",
    };
  }
  return {
    label: fr ? "En cours de remboursement" : "قيد السداد",
    className: "bg-emerald-50 text-emerald-700",
  };
}

function AdvanceRowActions({
  row,
  fr,
  patchPending,
  removePending,
  mutable,
  onEdit,
  onRecordInstallment,
  onMarkPaid,
  onCancel,
  onRemove,
}: {
  row: PortalAdvance;
  fr: boolean;
  patchPending: boolean;
  removePending: boolean;
  mutable: boolean;
  onEdit: () => void;
  onRecordInstallment: () => void;
  onMarkPaid: () => void;
  onCancel: () => void;
  onRemove: () => void;
}) {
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
        className="z-[80] w-52 rounded-xl border-line bg-white p-1 shadow-lg"
      >
        {mutable ? (
          <DropdownMenuItem
            className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
            onSelect={onEdit}
          >
            <Pencil className="h-4 w-4 text-slate-400" />
            {fr ? "Modifier" : "تعديل"}
          </DropdownMenuItem>
        ) : null}
        {row.repaymentStatus !== "paid" ? (
          <DropdownMenuItem
            className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
            disabled={patchPending}
            onSelect={onRecordInstallment}
          >
            <RefreshCw className="h-4 w-4 text-slate-400" />
            {fr ? "Enregistrer une échéance" : "تسجيل قسط"}
          </DropdownMenuItem>
        ) : null}
        {row.repaymentStatus !== "paid" ? (
          <DropdownMenuItem
            className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold"
            disabled={patchPending}
            onSelect={onMarkPaid}
          >
            <CheckCircle2 className="h-4 w-4 text-slate-400" />
            {fr ? "Marquer comme soldé" : "تعيين كمسدد"}
          </DropdownMenuItem>
        ) : null}
        {row.repaymentStatus !== "cancelled" ? (
          <DropdownMenuItem
            className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-rose-700 focus:text-rose-700"
            disabled={patchPending}
            onSelect={onCancel}
          >
            {fr ? "Annuler" : "إلغاء"}
          </DropdownMenuItem>
        ) : null}
        {mutable ? (
          <DropdownMenuItem
            className="cursor-pointer gap-2 rounded-lg px-2.5 py-2 text-sm font-semibold text-rose-700 focus:text-rose-700"
            disabled={removePending}
            onSelect={onRemove}
          >
            <Trash2 className="h-4 w-4" />
            {fr ? "Supprimer" : "حذف"}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function EmployeeAdvancesPanel({
  advances,
  employeeId,
  token,
  locale,
  canAdd,
  onAdd,
}: Props) {
  const fr = locale === "fr";
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<PortalAdvance | null>(null);
  const [editKind, setEditKind] = useState<"advance" | "loan">("advance");
  const [editAmount, setEditAmount] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editInstallments, setEditInstallments] = useState("1");
  const [editReason, setEditReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<PortalAdvance | null>(null);
  const pageSize = 8;

  function openEdit(row: PortalAdvance) {
    setEditing(row);
    setEditKind(row.kind === "loan" ? "loan" : "advance");
    setEditAmount(String(row.amount ?? ""));
    setEditDate((row.date || "").slice(0, 10));
    setEditInstallments(String(row.installments ?? 1));
    setEditReason(row.reason || "");
  }

  const sorted = useMemo(
    () =>
      [...advances].sort((a, b) =>
        String(b.date || b.createdAt || "").localeCompare(String(a.date || a.createdAt || "")),
      ),
    [advances],
  );

  const totals = useMemo(() => {
    const totalAmount = sorted.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
    const remaining = sorted.reduce(
      (sum, row) => sum + (Number(row.remainingAmount) || 0),
      0,
    );
    return {
      totalAmount,
      paid: Math.max(0, totalAmount - remaining),
      remaining,
      count: sorted.length,
    };
  }, [sorted]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const pageItems = sorted.slice((page - 1) * pageSize, page * pageSize);

  const patch = useMutation({
    mutationFn: (args: {
      id: string;
      body: Parameters<typeof api.updateCompanyPortalAdvance>[2];
    }) => api.updateCompanyPortalAdvance(token, args.id, args.body),
    onSuccess: () => {
      toast.success(fr ? "Avance mise à jour" : "تم تحديث السلفة");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.deleteCompanyPortalAdvance(token, id),
    onSuccess: () => {
      toast.success(fr ? "Avance supprimée" : "تم حذف السلفة");
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ["portal-employee", token, employeeId] });
      qc.invalidateQueries({ queryKey: ["portal-payroll", token, employeeId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  function advanceActionsFor(row: PortalAdvance) {
    const monthly = Number(row.monthlyInstallment) || 0;
    const remaining = Number(row.remainingAmount) || 0;
    const total = row.installments ?? 1;
    const paid = Math.min(total, Math.max(0, row.paidInstallments ?? 0));
    const nextPaid = Math.min(total, paid + 1);
    const nextRemaining = Math.max(0, remaining - (monthly || remaining));

    return {
      mutable: isPortalSubmissionMutable(row.reviewStatus),
      onEdit: () => openEdit(row),
      onRecordInstallment: () =>
        patch.mutate({
          id: row.id,
          body: {
            remainingAmount: nextRemaining,
            paidInstallments: nextPaid,
            repaymentStatus: nextRemaining <= 0 || nextPaid >= total ? "paid" : "repaying",
          },
        }),
      onMarkPaid: () =>
        patch.mutate({
          id: row.id,
          body: {
            remainingAmount: 0,
            paidInstallments: row.installments ?? 1,
            repaymentStatus: "paid",
          },
        }),
      onCancel: () =>
        patch.mutate({
          id: row.id,
          body: { repaymentStatus: "cancelled" },
        }),
      onRemove: () => setDeleteTarget(row),
    };
  }

  const kpis = [
    {
      key: "total",
      label: fr ? "Montants totaux" : "إجمالي المبالغ",
      value: formatPortalSalary(totals.totalAmount, locale),
      icon: Coins,
      valueClass: "text-ink",
    },
    {
      key: "paid",
      label: fr ? "Montant payé" : "المبلغ المدفوع",
      value: formatPortalSalary(totals.paid, locale),
      icon: RefreshCw,
      valueClass: "text-ink",
    },
    {
      key: "remaining",
      label: fr ? "Montant restant" : "المبلغ المتبقي",
      value: formatPortalSalary(totals.remaining, locale),
      icon: Clock3,
      valueClass: "text-amber-600",
    },
    {
      key: "count",
      label: fr ? "Nombre d'opérations" : "عدد العمليات",
      value: String(totals.count),
      icon: FileText,
      valueClass: "text-ink",
    },
  ];

  return (
    <section className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-ink">
            {fr ? "Avances et prêts" : "السلفات والقروض"}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {fr
              ? "Gérez toutes les avances et prêts liés à cet employé."
              : "إدارة جميع السلفات والقروض المتعلقة بالموظف."}
          </p>
        </div>
        {canAdd ? (
          <button
            type="button"
            onClick={onAdd}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-petrol px-3 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95"
          >
            <Plus className="h-3.5 w-3.5" />
            {fr ? "Ajouter avance / prêt" : "إضافة سلفة / قرض جديد"}
          </button>
        ) : null}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.key}
              className="rounded-xl border border-line bg-white px-3.5 py-3 shadow-[0_1px_2px_rgba(15,27,45,0.04)]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-500">{kpi.label}</p>
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-teal/10 text-teal">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className={cn("mt-2 text-lg font-extrabold tracking-tight", kpi.valueClass)} dir="ltr">
                {kpi.value}
              </p>
            </div>
          );
        })}
      </div>

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-line bg-white p-4">
          <EmptyState
            message={
              fr
                ? "Aucune avance ni prêt pour cet employé."
                : "لا توجد سلفات أو قروض لهذا الموظف."
            }
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="space-y-3 p-3 lg:hidden">
            {pageItems.map((row, index) => {
              const kind = kindMeta(row.kind || "advance", fr);
              const status = statusMeta(row.repaymentStatus || "repaying", fr);
              const KindIcon = kind.icon;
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
                          kind.className,
                        )}
                      >
                        <KindIcon className="h-3 w-3" />
                        {kind.label}
                      </span>
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                          status.className,
                        )}
                      >
                        {status.label}
                      </span>
                    </div>
                    <AdvanceRowActions
                      row={row}
                      fr={fr}
                      patchPending={patch.isPending}
                      removePending={remove.isPending}
                      {...advanceActionsFor(row)}
                    />
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="font-semibold text-slate-500">
                        {fr ? "Montant d'origine" : "المبلغ الأصلي"}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.amount, locale)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-500">
                        {fr ? "Restant" : "المتبقي"}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.remainingAmount, locale)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-500">
                        {fr ? "Mensualité" : "القسط الشهري"}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.monthlyInstallment, locale)}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold text-slate-500">
                        {fr ? "Échéances" : "الأقساط"}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-ink" dir="ltr">
                        {Math.min(row.installments ?? 1, Math.max(0, row.paidInstallments ?? 0))}/
                        {row.installments ?? 1}
                      </dd>
                    </div>
                  </dl>
                </article>
              );
            })}
          </div>
          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[1000px] text-xs">
              <thead>
                <tr className="border-b border-line bg-slate-50 text-slate-500">
                  <th className="px-3 py-2.5 text-start font-semibold">#</th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Type d'opération" : "نوع العملية"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "N° type" : "معرّف النوع"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Montant d'origine" : "المبلغ الأصلي"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Remboursé" : "المسدّد"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Montant restant" : "المبلغ المتبقي"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Date de début" : "تاريخ البداية"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Échéances" : "عدد الأقساط"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Mensualité" : "القسط الشهري"}
                  </th>
                  <th className="px-3 py-2.5 text-start font-semibold">
                    {fr ? "Statut" : "الحالة"}
                  </th>
                  <th className="w-10 px-3 py-2.5 text-start font-semibold">
                    {fr ? "Actions" : "إجراءات"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((row, index) => {
                  const kind = kindMeta(row.kind || "advance", fr);
                  const status = statusMeta(row.repaymentStatus || "repaying", fr);
                  const KindIcon = kind.icon;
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
                            kind.className,
                          )}
                        >
                          <KindIcon className="h-3 w-3" />
                          {kind.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-semibold" dir="ltr">
                        {row.operationNumber ?? 1}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.amount, locale)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-700" dir="ltr">
                        {formatPortalSalary(
                          Math.max(0, Number(row.amount || 0) - Number(row.remainingAmount || 0)),
                          locale,
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.remainingAmount, locale)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold" dir="ltr">
                        <PortalLtrValue>{formatPortalDate(row.date, locale)}</PortalLtrValue>
                      </td>
                      <td className="px-3 py-2.5 font-semibold" dir="ltr">
                        {Math.min(
                          row.installments ?? 1,
                          Math.max(0, row.paidInstallments ?? 0),
                        )}
                        /{row.installments ?? 1}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-ink" dir="ltr">
                        {formatPortalSalary(row.monthlyInstallment, locale)}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold",
                            status.className,
                          )}
                        >
                          {status.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <AdvanceRowActions
                          row={row}
                          fr={fr}
                          patchPending={patch.isPending}
                          removePending={remove.isPending}
                          {...advanceActionsFor(row)}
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
                ? `Affichage de ${pageItems.length} sur ${sorted.length} enregistrements`
                : `عرض ${pageItems.length} من أصل ${sorted.length} سجلات`}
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
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-emerald-100 bg-emerald-50/80 px-3.5 py-3 text-xs text-emerald-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <p>
          <span className="font-bold">{fr ? "Note : " : "ملاحظة: "}</span>
          {fr
            ? "Le montant de la mensualité est déduit automatiquement du salaire de base de l'employé selon les paramètres définis."
            : "يتم خصم مبلغ القسط الشهري تلقائياً من الراتب الأساسي للموظف حسب الإعدادات المحددة."}
        </p>
      </div>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="rounded-xl border-line sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              {fr ? "Modifier l'avance / le prêt" : "تعديل السلفة / القرض"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {fr
                ? "Les échéances déjà payées sont conservées."
                : "يتم الاحتفاظ بالأقساط المدفوعة مسبقاً."}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-2.5 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing) return;
              const amount = Number(editAmount);
              const installments = Math.max(1, Number(editInstallments) || 1);
              if (!amount || amount <= 0) {
                toast.error(fr ? "Montant invalide." : "المبلغ غير صالح.");
                return;
              }
              const monthly = Math.round((amount / installments) * 1000) / 1000;
              const paid = Math.min(installments, Math.max(0, editing.paidInstallments ?? 0));
              const remaining = Math.max(0, Math.round((amount - monthly * paid) * 1000) / 1000);
              patch.mutate({
                id: editing.id,
                body: {
                  kind: editKind,
                  amount,
                  date: editDate,
                  installments,
                  monthlyInstallment: monthly,
                  paidInstallments: paid,
                  remainingAmount: remaining,
                  reason: editReason.trim() || null,
                  repaymentStatus:
                    remaining <= 0 || paid >= installments ? "paid" : "repaying",
                },
              });
            }}
          >
            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Type d'opération" : "نوع العملية"}
              </span>
              <select
                value={editKind}
                onChange={(e) => setEditKind(e.target.value as "advance" | "loan")}
                className="w-full rounded-[10px] border border-line px-3 py-2"
              >
                <option value="advance">{fr ? "Avance" : "سلفة"}</option>
                <option value="loan">{fr ? "Prêt" : "قرض"}</option>
              </select>
            </label>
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
            <label className="text-sm">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Date de début" : "تاريخ البداية"}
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
                {fr ? "Nombre d'échéances" : "عدد الأقساط"}
              </span>
              <input
                inputMode="numeric"
                pattern="\d*"
                maxLength={2}
                value={editInstallments}
                onChange={(e) => setEditInstallments(sanitizeDigits(e.target.value, 2))}
                className="w-full rounded-[10px] border border-line px-3 py-2"
                dir="ltr"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Mensualité estimée" : "القسط الشهري"}
              </span>
              <input
                type="text"
                readOnly
                value={
                  editAmount && Number(editInstallments) > 0
                    ? formatPortalSalary(
                        Math.round((Number(editAmount) / Number(editInstallments)) * 1000) / 1000,
                        locale,
                      )
                    : "—"
                }
                className="w-full rounded-[10px] border border-line bg-slate-50 px-3 py-2 text-ink-soft"
              />
            </label>
            <label className="text-sm sm:col-span-2">
              <span className="mb-1 block text-xs font-bold text-ink-soft">
                {fr ? "Notes" : "ملاحظات"}
              </span>
              <textarea
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                rows={2}
                className="w-full rounded-[10px] border border-line px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold"
              >
                {fr ? "Fermer" : "إغلاق"}
              </button>
              <button
                type="submit"
                disabled={patch.isPending}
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
        title={
          deleteTarget?.kind === "loan"
            ? fr
              ? "Supprimer ce prêt ?"
              : "حذف هذا القرض؟"
            : fr
              ? "Supprimer cette avance ?"
              : "حذف هذه السلفة؟"
        }
        description={
          deleteTarget
            ? fr
              ? `Cette action est définitive. ${deleteTarget.kind === "loan" ? "Le prêt" : "L'avance"} de ${formatPortalSalary(deleteTarget.amount, locale)} sera supprimé${deleteTarget.kind === "loan" ? "" : "e"}.`
              : `هذا الإجراء نهائي. سيتم حذف ${deleteTarget.kind === "loan" ? "القرض" : "السلفة"} بقيمة ${formatPortalSalary(deleteTarget.amount, locale)}.`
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
