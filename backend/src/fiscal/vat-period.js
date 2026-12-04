import { OpeningBalance, MonthlyVatDeclaration } from "../models/index.js";
import { computeMonthlyVat, emptyVatInputs, previousPeriod, VatError } from "./vat-engine.js";
import { vatCatalogPayload, VAT_REFERENCE_CASE_ALPHA } from "./vat-form-fields.js";
import { assertCompanyWorkspace, assertNotLocked, assertPeriod, sanitizeMoney } from "./guards.js";

function mapVatDoc(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    period: item.period,
    status: item.status,
    sales_base_7: item.sales_base_7,
    sales_base_13: item.sales_base_13,
    sales_base_19: item.sales_base_19,
    sales_base_export_0: item.sales_base_export_0 || "0.000",
    purchases_local_tax: item.purchases_local_tax,
    purchases_import_tax: item.purchases_import_tax,
    opening_credit: item.opening_credit,
    opening_credit_source: item.opening_credit_source || null,
    prorata_current: item.prorata_current || null,
    result: item.result,
    calculated_by: item.calculated_by?.toString?.() ?? item.calculated_by ?? null,
    calculated_at: item.calculated_at?.toISOString?.() ?? item.calculated_at ?? null,
    locked_at: item.locked_at?.toISOString?.() ?? item.locked_at ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

async function resolveOpeningCredit(userId, workspace, period) {
  const prev = previousPeriod(period);
  if (prev) {
    const prior = await MonthlyVatDeclaration.findOne({
      user_id: userId,
      workspace_id: workspace._id,
      period: prev,
      status: { $in: ["calculated", "approved"] },
    }).lean();
    if (prior?.result?.credit != null) {
      return { opening_credit: String(prior.result.credit), source: `carry_forward:${prev}` };
    }
  }
  const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
  return { opening_credit: opening?.vat_credit || "0.000", source: "opening_balance" };
}

export async function getVatBootstrap(userId, workspace) {
  assertCompanyWorkspace(workspace, VatError, "La TVA");
  const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
  const declarations = await MonthlyVatDeclaration.find({ user_id: userId, workspace_id: workspace._id })
    .sort({ period: -1 })
    .limit(12)
    .lean();
  return {
    catalog: vatCatalogPayload(),
    company: {
      id: String(workspace._id),
      name: workspace.name,
      vat_status: workspace.vat_status,
      vat_code: workspace.vat_code,
      fiscal_status: workspace.fiscal_status,
      fiscal_regime: workspace.fiscal_regime,
      prorata_current: workspace.prorata_current || null,
    },
    opening_credit: opening?.vat_credit || "0.000",
    declarations: declarations.map(mapVatDoc),
    reference_case: VAT_REFERENCE_CASE_ALPHA,
  };
}

export async function getOrCreateVatPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, VatError, "La TVA");
  period = assertPeriod(period, VatError);
  let doc = await MonthlyVatDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc) {
    const resolved = await resolveOpeningCredit(userId, workspace, period);
    const inputs = emptyVatInputs(resolved.opening_credit);
    doc = await MonthlyVatDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      period,
      status: "draft",
      ...inputs,
      opening_credit_source: resolved.source,
      prorata_current: workspace.prorata_current || null,
      result: null,
    });
  }
  return mapVatDoc(doc);
}

export async function saveAndCalculateVat(userId, workspace, period, body = {}) {
  assertCompanyWorkspace(workspace, VatError, "La TVA");
  period = assertPeriod(period, VatError);
  if (workspace.vat_status === "not_subject" || workspace.vat_code === "B" || workspace.vat_code === "N") {
    const error = new VatError(
      "VAT_NOT_APPLICABLE",
      "Cette société n'est pas assujettie à la TVA (code carte / statut).",
    );
    error.status = 422;
    throw error;
  }

  const existing = await MonthlyVatDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  }).lean();
  assertNotLocked(existing, VatError, "période TVA");

  const resolved = await resolveOpeningCredit(userId, workspace, period);
  const inputs = {
    sales_base_7: sanitizeMoney(body.sales_base_7, "sales_base_7", VatError),
    sales_base_13: sanitizeMoney(body.sales_base_13, "sales_base_13", VatError),
    sales_base_19: sanitizeMoney(body.sales_base_19, "sales_base_19", VatError),
    sales_base_export_0: sanitizeMoney(
      body.sales_base_export_0 ?? body.sales_base_0,
      "sales_base_export_0",
      VatError,
    ),
    purchases_local_tax: sanitizeMoney(body.purchases_local_tax, "purchases_local_tax", VatError),
    purchases_import_tax: sanitizeMoney(body.purchases_import_tax, "purchases_import_tax", VatError),
    opening_credit: resolved.opening_credit,
    vat_status: workspace.vat_status,
    vat_code: workspace.vat_code,
    prorata_current: workspace.prorata_current,
  };

  let result;
  try {
    result = computeMonthlyVat(inputs);
  } catch (error) {
    if (error instanceof VatError) {
      error.status = 422;
      throw error;
    }
    throw error;
  }

  const doc = await MonthlyVatDeclaration.findOneAndUpdate(
    { user_id: userId, workspace_id: workspace._id, period },
    {
      $set: {
        user_id: userId,
        workspace_id: workspace._id,
        period,
        status: "calculated",
        sales_base_7: inputs.sales_base_7,
        sales_base_13: inputs.sales_base_13,
        sales_base_19: inputs.sales_base_19,
        sales_base_export_0: inputs.sales_base_export_0,
        purchases_local_tax: inputs.purchases_local_tax,
        purchases_import_tax: inputs.purchases_import_tax,
        opening_credit: inputs.opening_credit,
        opening_credit_source: resolved.source,
        prorata_current: workspace.prorata_current || null,
        result,
        calculated_by: userId,
        calculated_at: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true },
  );

  return mapVatDoc(doc);
}

export async function approveVatPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, VatError, "La TVA");
  period = assertPeriod(period, VatError);
  const doc = await MonthlyVatDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc || doc.status !== "calculated" || !doc.result) {
    const error = new VatError("PERIOD_NOT_CALCULATED", "Calculez la période avant de la verrouiller.");
    error.status = 422;
    throw error;
  }
  doc.status = "approved";
  doc.locked_at = new Date();
  await doc.save();
  return mapVatDoc(doc);
}

export function runReferenceCase() {
  const result = computeMonthlyVat(VAT_REFERENCE_CASE_ALPHA.inputs);
  const expected = VAT_REFERENCE_CASE_ALPHA.expected;
  const ok =
    result.tax_due === expected.tax_due &&
    result.deductions === expected.deductions &&
    result.debt === expected.debt &&
    result.credit === expected.credit;
  return { ok, result, expected, case: VAT_REFERENCE_CASE_ALPHA };
}
