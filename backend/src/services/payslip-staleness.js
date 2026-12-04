import { createHash } from "node:crypto";
import { WorkspaceDocument } from "../models/index.js";
import { buildEmployeePayrollResponse } from "./payroll-data.js";
import { parseYearMonth } from "./payroll-utils.js";

export function parsePayslipNotes(raw) {
  if (!raw) return null;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function payrollSnapshotHash(breakdown) {
  const snapshot = breakdown?.sourceSnapshot || {};
  const payload = JSON.stringify({
    baseSalary: snapshot.baseSalary ?? breakdown?.baseSalary ?? 0,
    variableIds: [...(snapshot.variableIds || [])].sort(),
    absenceIds: [...(snapshot.absenceIds || [])].sort(),
    advanceIds: [...(snapshot.advanceIds || [])].sort(),
    unpaidAbsenceDays: snapshot.unpaidAbsenceDays ?? 0,
    netPay: breakdown?.netPay ?? 0,
    gross: breakdown?.gross ?? 0,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

export function buildPayslipNotes({ period, breakdown, payroll }) {
  return {
    generated: true,
    /*
     * Version 2 adds the payroll values that were actually used to issue
     * this payslip.  The monthly declaration consumes these persisted values
     * only after the payroll period is locked; it must never recompute an
     * employee's payroll from mutable employee, absence or bonus data.
     */
    version: 2,
    needsRecalculation: false,
    issuedAt: new Date().toISOString(),
    contractType: payroll.contractType,
    gross: payroll.gross,
    netPayable: payroll.netPayable,
    netPay: breakdown.netPay,
    fiscalValues: {
      gross: payroll.gross,
      irpp: payroll.irppMonthly,
      css: payroll.cssMonthly,
      employeeCnss: payroll.employeeCnss,
      employerCnss: payroll.employerCnss,
      accidentInsurance: payroll.accidentInsurance,
    },
    period,
    sourceSnapshot: breakdown.sourceSnapshot,
    snapshotHash: payrollSnapshotHash(breakdown),
    lineItemsSummary: {
      baseSalary: breakdown.baseSalary,
      additionsTotal: breakdown.additionsTotal,
      absenceDeductionTotal: breakdown.absenceDeductionTotal,
      variableDeductionTotal: breakdown.variableDeductionTotal,
      advanceDeductionTotal: breakdown.advanceDeductionTotal,
    },
  };
}

export function monthsSpannedByDateRange(startDate, endDate) {
  const start = parseYearMonth(startDate);
  const end = parseYearMonth(endDate);
  if (!start || !end) return [];

  const months = [];
  let year = start.year;
  let month = start.month;
  const guard = 48;

  while (year < end.year || (year === end.year && month <= end.month)) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    if (months.length >= guard) break;
  }
  return months;
}

export function monthsSpannedByAdvance(advance) {
  const start = parseYearMonth(advance?.date);
  if (!start) return [];
  const total = Math.max(1, Number(advance.installments) || 1);
  const months = [];
  let year = start.year;
  let month = start.month;
  for (let i = 0; i < total; i += 1) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

export function monthFromPayrollVariable(variable) {
  const ym = parseYearMonth(variable?.date || variable?.created_at || variable?.createdAt);
  return ym ? [{ year: ym.year, month: ym.month }] : [];
}

function uniqueMonths(monthLists) {
  const seen = new Set();
  const out = [];
  for (const list of monthLists) {
    for (const item of list || []) {
      const key = `${item.year}-${item.month}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

function isPayslipDoc(document) {
  const text = `${document.document_type || ""} ${document.title || ""} ${
    document.file_name || ""
  }`.toLowerCase();
  return text.includes("fiche de paie") || text.includes("payslip");
}

function periodFromNotes(notes, document) {
  if (notes?.period?.year && notes?.period?.month) {
    return { year: Number(notes.period.year), month: Number(notes.period.month) };
  }
  if (document.period_year && document.period_month) {
    return { year: Number(document.period_year), month: Number(document.period_month) };
  }
  return null;
}

export async function markPayslipsNeedsRecalculation({ workspaceId, employeeId, months }) {
  const targets = uniqueMonths([months]);
  if (!targets.length) return 0;

  const docs = await WorkspaceDocument.find({
    workspace_id: workspaceId,
    employee_id: employeeId,
  })
    .select("_id notes document_type title file_name period_year period_month")
    .lean();

  let updated = 0;
  const now = new Date().toISOString();

  for (const doc of docs) {
    if (!isPayslipDoc(doc)) continue;
    const notes = parsePayslipNotes(doc.notes);
    if (!notes?.generated) continue;
    const period = periodFromNotes(notes, doc);
    if (!period) continue;
    const hit = targets.some((t) => t.year === period.year && t.month === period.month);
    if (!hit) continue;

    const next = {
      ...notes,
      needsRecalculation: true,
      staleAt: now,
    };
    await WorkspaceDocument.updateOne({ _id: doc._id }, { $set: { notes: JSON.stringify(next) } });
    updated += 1;
  }
  return updated;
}

export async function markAllEmployeePayslipsStale(workspaceId, employeeId) {
  const docs = await WorkspaceDocument.find({
    workspace_id: workspaceId,
    employee_id: employeeId,
  })
    .select("_id notes document_type title file_name")
    .lean();

  let updated = 0;
  const now = new Date().toISOString();
  for (const doc of docs) {
    if (!isPayslipDoc(doc)) continue;
    const notes = parsePayslipNotes(doc.notes);
    if (!notes?.generated) continue;
    const next = { ...notes, needsRecalculation: true, staleAt: now };
    await WorkspaceDocument.updateOne({ _id: doc._id }, { $set: { notes: JSON.stringify(next) } });
    updated += 1;
  }
  return updated;
}

/** Recompute hash for an issued payslip; returns whether recalculation is needed. */
export async function evaluatePayslipStaleness(document, employee) {
  const notes = parsePayslipNotes(document.notes);
  if (!notes?.generated || !notes.snapshotHash) {
    return { needsRecalculation: Boolean(notes?.needsRecalculation), notes };
  }
  const period = periodFromNotes(notes, document);
  if (!period || !employee) {
    return { needsRecalculation: Boolean(notes.needsRecalculation), notes };
  }

  const current = await buildEmployeePayrollResponse(employee, period.year, period.month);
  const currentHash = payrollSnapshotHash({
    ...current,
    sourceSnapshot: current.sourceSnapshot,
  });
  const needsRecalculation = currentHash !== notes.snapshotHash;
  return { needsRecalculation, notes, currentHash, storedHash: notes.snapshotHash };
}

export function payslipMetaFromDocument(document) {
  const notes = parsePayslipNotes(document.notes);
  if (!notes?.generated) return null;
  return {
    needsRecalculation: Boolean(notes.needsRecalculation),
    period: notes.period || null,
    netPayable: notes.netPayable ?? null,
    issuedAt: notes.issuedAt ?? null,
  };
}
