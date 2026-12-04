import { absenceDeductionsForMonth } from "./absence-payroll-impact.js";
import { advanceDeductionsForMonth } from "./advance-installments.js";
import {
  catalogueMap,
  computeConventionAllowancesForMonth,
} from "./convention-allowances.js";
import { holidayPremiumForMonth } from "./holiday-payroll-impact.js";
import { overtimePremiumForMonth } from "./overtime-payroll-impact.js";
import { splitAdditionBases } from "./payroll-bases.js";
import { aggregatePayrollVariables } from "./payroll-variables-aggregator.js";
import { calculatePayslip } from "./payroll.js";
import {
  hourlyRateFromEmployee,
  isIncludedInPayroll,
  money,
  pick,
  workingDaysPerMonthFromEmployee,
} from "./payroll-utils.js";

function familyStatusFromEmployee(employee) {
  if (pick(employee, "is_head_of_family", "isHeadOfFamily")) return "family_head";
  return pick(employee, "marital_status", "maritalStatus") || "single";
}

function childrenCountFromEmployee(employee) {
  return Number(
    pick(employee, "dependent_children_count", "dependentChildrenCount") ??
      pick(employee, "children_count", "childrenCount") ??
      0,
  );
}

function countFromEmployee(employee, snake, camel, fallback = 0) {
  const value = pick(employee, snake, camel);
  return value == null ? fallback : Number(value) || 0;
}

/**
 * Compute a full monthly payroll breakdown for one employee.
 * Pure function — pass lean documents / API payloads (snake or camel case).
 */
export function computeEmployeePayrollMonth({
  employee,
  workspace = null,
  year,
  month,
  advances = [],
  payrollVariables = [],
  absences = [],
  holidayWorked = [],
  conventionAssignments = [],
  agreementAllowances = [],
  options = {},
}) {
  const baseSalary = money(Number(pick(employee, "base_salary", "baseSalary")) || 0);
  const reviewFilter = options.includePending === false ? { includePending: false } : {};
  const workingDays = workingDaysPerMonthFromEmployee(employee);

  const variables = aggregatePayrollVariables(payrollVariables, year, month, reviewFilter);
  const absencesImpact = absenceDeductionsForMonth(absences, year, month, baseSalary, {
    ...reviewFilter,
    workingDaysPerMonth: workingDays,
  });
  const holidayImpact = holidayPremiumForMonth(
    holidayWorked,
    year,
    month,
    employee,
    baseSalary,
    reviewFilter,
  );
  const hourlyRate = hourlyRateFromEmployee(employee, baseSalary, workspace);
  const overtimeImpact = overtimePremiumForMonth(
    payrollVariables,
    year,
    month,
    hourlyRate,
    reviewFilter,
  );
  const advanceImpact = advanceDeductionsForMonth(advances, year, month, {
    filter: (row) => isIncludedInPayroll(row, reviewFilter),
  });

  const conventionImpact = computeConventionAllowancesForMonth({
    employee,
    workspace,
    assignments: conventionAssignments,
    catalogueByKey: catalogueMap(agreementAllowances),
    year,
    month,
    unpaidAbsenceDays: absencesImpact.unpaidDays,
    workingDaysPerMonth: workingDays,
  });

  const adjustedBase = money(Math.max(0, baseSalary - absencesImpact.total));

  const holidayAdditions = holidayImpact.items.map((row) => ({
    id: row.id,
    type: "holiday_worked",
    label: "holiday_worked_premium",
    amount: row.amount,
    description: row.date,
    date: row.date,
    subjectToCnss: true,
    subjectToIrpp: true,
  }));

  const overtimeAdditions = overtimeImpact.items.map((row) => ({
    id: row.id,
    type: row.type,
    label: row.label,
    amount: row.amount,
    description: row.description,
    date: row.date,
    hours: row.hours,
    premiumRate: row.premiumRate,
    hourlyRate: row.hourlyRate,
    subjectToCnss: true,
    subjectToIrpp: true,
  }));

  const conventionAdditions = conventionImpact.items.map((row) => ({
    id: row.id,
    type: "convention_allowance",
    label: row.label,
    amount: row.amount,
    description: row.description,
    allowanceKey: row.allowanceKey,
    subjectToCnss: row.subjectToCnss,
    subjectToIrpp: row.subjectToIrpp,
  }));

  const allAdditions = [
    ...variables.additions,
    ...holidayAdditions,
    ...overtimeAdditions,
    ...conventionAdditions,
  ];
  const bases = splitAdditionBases(allAdditions);
  const additionsTotal = bases.allowancesTotal;

  const statutory = calculatePayslip({
    contractType: pick(employee, "contract_type", "contractType"),
    baseSalary: adjustedBase,
    allowances: additionsTotal,
    cnssSubjectAllowances: bases.cnssSubjectAllowances,
    irppExemptAllowances: bases.irppExemptAllowances,
    advances: advanceImpact.total,
    otherDeductions: variables.deductionsTotal,
    familyStatus: familyStatusFromEmployee(employee),
    childrenCount: childrenCountFromEmployee(employee),
    studentChildrenCount: countFromEmployee(
      employee,
      "student_children_count",
      "studentChildrenCount",
    ),
    disabledChildrenCount: countFromEmployee(
      employee,
      "disabled_children_count",
      "disabledChildrenCount",
    ),
    dependentParentsCount: countFromEmployee(
      employee,
      "dependent_parents_count",
      "dependentParentsCount",
    ),
    accidentRate:
      pick(employee, "accident_rate", "accidentRate") ??
      pick(workspace, "accident_rate", "accidentRate"),
  });

  const lineItems = buildLineItems({
    baseSalary,
    variables,
    holidayImpact,
    overtimeImpact,
    conventionImpact,
    absencesImpact,
    advanceImpact,
    statutory,
  });

  return {
    year,
    month,
    employeeId: String(pick(employee, "_id", "id") || ""),
    baseSalary,
    adjustedBase,
    additions: allAdditions,
    deductions: [
      ...absencesImpact.items.map((row) => ({ ...row, category: "absence" })),
      ...variables.deductions.map((row) => ({ ...row, category: "variable" })),
      ...advanceImpact.items.map((row) => ({ ...row, category: "advance" })),
    ],
    additionsTotal,
    cnssSubjectAllowances: bases.cnssSubjectAllowances,
    irppExemptAllowances: bases.irppExemptAllowances,
    holidayPremiumTotal: holidayImpact.total,
    holidayWorkedDays: holidayImpact.days,
    overtimePremiumTotal: overtimeImpact.total,
    overtimeHoursTotal: overtimeImpact.hoursTotal,
    overtimeItems: overtimeImpact.items,
    conventionAllowanceTotal: conventionImpact.total,
    conventionAllowances: conventionImpact.items,
    conventionSkipped: conventionImpact.skipped,
    absenceDeductionTotal: absencesImpact.total,
    variableDeductionTotal: variables.deductionsTotal,
    advanceDeductionTotal: advanceImpact.total,
    gross: statutory.gross,
    statutory,
    netPay: statutory.netPayable,
    lineItems,
    sourceSnapshot: {
      baseSalary,
      year,
      month,
      variableIds: [...variables.variableIds, ...overtimeImpact.variableIds],
      absenceIds: absencesImpact.absenceIds,
      holidayWorkedIds: holidayImpact.holidayWorkedIds,
      advanceIds: advanceImpact.items.map((row) => row.id).filter(Boolean),
      conventionAssignmentIds: conventionImpact.assignmentIds,
      unpaidAbsenceDays: absencesImpact.unpaidDays,
      holidayWorkedDays: holidayImpact.days,
      overtimeHours: overtimeImpact.hoursTotal,
      dailyRate: holidayImpact.dailyRate,
      hourlyRate,
      agreementSlug: conventionImpact.agreementSlug,
    },
  };
}

function buildLineItems({
  baseSalary,
  variables,
  holidayImpact,
  overtimeImpact,
  conventionImpact,
  absencesImpact,
  advanceImpact,
  statutory,
}) {
  const lines = [{ kind: "base", code: "base_salary", label: "base_salary", amount: baseSalary }];

  for (const row of variables.additions) {
    lines.push({
      kind: "addition",
      code: row.label,
      label: row.label,
      amount: row.amount,
      sourceId: row.id,
    });
  }

  for (const row of conventionImpact.items) {
    lines.push({
      kind: "addition",
      code: "convention_allowance",
      label: row.description || "convention_allowance",
      amount: row.amount,
      sourceId: row.id,
      meta: { allowanceKey: row.allowanceKey },
    });
  }

  if (holidayImpact.total > 0) {
    lines.push({
      kind: "addition",
      code: "holiday_worked",
      label: "holiday_worked_premium",
      amount: holidayImpact.total,
      meta: {
        days: holidayImpact.days,
        dailyRate: holidayImpact.dailyRate,
        dates: holidayImpact.items.map((row) => row.date),
      },
    });
  }

  for (const row of overtimeImpact.items) {
    lines.push({
      kind: "addition",
      code: row.label,
      label: row.label,
      amount: row.amount,
      sourceId: row.id,
      meta: {
        hours: row.hours,
        premiumRate: row.premiumRate,
        hourlyRate: row.hourlyRate,
      },
    });
  }

  if (absencesImpact.total > 0) {
    lines.push({
      kind: "deduction",
      code: "absence",
      label: "absence_deduction",
      amount: -absencesImpact.total,
      meta: { unpaidDays: absencesImpact.unpaidDays },
    });
  }

  for (const row of variables.deductions) {
    lines.push({
      kind: "deduction",
      code: row.label,
      label: row.label,
      amount: -row.amount,
      sourceId: row.id,
    });
  }

  if (statutory.employeeCnss > 0) {
    lines.push({ kind: "statutory", code: "cnss", label: "employee_cnss", amount: -statutory.employeeCnss });
  }
  if (statutory.irppMonthly > 0) {
    lines.push({ kind: "statutory", code: "irpp", label: "irpp", amount: -statutory.irppMonthly });
  }
  if (statutory.cssMonthly > 0) {
    lines.push({ kind: "statutory", code: "css", label: "css", amount: -statutory.cssMonthly });
  }

  if (advanceImpact.total > 0) {
    lines.push({
      kind: "deduction",
      code: "advances",
      label: "advance_installments",
      amount: -advanceImpact.total,
    });
  }

  lines.push({
    kind: "net",
    code: "net_payable",
    label: "net_payable",
    amount: statutory.netPayable,
  });

  return lines;
}
