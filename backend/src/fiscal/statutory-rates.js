/**
 * Taux fiscaux tunisiens — registre unique (P0).
 * Version figée par période via FISCAL_RATES_VERSION.
 */
export const FISCAL_RATES_VERSION = "tn-2026-lf2025.2";
export const FISCAL_RATES_EFFECTIVE_FROM = "2025-01-01";
export const FISCAL_RATES_SOURCE =
  "Code TVA · TFP/FOPROLOS · TCL · CIRPP/IS art.52 · LF 2025 · pratique TEJ 2026";

export const VAT_STATUTORY_RATES = {
  "0": "0.00",
  "7": "0.07",
  "13": "0.13",
  "19": "0.19",
};

export const TFP_STATUTORY_RATES = {
  industry: "0.01",
  other: "0.02",
};

export const FOPROLOS_STATUTORY_RATE = "0.01";

export const TCL_STATUTORY_RATES = {
  local: "0.002",
  export: "0.001",
};

export const RS17_RATES_BY_IS = {
  "10": "0.005",
  "20": "0.01",
  "35": "0.015",
  "40": "0.015",
  pp: "0.015",
};

export const RS_NON_RESIDENT_RATES = {
  "15": "0.15",
  "20": "0.20",
};

export const RS_ACQUISITION_THRESHOLD_TTC = "1000.000";

/**
 * Catalogue RS01–RS31 — matrice nature × mode × taux / seuil.
 * mode: rate | rate_by_is | rate_nr | manual_tax
 */
export const RS_STATUTORY_RATES = [
  { code: "RS01", rate: null, mode: "manual_tax", label_fr: "Traitements, salaires, pensions", legal: "barème IRPP (paie)" },
  {
    code: "RS02",
    rate: null,
    mode: "rate_nr",
    rates_nr: RS_NON_RESIDENT_RATES,
    default_nr_band: "15",
    label_fr: "Salaires non-résidents",
    legal: "15%/20% bande NR",
  },
  { code: "RS03", rate: null, mode: "manual_tax", label_fr: "CSS", legal: "CSS (paie)" },
  { code: "RS04", rate: "0.03", mode: "rate", label_fr: "Commissions et courtages", legal: "3% PM/réel" },
  { code: "RS05", rate: "0.10", mode: "rate", label_fr: "Honoraires PP hors réel", legal: "10% forfait" },
  { code: "RS06", rate: "0.03", mode: "rate", label_fr: "Honoraires réel / PM", legal: "3%" },
  { code: "RS07", rate: "0.15", mode: "rate", label_fr: "Artistes et créateurs", legal: "15%" },
  { code: "RS08", rate: "0.05", mode: "rate", label_fr: "Loyers d'hôtels", legal: "5%" },
  { code: "RS09", rate: "0.10", mode: "rate", label_fr: "Rémunérations au rendement", legal: "10% indicatif" },
  { code: "RS10", rate: "0.20", mode: "rate", label_fr: "Intérêts épargne / emprunts", legal: "20% RCM" },
  { code: "RS11", rate: "0.20", mode: "rate", label_fr: "Autres RCM", legal: "20%" },
  { code: "RS12", rate: "0.10", mode: "rate", label_fr: "Dividendes", legal: "10%" },
  { code: "RS13", rate: "0.20", mode: "rate", label_fr: "Jetons d'administrateurs", legal: "20%" },
  { code: "RS14", rate: "0.10", mode: "rate", label_fr: "Vacations occasionnelles", legal: "10%" },
  { code: "RS15", rate: "0.025", mode: "rate", label_fr: "Intérêts banques non établies", legal: "2,5%" },
  {
    code: "RS16",
    rate: null,
    mode: "rate_nr",
    rates_nr: RS_NON_RESIDENT_RATES,
    default_nr_band: "15",
    label_fr: "Valeurs mobilières étrangères",
    legal: "15%/20% NR",
  },
  {
    code: "RS17",
    rate: null,
    mode: "rate_by_is",
    rates_by_is: RS17_RATES_BY_IS,
    default_is: "35",
    threshold_ttc: RS_ACQUISITION_THRESHOLD_TTC,
    label_fr: "Achats marchandises/services",
    legal: "0,5/1/1,5% selon IS · seuil 1000 DT",
  },
  {
    code: "RS18",
    rate: "0.015",
    mode: "rate",
    threshold_ttc: RS_ACQUISITION_THRESHOLD_TTC,
    label_fr: "Espèces ≥ 1 000 DT",
    legal: "1,5% · seuil 1000 DT",
  },
  { code: "RS19", rate: "0.10", mode: "rate", label_fr: "Loyers d'immeubles", legal: "10%" },
  { code: "RS20", rate: "0.025", mode: "rate", label_fr: "Cessions fonds / immeubles", legal: "2,5%" },
  { code: "RS21", rate: "0.025", mode: "rate", label_fr: "Plus-values immobilières", legal: "2,5%" },
  { code: "RS22", rate: "0.15", mode: "rate", label_fr: "Jeux et paris", legal: "15% indicatif" },
  {
    code: "RS23",
    rate: null,
    mode: "rate_nr",
    rates_nr: RS_NON_RESIDENT_RATES,
    default_nr_band: "15",
    label_fr: "Services non-résidents",
    legal: "15%/20%",
  },
  {
    code: "RS24",
    rate: null,
    mode: "rate_nr",
    rates_nr: RS_NON_RESIDENT_RATES,
    default_nr_band: "15",
    label_fr: "Redevances / droits d'auteur",
    legal: "15%/20%",
  },
  { code: "RS25", rate: "0.015", mode: "rate", label_fr: "Marchés publics", legal: "1,5%" },
  { code: "RS26", rate: "0.015", mode: "rate", label_fr: "Importations", legal: "1,5% indicatif" },
  { code: "RS27", rate: null, mode: "manual_tax", label_fr: "Ventes d'hydrocarbures", legal: "taux spécifiques" },
  { code: "RS28", rate: "0.015", mode: "rate", label_fr: "Produits de la pêche", legal: "1,5% indicatif" },
  { code: "RS29", rate: "0.015", mode: "rate", label_fr: "Opérations État / EP", legal: "1,5%" },
  { code: "RS30", rate: null, mode: "manual_tax", label_fr: "Autres retenues légales", legal: "saisie manuelle" },
  { code: "RS31", rate: null, mode: "manual_tax", label_fr: "Régularisations de retenues", legal: "saisie manuelle" },
];

export function resolveStatutoryRsRate(meta, line = {}) {
  if (!meta) return null;
  if (meta.mode === "manual_tax") return null;
  if (meta.mode === "rate_by_is") {
    const key = String(line.beneficiary_is || meta.default_is || "35")
      .trim()
      .toLowerCase();
    const map = meta.rates_by_is || RS17_RATES_BY_IS;
    return map[key] || map["35"] || null;
  }
  if (meta.mode === "rate_nr") {
    const band = String(line.nr_band || meta.default_nr_band || "15").trim();
    const map = meta.rates_nr || RS_NON_RESIDENT_RATES;
    return map[band] || map["15"] || null;
  }
  return meta.rate ?? null;
}

/** Applique le profil tiers sur une ligne RS (IS / NR). */
export function applyPartyToRsLine(line = {}, party = null) {
  if (!party) return { ...line };
  const next = { ...line, party_id: String(party.id || party._id || line.party_id || "") };
  if (party.person_type === "pp") {
    next.beneficiary_is = "pp";
  } else if (party.is_rate) {
    next.beneficiary_is = String(party.is_rate);
  }
  if (party.resident === false) {
    next.nr_band = party.nr_band || "15";
  }
  return next;
}
