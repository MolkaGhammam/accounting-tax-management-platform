import { Decimal } from "decimal.js";
import { TFP_RATES } from "./tfp-form-fields.js";
import { FISCAL_RATES_VERSION } from "./statutory-rates.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class TfpError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "TfpError";
  }
}

function money(value) {
  if (value == null || value === "") return new Decimal(0);
  if (typeof value === "number") {
    throw new TfpError("MONTANT_FLOAT", "Utilisez une chaîne décimale, pas un nombre flottant.");
  }
  try {
    const v = new Decimal(String(value).trim().replace(",", "."));
    if (!v.isFinite()) throw new TfpError("MONTANT_NON_FINI");
    if (v.isNeg()) throw new TfpError("VALEUR_NEGATIVE");
    return v;
  } catch (error) {
    if (error instanceof TfpError) throw error;
    throw new TfpError("MONTANT_INVALIDE");
  }
}

function roundMilli(value) {
  return money(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

function asMoneyString(value) {
  return roundMilli(value).toFixed(3);
}

const rateByCategory = Object.fromEntries(TFP_RATES.map((item) => [item.category, item.rate]));

/**
 * TFP V1 : masse salariale × taux catégorie − reliquat d'ouverture.
 * Pas de compensation avec TVA / RS.
 */
export function computeMonthlyTfp(input = {}) {
  const category = input.category === "industry" ? "industry" : "other";
  const defaultRate = rateByCategory[category] || "0.01";
  const rate =
    input.rate != null && input.rate !== ""
      ? money(input.rate)
      : money(defaultRate);
  if (rate.gt(1)) throw new TfpError("TAUX_INVALIDE", "Le taux TFP doit être une fraction (ex. 0.02).");

  const wageBase = money(input.wage_base);
  const taxGross = roundMilli(wageBase.mul(rate));
  const ristourne = money(input.training_credit ?? input.ristourne ?? "0");
  if (ristourne.gt(taxGross)) {
    throw new TfpError("TFP_RISTOURNE_TROP_ELEVEE", "La ristourne formation ne peut dépasser la TFP due.");
  }
  const tax = roundMilli(taxGross.minus(ristourne));
  const opening = money(input.opening_balance);
  const balance = tax.minus(opening);
  const debt = roundMilli(Decimal.max(balance, 0));
  const credit = roundMilli(Decimal.max(balance.neg(), 0));

  const ristourneLabel = ristourne.gt(0) ? ` − ristourne ${asMoneyString(ristourne)}` : "";
  return {
    status: "CALCULATED",
    rounding_policy: "HALF_UP_3",
    rates_version: FISCAL_RATES_VERSION,
    category,
    rate: rate.toFixed(4),
    wage_base: asMoneyString(wageBase),
    tax_gross: asMoneyString(taxGross),
    training_credit: asMoneyString(ristourne),
    tax: asMoneyString(tax),
    opening_balance: asMoneyString(opening),
    debt: asMoneyString(debt),
    credit: asMoneyString(credit),
    explanation:
      balance.gte(0)
        ? `TFP ${asMoneyString(taxGross)}${ristourneLabel} − reliquat ${asMoneyString(opening)} = dette ${asMoneyString(debt)}`
        : `TFP ${asMoneyString(taxGross)}${ristourneLabel} − reliquat ${asMoneyString(opening)} = crédit ${asMoneyString(credit)}`,
    field_values: {
      "TFP.TAX": asMoneyString(tax),
      "TFP.RISTOURNE": asMoneyString(ristourne),
      "TFP.DEBT": asMoneyString(debt),
      "TFP.CREDIT": asMoneyString(credit),
    },
  };
}

export function emptyTfpInputs(openingBalance = "0.000", category = "other") {
  return {
    wage_base: "0.000",
    rate: rateByCategory[category] || "0.01",
    category,
    opening_balance: openingBalance || "0.000",
  };
}
