import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EmptyState, PortalDeleteConfirmDialog } from "@/components/company/portal-ui";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { api, type PortalHolidayWorked } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { localizeHolidayLabel } from "@/lib/holiday-labels";
import { formatPortalDate, formatPortalSalary } from "@/lib/portal-format";
import { isPortalSubmissionMutable } from "@/lib/portal-guards";
import { cn } from "@/lib/utils";

type Props = {
  token: string;
  employeeId: string;
  locale: "ar" | "fr";
  items: PortalHolidayWorked[];
  dailyRate: number;
  canAdd: boolean;
};

export function EmployeeHolidayWorkedPanel({
  token,
  employeeId,
  locale,
  items,
  dailyRate,
  canAdd,
}: Props) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const year = new Date().getFullYear();
  const [selectedDate, setSelectedDate] = useState("");
  const [note, setNote] = useState("");
  const [pendingDelete, setPendingDelete] = useState<PortalHolidayWorked | null>(null);
  const [showForm, setShowForm] = useState(false);

  const holidaysQuery = useQuery({
    queryKey: ["portal-holidays", token, year],
    queryFn: () => api.companyPortalHolidays(token, year),
    enabled: Boolean(token) && canAdd,
  });

  const declaredDates = useMemo(() => new Set(items.map((row) => row.date)), [items]);

  const availableHolidays = useMemo(() => {
    const list = holidaysQuery.data?.items || [];
    return list
      .filter((row) => !declaredDates.has(row.date))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [holidaysQuery.data?.items, declaredDates]);

  const holidayLabelByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of holidaysQuery.data?.items || []) {
      map.set(row.date, localizeHolidayLabel(locale, row));
    }
    return map;
  }, [holidaysQuery.data?.items, locale]);

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => b.date.localeCompare(a.date)),
    [items],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createCompanyPortalHolidayWorked(token, {
        employeeId,
        date: selectedDate,
        note: note.trim() || null,
      }),
    onSuccess: () => {
      toast.success(
        fr
          ? `Jour férié travaillé déclaré (+ ${formatPortalSalary(dailyRate, locale)}).`
          : `تم تسجيل العمل في العطلة (+ ${formatPortalSalary(dailyRate, locale)}).`,
      );
      setSelectedDate("");
      setNote("");
      setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ["portal-employee"] });
      queryClient.invalidateQueries({ queryKey: ["portal-payroll"] });
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteCompanyPortalHolidayWorked(token, id),
    onSuccess: () => {
      toast.success(fr ? "Déclaration retirée." : "تم إلغاء التصريح.");
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ["portal-employee"] });
      queryClient.invalidateQueries({ queryKey: ["portal-payroll"] });
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  return (
    <section className="rounded-xl border border-line bg-white">
      <div className="flex flex-col gap-2 border-b border-line px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <CalendarDays className="h-4 w-4 text-teal" />
            {fr ? "Jours fériés travaillés" : "العطل الرسمية المُشتغلة"}
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {fr
              ? `Prime auto = 1 × taux journalier (${formatPortalSalary(dailyRate, locale)}) → rémunération double.`
              : `منحة تلقائية = يوم واحد (${formatPortalSalary(dailyRate, locale)}) → أجر مضاعف.`}
          </p>
        </div>
        {canAdd ? (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-petrol px-2.5 py-1.5 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {fr ? "Déclarer" : "تصريح"}
          </button>
        ) : null}
      </div>

      <div className="space-y-3 p-3">
        {showForm && canAdd ? (
          <form
            className="space-y-2 rounded-lg border border-teal/20 bg-teal/[0.04] p-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!selectedDate) {
                toast.message(
                  fr
                    ? "Choisissez un jour férié du calendrier."
                    : "اختاروا عطلة من التقويم.",
                );
                return;
              }
              createMutation.mutate();
            }}
          >
            <label className="block text-[11px] font-bold text-ink-soft">
              {fr ? "Jour férié" : "العطلة الرسمية"}
              <select
                value={selectedDate}
                onChange={(event) => setSelectedDate(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-2.5 text-sm text-ink outline-none focus:border-teal"
              >
                <option value="">
                  {holidaysQuery.isLoading
                    ? fr
                      ? "Chargement…"
                      : "جاري التحميل…"
                    : availableHolidays.length === 0
                      ? fr
                        ? "Aucun férié disponible (ajoutez-en dans Paramètres)"
                        : "لا توجد عطل متاحة (أضيفوها من الإعدادات)"
                      : fr
                        ? "Choisir une date…"
                        : "اختاروا تاريخًا…"}
                </option>
                {availableHolidays.map((row) => (
                  <option key={row.id} value={row.date}>
                    {formatPortalDate(row.date, locale)} — {localizeHolidayLabel(locale, row)}
                  </option>
                ))}
              </select>
            </label>
            {selectedDate ? (
              <p className="rounded-lg bg-white/80 px-2.5 py-2 text-xs text-ink">
                {fr ? "Prime estimée :" : "المنحة المتوقعة :"}{" "}
                <strong dir="ltr">{formatPortalSalary(dailyRate, locale)}</strong>
              </p>
            ) : null}
            <label className="block text-[11px] font-bold text-ink-soft">
              {fr ? "Note (optionnel)" : "ملاحظة (اختياري)"}
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-2.5 text-sm text-ink outline-none focus:border-teal"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-line px-3 py-2 text-xs font-bold text-ink"
              >
                {fr ? "Annuler" : "إلغاء"}
              </button>
              <button
                type="submit"
                disabled={createMutation.isPending || !selectedDate}
                className="rounded-lg bg-petrol px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
              >
                {createMutation.isPending
                  ? fr
                    ? "Enregistrement…"
                    : "جاري الحفظ…"
                  : fr
                    ? "Enregistrer"
                    : "حفظ"}
              </button>
            </div>
          </form>
        ) : null}

        {sortedItems.length === 0 ? (
          <EmptyState
            message={
              fr
                ? "Aucun jour férié travaillé déclaré."
                : "لا يوجد تصريح عمل في عطلة رسمية."
            }
          />
        ) : (
          <ul className="space-y-1.5">
            {sortedItems.map((row) => {
              const label = holidayLabelByDate.get(row.date);
              return (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">
                      <PortalLtrValue>{formatPortalDate(row.date, locale)}</PortalLtrValue>
                      {label ? (
                        <span className="ms-2 font-medium text-slate-500">{label}</span>
                      ) : null}
                    </p>
                    <p className="text-[11px] text-teal">
                      + <PortalLtrValue>{formatPortalSalary(dailyRate, locale)}</PortalLtrValue>
                      {row.note ? (
                        <span className="ms-2 text-slate-400">— {row.note}</span>
                      ) : null}
                    </p>
                  </div>
                  {canAdd && isPortalSubmissionMutable(row.reviewStatus) ? (
                    <button
                      type="button"
                      onClick={() => setPendingDelete(row)}
                      className={cn(
                        "grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600",
                      )}
                      aria-label={fr ? "Supprimer" : "حذف"}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <PortalDeleteConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={fr ? "Retirer cette déclaration ?" : "إلغاء هذا التصريح؟"}
        description={
          pendingDelete
            ? fr
              ? `Le jour férié du ${formatPortalDate(pendingDelete.date, locale)} ne sera plus compté en double.`
              : `لن يُحتسب يوم ${formatPortalDate(pendingDelete.date, locale)} مضاعفًا.`
            : ""
        }
        confirmLabel={fr ? "Retirer" : "إلغاء"}
        cancelLabel={fr ? "Annuler" : "رجوع"}
        pendingLabel={fr ? "Suppression…" : "جاري الحذف…"}
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
        }}
      />
    </section>
  );
}
