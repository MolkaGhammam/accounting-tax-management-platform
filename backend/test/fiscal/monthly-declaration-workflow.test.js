import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { calculateMonthlyDeclarationFromSnapshots } from "../../src/services/monthly-declaration-calculation-service.js";
import { changedFrozenSourceIds, transitionMonthlyDeclaration, officialCorrectiveBlocker, internalRevisionBlocker, selectCurrentDeclarationRevision } from "../../src/services/monthly-declaration-service.js";
import { generateMonthlyDeclarationArtifacts } from "../../src/services/monthly-declaration-generation-service.js";
import { MonthlyDeclaration } from "../../src/models/index.js";

const root = path.resolve(import.meta.dirname, "../../..");
const officialXsd = path.join(root, "knowledge", "declaration_mensuelle.xsd");

function officialParameter({ code, category }) {
  return {
    code,
    category,
    calculation_type: "percentage",
    rate_percent: category === "withholding" ? 10 : category === "fodec" ? 1 : 19,
    effective_from: "2026-01-01",
    effective_to: null,
    active: true,
    source_reference: `JIBAYA-2026-${category.toUpperCase()}`,
    metadata: {
      verified: true,
      source_url: `https://jibaya.tn/legislation/2026/${category}`,
      ...(category === "withholding" ? { declaration_field: "ras.l04_res_pp" } : {}),
      ...(category === "fodec" ? { declaration_field: "autres.fodec_professionnel" } : {}),
    },
  };
}

test("application engine survives the real declaration workflow and generates official artifacts", async () => {
  const declaration = {
    _id: "declaration-workflow-1",
    year: 2026,
    month: 10,
    declaration_type: "original",
    revision_number: 0,
    status: "draft",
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
    async save() { this.saved = true; },
  };

  const calculation = await calculateMonthlyDeclarationFromSnapshots({
    declaration,
    resolveParameter: async (query) => officialParameter(query),
  });
  assert.equal(calculation.canCalculate, true);
  assert.deepEqual(calculation.anomalies, []);
  declaration.tax_calculation_snapshot = calculation.calculation;
  declaration.recap_snapshot = calculation.recap;
  declaration.field_map_snapshot = calculation.fieldMapSnapshot;
  declaration.anomalies = calculation.anomalies;
  declaration.status = "calculated";

  for (const action of ["review", "validate", "approve"]) {
    await transitionMonthlyDeclaration({ declaration, action, userId: "reviewer-1" });
  }
  assert.equal(declaration.status, "approved");
  assert.equal(
    declaration.field_map_snapshot.values["recap.total.total"].value,
    declaration.tax_calculation_snapshot.recap.total_to_pay,
  );
  assert.ok(declaration.tax_calculation_snapshot.legal_sources.every((source) => !source.source_reference.includes("TEST_ONLY")));

  const created = [];
  const result = await generateMonthlyDeclarationArtifacts({
    declaration,
    workspace: { _id: "workspace-workflow-1" },
    userId: "reviewer-1",
    xsdPath: officialXsd,
    documentModel: {
      async create(payload) {
        created.push(payload);
        return { ...payload, _id: `artifact-${created.length}` };
      },
    },
  });

  assert.equal(declaration.status, "generated");
  assert.equal(declaration.generation_snapshot.xsd_validated, true);
  assert.equal(declaration.generation_snapshot.reconciled, true);
  assert.equal(created.length, 3);
  assert.ok(created.every((document) => document.file_data.length > 0));
  assert.match(created.find((document) => document.file_mime === "application/xml").file_data.toString("utf8"), /<declarationMensuelle[\s\S]*<section/);
  assert.equal(result.xlsxDocument.file_mime, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(result.xmlDocument.file_mime, "application/xml");
  assert.equal(result.pdfDocument.file_mime, "application/pdf");
  assert.equal(declaration.saved, true);
});

test("a corrective declaration is structurally linked to the declaration it replaces", async () => {
  const corrective = new MonthlyDeclaration({
    user_id: "507f1f77bcf86cd799439011",
    workspace_id: "507f1f77bcf86cd799439012",
    year: 2026,
    month: 10,
    declaration_type: "rectifying",
    revision_number: 1,
    based_on_declaration_id: "507f1f77bcf86cd799439013",
    status: "corrective",
  });
  await corrective.validate();
  assert.equal(corrective.declaration_type, "rectifying");
  assert.equal(corrective.revision_number, 1);
  assert.equal(String(corrective.based_on_declaration_id), "507f1f77bcf86cd799439013");

  const invalid = new MonthlyDeclaration({
    user_id: "507f1f77bcf86cd799439011",
    workspace_id: "507f1f77bcf86cd799439012",
    year: 2026,
    month: 10,
    declaration_type: "rectifying",
    revision_number: 1,
    status: "corrective",
  });
  await assert.rejects(() => invalid.validate(), /MONTHLY_DECLARATION_BASE_REQUIRED/);
});

test("an internal correction is versioned without being labelled as an official rectifying filing", async () => {
  const revision = new MonthlyDeclaration({
    user_id: "507f1f77bcf86cd799439011",
    workspace_id: "507f1f77bcf86cd799439012",
    year: 2026,
    month: 10,
    declaration_type: "internal_revision",
    revision_number: 2,
    based_on_declaration_id: "507f1f77bcf86cd799439013",
    status: "corrective",
  });
  await revision.validate();
  assert.equal(revision.declaration_type, "internal_revision");
  assert.equal(revision.filing_status, "not_filed");
  assert.equal(revision.payment_status, "unknown");
});

test("official corrective requires a filed non-demo declaration with evidence", () => {
  assert.equal(officialCorrectiveBlocker({ status: "generated", filing_status: "not_filed" }), "MONTHLY_DECLARATION_CORRECTIVE_NOT_ALLOWED");
  assert.equal(officialCorrectiveBlocker({ status: "generated", filing_status: "filed", filing_snapshot: { receipt: "R1" }, metadata: { demo_marker: "demo" } }), "MONTHLY_DECLARATION_DEMO_CORRECTIVE_FORBIDDEN");
  assert.equal(officialCorrectiveBlocker({ status: "generated", filing_status: "filed", filing_snapshot: { receipt: "R1" } }), null);
  assert.equal(internalRevisionBlocker({ status: "generated", filing_status: "not_filed" }), null);
  assert.equal(internalRevisionBlocker({ status: "generated", filing_status: "filed" }), "MONTHLY_DECLARATION_INTERNAL_REVISION_NOT_ALLOWED");
});

test("cancelled revisions never become the automatically selected version", () => {
  const selected = selectCurrentDeclarationRevision([
    { id: "original", revision_number: 0, status: "generated" },
    { id: "cancelled-1", revision_number: 1, status: "cancelled" },
    { id: "cancelled-2", revision_number: 2, status: "cancelled" },
  ]);
  assert.equal(selected.id, "original");
});

test("a validated declaration detects source version changes before validation", () => {
  const frozen = [
    { sale_id: "sale-1", source_version: 2 },
    { sale_id: "sale-2", source_version: 4 },
    { sale_id: "sale-3", source_version: 1 },
  ];
  const current = [
    { _id: "sale-1", __v: 2, status: "validated" },
    { _id: "sale-2", __v: 5, status: "validated" },
    { _id: "sale-3", __v: 1, status: "cancelled" },
  ];
  assert.deepEqual(changedFrozenSourceIds(frozen, current, "sale_id"), ["sale-2", "sale-3"]);
});
