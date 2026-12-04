import { MonthlyRsDeclaration } from "../models/index.js";
import { computeMonthlyRs, emptyRsInputs, RsError } from "./rs-engine.js";
import { rsCatalogPayload, RS_REFERENCE_CASE_ALPHA } from "./rs-form-fields.js";
import { assertCompanyWorkspace, assertNotLocked, assertPeriod } from "./guards.js";
import { listFiscalParties, resolvePartiesForLines } from "./fiscal-parties.js";
import { applyPartyToRsLine } from "./statutory-rates.js";

const MAX_LINES = 50;

function mapRsDoc(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    period: item.period,
    status: item.status,
    lines: Array.isArray(item.lines) ? item.lines : [],
    result: item.result,
    calculated_by: item.calculated_by?.toString?.() ?? item.calculated_by ?? null,
    calculated_at: item.calculated_at?.toISOString?.() ?? item.calculated_at ?? null,
    locked_at: item.locked_at?.toISOString?.() ?? item.locked_at ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

function preferredCodes(workspace) {
  const codes = Array.isArray(workspace.withholding_codes) ? workspace.withholding_codes : [];
  return codes.length ? codes : ["RS06", "RS19"];
}

export async function getRsBootstrap(userId, workspace) {
  assertCompanyWorkspace(workspace, RsError, "La RS");
  const [declarations, parties] = await Promise.all([
    MonthlyRsDeclaration.find({ user_id: userId, workspace_id: workspace._id })
      .sort({ period: -1 })
      .limit(12)
      .lean(),
    listFiscalParties(userId, workspace),
  ]);
  return {
    catalog: rsCatalogPayload(),
    company: {
      id: String(workspace._id),
      name: workspace.name,
      withholding_collector: Boolean(workspace.withholding_collector),
      withholding_codes: Array.isArray(workspace.withholding_codes) ? workspace.withholding_codes : [],
      fiscal_status: workspace.fiscal_status,
      fiscal_regime: workspace.fiscal_regime,
    },
    parties,
    declarations: declarations.map(mapRsDoc),
    reference_case: RS_REFERENCE_CASE_ALPHA,
  };
}

export async function getOrCreateRsPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, RsError, "La RS");
  period = assertPeriod(period, RsError);
  let doc = await MonthlyRsDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc) {
    const inputs = emptyRsInputs(preferredCodes(workspace));
    doc = await MonthlyRsDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      period,
      status: "draft",
      lines: inputs.lines,
      result: null,
    });
  }
  return mapRsDoc(doc);
}

export async function saveAndCalculateRs(userId, workspace, period, body = {}) {
  assertCompanyWorkspace(workspace, RsError, "La RS");
  period = assertPeriod(period, RsError);
  if (!workspace.withholding_collector) {
    const error = new RsError(
      "RS_NOT_APPLICABLE",
      "Cette société n'est pas déclarée comme collectrice de retenues à la source.",
    );
    error.status = 422;
    throw error;
  }

  const existing = await MonthlyRsDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  }).lean();
  assertNotLocked(existing, RsError, "période RS");

  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length === 0) {
    const error = new RsError("RS_LINES_REQUIRED", "Ajoutez au moins une ligne de retenue.");
    error.status = 422;
    throw error;
  }
  if (lines.length > MAX_LINES) {
    const error = new RsError("RS_LINES_LIMIT", `Maximum ${MAX_LINES} lignes de retenue.`);
    error.status = 422;
    throw error;
  }

  const partyMap = await resolvePartiesForLines(userId, workspace._id, lines);
  const enriched = lines.map((line) => {
    const party = line.party_id ? partyMap.get(String(line.party_id)) : null;
    return applyPartyToRsLine(line, party);
  });

  let result;
  try {
    result = computeMonthlyRs({ lines: enriched });
  } catch (error) {
    if (error instanceof RsError) {
      error.status = 422;
      throw error;
    }
    throw error;
  }

  const normalizedLines = result.lines.map((line, index) => ({
    code: line.code,
    base: line.base,
    rate: line.rate,
    tax: line.tax,
    beneficiary_is: line.beneficiary_is || undefined,
    nr_band: line.nr_band || undefined,
    party_id: enriched[index]?.party_id || undefined,
  }));

  const doc = await MonthlyRsDeclaration.findOneAndUpdate(
    { user_id: userId, workspace_id: workspace._id, period },
    {
      $set: {
        user_id: userId,
        workspace_id: workspace._id,
        period,
        status: "calculated",
        lines: normalizedLines,
        result,
        calculated_by: userId,
        calculated_at: new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true },
  );

  return mapRsDoc(doc);
}

export async function approveRsPeriod(userId, workspace, period) {
  assertCompanyWorkspace(workspace, RsError, "La RS");
  period = assertPeriod(period, RsError);
  const doc = await MonthlyRsDeclaration.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    period,
  });
  if (!doc || doc.status !== "calculated" || !doc.result) {
    const error = new RsError("PERIOD_NOT_CALCULATED", "Calculez la période avant de la verrouiller.");
    error.status = 422;
    throw error;
  }
  doc.status = "approved";
  doc.locked_at = new Date();
  await doc.save();
  return mapRsDoc(doc);
}

export function runRsReferenceCase() {
  const result = computeMonthlyRs(RS_REFERENCE_CASE_ALPHA.inputs);
  const expected = RS_REFERENCE_CASE_ALPHA.expected;
  const ok =
    result.total_tax === expected.total_tax &&
    result.debt === expected.debt &&
    result.lines.length === expected.line_count;
  return { ok, result, expected, case: RS_REFERENCE_CASE_ALPHA };
}
