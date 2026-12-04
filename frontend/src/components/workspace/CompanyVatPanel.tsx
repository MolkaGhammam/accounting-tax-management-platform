import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";

const inputClass =
  "h-10 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15 disabled:bg-surface-2";

const copy = {
  ar: {
    title: "الأداء على القيمة المضافة",
    period: "الفترة",
    sales: "المبيعات (دون أ.ق.م)",
    purchases: "القابل للطرح",
    sales7: "7 %",
    sales13: "13 %",
    sales19: "19 %",
    salesExport: "تصدير 0 %",
    purchasesLocal: "محلي",
    purchasesImport: "توريد",
    opening: "رصيد منقول",
    calculate: "احسب",
    calculating: "جاري الحساب...",
    approve: "اعتماد",
    approving: "جاري الاعتماد...",
    result: "النتيجة",
    taxDue: "مستوجب",
    deductions: "قابل للطرح",
    debt: "واجب الدفع",
    credit: "رصيد",
    notSubject: "هذه الشركة غير خاضعة للأداء على القيمة المضافة.",
    cardCode: "رمز",
    inconsistent: "رمز البطاقة والوضع غير متوافقين.",
    locked: "الفترة مقفلة.",
    prorata: "نسبة جزئية",
    saved: "تم الحفظ.",
    approved: "تم الاعتماد.",
    error: "تعذر إتمام العملية.",
  },
  fr: {
    title: "TVA mensuelle",
    period: "Période",
    sales: "Ventes HT",
    purchases: "Déductions",
    sales7: "7 %",
    sales13: "13 %",
    sales19: "19 %",
    salesExport: "Export 0 %",
    purchasesLocal: "Local",
    purchasesImport: "Import",
    opening: "Crédit reporté",
    calculate: "Calculer",
    calculating: "Calcul...",
    approve: "Approuver",
    approving: "…",
    result: "Résultat",
    taxDue: "Collectée",
    deductions: "Déductible",
    debt: "À payer",
    credit: "Crédit",
    notSubject: "Société non assujettie à la TVA.",
    cardCode: "Code",
    inconsistent: "Code carte et statut TVA incompatibles.",
    locked: "Période verrouillée.",
    prorata: "Prorata",
    saved: "Enregistré.",
    approved: "Approuvé.",
    error: "Impossible de finaliser.",
  },
};

type FormState = {
  sales_base_7: string;
  sales_base_13: string;
  sales_base_19: string;
  sales_base_export_0: string;
  purchases_local_tax: string;
  purchases_import_tax: string;
  opening_credit: string;
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-semibold text-ink-soft">
      {label}
      <div className="mt-1.5 font-normal">{children}</div>
    </label>
  );
}

export function CompanyVatPanel({
  workspaceId,
  vatStatus,
  vatCode,
}: {
  workspaceId: string;
  vatStatus?: string | null;
  vatCode?: string | null;
}) {
  const { locale } = useI18n();
  const c = copy[locale];
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [form, setForm] = useState<FormState>({
    sales_base_7: "0.000",
    sales_base_13: "0.000",
    sales_base_19: "0.000",
    sales_base_export_0: "0.000",
    purchases_local_tax: "0.000",
    purchases_import_tax: "0.000",
    opening_credit: "0.000",
  });

  const bootstrap = useQuery({
    queryKey: ["workspace-vat", workspaceId],
    queryFn: () => api.workspaceVatBootstrap(workspaceId),
  });

  const resolvedStatus = bootstrap.data?.company?.vat_status || vatStatus;
  const resolvedCode = bootstrap.data?.company?.vat_code || vatCode;
  const notSubject =
    resolvedStatus === "not_subject" || resolvedCode === "B" || resolvedCode === "N";
  const inconsistent =
    (resolvedCode === "A" && resolvedStatus === "not_subject") ||
    (resolvedCode === "B" && resolvedStatus === "subject") ||
    (resolvedCode === "P" && resolvedStatus === "not_subject");

  const periodQuery = useQuery({
    queryKey: ["workspace-vat-period", workspaceId, period],
    queryFn: () => api.workspaceVatPeriod(workspaceId, period),
    enabled: Boolean(period) && !notSubject,
  });

  useEffect(() => {
    const doc = periodQuery.data;
    if (!doc) return;
    setForm({
      sales_base_7: doc.sales_base_7 || "0.000",
      sales_base_13: doc.sales_base_13 || "0.000",
      sales_base_19: doc.sales_base_19 || "0.000",
      sales_base_export_0:
        (doc as { sales_base_export_0?: string }).sales_base_export_0 || "0.000",
      purchases_local_tax: doc.purchases_local_tax || "0.000",
      purchases_import_tax: doc.purchases_import_tax || "0.000",
      opening_credit: doc.opening_credit || bootstrap.data?.opening_credit || "0.000",
    });
  }, [periodQuery.data, bootstrap.data?.opening_credit]);

  const invalidateMonthly = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-monthly", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["workspace-vat", workspaceId] });
  };

  const calculate = useMutation({
    mutationFn: () =>
      api.calculateWorkspaceVat(workspaceId, period, {
        sales_base_7: form.sales_base_7,
        sales_base_13: form.sales_base_13,
        sales_base_19: form.sales_base_19,
        sales_base_export_0: form.sales_base_export_0,
        purchases_local_tax: form.purchases_local_tax,
        purchases_import_tax: form.purchases_import_tax,
      }),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-vat-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.saved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const approve = useMutation({
    mutationFn: () => api.approveWorkspaceVat(workspaceId, period),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-vat-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.approved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const isPartial = resolvedStatus === "partial" || resolvedCode === "P";
  const companyProrata =
    (bootstrap.data?.company as { prorata_current?: string | null } | undefined)?.prorata_current ||
    null;

  if (notSubject) {
    return (
      <section className="rounded-[14px] border border-line bg-surface p-5 text-sm text-ink-soft">
        {c.notSubject}
        {resolvedCode ? (
          <span className="ms-2 font-semibold text-ink">
            {c.cardCode} {resolvedCode}
          </span>
        ) : null}
      </section>
    );
  }

  const doc = periodQuery.data || calculate.data;
  const result = doc?.result;
  const locked =
    doc?.status === "approved" ||
    Boolean((doc as { locked_at?: string | null } | undefined)?.locked_at);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="font-display text-lg font-extrabold text-ink">{c.title}</h2>
          {resolvedCode ? (
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-bold text-petrol">
              {c.cardCode} {resolvedCode}
            </span>
          ) : null}
          {isPartial && companyProrata ? (
            <span className="text-xs font-semibold text-ink-soft">
              {c.prorata} {companyProrata}
            </span>
          ) : null}
          {locked ? (
            <span className="text-xs font-semibold text-amber-700">{c.locked}</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            className={`${inputClass} w-[10.5rem]`}
            value={period}
            aria-label={c.period}
            onChange={(event) => setPeriod(event.target.value)}
          />
        </div>
      </div>

      {inconsistent ? (
        <p className="text-xs font-semibold text-amber-700">{c.inconsistent}</p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-[14px] border border-line bg-surface p-4">
          <h3 className="text-sm font-extrabold text-petrol">{c.sales}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={c.sales7}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.sales_base_7}
                onChange={(e) => setForm({ ...form, sales_base_7: e.target.value })}
              />
            </Field>
            <Field label={c.sales13}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.sales_base_13}
                onChange={(e) => setForm({ ...form, sales_base_13: e.target.value })}
              />
            </Field>
            <Field label={c.sales19}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.sales_base_19}
                onChange={(e) => setForm({ ...form, sales_base_19: e.target.value })}
              />
            </Field>
            <Field label={c.salesExport}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.sales_base_export_0}
                onChange={(e) => setForm({ ...form, sales_base_export_0: e.target.value })}
              />
            </Field>
          </div>
        </div>

        <div className="rounded-[14px] border border-line bg-surface p-4">
          <h3 className="text-sm font-extrabold text-petrol">{c.purchases}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label={c.purchasesLocal}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.purchases_local_tax}
                onChange={(e) => setForm({ ...form, purchases_local_tax: e.target.value })}
              />
            </Field>
            <Field label={c.purchasesImport}>
              <input
                className={inputClass}
                dir="ltr"
                disabled={locked}
                value={form.purchases_import_tax}
                onChange={(e) => setForm({ ...form, purchases_import_tax: e.target.value })}
              />
            </Field>
            <Field label={c.opening}>
              <input className={inputClass} dir="ltr" value={form.opening_credit} readOnly />
            </Field>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={calculate.isPending || locked || !period}
          onClick={() => calculate.mutate()}
          className="inline-flex h-10 items-center justify-center rounded-[8px] bg-petrol px-5 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
        >
          {calculate.isPending ? c.calculating : c.calculate}
        </button>
        <button
          type="button"
          disabled={approve.isPending || locked || doc?.status !== "calculated"}
          onClick={() => approve.mutate()}
          className="inline-flex h-10 items-center justify-center rounded-[8px] border border-petrol px-4 text-sm font-bold text-petrol hover:bg-teal/10 disabled:opacity-50"
        >
          {approve.isPending ? c.approving : c.approve}
        </button>
      </div>

      {result ? (
        <div className="rounded-[14px] border border-teal/25 bg-teal/5 p-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.taxDue}</p>
              <p className="mt-1 text-lg font-extrabold text-ink" dir="ltr">
                {result.tax_due}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.deductions}</p>
              <p className="mt-1 text-lg font-extrabold text-ink" dir="ltr">
                {result.deductions}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.debt}</p>
              <p className="mt-1 text-lg font-extrabold text-petrol" dir="ltr">
                {result.debt}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.credit}</p>
              <p className="mt-1 text-lg font-extrabold text-ink" dir="ltr">
                {result.credit}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 text-ink-soft" dir="ltr">
            {locale === "ar"
              ? Number(result.debt) > 0
                ? `الأداء المستوجب ${result.tax_due} − القابل للطرح ${result.deductions} − الرصيد المنقول ${form.opening_credit} = واجب الدفع ${result.debt}`
                : `الأداء المستوجب ${result.tax_due} − القابل للطرح ${result.deductions} − الرصيد المنقول ${form.opening_credit} = رصيد ${result.credit}`
              : result.explanation}
          </p>
        </div>
      ) : null}
    </section>
  );
}
