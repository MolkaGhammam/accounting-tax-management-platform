import { CalendarDays, Plus, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { EmptyState, PortalDeleteConfirmDialog } from "@/components/company/portal-ui";
import { api, type CompanyHoliday } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { localizeHolidayLabel } from "@/lib/holiday-labels";
import { formatPortalDate } from "@/lib/portal-format";
import { cn } from "@/lib/utils";

type Props = {
  token: string;
  locale: "ar" | "fr";
};

export function CompanyHolidaysPanel({ token, locale }: Props) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const currentYear = new Date().getFullYear();
  const [year, setYear] = useState(currentYear);
  const [date, setDate] = useState("");
  const [label, setLabel] = useState("");
  const [pendingDelete, setPendingDelete] = useState<CompanyHoliday | null>(null);

  const holidaysQuery = useQuery({
    queryKey: ["portal-holidays", token, year],
    queryFn: () => api.companyPortalHolidays(token, year),
    enabled: Boolean(token),
  });

  const items = useMemo(
    () => [...(holidaysQuery.data?.items || [])].sort((a, b) => a.date.localeCompare(b.date)),
    [holidaysQuery.data?.items],
  );

  const createMutation = useMutation({
    mutationFn: () =>
      api.createCompanyPortalHoliday(token, {
        date,
        label: label.trim(),
      }),
    onSuccess: () => {
      toast.success(fr ? "Jour férié ajouté." : "تمت إضافة العطلة.");
      setDate("");
      setLabel("");
      queryClient.invalidateQueries({ queryKey: ["portal-holidays", token] });
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  const seedMutation = useMutation({
    mutationFn: () => api.seedCompanyPortalHolidays(token, year),
    onSuccess: (data) => {
      toast.success(
        fr
          ? `${data.createdCount} jour(s) férié(s) importé(s) pour ${year}.`
          : `تم استيراد ${data.createdCount} عطلة لسنة ${year}.`,
      );
      queryClient.invalidateQueries({ queryKey: ["portal-holidays", token] });
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteCompanyPortalHoliday(token, id),
    onSuccess: () => {
      toast.success(fr ? "Jour férié supprimé." : "تم حذف العطلة.");
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ["portal-holidays", token] });
    },
    onError: (error) => toast.error(translatePortalApiError(error, locale)),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!date || !label.trim()) {
      toast.message(fr ? "Date et libellé requis." : "التاريخ والاسم مطلوبان.");
      return;
    }
    createMutation.mutate();
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col rounded-xl border border-line bg-white p-3.5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <CalendarDays className="h-4 w-4 text-teal" />
            {fr ? "Jours fériés" : "العطل الرسمية"}
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {fr
              ? "Calendrier entreprise. Un jour travaillé un férié est payé en double (1 × taux journalier en plus)."
              : "تقويم الشركة. العمل في عطلة رسمية يُدفع مضاعفًا (إضافة يوم واحد)."}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setYear((y) => y - 1)}
            className="rounded-lg border border-line px-2 py-1 text-xs font-semibold text-ink hover:bg-surface-2"
          >
            {year - 1}
          </button>
          <span className="min-w-12 text-center text-sm font-bold text-ink">{year}</span>
          <button
            type="button"
            onClick={() => setYear((y) => y + 1)}
            className="rounded-lg border border-line px-2 py-1 text-xs font-semibold text-ink hover:bg-surface-2"
          >
            {year + 1}
          </button>
        </div>
      </div>

      <form
        onSubmit={submit}
        className="mb-3 grid gap-2 rounded-lg border border-line bg-surface-2/40 p-2.5 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto]"
      >
        <LocalizedDateInput
          value={date}
          onChange={(event) => setDate(event.target.value)}
          locale={locale}
          className="h-9 w-full rounded-lg border border-line bg-white px-2 text-xs"
        />
        <input
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          placeholder={fr ? "Libellé (ex. Fête de l'Indépendance)" : "الاسم (مثال: عيد الاستقلال)"}
          className="h-9 w-full min-w-0 rounded-lg border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-teal"
        />
        <div className="flex gap-1.5">
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-petrol px-3 text-xs font-bold text-white disabled:opacity-60 sm:flex-none"
          >
            <Plus className="h-3.5 w-3.5" />
            {fr ? "Ajouter" : "إضافة"}
          </button>
          <button
            type="button"
            disabled={seedMutation.isPending}
            onClick={() => seedMutation.mutate()}
            title={fr ? "Importer les fériés fixes tunisiens" : "استيراد العطل التونسية الثابتة"}
            className="inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-teal/30 bg-teal/10 px-2.5 text-xs font-bold text-teal disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {fr ? "TN" : "تونس"}
          </button>
        </div>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {holidaysQuery.isLoading ? (
          <p className="py-8 text-center text-xs text-slate-400">
            {fr ? "Chargement…" : "جاري التحميل…"}
          </p>
        ) : items.length === 0 ? (
          <EmptyState
            message={
              fr
                ? "Aucun jour férié pour cette année. Ajoutez-en ou importez le calendrier tunisien."
                : "لا توجد عطل لهذه السنة. أضيفوا عطلة أو استوردوا التقويم التونسي."
            }
          />
        ) : (
          <ul className="space-y-1.5">
            {items.map((row) => {
              const displayLabel = localizeHolidayLabel(locale, row);
              return (
              <li
                key={row.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-line px-2.5 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">{displayLabel}</p>
                  <p className="text-[11px] text-slate-500">
                    <PortalLtrValue>{formatPortalDate(row.date, locale)}</PortalLtrValue>
                    {row.source === "seed" ? (
                      <span className="ms-2 rounded-full bg-teal/10 px-1.5 py-0.5 text-[10px] font-bold text-teal">
                        TN
                      </span>
                    ) : null}
                  </p>
                </div>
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
        title={fr ? "Supprimer ce jour férié ?" : "حذف هذه العطلة؟"}
        description={
          pendingDelete
            ? `${localizeHolidayLabel(locale, pendingDelete)} — ${formatPortalDate(pendingDelete.date, locale)}`
            : ""
        }
        confirmLabel={fr ? "Supprimer" : "حذف"}
        cancelLabel={fr ? "Annuler" : "إلغاء"}
        pendingLabel={fr ? "Suppression…" : "جاري الحذف…"}
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
        }}
      />
    </section>
  );
}
