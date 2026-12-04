import { Decimal } from "decimal.js";
import { VAT_RATES } from "./vat-form-fields.js";
import { FISCAL_RATES_VERSION } from "./statutory-rates.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class VatError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "VatError";
  }
}

function money(value) {
  if (value == null || value === "" || typeof value === "boolean" || typeof value === "number") {
    if (typeof value === "number" && Number.isFinite(value)) {
      throw new VatError("MONTANT_FLOAT", "Utilisez une chaîne décimale, pas un nombre flottant.");
    }
    if (value == null || value === "") return new Decimal(0);
  }
  try {
    const v = new Decimal(String(value).trim().replace(",", "."));
    if (!v.isFinite()) throw new VatError("MONTANT_NON_FINI");
    if (v.isNeg()) throw new VatError("VALEUR_NEGATIVE");
    return v;
  } catch (error) {
    if (error instanceof VatError) throw error;
    throw new VatError("MONTANT_INVALIDE");
  }
}

function roundMilli(value) {
  return money(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

function asMoneyString(value) {
  return roundMilli(value).toFixed(3);
}

/** Prorata: fraction 0–1, or pourcentage 0–100 (converti en fraction). */
export function normalizeProrata(value) {
  if (value == null || value === "") return null;
  const v = money(value);
  if (v.gt(100)) throw new VatError("PRORATA_INVALIDE", "Prorata attendu entre 0 et 100 %.");
  if (v.gt(1)) return v.div(100);
  return v;
}

const rateByCode = Object.fromEntries(VAT_RATES.map((item) => [item.code, item.rate]));

/**
 * Calcule la TVA mensuelle.
 * - Assujetti partiel : déductions × prorata
 * - Ne compense pas avec RS / TFP
 */
export function computeMonthlyVat(input = {}) {
  const sales = [
    { code: "7", base: money(input.sales_base_7), rate: money(rateByCode["7"]) },
    { code: "13", base: money(input.sales_base_13), rate: money(rateByCode["13"]) },
    { code: "19", base: money(input.sales_base_19), rate: money(rateByCode["19"]) },
  ];
  const exportBase = money(input.sales_base_export_0 ?? input.sales_base_0);
  const exportLine = {
    rate_code: "0",
    rate: "0.00",
    base: asMoneyString(exportBase),
    tax: "0.000",
    field_id: "VAT.SALES.BASE.0",
    note: "Export / exonéré — TVA 0 % (droit à déduction selon statut)",
  };

  const salesLines = sales.map((line) => {
    const tax = roundMilli(line.base.mul(line.rate));
    return {
      rate_code: line.code,
      rate: line.rate.toFixed(2),
      base: asMoneyString(line.base),
      tax: asMoneyString(tax),
      field_id: `VAT.SALES.BASE.${line.code}`,
    };
  });

  const taxDue = salesLines.reduce((acc, line) => acc.plus(money(line.tax)), new Decimal(0));
  const local = money(input.purchases_local_tax);
  const imported = money(input.purchases_import_tax);
  const grossDeductions = roundMilli(local.plus(imported));

  const partial =
    input.vat_status === "partial" || input.vat_code === "P" || Boolean(input.apply_prorata);
  let prorata = null;
  let deductions = grossDeductions;
  if (partial) {
    prorata = normalizeProrata(input.prorata_current);
    if (prorata == null) {
      throw new VatError("PRORATA_REQUIRED", "Prorata requis pour un assujetti partiel (code P).");
    }
    deductions = roundMilli(grossDeductions.mul(prorata));
  }

  const opening = money(input.opening_credit);
  const balance = taxDue.minus(deductions).minus(opening);
  const debt = roundMilli(Decimal.max(balance, 0));
  const credit = roundMilli(Decimal.max(balance.neg(), 0));

  const exportNote = exportBase.gt(0) ? ` · CA export 0 % ${asMoneyString(exportBase)}` : "";
  const prorataLabel = prorata ? ` × prorata ${prorata.mul(100).toFixed(1)} %` : "";
  const explanation =
    balance.gte(0)
      ? `TVA due ${asMoneyString(taxDue)} − déductions ${asMoneyString(deductions)}${prorataLabel} − crédit ${asMoneyString(opening)} = dette ${asMoneyString(debt)}${exportNote}`
      : `TVA due ${asMoneyString(taxDue)} − déductions ${asMoneyString(deductions)}${prorataLabel} − crédit ${asMoneyString(opening)} = crédit ${asMoneyString(credit)}${exportNote}`;

  return {
    status: "CALCULATED",
    rounding_policy: "HALF_UP_3",
    rates_version: FISCAL_RATES_VERSION,
    sales_lines: [...salesLines, exportLine],
    sales_base_export_0: asMoneyString(exportBase),
    tax_due: asMoneyString(taxDue),
    purchases_local_tax: asMoneyString(local),
    purchases_import_tax: asMoneyString(imported),
    deductions_gross: asMoneyString(grossDeductions),
    deductions: asMoneyString(deductions),
    prorata_applied: prorata ? prorata.toFixed(4) : null,
    opening_credit: asMoneyString(opening),
    debt: asMoneyString(debt),
    credit: asMoneyString(credit),
    explanation,
    field_values: {
      "VAT.SALES.TAX.DUE": asMoneyString(taxDue),
      "VAT.SALES.BASE.0": asMoneyString(exportBase),
      "VAT.DEDUCTIONS.GROSS": asMoneyString(grossDeductions),
      "VAT.DEDUCTIONS.TOTAL": asMoneyString(deductions),
      "VAT.PRORATA": prorata ? prorata.toFixed(4) : null,
      "VAT.CREDIT.OPENING": asMoneyString(opening),
      "VAT.BALANCE.DEBT": asMoneyString(debt),
      "VAT.BALANCE.CREDIT": asMoneyString(credit),
    },
  };
}

export function emptyVatInputs(openingCredit = "0.000") {
  return {
    sales_base_7: "0.000",
    sales_base_13: "0.000",
    sales_base_19: "0.000",
    sales_base_export_0: "0.000",
    purchases_local_tax: "0.000",
    purchases_import_tax: "0.000",
    opening_credit: openingCredit || "0.000",
  };
}

export function previousPeriod(period) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return null;
  const [y, m] = period.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}
