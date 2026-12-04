import { Decimal } from "decimal.js";
import { isWithholdingCode } from "./company-catalog.js";
import { resolveStatutoryRsRate, rsRateMeta } from "./rs-form-fields.js";
import { FISCAL_RATES_VERSION } from "./statutory-rates.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class RsError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "RsError";
  }
}

function money(value) {
  if (value == null || value === "") return new Decimal(0);
  if (typeof value === "number") {
    throw new RsError("MONTANT_FLOAT", "Utilisez une chaîne décimale, pas un nombre flottant.");
  }
  try {
    const v = new Decimal(String(value).trim().replace(",", "."));
    if (!v.isFinite()) throw new RsError("MONTANT_NON_FINI");
    if (v.isNeg()) throw new RsError("VALEUR_NEGATIVE");
    return v;
  } catch (error) {
    if (error instanceof RsError) throw error;
    throw new RsError("MONTANT_INVALIDE");
  }
}

function rateValue(value) {
  if (value == null || value === "") return null;
  const v = money(value);
  if (v.gt(1)) throw new RsError("TAUX_INVALIDE", "Le taux doit être une fraction (ex. 0.03 pour 3 %).");
  return v;
}

function roundMilli(value) {
  return money(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

function asMoneyString(value) {
  return roundMilli(value).toFixed(3);
}

function asRateString(value) {
  return rateValue(value)?.toFixed(4) ?? null;
}

function normalizeBeneficiaryIs(value) {
  if (value == null || value === "") return null;
  const key = String(value).trim().toLowerCase();
  if (["10", "20", "35", "40", "pp"].includes(key)) return key;
  throw new RsError("RS_BENEFICIARY_IS_INVALID", "beneficiary_is attendu : 10, 20, 35, 40 ou pp.");
}

function normalizeNrBand(value) {
  if (value == null || value === "") return null;
  const key = String(value).trim();
  if (["15", "20"].includes(key)) return key;
  throw new RsError("RS_NR_BAND_INVALID", "nr_band attendu : 15 ou 20.");
}

/**
 * lines[]: { code, base?, rate?, tax?, beneficiary_is?, nr_band? }
 */
export function computeMonthlyRs(input = {}) {
  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (rawLines.length === 0) {
    throw new RsError("RS_LINES_REQUIRED", "Ajoutez au moins une ligne de retenue.");
  }

  const lines = rawLines.map((raw, index) => {
    const code = String(raw?.code || "").trim().toUpperCase();
    if (!isWithholdingCode(code)) {
      throw new RsError("RS_CODE_INVALID", `Nature de retenue invalide (ligne ${index + 1}).`);
    }
    const meta = rsRateMeta(code);
    const base = money(raw?.base);
    const beneficiaryIs = normalizeBeneficiaryIs(raw?.beneficiary_is);
    const nrBand = normalizeNrBand(raw?.nr_band);
    let rate = null;
    let tax;
    let rateSource = null;

    if (meta.mode === "manual_tax") {
      if (raw?.tax == null || raw.tax === "") {
        throw new RsError(
          "RS_TAX_REQUIRED",
          `${code} exige le montant retenu (paie / barème hors moteur V1).`,
        );
      }
      tax = roundMilli(money(raw.tax));
      if (raw?.rate != null && raw.rate !== "") {
        rate = rateValue(raw.rate);
        rateSource = "override";
      }
    } else if (
      raw?.tax != null &&
      raw.tax !== "" &&
      (raw?.base == null || raw.base === "" || money(raw.base).isZero())
    ) {
      tax = roundMilli(money(raw.tax));
      if (raw?.rate != null && raw.rate !== "") {
        rate = rateValue(raw.rate);
        rateSource = "override";
      }
    } else {
      let resolved;
      if (raw?.rate != null && raw.rate !== "") {
        resolved = rateValue(raw.rate);
        rateSource = "override";
      } else {
        const statutory = resolveStatutoryRsRate(meta, {
          beneficiary_is: beneficiaryIs || meta.default_is,
          nr_band: nrBand || meta.default_nr_band,
        });
        resolved = rateValue(statutory);
        rateSource =
          meta.mode === "rate_by_is"
            ? "statutory_by_is"
            : meta.mode === "rate_nr"
              ? "statutory_nr"
              : "statutory";
      }
      if (!resolved) {
        throw new RsError(
          "RS_RATE_REQUIRED",
          `Taux manquant pour ${code}. Saisissez le taux, le montant, l'IS ou la bande NR.`,
        );
      }
      rate = resolved;
      tax = roundMilli(base.mul(rate));
    }

    return {
      code,
      label: meta.label_fr || code,
      mode: meta.mode,
      base: asMoneyString(base),
      rate: rate ? asRateString(rate) : null,
      rate_source: rateSource,
      beneficiary_is: beneficiaryIs,
      nr_band: nrBand,
      party_id: raw?.party_id ? String(raw.party_id) : null,
      tax: asMoneyString(tax),
      legal: meta.legal || null,
      threshold_ttc: meta.threshold_ttc || null,
      field_id: `RS.LINE.${code}`,
    };
  });

  const total = lines.reduce((acc, line) => acc.plus(money(line.tax)), new Decimal(0));
  const debt = roundMilli(total);

  return {
    status: "CALCULATED",
    rounding_policy: "HALF_UP_3",
    rates_version: FISCAL_RATES_VERSION,
    lines,
    total_tax: asMoneyString(total),
    debt: asMoneyString(debt),
    credit: "0.000",
    explanation: `Total retenues ${asMoneyString(total)} = dette ${asMoneyString(debt)} (${FISCAL_RATES_VERSION}).`,
    field_values: {
      "RS.TOTAL.TAX": asMoneyString(total),
      "RS.BALANCE.DEBT": asMoneyString(debt),
    },
  };
}

export function emptyRsInputs(preferredCodes = []) {
  const codes = preferredCodes.length ? preferredCodes : ["RS06"];
  return {
    lines: codes.map((code) => {
      const meta = rsRateMeta(code);
      const rate = resolveStatutoryRsRate(meta, {
        beneficiary_is: meta.default_is,
        nr_band: meta.default_nr_band,
      });
      return {
        code,
        base: "0.000",
        rate,
        beneficiary_is: meta.mode === "rate_by_is" ? meta.default_is : undefined,
        nr_band: meta.mode === "rate_nr" ? meta.default_nr_band : undefined,
        tax: meta.mode === "manual_tax" ? "0.000" : undefined,
      };
    }),
  };
}
