import {
  dailyRateFromEmployee,
  isIncludedInPayroll,
  money,
  parseYearMonth,
  pick,
  workingDaysPerMonthFromEmployee,
} from "./payroll-utils.js";

/**
 * Holiday-worked premium for a month: +1 × daily rate per worked holiday day
 * (monthly salary already covers the day → total 2× for that day).
 */
export function holidayPremiumForMonth(
  holidayWorked = [],
  year,
  month,
  employee,
  baseSalary,
  reviewOptions = {},
) {
  const dailyRate = dailyRateFromEmployee(employee, baseSalary);
  const workingDays = workingDaysPerMonthFromEmployee(employee);
  const items = [];
  const ids = [];
  let days = 0;

  for (const row of holidayWorked || []) {
    if (!isIncludedInPayroll(row, reviewOptions)) continue;
    const date = pick(row, "date", "date");
    const ym = parseYearMonth(date);
    if (!ym || ym.year !== year || ym.month !== month) continue;

    days += 1;
    const id = String(pick(row, "_id", "id") || "");
    if (id) ids.push(id);
    items.push({
      id,
      date: String(date).slice(0, 10),
      amount: dailyRate,
      label: "holiday_worked_premium",
      type: "holiday_worked",
    });
  }

  return {
    total: money(dailyRate * days),
    days,
    dailyRate,
    workingDaysPerMonth: workingDays,
    items,
    holidayWorkedIds: ids,
  };
}
