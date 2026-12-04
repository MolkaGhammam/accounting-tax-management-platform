import { PayrollPeriod } from "../models/index.js";
import { parseYearMonth } from "./payroll-utils.js";
import { freezePayrollPeriodSnapshot } from "./payroll-period-snapshot.js";

export const PAYROLL_PERIOD_STATUSES = Object.freeze(["open", "closed", "locked"]);

export function serializePayrollPeriod(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    year: doc.year,
    month: doc.month,
    status: doc.status || "open",
    openedAt: doc.opened_at ? new Date(doc.opened_at).toISOString() : null,
    closedAt: doc.closed_at ? new Date(doc.closed_at).toISOString() : null,
    lockedAt: doc.locked_at ? new Date(doc.locked_at).toISOString() : null,
  };
}

export function yearMonthFromDate(value) {
  return parseYearMonth(value);
}

/** Portail : créations / modifications seulement si période ouverte (ou absente). */
export function isPayrollPeriodWritable(status) {
  return !status || status === "open";
}

/** Émission fiche : autorisée si open ou closed ; interdite si locked. */
export function isPayrollPeriodIssuable(status) {
  return !status || status === "open" || status === "closed";
}

export function payrollPeriodLockError(kind = "write") {
  const err = new Error(
    kind === "issue"
      ? "Cette période de paie est verrouillée. Réouverture requise pour émettre une fiche."
      : "Cette période de paie est clôturée. Les saisies ne sont plus acceptées.",
  );
  err.status = 423;
  err.code = kind === "issue" ? "PAYROLL_PERIOD_LOCKED" : "PAYROLL_PERIOD_CLOSED";
  return err;
}

export async function getPayrollPeriod(workspaceId, year, month) {
  return PayrollPeriod.findOne({ workspace_id: workspaceId, year, month });
}

export async function ensurePayrollPeriod(workspaceId, ownerUserId, year, month) {
  let period = await PayrollPeriod.findOne({ workspace_id: workspaceId, year, month });
  if (period) return period;
  period = await PayrollPeriod.create({
    workspace_id: workspaceId,
    owner_user_id: ownerUserId,
    year,
    month,
    status: "open",
    opened_at: new Date(),
  });
  return period;
}

/**
 * Refuse les écritures portail si la période du mois est closed/locked.
 * Crée la période en open si absente.
 */
export async function assertPayrollPeriodWritable(workspaceId, ownerUserId, year, month) {
  const period = await ensurePayrollPeriod(workspaceId, ownerUserId, year, month);
  if (!isPayrollPeriodWritable(period.status)) {
    throw payrollPeriodLockError("write");
  }
  return period;
}

/** Refuse l'émission de fiche si la période est locked. */
export async function assertPayrollPeriodIssuable(workspaceId, ownerUserId, year, month) {
  const period = await ensurePayrollPeriod(workspaceId, ownerUserId, year, month);
  if (!isPayrollPeriodIssuable(period.status)) {
    throw payrollPeriodLockError("issue");
  }
  return period;
}

export async function setPayrollPeriodStatus(workspaceId, ownerUserId, year, month, status) {
  if (!PAYROLL_PERIOD_STATUSES.includes(status)) {
    const err = new Error("Statut de période invalide.");
    err.status = 400;
    err.code = "VALIDATION_ERROR";
    throw err;
  }

  const period = await ensurePayrollPeriod(workspaceId, ownerUserId, year, month);
  const now = new Date();
  const updates = { status };

  if (status === "open") {
    updates.closed_at = null;
    updates.locked_at = null;
    updates.fiscal_snapshot = null;
    if (!period.opened_at) updates.opened_at = now;
  } else if (status === "closed") {
    updates.closed_at = now;
    updates.locked_at = null;
    updates.fiscal_snapshot = null;
  } else if (status === "locked") {
    updates.locked_at = now;
    if (!period.closed_at) updates.closed_at = now;
    updates.fiscal_snapshot = await freezePayrollPeriodSnapshot({
      workspaceId,
      userId: ownerUserId,
      year,
      month,
      frozenAt: now,
    });
  }

  const updated = await PayrollPeriod.findOneAndUpdate(
    { _id: period._id },
    { $set: updates },
    { new: true },
  );
  return updated;
}

export async function listPayrollPeriods(workspaceId, { year } = {}) {
  const filter = { workspace_id: workspaceId };
  if (year != null) filter.year = Number(year);
  return PayrollPeriod.find(filter).sort({ year: -1, month: -1 }).lean();
}
