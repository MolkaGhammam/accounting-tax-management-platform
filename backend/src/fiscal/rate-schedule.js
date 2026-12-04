/**
 * RateSchedule — snapshot versionné des taux (P0).
 * Source unique pour API / audit / gel sur déclarations.
 */
import {
  FISCAL_RATES_EFFECTIVE_FROM,
  FISCAL_RATES_SOURCE,
  FISCAL_RATES_VERSION,
  FOPROLOS_STATUTORY_RATE,
  RS_ACQUISITION_THRESHOLD_TTC,
  RS_NON_RESIDENT_RATES,
  RS_STATUTORY_RATES,
  RS17_RATES_BY_IS,
  TCL_STATUTORY_RATES,
  TFP_STATUTORY_RATES,
  VAT_STATUTORY_RATES,
} from "./statutory-rates.js";

export function getRateScheduleSnapshot() {
  return {
    version: FISCAL_RATES_VERSION,
    effective_from: FISCAL_RATES_EFFECTIVE_FROM,
    source: FISCAL_RATES_SOURCE,
    frozen: true,
    vat: VAT_STATUTORY_RATES,
    tfp: TFP_STATUTORY_RATES,
    foprolos: FOPROLOS_STATUTORY_RATE,
    tcl: TCL_STATUTORY_RATES,
    rs_acquisition_threshold_ttc: RS_ACQUISITION_THRESHOLD_TTC,
    rs17_by_is: RS17_RATES_BY_IS,
    rs_non_resident: RS_NON_RESIDENT_RATES,
    rs: RS_STATUTORY_RATES.map((row) => ({
      code: row.code,
      mode: row.mode,
      rate: row.rate ?? null,
      default_is: row.default_is ?? null,
      default_nr_band: row.default_nr_band ?? null,
      threshold_ttc: row.threshold_ttc ?? null,
      rates_by_is: row.rates_by_is ?? null,
      rates_nr: row.rates_nr ?? null,
      label_fr: row.label_fr,
      legal: row.legal,
    })),
    coverage: {
      rs_codes: RS_STATUTORY_RATES.length,
      rs_expected: 31,
      complete: RS_STATUTORY_RATES.length === 31,
    },
  };
}

export function assertRateScheduleComplete() {
  const snap = getRateScheduleSnapshot();
  if (!snap.coverage.complete) {
    throw new Error(
      `RateSchedule incomplet: ${snap.coverage.rs_codes}/${snap.coverage.rs_expected} codes RS`,
    );
  }
  return snap;
}
