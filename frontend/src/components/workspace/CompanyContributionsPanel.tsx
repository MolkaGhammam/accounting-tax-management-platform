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
    title: "فوبرولوس / المساهمة المحلية للتضامن",
    period: "الفترة",
    wage: "كتلة الأجور (فوبرولوس)",
    caLocal: "رقم المعاملات المحلي (TCL)",
    caExport: "رقم المعاملات التصدير (TCL)",
    calculate: "احسب",
    calculating: "جاري الحساب...",
    approve: "اعتماد / قفل",
    approving: "جاري الاعتماد...",
    result: "النتيجة",
    foprolos: "فوبرولوس",
    tcl: "المساهمة المحلية",
    debt: "واجب الدفع",
    notApplicable: "فعّل فوبرولوس أو طريقة TCL في ملف الشركة أولاً.",
    saved: "تم حفظ الحساب.",
    approved: "تم اعتماد الفترة.",
    locked: "الفترة مقفلة.",
    error: "تعذر إتمام العملية.",
  },
  fr: {
    title: "FOPROLOS / TCL",
    period: "Période",
    wage: "Masse salariale (FOPROLOS)",
    caLocal: "CA local (TCL)",
    caExport: "CA export (TCL)",
    calculate: "Calculer",
    calculating: "Calcul...",
    approve: "Approuver / verrouiller",
    approving: "Approbation...",
    result: "Résultat",
    foprolos: "FOPROLOS",
    tcl: "TCL",
    debt: "À payer",
    notApplicable: "Activez FOPROLOS et/ou une méthode TCL sur la fiche société.",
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

export function CompanyContributionsPanel({
  workspaceId,
  foprolosApplicable,
  tclMethod,
}: {
  workspaceId: string;
  foprolosApplicable?: boolean | null;
  tclMethod?: string | null;
}) {
  const { locale } = useI18n();
  const c = copy[locale];
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [wage, setWage] = useState("0.000");
  const [caLocal, setCaLocal] = useState("0.000");
  const [caExport, setCaExport] = useState("0.000");

  const bootstrap = useQuery({
    queryKey: ["workspace-contrib", workspaceId],
    queryFn: () => api.workspaceContributionsBootstrap(workspaceId),
  });

  const applicable =
    (bootstrap.data?.company?.foprolos_applicable ?? Boolean(foprolosApplicable)) ||
    Boolean(bootstrap.data?.company?.tcl_method ?? tclMethod);

  const periodQuery = useQuery({
    queryKey: ["workspace-contrib-period", workspaceId, period],
    queryFn: () => api.workspaceContributionsPeriod(workspaceId, period),
    enabled: Boolean(period) && applicable,
  });

  useEffect(() => {
    const doc = periodQuery.data;
    if (!doc) return;
    setWage(doc.foprolos_wage_base || "0.000");
    setCaLocal(doc.tcl_ca_local || "0.000");
    setCaExport(doc.tcl_ca_export || "0.000");
  }, [periodQuery.data]);

  const invalidateMonthly = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-monthly", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["workspace-contrib", workspaceId] });
  };

  const calculate = useMutation({
    mutationFn: () =>
      api.calculateWorkspaceContributions(workspaceId, period, {
        foprolos_wage_base: wage,
        tcl_ca_local: caLocal,
        tcl_ca_export: caExport,
      }),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-contrib-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.saved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const approve = useMutation({
    mutationFn: () => api.approveWorkspaceContributions(workspaceId, period),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-contrib-period", workspaceId, period], doc);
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
  const locked = doc?.status === "approved" || Boolean(doc?.locked_at);

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <h2 className="font-display text-xl font-extrabold text-ink">{c.title}</h2>
      {locked ? <p className="mt-1 text-xs font-semibold text-amber-700">{c.locked}</p> : null}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={c.period}>
          <input type="month" className={inputClass} value={period} onChange={(e) => setPeriod(e.target.value)} />
        </Field>
        <Field label={c.wage}>
          <input
            className={inputClass}
            dir="ltr"
            value={wage}
            disabled={locked}
            onChange={(e) => setWage(e.target.value)}
          />
        </Field>
        <Field label={c.caLocal}>
          <input
            className={inputClass}
            dir="ltr"
            value={caLocal}
            disabled={locked}
            onChange={(e) => setCaLocal(e.target.value)}
          />
        </Field>
        <Field label={c.caExport}>
          <input
            className={inputClass}
            dir="ltr"
            value={caExport}
            disabled={locked}
            onChange={(e) => setCaExport(e.target.value)}
          />
        </Field>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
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

      {doc?.foprolos_result || doc?.tcl_result ? (
        <div className="mt-6 rounded-[12px] border border-teal/20 bg-teal/5 p-4">
          <h3 className="text-sm font-extrabold text-petrol">{c.result}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {doc.foprolos_result ? (
              <div>
                <p className="text-[11px] font-bold text-ink-soft">
                  {c.foprolos} — {c.debt}
                </p>
                <p className="mt-1 font-semibold text-ink" dir="ltr">
                  {doc.foprolos_result.debt}
                </p>
                <p className="mt-1 text-xs text-ink-soft">{doc.foprolos_result.explanation}</p>
              </div>
            ) : null}
            {doc.tcl_result ? (
              <div>
                <p className="text-[11px] font-bold text-ink-soft">
                  {c.tcl} — {c.debt}
                </p>
                <p className="mt-1 font-semibold text-ink" dir="ltr">
                  {doc.tcl_result.debt}
                </p>
                <p className="mt-1 text-xs text-ink-soft">{doc.tcl_result.explanation}</p>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
