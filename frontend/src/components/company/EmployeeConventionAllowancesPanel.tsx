import { Gift, Loader2, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FiscalCombobox } from "@/components/ui/fiscal-combobox";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type Props = {
  employeeId: string;
  locale: "ar" | "fr";
  className?: string;
  /** Portail société : token + API company-portal. */
  portalToken?: string | null;
  canManage?: boolean;
};

export function EmployeeConventionAllowancesPanel({
  employeeId,
  locale,
  className,
  portalToken = null,
  canManage = true,
}: Props) {
  const fr = locale === "fr";
  const queryClient = useQueryClient();
  const [selectedKey, setSelectedKey] = useState("");
  const portal = Boolean(portalToken);
  const qk = portal
    ? ["portal-convention-allowances", portalToken, employeeId]
    : ["employee-convention-allowances", employeeId];
  const ck = portal
    ? ["portal-convention-catalogue", portalToken, employeeId]
    : ["employee-convention-catalogue", employeeId];

  const assignmentsQuery = useQuery({
    queryKey: qk,
    queryFn: () =>
      portal
        ? api.companyPortalEmployeeConventionAllowances(portalToken!, employeeId)
        : api.employeeConventionAllowances(employeeId),
  });

  const catalogueQuery = useQuery({
    queryKey: ck,
    queryFn: () =>
      portal
        ? api.companyPortalEmployeeConventionCatalogue(portalToken!, employeeId, true)
        : api.employeeConventionCatalogue(employeeId, true),
  });

  const assignedKeys = useMemo(
    () => new Set((assignmentsQuery.data?.assignments || []).map((row) => row.allowanceKey)),
    [assignmentsQuery.data?.assignments],
  );

  const catalogueOptions = useMemo(
    () =>
      (catalogueQuery.data?.allowances || [])
        .filter((row) => !assignedKeys.has(row.key))
        .map((row) => ({
          value: row.key,
          label: row.name,
          hint:
            row.suggestedAmount != null
              ? `${Number(row.suggestedAmount).toFixed(3)} DT`
              : row.needsReview
                ? fr
                  ? "À revoir"
                  : "للمراجعة"
                : undefined,
          keywords: `${row.name} ${row.key} ${row.chapterTitle || ""}`,
        })),
    [assignedKeys, catalogueQuery.data?.allowances, fr],
  );

  const assignMutation = useMutation({
    mutationFn: () =>
      portal
        ? api.companyPortalAssignConventionAllowance(portalToken!, employeeId, {
            allowanceKey: selectedKey,
            enabled: true,
          })
        : api.assignEmployeeConventionAllowance(employeeId, {
            allowanceKey: selectedKey,
            enabled: true,
          }),
    onSuccess: () => {
      setSelectedKey("");
      toast.success(fr ? "Prime ajoutée" : "تمت إضافة المنحة");
      queryClient.invalidateQueries({ queryKey: qk });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : fr ? "Erreur" : "خطأ"),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      portal
        ? api.companyPortalAssignConventionAllowance(portalToken!, employeeId, {
            allowanceKey:
              assignmentsQuery.data?.assignments.find((row) => row.id === id)?.allowanceKey || "",
            enabled,
          })
        : api.updateEmployeeConventionAllowance(employeeId, id, { enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : fr ? "Erreur" : "خطأ"),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) =>
      portal
        ? api.companyPortalRemoveConventionAllowance(portalToken!, employeeId, id)
        : api.removeEmployeeConventionAllowance(employeeId, id),
    onSuccess: () => {
      toast.success(fr ? "Prime retirée" : "تمت إزالة المنحة");
      queryClient.invalidateQueries({ queryKey: qk });
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : fr ? "Erreur" : "خطأ"),
  });

  const agreementSlug = assignmentsQuery.data?.agreementSlug || catalogueQuery.data?.agreementSlug;
  const assignments = assignmentsQuery.data?.assignments || [];
  const previewTotal = assignmentsQuery.data?.monthlyPreviewTotal ?? 0;

  return (
    <section className={cn("rounded-[18px] border border-line bg-surface p-4 shadow-sm sm:p-5", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Gift className="h-4 w-4 text-teal" />
            <h2 className="text-sm font-extrabold text-ink">
              {fr ? "Primes de la convention" : "منح الاتفاقية المشتركة"}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-5 text-ink-soft">
            {fr
              ? "Activez les primes du catalogue sans les ressaisir chaque mois. Elles alimentent automatiquement la fiche de paie."
              : "فعّل منح الكتالوج دون إعادة إدخالها كل شهر. تُحسب تلقائياً في ورقة الخلاص."}
          </p>
          {agreementSlug ? (
            <p className="mt-1 text-[11px] font-semibold text-petrol" dir="auto">
              {agreementSlug}
            </p>
          ) : (
            <p className="mt-1 text-[11px] font-semibold text-amber-700">
              {fr
                ? "Aucune convention collective sur la société."
                : "لا توجد اتفاقية مشتركة على الشركة."}
            </p>
          )}
        </div>
        <div className="rounded-[10px] border border-teal/20 bg-teal/5 px-3 py-2 text-end">
          <p className="text-[10px] font-bold uppercase tracking-wide text-ink-soft">
            {fr ? "Aperçu mensuel" : "تقدير شهري"}
          </p>
          <p className="text-sm font-extrabold text-petrol" dir="ltr">
            {Number(previewTotal).toFixed(3)} DT
          </p>
        </div>
      </div>

      {canManage ? (
        <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_auto]">
          <FiscalCombobox
            value={selectedKey}
            onChange={setSelectedKey}
            options={catalogueOptions}
            placeholder={fr ? "Choisir une prime du catalogue" : "اختر منحة من الكتالوج"}
            searchPlaceholder={fr ? "Rechercher une prime…" : "ابحث عن منحة…"}
            emptyLabel={
              !agreementSlug
                ? fr
                  ? "Convention manquante"
                  : "الاتفاقية غير محددة"
                : fr
                  ? "Aucune prime disponible"
                  : "لا توجد منح متاحة"
            }
            disabled={!agreementSlug || catalogueQuery.isLoading}
          />
          <button
            type="button"
            disabled={!selectedKey || assignMutation.isPending}
            onClick={() => assignMutation.mutate()}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-[8px] bg-petrol px-4 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
          >
            {assignMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            {fr ? "Ajouter" : "إضافة"}
          </button>
        </div>
      ) : null}

      {assignmentsQuery.isLoading ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-ink-soft">
          <Loader2 className="h-4 w-4 animate-spin" />
          {fr ? "Chargement…" : "جاري التحميل…"}
        </div>
      ) : assignments.length === 0 ? (
        <p className="mt-4 rounded-[12px] border border-dashed border-line bg-surface-2 px-4 py-6 text-center text-sm text-ink-soft">
          {fr
            ? "Aucune prime de convention activée pour ce salarié."
            : "لا توجد منح اتفاقية مفعّلة لهذا الأجير."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-[12px] border border-line">
          {assignments.map((row) => (
            <li
              key={row.id}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink" dir="auto">
                  {row.allowance?.name || row.allowanceKey}
                </p>
                <p className="mt-0.5 text-xs text-ink-soft" dir="ltr">
                  {row.suggestedAmount != null
                    ? `${Number(row.suggestedAmount).toFixed(3)} DT`
                    : fr
                      ? "Montant à préciser"
                      : "المبلغ غير محدد"}
                  {row.allowance?.periodicity ? ` · ${row.allowance.periodicity}` : ""}
                </p>
              </div>
              {canManage ? (
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(event) =>
                        toggleMutation.mutate({ id: row.id, enabled: event.target.checked })
                      }
                    />
                    {fr ? "Active" : "مفعّلة"}
                  </label>
                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(row.id)}
                    className="grid h-8 w-8 place-items-center rounded-[8px] border border-rose-200 text-rose-700 hover:bg-rose-50"
                    aria-label={fr ? "Retirer" : "إزالة"}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <span className="text-xs font-semibold text-ink-soft">
                  {row.enabled ? (fr ? "Active" : "مفعّلة") : fr ? "Inactive" : "غير مفعّلة"}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
