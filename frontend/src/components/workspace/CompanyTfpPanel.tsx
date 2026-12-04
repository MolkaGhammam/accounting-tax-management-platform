import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { api } from "@/lib/api";

const inputClass =
  "h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15";

const copy = {
  ar: {
    title: "التصريح الشهري — الأداء على التكوين المهني",
    period: "الفترة",
    wageBase: "كتلة الأجور الخاضعة",
    ristourne: "خصم التكوين",
    fromPayroll: "من الأجور",
    opening: "متبقي الافتتاح",
    calculate: "احسب",
    calculating: "جاري الحساب...",
    approve: "اعتماد / قفل",
    approving: "جاري الاعتماد...",
    result: "النتيجة",
    tax: "أ.ت.م المستوجبة",
    debt: "المبلغ الواجب دفعه",
    credit: "الرصيد النهائي",
    notApplicable: "الأداء على التكوين المهني غير مفعّل على هذه الشركة.",
    saved: "تم حفظ الحساب.",
    approved: "تم اعتماد الفترة.",
    locked: "الفترة مقفلة.",
    error: "تعذر إتمام العملية.",
  },
  fr: {
    title: "Déclaration mensuelle — TFP",
    period: "Période",
    wageBase: "Masse salariale soumise",
    ristourne: "Ristourne formation",
    fromPayroll: "Depuis la paie",
    opening: "Reliquat d'ouverture",
    calculate: "Calculer",
    calculating: "Calcul...",
    approve: "Approuver / verrouiller",
    approving: "Approbation...",
    result: "Résultat",
    tax: "TFP due",
    debt: "TFP à payer",
    credit: "Crédit final",
    notApplicable: "La TFP n'est pas activée sur cette fiche société.",
    saved: "Calcul enregistré.",
    approved: "Période approuvée.",
    locked: "Période verrouillée.",
    error: "Impossible de finaliser.",
  },
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-xs font-bold text-ink-soft">
      {label}
      <div className="mt-2 font-normal">{children}</div>
    </label>
  );
}

export function CompanyTfpPanel({
  workspaceId,
  tfpApplicable,
}: {
  workspaceId: string;
  tfpApplicable?: boolean | null;
}) {
  const { locale } = useI18n();
  const c = copy[locale];
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [wageBase, setWageBase] = useState("0.000");
  const [trainingCredit, setTrainingCredit] = useState("0.000");

  const bootstrap = useQuery({
    queryKey: ["workspace-tfp", workspaceId],
    queryFn: () => api.workspaceTfpBootstrap(workspaceId),
  });

  const applicable = bootstrap.data?.company?.tfp_applicable ?? Boolean(tfpApplicable);

  const periodQuery = useQuery({
    queryKey: ["workspace-tfp-period", workspaceId, period],
    queryFn: () => api.workspaceTfpPeriod(workspaceId, period),
    enabled: Boolean(period) && applicable,
  });

  useEffect(() => {
    if (periodQuery.data?.wage_base) setWageBase(periodQuery.data.wage_base);
    if ((periodQuery.data as { training_credit?: string } | undefined)?.training_credit) {
      setTrainingCredit(
        (periodQuery.data as { training_credit?: string }).training_credit || "0.000",
      );
    }
  }, [periodQuery.data]);

  const invalidateMonthly = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-monthly", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["workspace-tfp", workspaceId] });
  };

  const calculate = useMutation({
    mutationFn: () =>
      api.calculateWorkspaceTfp(workspaceId, period, {
        wage_base: wageBase,
        training_credit: trainingCredit,
      }),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-tfp-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.saved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const fromPayroll = useMutation({
    mutationFn: () => api.workspacePayrollFiscal(workspaceId, period),
    onSuccess: (data) => {
      setWageBase(data.wage_base || "0.000");
      toast.success(`${c.fromPayroll}: ${data.wage_base}`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const approve = useMutation({
    mutationFn: () => api.approveWorkspaceTfp(workspaceId, period),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-tfp-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.approved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  if (!applicable) {
    return (
      <section className="rounded-[18px] border border-line bg-surface p-5 text-sm text-ink-soft shadow-sm">
        {c.notApplicable}
      </section>
    );
  }

  const doc = periodQuery.data || calculate.data;
  const result = doc?.result;
  const locked = doc?.status === "approved" || Boolean(doc?.locked_at);

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-ink">{c.title}</h2>
          {locked ? <p className="mt-1 text-xs font-semibold text-amber-700">{c.locked}</p> : null}
        </div>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={c.period}>
          <input type="month" className={inputClass} value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Field label={c.wageBase}>
          <input
            className={inputClass}
            dir="ltr"
            disabled={locked}
            value={wageBase}
            onChange={(e) => setWageBase(e.target.value)}
          />
        </Field>
        <Field label={c.ristourne}>
          <input
            className={inputClass}
            dir="ltr"
            disabled={locked}
            value={trainingCredit}
            onChange={(e) => setTrainingCredit(e.target.value)}
          />
        </Field>
        <Field label={c.opening}>
          <input
            className={`${inputClass} bg-surface-2`}
            dir="ltr"
            value={periodQuery.data?.opening_balance || bootstrap.data?.opening_balance || "0.000"}
            readOnly
          />
        </Field>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={fromPayroll.isPending || locked || !period}
          onClick={() => fromPayroll.mutate()}
          className="inline-flex h-11 items-center justify-center rounded-[8px] border border-line px-4 text-sm font-bold text-petrol hover:border-teal disabled:opacity-50"
        >
          {c.fromPayroll}
        </button>
        <button
          type="button"
          disabled={calculate.isPending || locked || !period}
          onClick={() => calculate.mutate()}
          className="inline-flex h-11 items-center justify-center rounded-[8px] bg-petrol px-5 text-sm font-bold text-white hover:bg-teal disabled:opacity-50"
        >
          {calculate.isPending ? c.calculating : c.calculate}
        </button>
        <button
          type="button"
          disabled={approve.isPending || locked || doc?.status !== "calculated"}
          onClick={() => approve.mutate()}
          className="inline-flex h-11 items-center justify-center rounded-[8px] border border-petrol px-5 text-sm font-bold text-petrol hover:bg-teal/10 disabled:opacity-50"
        >
          {approve.isPending ? c.approving : c.approve}
        </button>
      </div>

      {result ? (
        <div className="mt-6 rounded-[12px] border border-teal/20 bg-teal/5 p-4">
          <h3 className="text-sm font-extrabold text-petrol">{c.result}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.tax}</p>
              <p className="mt-1 font-semibold text-ink" dir="ltr">
                {result.tax}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.debt}</p>
              <p className="mt-1 font-semibold text-ink" dir="ltr">
                {result.debt}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.credit}</p>
              <p className="mt-1 font-semibold text-ink" dir="ltr">
                {result.credit}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-6 text-ink-soft" dir="ltr">
            {locale === "ar"
              ? Number(result.debt) > 0
                ? `أ.ت.م ${result.tax} − متبقي الافتتاح ${doc?.opening_balance ?? "0.000"} = واجب الدفع ${result.debt}`
                : `أ.ت.م ${result.tax} − متبقي الافتتاح ${doc?.opening_balance ?? "0.000"} = رصيد ${result.credit}`
              : result.explanation}
          </p>
        </div>
      ) : null}
    </section>
  );
}
