import { Decimal } from "decimal.js";
import { FOPROLOS_STATUTORY_RATE, TCL_STATUTORY_RATES, FISCAL_RATES_VERSION } from "./statutory-rates.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class ContribError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "ContribError";
  }
}

function money(value) {
  if (value == null || value === "") return new Decimal(0);
  if (typeof value === "number") {
    throw new ContribError("MONTANT_FLOAT", "Utilisez une chaîne décimale.");
  }
  const v = new Decimal(String(value).trim().replace(",", "."));
  if (!v.isFinite() || v.isNeg()) throw new ContribError("MONTANT_INVALIDE");
  return v;
}

function roundMilli(v) {
  return money(v).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

function asMoney(v) {
  return roundMilli(v).toFixed(3);
}

/** FOPROLOS = 1 % × masse salariale brute. */
export function computeFoprolos(input = {}) {
  const rate = money(input.rate != null && input.rate !== "" ? input.rate : FOPROLOS_STATUTORY_RATE);
  const base = money(input.wage_base);
  const tax = roundMilli(base.mul(rate));
  return {
    status: "CALCULATED",
    rate: rate.toFixed(4),
    wage_base: asMoney(base),
    tax: asMoney(tax),
    debt: asMoney(tax),
    explanation: `FOPROLOS ${asMoney(tax)} = ${asMoney(base)} × ${rate.mul(100).toFixed(1)} %`,
  };
}

/**
 * TCL = 0,2 % CA local + 0,1 % CA export (méthode turnover).
 * Méthodes admin_price / income_tax : saisie des bases équivalentes (même formule)
 * ou montant manuel via tax_override.
 */
export function computeTcl(input = {}) {
  const method = input.method || "turnover";
  if (input.tax_override != null && input.tax_override !== "") {
    const tax = roundMilli(money(input.tax_override));
    return {
      status: "CALCULATED",
      method,
      ca_local: asMoney(money(input.ca_local)),
      ca_export: asMoney(money(input.ca_export)),
      tax_local: "0.000",
      tax_export: "0.000",
      tax: asMoney(tax),
      debt: asMoney(tax),
      explanation: `TCL ${asMoney(tax)} saisie manuelle (méthode ${method})`,
    };
  }
  const localRate = money(TCL_STATUTORY_RATES.local);
  const exportRate = money(TCL_STATUTORY_RATES.export);
  const caLocal = money(input.ca_local);
  const caExport = money(input.ca_export);
  const taxLocal = roundMilli(caLocal.mul(localRate));
  const taxExport = roundMilli(caExport.mul(exportRate));
  const tax = roundMilli(taxLocal.plus(taxExport));
  return {
    status: "CALCULATED",
    method,
    ca_local: asMoney(caLocal),
    ca_export: asMoney(caExport),
    tax_local: asMoney(taxLocal),
    tax_export: asMoney(taxExport),
    tax: asMoney(tax),
    debt: asMoney(tax),
    explanation: `TCL ${asMoney(tax)} = local ${asMoney(taxLocal)} + export ${asMoney(taxExport)} (${method})`,
  };
}

export const CONTRIBUTIONS_CATALOG = {
  version: FISCAL_RATES_VERSION,
  foprolos_rate: FOPROLOS_STATUTORY_RATE,
  tcl_rates: TCL_STATUTORY_RATES,
};
