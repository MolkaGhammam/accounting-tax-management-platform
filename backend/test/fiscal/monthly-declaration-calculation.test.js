import test from "node:test";
import assert from "node:assert/strict";
import { calculateMonthlyDeclarationFromSnapshots } from "../../src/services/monthly-declaration-calculation-service.js";
import { loadMonthlyDeclarationFieldMap } from "../../src/services/monthly-declaration-field-map.js";
import { MonthlyDeclaration } from "../../src/models/index.js";

const officialParameter = async ({ code, category }) => ({
  code,
  category,
  calculation_type: "percentage",
  rate_percent: category === "withholding" ? 10 : category === "fodec" ? 1 : 19,
  effective_from: "2026-01-01",
  effective_to: null,
  active: true,
  source_reference: "JIBAYA-TEST-19",
  metadata: {
    verified: true,
    source_url: "https://jibaya.tn/test/vat-19",
    ...(category === "withholding" ? { declaration_field: "ras.l04_res_pp" } : {}),
    ...(category === "fodec" ? { declaration_field: "autres.fodec_professionnel" } : {}),
  },
});

function declarationFixture() {
  return {
    year: 2026,
    month: 10,
    declaration_type: "original",
    anomalies: [],
    company_snapshot: {
      matricule_fiscal: "1234567/A/M/000",
      vat_code: "A",
      category_code: "M",
      commercial_name: "Société de test",
      address_street: "1 rue de la République",
      postal_code: "1000",
      activity_label: "Services",
      consumption_applicable: false,
      hotel_applicable: false,
      license_applicable: false,
    },
    sales_snapshot: {
      net_vat: "19.000",
      source_documents: [{
        sale_id: "sale-1",
        document_type: "invoice",
        document_date: "2026-10-08",
        total_vat: "19.000",
        fiscal_lines: [{
          fiscal_nature: "normal",
          vat_rate_code: "VAT_19",
          vat_rate: "19.000",
          total_ht: "100.000",
          total_fodec: "0.000",
          total_vat: "19.000",
          fodec_eligible: false,
        }],
      }],
    },
    purchases_snapshot: {
      net_vat: "9.500",
      source_documents: [{
        purchase_id: "purchase-1",
        document_type: "invoice",
        document_date: "2026-10-08",
        fiscal_lines: [{
          fiscal_nature: "normal",
          vat_rate_code: "VAT_19",
          vat_rate: "19.000",
          total_ht: "50.000",
          total_fodec: "0.000",
          total_vat: "9.500",
          vat_deductibility: "deductible",
          vat_deduction_category: "other_local",
          fodec_eligible: false,
        }],
      }],
    },
    payments_snapshot: { source_payments: [] },
    opening_vat_credit_snapshot: { credit: "2.000" },
    payroll_snapshot: {
      payroll_validation_status: "locked",
      is_confirmed: true,
      employee_count: 1,
      gross_payroll: "1000.000",
      irpp: "10.000",
      css: "5.000",
      payroll_period: { id: "payroll-1", validated_at: "2026-10-31T00:00:00.000Z" },
      tfp: { applicable: false, status: "not_applicable" },
      foprolos: { applicable: false, status: "not_applicable" },
      tcl: { applicable: false, status: "not_applicable" },
    },
  };
}

test("calculation freezes validated facts into a typed official field map", async () => {
  const [fieldMap, declaration] = await Promise.all([
    loadMonthlyDeclarationFieldMap(),
    declarationFixture(),
  ]);
  const result = await calculateMonthlyDeclarationFromSnapshots({
    declaration,
    fieldMap,
    resolveParameter: officialParameter,
  });

  assert.equal(result.canCalculate, true);
  assert.deepEqual(result.anomalies, []);
  assert.equal(result.calculation.calculations.vat.output.amount, "19.000");
  assert.equal(result.calculation.calculations.vat.input.deductible_amount, "9.500");
  assert.equal(result.calculation.calculations.vat.debt, "7.500");
  assert.equal(result.recap.totals.ras, "15.000");
  assert.equal(result.recap.totals.tva, "7.500");
  assert.equal(result.recap.total_to_pay, "22.500");
  assert.equal(result.fieldMapSnapshot.values["tva.ca_19.base"].value, "100.000");
  assert.equal(result.fieldMapSnapshot.values["tva.ca_19.taux"].value, "0.190000");
  assert.equal(result.fieldMapSnapshot.values["tva.ach_autres_local.deductible"].value, "9.500");
  assert.equal(result.fieldMapSnapshot.values["ras.total.montant"].value, "15.000");
  assert.equal(result.fieldMapSnapshot.values["recap.total.total"].value, "22.500");
  assert.equal(result.fieldMapSnapshot.coverage_report.total_fields, fieldMap.fieldCount);
  assert.ok(result.fieldMapSnapshot.coverage_report.summary.mapped_and_tested > 0);
  assert.ok(result.fieldMapSnapshot.coverage_report.summary.intentionally_unused > 0);
  assert.equal(
    Object.values(result.fieldMapSnapshot.coverage_report.summary).reduce((sum, count) => sum + count, 0),
    fieldMap.fieldCount,
  );
});

test("a taxable purchase cannot become deductible without an explicit decision", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.purchases_snapshot.source_documents[0].fiscal_lines[0].vat_deductibility = "unknown";

  const result = await calculateMonthlyDeclarationFromSnapshots({
    declaration,
    fieldMap,
    resolveParameter: officialParameter,
  });

  assert.equal(result.canCalculate, false);
  assert.ok(result.anomalies.some((item) => item.code === "VAT_DEDUCTIBILITY_UNKNOWN"));
});

test("a non-deductible purchase remains recorded but never reduces VAT due", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.purchases_snapshot.source_documents[0].fiscal_lines[0].vat_deductibility = "non_deductible";

  const result = await calculateMonthlyDeclarationFromSnapshots({
    declaration,
    fieldMap,
    resolveParameter: officialParameter,
  });

  assert.equal(result.canCalculate, true);
  assert.equal(result.calculation.calculations.vat.input.recorded_amount, "9.500");
  assert.equal(result.calculation.calculations.vat.input.deductible_amount, "0.000");
  assert.equal(result.calculation.calculations.vat.debt, "17.000");
});

test("supplier-supported stamp never becomes stamp duty due", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.sales_snapshot.stamp_summary = { invoice_stamp_duty: 0, credit_note_stamp_duty: 0 };
  declaration.purchases_snapshot.stamp_summary = { invoice_stamp_duty: 0, credit_note_stamp_duty: 0 };
  declaration.purchases_snapshot.source_documents[0].stamp_duty = 0;
  declaration.purchases_snapshot.source_documents[0].stamp_duty_supported = 2;

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.canCalculate, true);
  assert.equal(result.calculation.calculations.stampDuty.amount, "0.000");
  assert.equal(result.calculation.calculations.stampDuty.status, "not_applicable");
});

test("legacy generic purchase stamp is excluded and blocks pending accounting review", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.sales_snapshot.stamp_summary = { invoice_stamp_duty: 0, credit_note_stamp_duty: 0 };
  declaration.purchases_snapshot.stamp_summary = { invoice_stamp_duty: 3, credit_note_stamp_duty: 0 };
  declaration.purchases_snapshot.source_documents[0].document_number = "FA-LEGACY-1";
  declaration.purchases_snapshot.source_documents[0].stamp_duty = 3;
  declaration.purchases_snapshot.source_documents[0].stamp_duty_supported = 0;

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.canCalculate, false);
  assert.equal(result.calculation.calculations.stampDuty.amount, "0.000");
  const anomaly = result.anomalies.find((item) => item.code === "LEGACY_PURCHASE_STAMP_REVIEW_REQUIRED");
  assert.ok(anomaly);
  assert.equal(anomaly.severity, "blocking");
  assert.equal(anomaly.details.purchases[0].document_number, "FA-LEGACY-1");
});

test("sales and purchase credit notes reverse VAT exactly once", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.sales_snapshot.net_vat = "15.200";
  declaration.sales_snapshot.source_documents.push({
    sale_id: "sale-credit-1",
    document_type: "credit_note",
    document_date: "2026-10-09",
    fiscal_lines: [{
      fiscal_nature: "normal",
      vat_rate_code: "VAT_19",
      vat_rate: "19.000",
      total_ht: "20.000",
      total_fodec: "0.000",
      total_vat: "3.800",
      fodec_eligible: false,
    }],
  });
  declaration.purchases_snapshot.net_vat = "7.600";
  declaration.purchases_snapshot.source_documents.push({
    purchase_id: "purchase-credit-1",
    document_type: "credit_note",
    document_date: "2026-10-09",
    fiscal_lines: [{
      fiscal_nature: "normal",
      vat_rate_code: "VAT_19",
      vat_rate: "19.000",
      total_ht: "10.000",
      total_fodec: "0.000",
      total_vat: "1.900",
      vat_deductibility: "deductible",
      vat_deduction_category: "other_local",
      fodec_eligible: false,
    }],
  });

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.canCalculate, true);
  assert.equal(result.calculation.calculations.vat.output.amount, "15.200");
  assert.equal(result.calculation.calculations.vat.input.deductible_amount, "7.600");
  assert.equal(result.calculation.calculations.vat.debt, "5.600");
});

test("VAT credit is represented as a positive final amount with the credit direction", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.sales_snapshot.net_vat = "1.000";
  declaration.sales_snapshot.source_documents[0].total_vat = "1.000";
  declaration.sales_snapshot.source_documents[0].fiscal_lines[0].total_vat = "1.000";

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.calculation.calculations.vat.credit, "10.500");
  assert.equal(result.fieldMapSnapshot.values["tva.reste_final.valeur"].value, "10.500");
  assert.equal(result.fieldMapSnapshot.values["tva.reste_final_sens.valeur"].value, "F");
});

test("supplier withholding is included only from an explicitly validated basis and verified rule", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.payments_snapshot = {
    source_payments: [{
      payment_id: "payment-1",
      supplier_id: "supplier-1",
      supplier_profile: { name: "Portfolio Sample 1", entity_type: "individual", residency: "resident" },
      payment_date: "2026-10-08",
      fiscal_nature_code: "PROFESSIONAL_FEES",
      withholding_parameter_code: "WITHHOLDING_10",
      withholding_rate: "10.000",
      withholding_base: "20.000",
      withholding_amount: "2.000",
      net_paid_amount: "18.000",
      withholding_rule: { basis_validated_at: "2026-10-09T00:00:00.000Z", basis_reference: "Validated source" },
    }],
  };

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.canCalculate, true);
  assert.equal(result.calculation.calculations.withholding.supplier_payments.amount, "2.000");
  assert.equal(result.recap.totals.ras, "17.000");
  assert.equal(result.fieldMapSnapshot.values["ras.l04_res_pp.montant"].value, "2.000");
});

test("a beneficiary/category or engine/printed-rate conflict blocks production", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.payments_snapshot = {
    source_payments: [{
      payment_id: "payment-conflict",
      supplier_id: "supplier-company",
      supplier_profile: { name: "Société bénéficiaire", entity_type: "company", residency: "resident" },
      payment_date: "2026-10-08",
      fiscal_nature_code: "PROFESSIONAL_FEES",
      withholding_parameter_code: "WITHHOLDING_CONFLICT",
      withholding_rate: "5.000",
      withholding_base: "20.000",
      withholding_amount: "1.000",
      net_paid_amount: "19.000",
      withholding_rule: { basis_validated_at: "2026-10-09T00:00:00.000Z", basis_reference: "Validated source" },
    }],
  };
  const resolveConflict = async ({ code, category }) => ({
    code,
    category,
    calculation_type: "percentage",
    rate_percent: 5,
    effective_from: "2026-01-01",
    effective_to: null,
    active: true,
    source_reference: "ACCOUNTING_REVIEW_REQUIRED",
    metadata: { verified: true, source_url: "https://example.test/rule", declaration_field: "ras.l04_res_pp" },
  });

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: resolveConflict });

  assert.equal(result.canCalculate, false);
  const conflict = result.anomalies.find((item) => item.code === "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT");
  assert.ok(conflict);
  assert.equal(conflict.severity, "blocking");
  assert.equal(conflict.details.supplier_entity_type, "company");
  assert.equal(conflict.details.declaration_field, "ras.l04_res_pp");
  assert.equal(conflict.details.engine_rate_percent, "5.000");
  assert.equal(conflict.details.official_printed_rate_percent, "10.000");
});

test("approved payroll contributions and configured FODEC are copied to their official fields", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const declaration = declarationFixture();
  declaration.sales_snapshot.source_documents[0].fiscal_lines[0].fodec_eligible = true;
  declaration.sales_snapshot.source_documents[0].fiscal_lines[0].fodec_code = "FODEC_PRO";
  declaration.sales_snapshot.source_documents[0].fiscal_lines[0].fodec_rate = "1.000";
  declaration.sales_snapshot.source_documents[0].fiscal_lines[0].total_fodec = "1.000";
  declaration.payroll_snapshot.tfp = {
    applicable: true,
    status: "approved",
    wage_base: "1000.000",
    tax: "20.000",
    debt: "17.000",
    credit: "0.000",
    result: { category: "industry", rate: "0.0100" },
  };
  declaration.payroll_snapshot.foprolos = {
    applicable: true,
    status: "approved",
    wage_base: "1000.000",
    tax: "10.000",
    debt: "10.000",
    credit: "0.000",
    result: { rate: "0.0100" },
  };
  declaration.payroll_snapshot.tcl = {
    applicable: true,
    status: "approved",
    tax: "3.000",
    debt: "3.000",
    result: { method: "turnover", ca_local: "1000.000", ca_export: "1000.000", tax_local: "2.000", tax_export: "1.000" },
  };

  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, fieldMap, resolveParameter: officialParameter });

  assert.equal(result.canCalculate, true);
  assert.equal(result.fieldMapSnapshot.values["tfp.industrie.du"].value, "20.000");
  assert.equal(result.fieldMapSnapshot.values["tfp.reste.valeur"].value, "17.000");
  assert.equal(result.fieldMapSnapshot.values["foprolos.contribution.du"].value, "10.000");
  assert.equal(result.fieldMapSnapshot.values["tcl.tcl_mois.valeur"].value, "3.000");
  assert.equal(result.fieldMapSnapshot.values["autres.fodec_professionnel.du"].value, "1.000");
  assert.equal(result.fieldMapSnapshot.values["autres.total.du"].value, "1.000");
});

test("test-only or unverified TaxParameters never produce a declaration", async () => {
  const fieldMap = await loadMonthlyDeclarationFieldMap();
  const result = await calculateMonthlyDeclarationFromSnapshots({
    declaration: declarationFixture(),
    fieldMap,
    resolveParameter: async ({ code, category }) => ({
      code,
      category,
      calculation_type: "percentage",
      rate_percent: 19,
      effective_from: "2026-01-01",
      source_reference: "TEST_ONLY",
      metadata: {},
    }),
  });

  assert.equal(result.canCalculate, false);
  assert.ok(result.anomalies.some((item) => item.code === "FISCAL_RULE_NOT_VERIFIED"));
});

test("sales snapshots preserve per-line fiscal evidence when cast by Mongo", () => {
  const declaration = new MonthlyDeclaration({
    user_id: "507f1f77bcf86cd799439011",
    workspace_id: "507f1f77bcf86cd799439012",
    year: 2026,
    month: 10,
    declaration_type: "original",
    revision_number: 0,
    sales_snapshot: {
      period_start: "2026-10-01",
      period_end_exclusive: "2026-11-01",
      source_documents: [{
        sale_id: "507f1f77bcf86cd799439013",
        document_type: "invoice",
        document_number: "FV-1",
        document_date: "2026-10-08",
        fiscal_lines: [{ vat_rate_code: "VAT_19", total_vat: "19.000" }],
      }],
    },
  });

  assert.deepEqual(declaration.sales_snapshot.source_documents[0].fiscal_lines, [{ vat_rate_code: "VAT_19", total_vat: "19.000" }]);
});
