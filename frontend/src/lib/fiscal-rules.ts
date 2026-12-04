/**
 * Règles de liaison carte fiscale ↔ paramètres ↔ taux affichés (UI).
 * Les taux de calcul restent dans le registre backend tn-2026-lf2025.2.
 */

export type VatStatus = "subject" | "not_subject" | "partial" | "unknown";
export type TaxpayerKind = "moral" | "physical" | "";

/** Code carte TVA → statut TVA (et champs conditionnels). */
export const VAT_CODE_TO_STATUS: Record<string, VatStatus> = {
  A: "subject",
  P: "partial",
  B: "not_subject",
  N: "not_subject",
  D: "unknown",
};

export const VAT_STATUS_TO_CODE: Partial<Record<VatStatus, string>> = {
  subject: "A",
  partial: "P",
  not_subject: "B",
};

/** Forme juridique → type de contribuable. */
export const LEGAL_FORM_TAXPAYER: Record<string, TaxpayerKind> = {
  EI: "physical",
  SUARL: "moral",
  SARL: "moral",
  SA: "moral",
  SNC: "moral",
  SCS: "moral",
  SCA: "moral",
  GIE: "moral",
  ASSOCIATION: "moral",
};

/** Taux TVA légaux (affichage / aide). */
export const VAT_RATE_HINTS = [
  { code: "7", rate: "7 %", legal: "Code TVA — taux réduit" },
  { code: "13", rate: "13 %", legal: "Code TVA — taux intermédiaire" },
  { code: "19", rate: "19 %", legal: "Code TVA — taux normal" },
  { code: "0", rate: "0 %", legal: "Export / exonération" },
] as const;

/** TFP : catégorie → taux + base légale. */
export const TFP_RATE_BY_CATEGORY: Record<
  string,
  { rate: string; rateLabel: string; legal: string }
> = {
  industry: {
    rate: "0.01",
    rateLabel: "1 %",
    legal: "TFP industrie — masse salariale × 1 %",
  },
  other: {
    rate: "0.02",
    rateLabel: "2 %",
    legal: "TFP autres activités — masse salariale × 2 %",
  },
};

export const FOPROLOS_HINT = {
  rate: "0.01",
  rateLabel: "1 %",
  legal: "FOPROLOS — 1 % de la masse salariale",
};

export const TCL_RATE_HINTS: Record<string, { rates: string; legal: string }> = {
  turnover: {
    rates: "0,2 % local · 0,1 % export",
    legal: "TCL sur CA (local / export)",
  },
  admin_price: {
    rates: "selon barème",
    legal: "TCL prix homologués",
  },
  income_tax: {
    rates: "sur IR / IS",
    legal: "TCL fondée sur l'impôt",
  },
};

/** Métadonnées RS pour autocomplete (taux affiché, mode, loi). */
export type RsCatalogHint = {
  code: string;
  rateHint: string;
  mode: "rate" | "rate_by_is" | "rate_nr" | "manual_tax";
  legal: string;
};

export const RS_UI_CATALOG: RsCatalogHint[] = [
  { code: "RS01", rateHint: "IRPP (paie)", mode: "manual_tax", legal: "Barème IRPP" },
  { code: "RS02", rateHint: "15 % / 20 % NR", mode: "rate_nr", legal: "Non-résidents" },
  { code: "RS03", rateHint: "CSS (paie)", mode: "manual_tax", legal: "CSS" },
  { code: "RS04", rateHint: "3 %", mode: "rate", legal: "Commissions" },
  { code: "RS05", rateHint: "10 %", mode: "rate", legal: "Honoraires forfait" },
  { code: "RS06", rateHint: "3 %", mode: "rate", legal: "Honoraires réel / PM" },
  { code: "RS07", rateHint: "15 %", mode: "rate", legal: "Artistes" },
  { code: "RS08", rateHint: "5 %", mode: "rate", legal: "Loyers hôtels" },
  { code: "RS09", rateHint: "10 %", mode: "rate", legal: "Rendement" },
  { code: "RS10", rateHint: "20 %", mode: "rate", legal: "RCM intérêts" },
  { code: "RS11", rateHint: "20 %", mode: "rate", legal: "Autres RCM" },
  { code: "RS12", rateHint: "10 %", mode: "rate", legal: "Dividendes" },
  { code: "RS13", rateHint: "20 %", mode: "rate", legal: "Jetons" },
  { code: "RS14", rateHint: "10 %", mode: "rate", legal: "Vacations" },
  { code: "RS15", rateHint: "2,5 %", mode: "rate", legal: "Banques NR" },
  { code: "RS16", rateHint: "15 % / 20 % NR", mode: "rate_nr", legal: "VM étrangères" },
  {
    code: "RS17",
    rateHint: "0,5 / 1 / 1,5 % selon IS",
    mode: "rate_by_is",
    legal: "Achats ≥ 1 000 DT — art. 52",
  },
  { code: "RS18", rateHint: "1,5 %", mode: "rate", legal: "Espèces ≥ 1 000 DT" },
  { code: "RS19", rateHint: "10 %", mode: "rate", legal: "Loyers" },
  { code: "RS20", rateHint: "2,5 %", mode: "rate", legal: "Cessions" },
  { code: "RS21", rateHint: "2,5 %", mode: "rate", legal: "Plus-values" },
  { code: "RS22", rateHint: "15 %", mode: "rate", legal: "Jeux" },
  { code: "RS23", rateHint: "15 % / 20 % NR", mode: "rate_nr", legal: "Services NR" },
  { code: "RS24", rateHint: "15 % / 20 % NR", mode: "rate_nr", legal: "Redevances" },
  { code: "RS25", rateHint: "1,5 %", mode: "rate", legal: "Marchés publics" },
  { code: "RS26", rateHint: "1,5 %", mode: "rate", legal: "Importations" },
  { code: "RS27", rateHint: "manuel", mode: "manual_tax", legal: "Hydrocarbures" },
  { code: "RS28", rateHint: "1,5 %", mode: "rate", legal: "Pêche" },
  { code: "RS29", rateHint: "1,5 %", mode: "rate", legal: "État / EP" },
  { code: "RS30", rateHint: "manuel", mode: "manual_tax", legal: "Autres" },
  { code: "RS31", rateHint: "manuel", mode: "manual_tax", legal: "Régularisations" },
];

export function rsHint(code: string): RsCatalogHint | undefined {
  return RS_UI_CATALOG.find((item) => item.code === code);
}

export function syncFromVatCode(code: string): { vat_status?: VatStatus } {
  const status = VAT_CODE_TO_STATUS[code];
  return status ? { vat_status: status } : {};
}

export function syncFromVatStatus(status: VatStatus): { vat_code?: string } {
  const code = VAT_STATUS_TO_CODE[status];
  return code ? { vat_code: code } : {};
}

export function syncFromLegalForm(form: string): { taxpayer_kind?: TaxpayerKind } {
  const kind = LEGAL_FORM_TAXPAYER[form];
  return kind ? { taxpayer_kind: kind } : {};
}

export function showsProrata(vatStatus: string, vatCode: string) {
  return vatStatus === "partial" || vatCode === "P";
}

export function showsVatCredit(vatStatus: string, vatCode: string) {
  return (
    vatStatus === "subject" ||
    vatStatus === "partial" ||
    vatCode === "A" ||
    vatCode === "P"
  );
}

export function showsTfpFields(tfpApplicable: boolean) {
  return Boolean(tfpApplicable);
}

export function showsTclOpening(tclMethod: string) {
  return Boolean(tclMethod);
}

export function showsWithholdingCodes(collector: boolean) {
  return Boolean(collector);
}
