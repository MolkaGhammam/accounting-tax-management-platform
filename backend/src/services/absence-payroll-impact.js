import {
  countDaysInMonth,
  DEFAULT_WORKING_DAYS_PER_MONTH,
  isIncludedInPayroll,
  money,
  pick,
} from "./payroll-utils.js";

/** Paid leave / authorized absence — no salary reduction. */
export function isPaidAbsence(row) {
  const type = pick(row, "absence_type", "absenceType") || "other";
  if (type === "authorized") return true;
  if (type === "sick" && pick(row, "justified", "justified")) return true;
  return false;
}

function absenceDeductionAmount(baseSalary, unpaidDays, workingDaysPerMonth) {
  if (unpaidDays <= 0 || baseSalary <= 0) return 0;
  const dailyRate = baseSalary / workingDaysPerMonth;
  return money(dailyRate * unpaidDays);
}

/** Absence deductions for a month (pro-rata on unpaid days only). */
export function absenceDeductionsForMonth(
  absences,
  year,
  month,
  baseSalary,
  { workingDaysPerMonth = DEFAULT_WORKING_DAYS_PER_MONTH, filter = () => true, ...reviewOptions } = {},
) {
  const items = [];
  let unpaidDays = 0;
  const ids = [];

  for (const row of absences || []) {
    if (!filter(row)) continue;
    if (!isIncludedInPayroll(row, reviewOptions)) continue;
    if (isPaidAbsence(row)) continue;

    const days = countDaysInMonth(
      pick(row, "start_date", "startDate"),
      pick(row, "end_date", "endDate"),
      year,
      month,
    );
    if (days <= 0) continue;

    unpaidDays += days;
    const id = String(pick(row, "_id", "id") || "");
    if (id) ids.push(id);
    items.push({
      id,
      type: pick(row, "absence_type", "absenceType") || "other",
      days,
      amount: absenceDeductionAmount(baseSalary, days, workingDaysPerMonth),
      label: "absence_deduction",
    });
  }

  const total = money(items.reduce((sum, row) => sum + row.amount, 0));

  return {
    total,
    unpaidDays,
    items,
    absenceIds: ids,
  };
}
