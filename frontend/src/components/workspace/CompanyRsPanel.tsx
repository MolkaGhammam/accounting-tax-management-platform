import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n";
import { api, type FiscalParty, type MonthlyRsLine } from "@/lib/api";
import { getFiscalCopy } from "@/lib/fiscal-i18n";
import { WITHHOLDING_NATURES } from "@/lib/fiscal-catalog";

const inputClass =
  "h-11 w-full rounded-[8px] border border-line bg-surface px-3 text-sm text-ink outline-none transition focus:border-teal focus:ring-2 focus:ring-teal/15";

const copy = {
  ar: {
    title: "التصريح الشهري — الخصم من المورد",
    period: "الفترة",
    lines: "خطوط الاقتطاع",
    code: "الطبيعة",
    base: "الأساس",
    rate: "النسبة",
    tax: "المبلغ المقتطع",
    addLine: "إضافة خط",
    remove: "حذف",
    calculate: "احسب",
    calculating: "جاري الحساب...",
    approve: "اعتماد / قفل",
    approving: "جاري الاعتماد...",
    suggestRs01: "اقتراح من الأجور (RS01+RS03)",
    suggesting: "جاري الاقتراح...",
    nrBand: "شريحة غير مقيم",
    result: "النتيجة",
    total: "مجموع الاقتطاعات",
    debt: "المبلغ الواجب دفعه",
    notCollector: "هذه الشركة غير مصرّح بها كمقتطعة من المورد. فعّل الخيار في ملف الشركة أولاً.",
    rateHint: "النسب الافتراضية من سجل tn-2026-lf2025 — قابلة للتعديل عند الحاجة.",
    manualHint: "هذه الطبيعة تتطلب إدخال المبلغ المقتطع يدوياً.",
    beneficiaryIs: "نسبة ضريبة الشركات للمورد (RS17)",
    party: "الطرف المورد",
    parties: "الأطراف (موردون)",
    partyName: "الاسم",
    partyAdd: "إضافة طرف",
    partyType: "النوع",
    partyIs: "نسبة ضريبة الشركات",
    noParty: "— بدون طرف —",
    taxAuto: "يُحسب تلقائياً",
    taxRequired: "مطلوب",
    saved: "تم حفظ الحساب.",
    approved: "تم اعتماد الفترة.",
    locked: "الفترة مقفلة.",
    suggested: "تم اقتراح RS01 من الأجور. راجع قبل الاعتماد.",
    error: "تعذر إتمام العملية.",
  },
  fr: {
    title: "Déclaration mensuelle — Retenue à la source",
    period: "Période",
    lines: "Lignes de retenue",
    code: "Nature",
    base: "Base",
    rate: "Taux",
    tax: "Montant retenu",
    addLine: "Ajouter une ligne",
    remove: "Retirer",
    calculate: "Calculer",
    calculating: "Calcul...",
    approve: "Approuver / verrouiller",
    approving: "Approbation...",
    suggestRs01: "Suggérer depuis la paie (RS01+RS03)",
    suggesting: "Suggestion...",
    nrBand: "Bande non-résident",
    result: "Résultat",
    total: "Total retenues",
    debt: "Retenue à reverser",
    notCollector:
      "Cette société n'est pas déclarée comme collectrice de retenues. Activez l'option dans la fiche société.",
    rateHint: "Taux défaut catalogue tn-2026-lf2025 — modifiables si justification.",
    manualHint: "Cette nature exige la saisie manuelle du montant retenu.",
    beneficiaryIs: "IS du fournisseur (RS17)",
    party: "Tiers / fournisseur",
    parties: "Tiers (fournisseurs)",
    partyName: "Nom",
    partyAdd: "Ajouter un tiers",
    partyType: "Type",
    partyIs: "Taux IS",
    noParty: "— sans tiers —",
    taxAuto: "calculé auto",
    taxRequired: "requis",
    saved: "Calcul enregistré.",
    approved: "Période approuvée.",
    locked: "Période verrouillée.",
    suggested: "RS01 prérempli depuis la paie. Vérifiez avant déclaration.",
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

function emptyLine(code = "RS06"): MonthlyRsLine {
  return { code, base: "0.000", rate: "0.03" };
}

const IS_OPTION_VALUES = ["10", "20", "35", "40", "pp"] as const;
const NR_OPTION_VALUES = ["15", "20"] as const;

export function CompanyRsPanel({
  workspaceId,
  withholdingCollector,
  withholdingCodes,
}: {
  workspaceId: string;
  withholdingCollector?: boolean | null;
  withholdingCodes?: string[] | null;
}) {
  const { locale } = useI18n();
  const c = copy[locale];
  const f = getFiscalCopy(locale);
  const queryClient = useQueryClient();
  const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
  const [lines, setLines] = useState<MonthlyRsLine[]>([emptyLine()]);
  const [partyName, setPartyName] = useState("");
  const [partyType, setPartyType] = useState<"pm" | "pp">("pm");
  const [partyIs, setPartyIs] = useState("20");

  const bootstrap = useQuery({
    queryKey: ["workspace-rs", workspaceId],
    queryFn: () => api.workspaceRsBootstrap(workspaceId),
  });
  const parties: FiscalParty[] = bootstrap.data?.parties || [];

  const isCollector =
    bootstrap.data?.company?.withholding_collector ?? Boolean(withholdingCollector);
  const catalogNatures =
    (bootstrap.data?.catalog as { natures?: { code: string; label: string }[] } | undefined)?.natures ||
    WITHHOLDING_NATURES;
  const defaults =
    (
      bootstrap.data?.catalog as
        | { default_rates?: { code: string; rate: string | null; mode: string }[] }
        | undefined
    )?.default_rates || [];

  const periodQuery = useQuery({
    queryKey: ["workspace-rs-period", workspaceId, period],
    queryFn: () => api.workspaceRsPeriod(workspaceId, period),
    enabled: Boolean(period) && isCollector,
  });

  useEffect(() => {
    const doc = periodQuery.data;
    if (!doc?.lines?.length) return;
    setLines(
      doc.lines.map((line) => ({
        code: line.code,
        base: line.base || "0.000",
        rate: line.rate,
        tax: line.tax,
        beneficiary_is: line.beneficiary_is || undefined,
        nr_band: line.nr_band || undefined,
        party_id: line.party_id || undefined,
      })),
    );
  }, [periodQuery.data]);

  const createParty = useMutation({
    mutationFn: () =>
      api.createWorkspaceFiscalParty(workspaceId, {
        name: partyName,
        person_type: partyType,
        is_rate: partyType === "pm" ? partyIs : null,
        resident: true,
      }),
    onSuccess: () => {
      setPartyName("");
      queryClient.invalidateQueries({ queryKey: ["workspace-rs", workspaceId] });
      toast.success(c.saved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const invalidateMonthly = () => {
    queryClient.invalidateQueries({ queryKey: ["workspace-monthly", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["workspace-rs", workspaceId] });
  };

  const calculate = useMutation({
    mutationFn: () => api.calculateWorkspaceRs(workspaceId, period, { lines }),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-rs-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.saved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const approve = useMutation({
    mutationFn: () => api.approveWorkspaceRs(workspaceId, period),
    onSuccess: (doc) => {
      queryClient.setQueryData(["workspace-rs-period", workspaceId, period], doc);
      invalidateMonthly();
      toast.success(c.approved);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  const suggestRs01 = useMutation({
    mutationFn: () => api.suggestWorkspaceRs01(workspaceId, period),
    onSuccess: (data) => {
      const rs01Tax = data.rs01?.suggested_tax || data.suggested_tax || "0.000";
      const rs03Tax = data.rs03?.suggested_tax || "0.000";
      setLines((prev) => {
        const others = prev.filter((line) => line.code !== "RS01" && line.code !== "RS03");
        const next = [
          ...others,
          { code: "RS01", base: "0.000", rate: null, tax: rs01Tax },
        ];
        if (Number(rs03Tax) > 0) {
          next.push({ code: "RS03", base: "0.000", rate: null, tax: rs03Tax });
        }
        return next;
      });
      toast.success(
        data.employee_count > 0
          ? `${c.suggested} RS01=${rs01Tax}${Number(rs03Tax) > 0 ? ` · RS03=${rs03Tax}` : ""}`
          : c.suggested,
      );
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : c.error),
  });

  if (!isCollector) {
    return (
      <section className="rounded-[18px] border border-line bg-surface p-5 text-sm text-ink-soft shadow-sm">
        {c.notCollector}
      </section>
    );
  }

  const doc = periodQuery.data || calculate.data;
  const result = doc?.result;
  const locked = doc?.status === "approved" || Boolean((doc as { locked_at?: string | null } | undefined)?.locked_at);
  const allOptions = catalogNatures.map((item) => ({
    code: item.code,
    label: f.withholding[item.code] || item.label,
  }));

  function natureLabel(code: string) {
    return f.withholding[code] || catalogNatures.find((item) => item.code === code)?.label || code;
  }

  function updateLine(index: number, patch: Partial<MonthlyRsLine>) {
    setLines((prev) =>
      prev.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        if (patch.code) {
          const meta = defaults.find((item) => item.code === patch.code) as
            | {
                code: string;
                rate: string | null;
                mode: string;
                default_is?: string;
                rates_by_is?: Record<string, string>;
              }
            | undefined;
          if (meta?.mode === "rate" && meta.rate) {
            next.rate = meta.rate;
            next.tax = undefined;
            next.beneficiary_is = undefined;
          } else if (meta?.mode === "rate_by_is") {
            const isKey = next.beneficiary_is || meta.default_is || "35";
            next.beneficiary_is = isKey;
            next.rate = meta.rates_by_is?.[isKey] || "0.015";
            next.tax = undefined;
            next.nr_band = undefined;
          } else if (meta?.mode === "rate_nr") {
            const band = next.nr_band || meta.default_nr_band || "15";
            next.nr_band = band;
            next.rate = (meta as { rates_nr?: Record<string, string> }).rates_nr?.[band] || "0.15";
            next.tax = undefined;
            next.beneficiary_is = undefined;
          } else if (meta?.mode === "manual_tax") {
            next.rate = null;
            next.tax = next.tax || "0.000";
            next.beneficiary_is = undefined;
            next.nr_band = undefined;
          }
        }
        if (patch.beneficiary_is) {
          const meta = defaults.find((item) => item.code === line.code) as
            | { rates_by_is?: Record<string, string> }
            | undefined;
          const isKey = String(patch.beneficiary_is);
          if (meta?.rates_by_is?.[isKey]) next.rate = meta.rates_by_is[isKey];
        }
        if (patch.nr_band) {
          const meta = defaults.find((item) => item.code === line.code) as
            | { rates_nr?: Record<string, string> }
            | undefined;
          const band = String(patch.nr_band);
          if (meta?.rates_nr?.[band]) next.rate = meta.rates_nr[band];
        }
        if (patch.party_id !== undefined) {
          const party = parties.find((p) => p.id === patch.party_id);
          if (party) {
            if (party.person_type === "pp") next.beneficiary_is = "pp";
            else if (party.is_rate) next.beneficiary_is = party.is_rate;
            if (!party.resident) next.nr_band = party.nr_band || "15";
          } else {
            next.party_id = null;
          }
        }
        return next;
      }),
    );
  }

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-ink">{c.title}</h2>
          <p className="mt-1 text-xs text-ink-soft">{c.rateHint}</p>
          {locked ? <p className="mt-1 text-xs font-semibold text-amber-700">{c.locked}</p> : null}
        </div>
      </div>

      <div className="mt-5 max-w-xs">
        <Field label={c.period}>
          <input
            type="month"
            className={inputClass}
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          />
        </Field>
      </div>

      <div className="mt-5 rounded-[12px] border border-line/80 bg-canvas/40 p-4">
        <h3 className="text-sm font-extrabold text-petrol">{c.parties}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={c.partyName}>
            <input
              className={inputClass}
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              disabled={locked}
            />
          </Field>
          <Field label={c.partyType}>
            <select
              className={inputClass}
              value={partyType}
              disabled={locked}
              onChange={(e) => setPartyType(e.target.value as "pm" | "pp")}
            >
              <option value="pm">{f.personTypePm}</option>
              <option value="pp">{f.personTypePp}</option>
            </select>
          </Field>
          {partyType === "pm" ? (
            <Field label={c.partyIs}>
              <select
                className={inputClass}
                value={partyIs}
                disabled={locked}
                onChange={(e) => setPartyIs(e.target.value)}
              >
                <option value="10">10 %</option>
                <option value="20">20 %</option>
                <option value="35">35 %</option>
                <option value="40">40 %</option>
              </select>
            </Field>
          ) : null}
          <div className="flex items-end">
            <button
              type="button"
              disabled={locked || createParty.isPending || !partyName.trim()}
              onClick={() => createParty.mutate()}
              className="h-11 w-full rounded-[8px] border border-petrol px-3 text-xs font-bold text-petrol hover:bg-teal/10 disabled:opacity-50"
            >
              {c.partyAdd}
            </button>
          </div>
        </div>
        {parties.length ? (
          <p className="mt-2 text-xs text-ink-soft" dir="ltr">
            {parties.map((p) => p.name).join(" · ")}
          </p>
        ) : null}
      </div>

      <div className="mt-5">
        <h3 className="text-sm font-extrabold text-petrol">{c.lines}</h3>
        <div className="mt-3 space-y-3">
          {lines.map((line, index) => {
            const meta = defaults.find((item) => item.code === line.code) as
              | { mode?: string }
              | undefined;
            const manual = meta?.mode === "manual_tax";
            const byIs = meta?.mode === "rate_by_is" || line.code === "RS17";
            const byNr =
              meta?.mode === "rate_nr" ||
              line.code === "RS02" ||
              line.code === "RS23" ||
              line.code === "RS24";
            return (
              <div
                key={`${line.code}-${index}`}
                className="grid gap-3 rounded-[12px] border border-line/80 bg-canvas/40 p-3 sm:grid-cols-2 lg:grid-cols-6"
              >
                <Field label={c.party}>
                  <select
                    className={inputClass}
                    value={line.party_id || ""}
                    disabled={locked}
                    onChange={(event) =>
                      updateLine(index, { party_id: event.target.value || null })
                    }
                  >
                    <option value="">{c.noParty}</option>
                    {parties.map((party) => (
                      <option key={party.id} value={party.id}>
                        {party.name}
                        {party.is_rate ? f.partyIsSuffix(party.is_rate) : ""}
                        {party.person_type === "pp" ? f.partyPpSuffix : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={c.code}>
                  <select
                    className={inputClass}
                    value={line.code}
                    disabled={locked}
                    onChange={(event) => updateLine(index, { code: event.target.value })}
                  >
                    {allOptions.map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.code} — {item.label}
                      </option>
                    ))}
                    {!allOptions.some((item) => item.code === line.code) ? (
                      <option value={line.code}>
                        {line.code} — {natureLabel(line.code)}
                      </option>
                    ) : null}
                  </select>
                </Field>
                <Field label={c.base}>
                  <input
                    className={inputClass}
                    dir="ltr"
                    disabled={locked}
                    value={line.base || ""}
                    onChange={(event) => updateLine(index, { base: event.target.value })}
                  />
                </Field>
                {byIs ? (
                  <Field label={c.beneficiaryIs}>
                    <select
                      className={inputClass}
                      disabled={locked}
                      value={line.beneficiary_is || "35"}
                      onChange={(event) =>
                        updateLine(index, { beneficiary_is: event.target.value })
                      }
                    >
                      {IS_OPTION_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {f.isRateOptions[value] || value}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                {byNr ? (
                  <Field label={c.nrBand}>
                    <select
                      className={inputClass}
                      disabled={locked}
                      value={line.nr_band || "15"}
                      onChange={(event) => updateLine(index, { nr_band: event.target.value })}
                    >
                      {NR_OPTION_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {f.nrBandOptions[value] || value}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                <Field label={c.rate}>
                  <input
                    className={inputClass}
                    dir="ltr"
                    disabled={manual || locked}
                    value={line.rate || ""}
                    onChange={(event) => updateLine(index, { rate: event.target.value })}
                    placeholder={manual ? "—" : "0.03"}
                  />
                </Field>
                <Field label={c.tax}>
                  <input
                    className={inputClass}
                    dir="ltr"
                    disabled={locked}
                    value={line.tax || ""}
                    onChange={(event) => updateLine(index, { tax: event.target.value })}
                    placeholder={manual ? c.taxRequired : c.taxAuto}
                  />
                </Field>
                <div className="flex flex-col justify-end gap-1">
                  {manual ? <p className="text-[10px] text-amber-700">{c.manualHint}</p> : null}
                  <button
                    type="button"
                    className="h-11 w-full rounded-[8px] border border-line text-xs font-bold text-ink-soft hover:border-coral hover:text-coral"
                    onClick={() => setLines((prev) => prev.filter((_, i) => i !== index))}
                    disabled={lines.length <= 1 || locked}
                  >
                    {c.remove}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="h-9 rounded-[8px] border border-dashed border-line px-3 text-xs font-bold text-petrol hover:border-teal"
            disabled={locked}
            onClick={() => {
              const preferred = withholdingCodes?.[0] || allOptions[0]?.code || "RS06";
              const meta = defaults.find((item) => item.code === preferred);
              setLines((prev) => [
                ...prev,
                {
                  code: preferred,
                  base: "0.000",
                  rate: meta?.rate ?? "0.05",
                  tax: meta?.mode === "manual_tax" ? "0.000" : undefined,
                },
              ]);
            }}
          >
            {c.addLine}
          </button>
          <button
            type="button"
            className="h-9 rounded-[8px] border border-line px-3 text-xs font-bold text-petrol hover:border-teal"
            disabled={suggestRs01.isPending || locked || !period}
            onClick={() => suggestRs01.mutate()}
          >
            {suggestRs01.isPending ? c.suggesting : c.suggestRs01}
          </button>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={calculate.isPending || locked || !period || lines.length === 0}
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
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.total}</p>
              <p className="mt-1 font-semibold text-ink" dir="ltr">
                {result.total_tax}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-bold text-ink-soft">{c.debt}</p>
              <p className="mt-1 font-semibold text-ink" dir="ltr">
                {result.debt}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-6 text-ink-soft" dir="ltr">
            {locale === "ar"
              ? `مجموع الاقتطاعات ${result.total_tax} = المبلغ الواجب دفعه ${result.debt}`
              : result.explanation}
          </p>
        </div>
      ) : null}
    </section>
  );
}
