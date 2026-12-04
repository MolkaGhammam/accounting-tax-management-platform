/** Versioned lists for the company file. Rates are not stored here. */
export const FISCAL_CATALOG_VERSION = "2026-10";

export const LEGAL_FORMS = [
  { code: "SUARL", label: "SUARL" },
  { code: "SARL", label: "SARL" },
  { code: "SA", label: "SA" },
  { code: "SNC", label: "SNC" },
  { code: "SCS", label: "SCS" },
  { code: "SCA", label: "SCA" },
  { code: "GIE", label: "GIE" },
  { code: "ASSOCIATION", label: "Association" },
  { code: "EI", label: "Entreprise individuelle" },
];

/** Codes printed on the Tunisian fiscal card. They do not imply a VAT rate. */
export const VAT_CODES = [
  { code: "A", label: "A — assujetti" },
  { code: "P", label: "P — partiel" },
  { code: "B", label: "B — non assujetti" },
  { code: "N", label: "N — exonéré" },
  { code: "D", label: "D — suspension" },
];

export const CATEGORY_CODES = [
  { code: "M", label: "M" },
  { code: "C", label: "C" },
  { code: "N", label: "N" },
  { code: "P", label: "P" },
  { code: "A", label: "A" },
  { code: "B", label: "B" },
  { code: "D", label: "D" },
];

/** Usual withholding natures from the monthly form. The rate is resolved later, per operation. */
export const WITHHOLDING_NATURES = [
  { code: "RS01", label: "Traitements, salaires, pensions" },
  { code: "RS02", label: "Salaires versés à des non-résidents" },
  { code: "RS03", label: "Contribution sociale de solidarité" },
  { code: "RS04", label: "Commissions et courtages" },
  { code: "RS05", label: "Honoraires, personnes physiques hors réel" },
  { code: "RS06", label: "Honoraires, régime réel / personnes morales" },
  { code: "RS07", label: "Rémunérations d'artistes et créateurs" },
  { code: "RS08", label: "Loyers d'hôtels" },
  { code: "RS09", label: "Rémunérations au rendement" },
  { code: "RS10", label: "Intérêts des comptes d'épargne et emprunts" },
  { code: "RS11", label: "Autres revenus de capitaux mobiliers" },
  { code: "RS12", label: "Dividendes" },
  { code: "RS13", label: "Jetons et indemnités d'administrateurs" },
  { code: "RS14", label: "Vacations occasionnelles" },
  { code: "RS15", label: "Intérêts versés à des banques non établies" },
  { code: "RS16", label: "Revenus de valeurs mobilières étrangères" },
  { code: "RS17", label: "Achats de marchandises et services" },
  { code: "RS18", label: "Montants ≥ 1 000 DT payés en espèces" },
  { code: "RS19", label: "Loyers" },
  { code: "RS20", label: "Cessions de fonds de commerce et immeubles" },
  { code: "RS21", label: "Plus-values immobilières" },
  { code: "RS22", label: "Jeux et paris" },
  { code: "RS23", label: "Rémunérations de non-résidents, services" },
  { code: "RS24", label: "Redevances et droits d'auteur" },
  { code: "RS25", label: "Marchés publics" },
  { code: "RS26", label: "Importations" },
  { code: "RS27", label: "Ventes d'hydrocarbures" },
  { code: "RS28", label: "Produits de la pêche" },
  { code: "RS29", label: "Opérations avec l'État et les établissements publics" },
  { code: "RS30", label: "Autres retenues prévues par la loi" },
  { code: "RS31", label: "Régularisations de retenues" },
];

export const TFP_ACTIVITY_CATEGORIES = [
  { code: "industry", label: "Industrie" },
  { code: "other", label: "Autre activité" },
];

export const TCL_METHODS = [
  { code: "turnover", label: "CA local et export" },
  { code: "admin_price", label: "Prix homologués" },
  { code: "income_tax", label: "Fondée sur l'IR/IS" },
];

const withholdingSet = new Set(WITHHOLDING_NATURES.map((item) => item.code));
const legalFormSet = new Set(LEGAL_FORMS.map((item) => item.code));
const vatCodeSet = new Set(VAT_CODES.map((item) => item.code));
const categorySet = new Set(CATEGORY_CODES.map((item) => item.code));

export function isLegalForm(value) {
  return legalFormSet.has(value);
}
export function isVatCode(value) {
  return vatCodeSet.has(value);
}
export function isCategoryCode(value) {
  return categorySet.has(value);
}
export function isWithholdingCode(value) {
  return withholdingSet.has(value);
}

export function catalogPayload() {
  return {
    version: FISCAL_CATALOG_VERSION,
    legal_forms: LEGAL_FORMS,
    vat_codes: VAT_CODES,
    category_codes: CATEGORY_CODES,
    withholding_natures: WITHHOLDING_NATURES,
    tfp_activity_categories: TFP_ACTIVITY_CATEGORIES,
    tcl_methods: TCL_METHODS,
    hotel_allocation_status: "RULE_UNCONFIRMED",
  };
}
