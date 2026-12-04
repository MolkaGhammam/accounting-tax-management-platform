/** Shared helpers for payroll aggregation services. */

export const DEFAULT_WORKING_DAYS_PER_MONTH = 22;

export function money(value) {
  return Math.round((Number(value) || 0) * 1000) / 1000;
}

export function parseYearMonth(value) {
  if (!value) return null;
  const normalized = String(value).includes("T") ? String(value).slice(0, 10) : String(value).slice(0, 10);
  const parts = normalized.replace(/\//g, "-").split("-");
  if (parts.length < 2) return null;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  return { year, month };
}

export function monthIndexFromStart(start, year, month) {
  return (year - start.year) * 12 + (month - start.month);
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** Inclusive calendar-day overlap between [start, end] and a month. */
export function countDaysInMonth(startDate, endDate, year, month) {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  if (!start || !end) return 0;

  const monthStart = new Date(year, month - 1, 1);
  const monthEnd = new Date(year, month - 1, daysInMonth(year, month));
  const rangeStart = start > monthStart ? start : monthStart;
  const rangeEnd = end < monthEnd ? end : monthEnd;
  if (rangeStart > rangeEnd) return 0;

  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((rangeEnd - rangeStart) / msPerDay) + 1;
}

function parseIsoDate(value) {
  const parsed = parseYearMonth(value);
  if (!parsed) return null;
  const normalized = String(value).includes("T") ? String(value).slice(0, 10) : String(value).slice(0, 10);
  const [y, m, d] = normalized.split("-").map(Number);
  if (!Number.isFinite(d)) return new Date(parsed.year, parsed.month - 1, 1);
  return new Date(y, m - 1, d);
}

export function pick(row, snake, camel) {
  if (row == null) return undefined;
  if (row[snake] !== undefined) return row[snake];
  return row[camel];
}

/** Working days used for daily rate (employee override or default 22). */
export function workingDaysPerMonthFromEmployee(employee) {
  const raw = pick(employee, "work_days_per_month", "workDaysPerMonth");
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return n;
  return DEFAULT_WORKING_DAYS_PER_MONTH;
}

/** Daily rate = monthly base / working days. */
export function dailyRateFromEmployee(employee, baseSalaryOverride) {
  const base =
    baseSalaryOverride != null
      ? Number(baseSalaryOverride) || 0
      : Number(pick(employee, "base_salary", "baseSalary")) || 0;
  const days = workingDaysPerMonthFromEmployee(employee);
  if (base <= 0 || days <= 0) return 0;
  return money(base / days);
}

/**
 * Taux horaire = salaire de base / (jours ouvrés × heures/jour).
 * Heures/jour : override employé, sinon company.working_hours_per_day, sinon 8.
 */
export function hourlyRateFromEmployee(employee, baseSalaryOverride, company = null) {
  const daily = dailyRateFromEmployee(employee, baseSalaryOverride);
  const fromEmployee = Number(pick(employee, "hours_per_day", "hoursPerDay"));
  const fromCompany = company
    ? Number(pick(company, "working_hours_per_day", "workingHoursPerDay"))
    : NaN;
  const hoursPerDay =
    Number.isFinite(fromEmployee) && fromEmployee > 0
      ? fromEmployee
      : Number.isFinite(fromCompany) && fromCompany > 0
        ? fromCompany
        : 8;
  if (daily <= 0 || hoursPerDay <= 0) return 0;
  return money(daily / hoursPerDay);
}

export const PAYROLL_INCLUDED_REVIEW_STATUSES = new Set([
  "approved",
  "applied_to_payroll",
  "pending_review",
]);

export function isIncludedInPayroll(row, { includePending = true } = {}) {
  const status = pick(row, "review_status", "reviewStatus") || "pending_review";
  if (status === "rejected") return false;
  if (!includePending && status === "pending_review") return false;
  return PAYROLL_INCLUDED_REVIEW_STATUSES.has(status);
}
