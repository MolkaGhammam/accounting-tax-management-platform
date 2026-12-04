import test from "node:test";
import assert from "node:assert/strict";
import { computeMonthlyVat, normalizeProrata, previousPeriod, VatError } from "../../src/fiscal/vat-engine.js";
import { VAT_REFERENCE_CASE_ALPHA } from "../../src/fiscal/vat-form-fields.js";
import { computeMonthlyRs, RsError } from "../../src/fiscal/rs-engine.js";
import { RS_REFERENCE_CASE_ALPHA } from "../../src/fiscal/rs-form-fields.js";
import { computeMonthlyTfp, TfpError } from "../../src/fiscal/tfp-engine.js";
import { TFP_REFERENCE_CASE_ALPHA } from "../../src/fiscal/tfp-form-fields.js";
import { computeFoprolos, computeTcl, ContribError } from "../../src/fiscal/contributions-engine.js";
import {
  FISCAL_RATES_VERSION,
  FOPROLOS_STATUTORY_RATE,
  RS17_RATES_BY_IS,
  RS_NON_RESIDENT_RATES,
  RS_STATUTORY_RATES,
  TCL_STATUTORY_RATES,
  TFP_STATUTORY_RATES,
  VAT_STATUTORY_RATES,
  applyPartyToRsLine,
  resolveStatutoryRsRate,
} from "../../src/fiscal/statutory-rates.js";
import { assertRateScheduleComplete, getRateScheduleSnapshot } from "../../src/fiscal/rate-schedule.js";
import { rsRateMeta } from "../../src/fiscal/rs-form-fields.js";
import { assertPeriod, sanitizeMoney } from "../../src/fiscal/guards.js";
import { formatDeclarationExportText } from "../../src/fiscal/monthly-summary.js";
import { Decimal } from "decimal.js";

test("VAT Alpha reference case → debt 940", () => {
  const result = computeMonthlyVat(VAT_REFERENCE_CASE_ALPHA.inputs);
  assert.equal(result.tax_due, "1900.000");
  assert.equal(result.deductions, "760.000");
  assert.equal(result.debt, "940.000");
  assert.equal(result.credit, "0.000");
});

test("VAT statutory rates 0/7/13/19", () => {
  assert.equal(VAT_STATUTORY_RATES["0"], "0.00");
  assert.equal(VAT_STATUTORY_RATES["7"], "0.07");
  assert.equal(VAT_STATUTORY_RATES["13"], "0.13");
  assert.equal(VAT_STATUTORY_RATES["19"], "0.19");
});

test("VAT export 0% does not increase tax_due", () => {
  const result = computeMonthlyVat({
    sales_base_19: "1000.000",
    sales_base_export_0: "5000.000",
    purchases_local_tax: "0.000",
    purchases_import_tax: "0.000",
    opening_credit: "0.000",
  });
  assert.equal(result.tax_due, "190.000");
  assert.equal(result.sales_base_export_0, "5000.000");
  assert.equal(result.debt, "190.000");
});

test("VAT partial applies prorata on deductions", () => {
  const result = computeMonthlyVat({
    sales_base_7: "0.000",
    sales_base_13: "0.000",
    sales_base_19: "10000.000",
    purchases_local_tax: "1000.000",
    purchases_import_tax: "0.000",
    opening_credit: "0.000",
    vat_status: "partial",
    prorata_current: "0.500",
  });
  assert.equal(result.tax_due, "1900.000");
  assert.equal(result.deductions_gross, "1000.000");
  assert.equal(result.deductions, "500.000");
  assert.equal(result.debt, "1400.000");
  assert.equal(result.prorata_applied, "0.5000");
});

test("VAT partial with percent prorata 80", () => {
  const result = computeMonthlyVat({
    sales_base_19: "1000.000",
    purchases_local_tax: "100.000",
    purchases_import_tax: "0.000",
    opening_credit: "0.000",
    vat_code: "P",
    prorata_current: "80",
  });
  assert.equal(result.deductions, "80.000");
  assert.equal(result.tax_due, "190.000");
  assert.equal(result.debt, "110.000");
});

test("VAT rejects float numbers", () => {
  assert.throws(() => computeMonthlyVat({ sales_base_19: 1000 }), (err) => err instanceof VatError);
});

test("normalizeProrata and previousPeriod helpers", () => {
  assert.equal(normalizeProrata("0.75").toFixed(2), "0.75");
  assert.equal(normalizeProrata("75").toFixed(2), "0.75");
  assert.equal(previousPeriod("2026-01"), "2025-12");
  assert.equal(previousPeriod("2026-03"), "2026-02");
});

test("RS Alpha 2026 → debt 360 (3% + 10%)", () => {
  const result = computeMonthlyRs(RS_REFERENCE_CASE_ALPHA.inputs);
  assert.equal(result.rates_version, FISCAL_RATES_VERSION);
  assert.equal(result.total_tax, "360.000");
  assert.equal(result.debt, "360.000");
  assert.equal(result.lines.length, 2);
  assert.equal(result.lines[0].rate, "0.0300");
  assert.equal(result.lines[1].rate, "0.1000");
});

test("RS statutory catalogue LF2025/2026 locked percents", () => {
  assert.equal(FISCAL_RATES_VERSION, "tn-2026-lf2025.2");
  const byCode = Object.fromEntries(RS_STATUTORY_RATES.map((r) => [r.code, r]));
  assert.equal(RS_STATUTORY_RATES.length, 31);
  assert.equal(byCode.RS04.rate, "0.03");
  assert.equal(byCode.RS05.rate, "0.10");
  assert.equal(byCode.RS06.rate, "0.03");
  assert.equal(byCode.RS08.rate, "0.05");
  assert.equal(byCode.RS12.rate, "0.10");
  assert.equal(byCode.RS13.rate, "0.20");
  assert.equal(byCode.RS18.rate, "0.015");
  assert.equal(byCode.RS19.rate, "0.10");
  assert.equal(byCode.RS25.rate, "0.015");
  assert.equal(byCode.RS17.threshold_ttc, "1000.000");
  assert.equal(byCode.RS01.mode, "manual_tax");
  assert.equal(byCode.RS03.mode, "manual_tax");
  assert.equal(byCode.RS17.mode, "rate_by_is");
  assert.equal(byCode.RS02.mode, "rate_nr");
  assert.equal(byCode.RS23.mode, "rate_nr");
  assert.equal(RS17_RATES_BY_IS["10"], "0.005");
  assert.equal(RS17_RATES_BY_IS["20"], "0.01");
  assert.equal(RS17_RATES_BY_IS["35"], "0.015");
  assert.equal(RS_NON_RESIDENT_RATES["15"], "0.15");
  assert.equal(RS_NON_RESIDENT_RATES["20"], "0.20");
});

test("RateSchedule snapshot complete and frozen", () => {
  const snap = assertRateScheduleComplete();
  assert.equal(snap.version, FISCAL_RATES_VERSION);
  assert.equal(snap.coverage.complete, true);
  assert.equal(getRateScheduleSnapshot().rs.length, 31);
  assert.equal(snap.vat["19"], "0.19");
  assert.equal(snap.tfp.industry, "0.01");
});

test("applyPartyToRsLine maps IS and NR", () => {
  const withPm = applyPartyToRsLine(
    { code: "RS17", base: "1000.000" },
    { id: "p1", person_type: "pm", is_rate: "20", resident: true },
  );
  assert.equal(withPm.beneficiary_is, "20");
  assert.equal(withPm.party_id, "p1");
  const withNr = applyPartyToRsLine(
    { code: "RS23", base: "1000.000" },
    { id: "p2", person_type: "pm", resident: false, nr_band: "20" },
  );
  assert.equal(withNr.nr_band, "20");
  const tax = computeMonthlyRs({
    lines: [applyPartyToRsLine({ code: "RS17", base: "10000.000" }, { id: "p3", person_type: "pp" })],
  });
  assert.equal(tax.debt, "150.000");
});

test("RS non-resident bands 15% and 20%", () => {
  const r15 = computeMonthlyRs({
    lines: [{ code: "RS23", base: "1000.000", nr_band: "15" }],
  });
  assert.equal(r15.debt, "150.000");
  const r20 = computeMonthlyRs({
    lines: [{ code: "RS23", base: "1000.000", nr_band: "20" }],
  });
  assert.equal(r20.debt, "200.000");
  assert.equal(r20.lines[0].rate_source, "statutory_nr");
});

test("RS17 rates by supplier IS", () => {
  const meta = rsRateMeta("RS17");
  assert.equal(resolveStatutoryRsRate(meta, { beneficiary_is: "10" }), "0.005");
  assert.equal(resolveStatutoryRsRate(meta, { beneficiary_is: "20" }), "0.01");
  assert.equal(resolveStatutoryRsRate(meta, { beneficiary_is: "35" }), "0.015");
  assert.equal(resolveStatutoryRsRate(meta, { beneficiary_is: "pp" }), "0.015");

  const is20 = computeMonthlyRs({
    lines: [{ code: "RS17", base: "10000.000", beneficiary_is: "20" }],
  });
  assert.equal(is20.lines[0].rate, "0.0100");
  assert.equal(is20.debt, "100.000");

  const is35 = computeMonthlyRs({
    lines: [{ code: "RS17", base: "10000.000", beneficiary_is: "35" }],
  });
  assert.equal(is35.lines[0].rate, "0.0150");
  assert.equal(is35.debt, "150.000");

  const is10 = computeMonthlyRs({
    lines: [{ code: "RS17", base: "10000.000", beneficiary_is: "10" }],
  });
  assert.equal(is10.debt, "50.000");
});

test("RS defaults without override use statutory rates", () => {
  const honoraires = computeMonthlyRs({ lines: [{ code: "RS06", base: "1000.000" }] });
  assert.equal(honoraires.debt, "30.000");
  const loyers = computeMonthlyRs({ lines: [{ code: "RS19", base: "1000.000" }] });
  assert.equal(loyers.debt, "100.000");
  const hotels = computeMonthlyRs({ lines: [{ code: "RS08", base: "1000.000" }] });
  assert.equal(hotels.debt, "50.000");
});

test("RS manual tax required for RS01", () => {
  assert.throws(
    () => computeMonthlyRs({ lines: [{ code: "RS01", base: "1000.000" }] }),
    (err) => err instanceof RsError && err.code === "RS_TAX_REQUIRED",
  );
});

test("TFP Alpha reference case → debt 150 (other 2%)", () => {
  const result = computeMonthlyTfp(TFP_REFERENCE_CASE_ALPHA.inputs);
  assert.equal(result.tax, "200.000");
  assert.equal(result.debt, "150.000");
  assert.equal(result.credit, "0.000");
});

test("TFP industry rate 1%", () => {
  assert.equal(TFP_STATUTORY_RATES.industry, "0.01");
  assert.equal(TFP_STATUTORY_RATES.other, "0.02");
  const result = computeMonthlyTfp({
    wage_base: "10000.000",
    category: "industry",
    opening_balance: "0.000",
  });
  assert.equal(result.tax, "100.000");
  assert.equal(result.debt, "100.000");
});

test("TFP ristourne formation reduces debt", () => {
  const result = computeMonthlyTfp({
    wage_base: "10000.000",
    category: "other",
    rate: "0.02",
    training_credit: "50.000",
    opening_balance: "0.000",
  });
  assert.equal(result.tax_gross, "200.000");
  assert.equal(result.training_credit, "50.000");
  assert.equal(result.tax, "150.000");
  assert.equal(result.debt, "150.000");
});

test("TFP rejects negative wage base", () => {
  assert.throws(
    () => computeMonthlyTfp({ wage_base: "-1.000" }),
    (err) => err instanceof TfpError,
  );
});

test("FOPROLOS 1% and TCL 0.2%/0.1%", () => {
  assert.equal(FOPROLOS_STATUTORY_RATE, "0.01");
  assert.equal(TCL_STATUTORY_RATES.local, "0.002");
  assert.equal(TCL_STATUTORY_RATES.export, "0.001");
  const f = computeFoprolos({ wage_base: "10000.000" });
  assert.equal(f.debt, "100.000");
  const t = computeTcl({ ca_local: "100000.000", ca_export: "50000.000" });
  assert.equal(t.tax_local, "200.000");
  assert.equal(t.tax_export, "50.000");
  assert.equal(t.debt, "250.000");
});

test("Contrib rejects float", () => {
  assert.throws(() => computeFoprolos({ wage_base: 1000 }), (err) => err instanceof ContribError);
});

test("guards period + money; Decimal summary export", () => {
  class E extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  assert.equal(assertPeriod("2026-01", E), "2026-01");
  assert.throws(() => assertPeriod("2026-13", E), (err) => err.code === "PERIOD_INVALID");
  assert.equal(sanitizeMoney("12.5", "x", E), "12.500");
  const text = formatDeclarationExportText({
    period: "2026-01",
    company: { name: "Alpha" },
    taxes: {
      vat: { debt: "940.000" },
      rs: { debt: "360.000" },
      tfp: { debt: "150.000" },
      foprolos: { debt: "100.000" },
      tcl: { debt: "250.000" },
    },
    totals: {
      total_to_pay: new Decimal("940")
        .plus("360")
        .plus("150")
        .plus("100")
        .plus("250")
        .toFixed(3),
      note: "test",
    },
  });
  assert.match(text, /TOTAL À PAYER\s+: 1800\.000/);
  assert.match(text, /jibaya/);
});
