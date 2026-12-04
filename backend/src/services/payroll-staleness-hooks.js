import {
  markAllEmployeePayslipsStale,
  markPayslipsNeedsRecalculation,
  monthFromPayrollVariable,
  monthsSpannedByAdvance,
  monthsSpannedByDateRange,
} from "./payslip-staleness.js";
import { pick } from "./payroll-utils.js";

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

export async function touchPayrollFromAbsence(workspaceId, employeeId, record, prior = null) {
  const months = uniqueMonths([
    monthsSpannedByDateRange(
      pick(record, "start_date", "startDate"),
      pick(record, "end_date", "endDate"),
    ),
    prior
      ? monthsSpannedByDateRange(
          pick(prior, "start_date", "startDate"),
          pick(prior, "end_date", "endDate"),
        )
      : [],
  ]);
  return markPayslipsNeedsRecalculation({ workspaceId, employeeId, months });
}

export async function touchPayrollFromAdvance(workspaceId, employeeId, record, prior = null) {
  const months = uniqueMonths([
    monthsSpannedByAdvance({
      date: pick(record, "date", "date"),
      installments: pick(record, "installments", "installments"),
    }),
    prior
      ? monthsSpannedByAdvance({
          date: pick(prior, "date", "date"),
          installments: pick(prior, "installments", "installments"),
        })
      : [],
  ]);
  return markPayslipsNeedsRecalculation({ workspaceId, employeeId, months });
}

export async function touchPayrollFromVariable(workspaceId, employeeId, record, prior = null) {
  const months = uniqueMonths([
    monthFromPayrollVariable(record),
    prior ? monthFromPayrollVariable(prior) : [],
  ]);
  return markPayslipsNeedsRecalculation({ workspaceId, employeeId, months });
}

export async function touchPayrollFromHolidayWorked(workspaceId, employeeId, record, prior = null) {
  const months = uniqueMonths([
    monthsSpannedByDateRange(
      pick(record, "date", "date"),
      pick(record, "date", "date"),
    ),
    prior
      ? monthsSpannedByDateRange(pick(prior, "date", "date"), pick(prior, "date", "date"))
      : [],
  ]);
  return markPayslipsNeedsRecalculation({ workspaceId, employeeId, months });
}

export async function touchPayrollFromEmployeeProfile(workspaceId, employeeId) {
  return markAllEmployeePayslipsStale(workspaceId, employeeId);
}
