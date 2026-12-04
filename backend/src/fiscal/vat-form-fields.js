import { FISCAL_RATES_VERSION, VAT_STATUTORY_RATES } from "./statutory-rates.js";

/** Dictionnaire des cases TVA du formulaire mensuel (mensuelle2026, p. 5-6, 10). */
export const VAT_FORM_VERSION = `mensuelle-${FISCAL_RATES_VERSION}-vat`;

/** Taux imprimés sur le formulaire — source unique statutory-rates. */
export const VAT_RATES = [
  { code: "0", rate: VAT_STATUTORY_RATES["0"], label_fr: "0 % export", label_ar: "0 % تصدير" },
  { code: "7", rate: VAT_STATUTORY_RATES["7"], label_fr: "7 %", label_ar: "7 %" },
  { code: "13", rate: VAT_STATUTORY_RATES["13"], label_fr: "13 %", label_ar: "13 %" },
  { code: "19", rate: VAT_STATUTORY_RATES["19"], label_fr: "19 %", label_ar: "19 %" },
];

/**
 * Cases TVA V1 couvertes par le moteur.
 * source: company = fiche ; period = saisie du mois ; opening = soldes de reprise ; calc = moteur.
 */
export const VAT_FIELD_DICTIONARY = [
  {
    field_id: "VAT.HEADER.PERIOD",
    page: 1,
    label_fr: "Période (mois/année)",
    label_ar: "الفترة (الشهر/السنة)",
    source: "period",
    unit: "YYYY-MM",
  },
  {
    field_id: "VAT.SALES.BASE.7",
    page: 5,
    label_fr: "Chiffre d'affaires HT — 7 %",
    label_ar: "رقم المعاملات دون أ.ق.م — 7 %",
    source: "period",
    unit: "TND",
  },
  {
    field_id: "VAT.SALES.BASE.13",
    page: 5,
    label_fr: "Chiffre d'affaires HT — 13 %",
    label_ar: "رقم المعاملات دون أ.ق.م — 13 %",
    source: "period",
    unit: "TND",
  },
  {
    field_id: "VAT.SALES.BASE.19",
    page: 5,
    label_fr: "Chiffre d'affaires HT — 19 %",
    label_ar: "رقم المعاملات دون أ.ق.م — 19 %",
    source: "period",
    unit: "TND",
  },
  {
    field_id: "VAT.SALES.TAX.DUE",
    page: 5,
    label_fr: "TVA collectée (due)",
    label_ar: "الأداء المستوجب",
    source: "calc",
    unit: "TND",
    formula: "sum(base_k * rate_k)",
  },
  {
    field_id: "VAT.PURCHASES.LOCAL.TAX",
    page: 5,
    label_fr: "TVA sur achats locaux déductible",
    label_ar: "أ.ق.م المقتطعة على المشتريات المحلية",
    source: "period",
    unit: "TND",
  },
  {
    field_id: "VAT.PURCHASES.IMPORT.TAX",
    page: 5,
    label_fr: "TVA sur achats importés déductible",
    label_ar: "أ.ق.م المقتطعة على المشتريات المورّدة",
    source: "period",
    unit: "TND",
  },
  {
    field_id: "VAT.DEDUCTIONS.TOTAL",
    page: 5,
    label_fr: "Total TVA déductible",
    label_ar: "مجموع الأداء القابل للطرح",
    source: "calc",
    unit: "TND",
    formula: "local + import",
  },
  {
    field_id: "VAT.CREDIT.OPENING",
    page: 5,
    label_fr: "Crédit TVA reporté (reprise)",
    label_ar: "الرصيد المنقول",
    source: "opening",
    unit: "TND",
  },
  {
    field_id: "VAT.BALANCE.DEBT",
    page: 5,
    label_fr: "TVA à payer",
    label_ar: "الأداء الواجب دفعه",
    source: "calc",
    unit: "TND",
    formula: "max(due - deductions - opening, 0)",
  },
  {
    field_id: "VAT.BALANCE.CREDIT",
    page: 5,
    label_fr: "Crédit TVA final",
    label_ar: "الرصيد النهائي",
    source: "calc",
    unit: "TND",
    formula: "max(opening + deductions - due, 0)",
  },
  {
    field_id: "VAT.ANNEX.ESTABLISHMENT",
    page: 10,
    label_fr: "Ventilation par établissement",
    label_ar: "التوزيع حسب المنشآت",
    source: "company",
    unit: "note",
    note: "V1 : siège (code 0) seulement ; consolidation = cases principales.",
  },
];

/** Cas pédagogique Alpha (fisc.pdf §31) pour recette. */
export const VAT_REFERENCE_CASE_ALPHA = {
  id: "alpha-2026-01-pedagogic",
  company_hint: "Alpha Services SARL",
  period: "2026-01",
  assumptions: {
    vat_status: "subject",
    rates_used: ["19"],
    no_margin_vat: true,
    no_suspended_credit: true,
  },
  inputs: {
    sales_base_7: "0.000",
    sales_base_13: "0.000",
    sales_base_19: "10000.000",
    purchases_local_tax: "760.000",
    purchases_import_tax: "0.000",
    opening_credit: "200.000",
  },
  expected: {
    tax_due: "1900.000",
    deductions: "760.000",
    debt: "940.000",
    credit: "0.000",
  },
};

export function vatCatalogPayload() {
  return {
    version: VAT_FORM_VERSION,
    rates: VAT_RATES,
    fields: VAT_FIELD_DICTIONARY,
    reference_case: VAT_REFERENCE_CASE_ALPHA,
  };
}
