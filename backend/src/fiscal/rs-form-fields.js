import { WITHHOLDING_NATURES } from "./company-catalog.js";
import { getRateScheduleSnapshot } from "./rate-schedule.js";
import {
  FISCAL_RATES_EFFECTIVE_FROM,
  FISCAL_RATES_SOURCE,
  FISCAL_RATES_VERSION,
  RS_ACQUISITION_THRESHOLD_TTC,
  RS_NON_RESIDENT_RATES,
  RS_STATUTORY_RATES,
  RS17_RATES_BY_IS,
  resolveStatutoryRsRate,
} from "./statutory-rates.js";

export const RS_FORM_VERSION = `mensuelle-${FISCAL_RATES_VERSION}-rs`;

export const RS_DEFAULT_RATES = RS_STATUTORY_RATES;

const rateByCode = Object.fromEntries(RS_DEFAULT_RATES.map((item) => [item.code, item]));

export function rsRateMeta(code) {
  return (
    rateByCode[code] || {
      code,
      rate: null,
      mode: "manual_tax",
      label_fr: code,
      legal: "saisie manuelle — nature hors catalogue taux",
    }
  );
}

export { resolveStatutoryRsRate };

export const RS_FIELD_DICTIONARY = [
  {
    field_id: "RS.HEADER.PERIOD",
    page: 6,
    label_fr: "Période (mois/année)",
    label_ar: "الفترة (الشهر/السنة)",
    source: "period",
    unit: "YYYY-MM",
  },
  {
    field_id: "RS.LINES",
    page: 6,
    label_fr: "Lignes de retenue (nature × base × taux)",
    label_ar: "خطوط الاقتطاع (طبيعة × أساس × نسبة)",
    source: "period",
    unit: "lines",
  },
  {
    field_id: "RS.TOTAL.TAX",
    page: 6,
    label_fr: "Total retenues à reverser",
    label_ar: "مجموع الاقتطاعات الواجب دفعها",
    source: "calc",
    unit: "TND",
  },
];

/** Cas pédagogique Alpha — taux statutaires 2026 (sans override). */
export const RS_REFERENCE_CASE_ALPHA = {
  id: "alpha-2026-01-rs-lf2025",
  company_hint: "Alpha Services SARL",
  period: "2026-01",
  assumptions: {
    withholding_collector: true,
    codes: ["RS06", "RS19"],
    rates_used: { RS06: "0.03", RS19: "0.10" },
    legal: "Pratique 2026 — honoraires 3% · loyers 10%",
    rates_version: FISCAL_RATES_VERSION,
  },
  inputs: {
    lines: [
      { code: "RS06", base: "2000.000" },
      { code: "RS19", base: "3000.000" },
    ],
  },
  expected: {
    total_tax: "360.000",
    debt: "360.000",
    line_count: 2,
  },
};

export function rsCatalogPayload() {
  const schedule = getRateScheduleSnapshot();
  return {
    version: RS_FORM_VERSION,
    rates_version: FISCAL_RATES_VERSION,
    effective_from: FISCAL_RATES_EFFECTIVE_FROM,
    source: FISCAL_RATES_SOURCE,
    acquisition_threshold_ttc: RS_ACQUISITION_THRESHOLD_TTC,
    rates_by_is: RS17_RATES_BY_IS,
    non_resident_rates: RS_NON_RESIDENT_RATES,
    natures: WITHHOLDING_NATURES,
    default_rates: RS_DEFAULT_RATES,
    fields: RS_FIELD_DICTIONARY,
    reference_case: RS_REFERENCE_CASE_ALPHA,
    rate_schedule: schedule,
    coverage: schedule.coverage,
  };
}
