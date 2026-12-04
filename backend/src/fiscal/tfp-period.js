import { OpeningBalance, MonthlyTfpDeclaration } from "../models/index.js";
import { computeMonthlyTfp, emptyTfpInputs, TfpError } from "./tfp-engine.js";
import { tfpCatalogPayload, TFP_REFERENCE_CASE_ALPHA } from "./tfp-form-fields.js";
import { assertCompanyWorkspace, assertNotLocked, assertPeriod, sanitizeMoney } from "./guards.js";

function mapTfpDoc(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    period: item.period,
    status: item.status,
    wage_base: item.wage_base,
    training_credit: item.training_credit || "0.000",
    rate: item.rate,
    category: item.category,
    opening_balance: item.opening_balance,
    result: item.result,
    calculated_by: item.calculated_by?.toString?.() ?? item.calculated_by ?? null,
    calculated_at: item.calculated_at?.toISOString?.() ?? item.calculated_at ?? null,
    locked_at: item.locked_at?.toISOString?.() ?? item.locked_at ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

export async function getTfpBootstrap(userId, workspace) {
  assertCompanyWorkspace(workspace, TfpError, "La TFP");
  const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
  const declarations = await MonthlyTfpDeclaration.find({ user_id: userId, workspace_id: workspace._id })
    .sort({ period: -1 })
    .limit(12)
    .lean();
  return {
    catalog: tfpCatalogPayload(),
    company: {
      id: String(workspace._id),
      name: workspace.name,
      tfp_applicable: Boolean(workspace.tfp_applicable),
      tfp_activity_category: workspace.tfp_activity_category || "other",
      fiscal_status: workspace.fiscal_status,
    },
    opening_balance: opening?.tfp_balance || "0.000",
    declarations: declarations.map(mapTfpDoc),
    reference_case: TFP_REFERENCE_CASE_ALPHA,
  };
}

export async function getOrCreateTfpPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, TfpError, "La TFP");
  period = assertPeriod(period, TfpError);
  let doc = await MonthlyTfpDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc) {
    const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
    const category = workspace.tfp_activity_category === "industry" ? "industry" : "other";
    const inputs = emptyTfpInputs(opening?.tfp_balance || "0.000", category);
    doc = await MonthlyTfpDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      period,
      status: "draft",
      ...inputs,
      result: null,
    });
  }
  return mapTfpDoc(doc);
}

export async function saveAndCalculateTfp(userId, workspace, period, body = {}) {
  assertCompanyWorkspace(workspace, TfpError, "La TFP");
  period = assertPeriod(period, TfpError);
  if (!workspace.tfp_applicable) {
    const error = new TfpError("TFP_NOT_APPLICABLE", "La TFP n'est pas activée sur cette fiche société.");
    error.status = 422;
    throw error;
  }

  const existing = await MonthlyTfpDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  }).lean();
  assertNotLocked(existing, TfpError, "période TFP");

  const opening = await OpeningBalance.findOne({ user_id: userId, workspace_id: workspace._id }).lean();
  const category = workspace.tfp_activity_category === "industry" ? "industry" : "other";
  const inputs = {
    wage_base: sanitizeMoney(body.wage_base, "wage_base", TfpError),
    training_credit: sanitizeMoney(
      body.training_credit ?? body.ristourne ?? "0.000",
      "training_credit",
      TfpError,
    ),
    category,
    rate: body.rate != null && body.rate !== "" ? String(body.rate) : undefined,
    opening_balance: opening?.tfp_balance || "0.000",
  };

  let result;
  try {
    result = computeMonthlyTfp(inputs);
  } catch (error) {
    if (error instanceof TfpError) {
      error.status = 422;
      throw error;
    }
    throw error;
  }

  const doc = await MonthlyTfpDeclaration.findOneAndUpdate(
    { user_id: userId, workspace_id: workspace._id, period },
    {
      $set: {
        user_id: userId,
        workspace_id: workspace._id,
        period,
        status: "calculated",
        wage_base: result.wage_base,
        training_credit: result.training_credit || "0.000",
        rate: result.rate,
        category: result.category,
        opening_balance: result.opening_balance,
        result,
        calculated_by: userId,
        calculated_at: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true },
  );

  return mapTfpDoc(doc);
}

export async function approveTfpPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, TfpError, "La TFP");
  period = assertPeriod(period, TfpError);
  const doc = await MonthlyTfpDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc || doc.status !== "calculated" || !doc.result) {
    const error = new TfpError("PERIOD_NOT_CALCULATED", "Calculez la période avant de la verrouiller.");
    error.status = 422;
    throw error;
  }
  doc.status = "approved";
  doc.locked_at = new Date();
  await doc.save();
  return mapTfpDoc(doc);
}

export function runTfpReferenceCase() {
  const result = computeMonthlyTfp(TFP_REFERENCE_CASE_ALPHA.inputs);
  const expected = TFP_REFERENCE_CASE_ALPHA.expected;
  const ok =
    result.tax === expected.tax && result.debt === expected.debt && result.credit === expected.credit;
  return { ok, result, expected, case: TFP_REFERENCE_CASE_ALPHA };
}
