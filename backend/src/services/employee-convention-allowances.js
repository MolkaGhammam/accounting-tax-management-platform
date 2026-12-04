import {
  AgreementAllowance,
  EmployeeAgreementAllowance,
  WorkspaceClient,
  WorkspaceEmployee,
} from "../models/index.js";
import {
  catalogueMap,
  computeConventionAllowancesForMonth,
  resolveAgreementSlug,
  resolveAllowanceAmount,
} from "./convention-allowances.js";
import { money } from "./payroll-utils.js";

function cleanText(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function serializeAssignment(doc, allowance = null) {
  return {
    id: String(doc._id),
    employeeId: String(doc.employee_id),
    workspaceId: String(doc.workspace_id),
    agreementSlug: doc.agreement_slug,
    allowanceKey: doc.allowance_key,
    enabled: doc.enabled !== false,
    amountOverride: doc.amount_override ?? null,
    notes: doc.notes ?? null,
    source: doc.source || "internal",
    allowance: allowance
      ? {
          key: allowance.key,
          name: cleanText(allowance.name),
          amountDt: allowance.amount_dt,
          rate: allowance.rate,
          salaryMultiplier: allowance.salary_multiplier,
          valueType: allowance.value_type,
          periodicity: allowance.periodicity,
          needsReview: Boolean(allowance.needs_review),
          subjectToCnss: allowance.subject_to_cnss,
          subjectToIrpp: allowance.subject_to_irpp,
          prorateByPresence: allowance.prorate_by_presence,
        }
      : null,
    suggestedAmount: allowance?.amount_dt ?? null,
    createdAt: doc.created_at?.toISOString?.() ?? doc.created_at ?? null,
    updatedAt: doc.updated_at?.toISOString?.() ?? doc.updated_at ?? null,
  };
}

export async function loadEmployeeAndWorkspace(ownerUserId, employeeId) {
  const employee = await WorkspaceEmployee.findOne({
    _id: employeeId,
    user_id: ownerUserId,
  }).lean();
  if (!employee) return { employee: null, workspace: null };
  const workspace = await WorkspaceClient.findOne({
    _id: employee.workspace_id,
    user_id: ownerUserId,
  }).lean();
  return { employee, workspace };
}

export async function listCatalogueForEmployee(employee, workspace, { readyOnly = false } = {}) {
  const slug = resolveAgreementSlug(employee, workspace);
  if (!slug) {
    return { agreementSlug: null, allowances: [] };
  }
  const filter = { agreement_slug: slug, active: { $ne: false } };
  if (readyOnly) {
    filter.needs_review = false;
    filter.$or = [
      { amount_dt: { $ne: null } },
      { rate: { $ne: null } },
      { salary_multiplier: { $ne: null } },
    ];
  }
  const rows = await AgreementAllowance.find(filter).sort({ name: 1, key: 1 }).limit(2000).lean();
  const baseSalary = money(Number(employee.base_salary) || 0);
  return {
    agreementSlug: slug,
    allowances: rows.map((row) => ({
      key: row.key,
      name: cleanText(row.name),
      amountDt: row.amount_dt,
      rate: row.rate,
      salaryMultiplier: row.salary_multiplier,
      valueType: row.value_type,
      periodicity: row.periodicity,
      needsReview: Boolean(row.needs_review),
      subjectToCnss: row.subject_to_cnss,
      subjectToIrpp: row.subject_to_irpp,
      prorateByPresence: row.prorate_by_presence,
      suggestedAmount: resolveAllowanceAmount(row, baseSalary),
      chapterTitle: cleanText(row.chapter_title),
    })),
  };
}

export async function listAssignmentsForEmployee(ownerUserId, employeeId) {
  const { employee, workspace } = await loadEmployeeAndWorkspace(ownerUserId, employeeId);
  if (!employee) return null;

  const assignments = await EmployeeAgreementAllowance.find({
    employee_id: employeeId,
    owner_user_id: ownerUserId,
  })
    .sort({ created_at: -1 })
    .lean();

  const keys = assignments.map((row) => row.allowance_key);
  const catalogue = keys.length
    ? await AgreementAllowance.find({ key: { $in: keys } }).lean()
    : [];
  const byKey = catalogueMap(catalogue);
  const baseSalary = money(Number(employee.base_salary) || 0);

  const preview = computeConventionAllowancesForMonth({
    employee,
    workspace,
    assignments: assignments.filter((row) => row.enabled !== false),
    catalogueByKey: byKey,
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
  });

  return {
    agreementSlug: resolveAgreementSlug(employee, workspace) || null,
    assignments: assignments.map((row) => {
      const allowance = byKey.get(row.allowance_key) || null;
      const serialized = serializeAssignment(row, allowance);
      serialized.suggestedAmount = allowance
        ? resolveAllowanceAmount(allowance, baseSalary, {
            amountOverride: row.amount_override,
          })
        : null;
      return serialized;
    }),
    monthlyPreviewTotal: preview.total,
    monthlyPreviewItems: preview.items,
    skipped: preview.skipped,
  };
}

export async function upsertAssignment({
  ownerUserId,
  employeeId,
  allowanceKey,
  enabled = true,
  amountOverride = null,
  notes = null,
  source = "internal",
}) {
  const { employee, workspace } = await loadEmployeeAndWorkspace(ownerUserId, employeeId);
  if (!employee) {
    const err = new Error("Employe introuvable.");
    err.code = "NOT_FOUND";
    err.status = 404;
    throw err;
  }

  const slug = resolveAgreementSlug(employee, workspace);
  if (!slug) {
    const err = new Error("Aucune convention collective sur la societe / l'employe.");
    err.code = "AGREEMENT_REQUIRED";
    err.status = 400;
    throw err;
  }

  const allowance = await AgreementAllowance.findOne({
    key: allowanceKey,
    agreement_slug: slug,
    active: { $ne: false },
  }).lean();
  if (!allowance) {
    const err = new Error("Prime de convention introuvable pour cette convention.");
    err.code = "ALLOWANCE_NOT_FOUND";
    err.status = 404;
    throw err;
  }

  const doc = await EmployeeAgreementAllowance.findOneAndUpdate(
    { employee_id: employeeId, allowance_key: allowanceKey },
    {
      $set: {
        workspace_id: employee.workspace_id,
        owner_user_id: ownerUserId,
        employee_id: employeeId,
        agreement_slug: slug,
        allowance_key: allowanceKey,
        enabled: enabled !== false,
        amount_override:
          amountOverride == null || amountOverride === ""
            ? null
            : money(Number(amountOverride)),
        notes: notes ? String(notes).trim().slice(0, 500) : null,
        source,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  ).lean();

  // Keep employee slug/title in sync with company when assigning
  if (!employee.collective_agreement_slug) {
    await WorkspaceEmployee.updateOne(
      { _id: employeeId },
      {
        $set: {
          collective_agreement_slug: slug,
          collective_agreement_title:
            workspace?.collective_agreement || allowance.agreement_title || slug,
        },
      },
    );
  }

  return serializeAssignment(doc, allowance);
}

export async function removeAssignment(ownerUserId, employeeId, assignmentId) {
  const result = await EmployeeAgreementAllowance.deleteOne({
    _id: assignmentId,
    employee_id: employeeId,
    owner_user_id: ownerUserId,
  });
  return result.deletedCount > 0;
}
