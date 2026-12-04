import { FISCAL_RATES_VERSION, TFP_STATUTORY_RATES } from "./statutory-rates.js";

export const TFP_FORM_VERSION = `mensuelle-${FISCAL_RATES_VERSION}-tfp`;

/** Taux légaux : industrie manufacturière 1 %, autres 2 %. */
export const TFP_RATES = [
  { category: "industry", rate: TFP_STATUTORY_RATES.industry, label_fr: "Industrie manufacturière — 1 %" },
  { category: "other", rate: TFP_STATUTORY_RATES.other, label_fr: "Autres secteurs — 2 %" },
];

export const TFP_FIELD_DICTIONARY = [
  { field_id: "TFP.WAGE.BASE", label_fr: "Masse salariale brute", source: "period", unit: "TND" },
  { field_id: "TFP.TAX", label_fr: "TFP due", source: "calc", unit: "TND", formula: "wage_base * rate" },
  { field_id: "TFP.DEBT", label_fr: "TFP à payer", source: "calc", unit: "TND" },
];

/** Alpha services (hors industrie) : 2 % × 10 000 − 50 = 150. */
export const TFP_REFERENCE_CASE_ALPHA = {
  id: "alpha-2026-01-tfp",
  period: "2026-01",
  assumptions: { category: "other", rate: "0.02", legal: "TFP 2% hors industrie" },
  inputs: { wage_base: "10000.000", rate: "0.02", opening_balance: "50.000" },
  expected: { tax: "200.000", debt: "150.000", credit: "0.000" },
};

export function tfpCatalogPayload() {
  return {
    version: TFP_FORM_VERSION,
    rates_version: FISCAL_RATES_VERSION,
    rates: TFP_RATES,
    fields: TFP_FIELD_DICTIONARY,
    reference_case: TFP_REFERENCE_CASE_ALPHA,
  };
}
