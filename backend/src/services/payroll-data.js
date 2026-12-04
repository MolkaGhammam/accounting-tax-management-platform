import {
  AbsenceRecord,
  AgreementAllowance,
  EmployeeAgreementAllowance,
  HolidayWorkedRecord,
  PayrollVariable,
  SalaryAdvance,
  WorkspaceClient,
} from "../models/index.js";
import { resolveAgreementSlug } from "./convention-allowances.js";
import { computeEmployeePayrollMonth } from "./payroll-month-aggregator.js";

export async function loadEmployeePayrollRecords(workspaceId, employeeId) {
  const filter = { workspace_id: workspaceId, employee_id: employeeId };
  const [absences, advances, payrollVariables, holidayWorked, conventionAssignments, workspace] =
    await Promise.all([
      AbsenceRecord.find(filter).sort({ start_date: -1 }).lean(),
      SalaryAdvance.find(filter).sort({ created_at: -1 }).lean(),
      PayrollVariable.find(filter).sort({ created_at: -1 }).lean(),
      HolidayWorkedRecord.find(filter).sort({ date: -1 }).lean(),
      EmployeeAgreementAllowance.find({ ...filter, enabled: true }).lean(),
      WorkspaceClient.findById(workspaceId).lean(),
    ]);

  const keys = [...new Set(conventionAssignments.map((row) => row.allowance_key).filter(Boolean))];
  const agreementAllowances = keys.length
    ? await AgreementAllowance.find({ key: { $in: keys }, active: { $ne: false } }).lean()
    : [];

  return {
    absences,
    advances,
    payrollVariables,
    holidayWorked,
    conventionAssignments,
    agreementAllowances,
    workspace,
  };
}

export function computeEmployeePayrollYear({
  employee,
  workspace = null,
  year,
  absences = [],
  advances = [],
  payrollVariables = [],
  holidayWorked = [],
  conventionAssignments = [],
  agreementAllowances = [],
  options = {},
}) {
  const months = [];
  for (let month = 1; month <= 12; month += 1) {
    months.push(
      computeEmployeePayrollMonth({
        employee,
        workspace,
        year,
        month,
        absences,
        advances,
        payrollVariables,
        holidayWorked,
        conventionAssignments,
        agreementAllowances,
        options,
      }),
    );
  }
  return months;
}

export function serializePayrollBreakdown(result) {
  if (!result) return null;
  return {
    month: result.month,
    baseSalary: result.baseSalary,
    adjustedBase: result.adjustedBase,
    additionsTotal: result.additionsTotal,
    holidayPremiumTotal: result.holidayPremiumTotal ?? 0,
    holidayWorkedDays: result.holidayWorkedDays ?? 0,
    overtimePremiumTotal: result.overtimePremiumTotal ?? 0,
    overtimeHoursTotal: result.overtimeHoursTotal ?? 0,
    conventionAllowanceTotal: result.conventionAllowanceTotal ?? 0,
    absenceDeductionTotal: result.absenceDeductionTotal,
    variableDeductionTotal: result.variableDeductionTotal,
    advanceDeductionTotal: result.advanceDeductionTotal,
    gross: result.gross,
    netPay: result.netPay,
    additions: result.additions.map((row) => ({
      id: row.id || null,
      type: row.type,
      label: row.label,
      amount: row.amount,
      description: row.description ?? null,
      allowanceKey: row.allowanceKey ?? null,
      hours: row.hours ?? null,
      premiumRate: row.premiumRate ?? null,
      hourlyRate: row.hourlyRate ?? null,
      date: row.date ?? null,
    })),
    deductions: result.deductions.map((row) => ({
      id: row.id || null,
      category: row.category,
      type: row.type ?? row.kind ?? null,
      label: row.label,
      amount: row.amount,
      days: row.days ?? null,
    })),
    lineItems: result.lineItems.map((row) => ({
      kind: row.kind,
      code: row.code,
      label: row.label,
      amount: row.amount,
      sourceId: row.sourceId ?? null,
      meta: row.meta ?? null,
    })),
    statutory: {
      contractType: result.statutory.contractType,
      gross: result.statutory.gross,
      cnssBase: result.statutory.cnssBase ?? null,
      employeeCnss: result.statutory.employeeCnss,
      irppMonthly: result.statutory.irppMonthly,
      cssMonthly: result.statutory.cssMonthly,
      netSalary: result.statutory.netSalary,
      netPayable: result.statutory.netPayable,
      employerCnss: result.statutory.employerCnss ?? 0,
      accidentInsurance: result.statutory.accidentInsurance ?? 0,
      bases: result.statutory.bases ?? null,
    },
    cnssSubjectAllowances: result.cnssSubjectAllowances ?? null,
    irppExemptAllowances: result.irppExemptAllowances ?? null,
    sourceSnapshot: result.sourceSnapshot,
  };
}

export async function buildEmployeePayrollResponse(employee, year, month = null, options = {}) {
  const {
    absences,
    advances,
    payrollVariables,
    holidayWorked,
    conventionAssignments,
    agreementAllowances,
    workspace,
  } = await loadEmployeePayrollRecords(employee.workspace_id, employee._id);

  if (month != null) {
    const result = computeEmployeePayrollMonth({
      employee,
      workspace,
      year,
      month,
      absences,
      advances,
      payrollVariables,
      holidayWorked,
      conventionAssignments,
      agreementAllowances,
      options,
    });
    return serializePayrollBreakdown(result);
  }
  const months = computeEmployeePayrollYear({
    employee,
    workspace,
    year,
    absences,
    advances,
    payrollVariables,
    holidayWorked,
    conventionAssignments,
    agreementAllowances,
    options,
  });
  return serializePayrollYear(months);
}

export function serializePayrollYear(months) {
  const serialized = months.map(serializePayrollBreakdown);
  const annual = serialized.reduce(
    (acc, row) => ({
      baseSalary: acc.baseSalary + row.baseSalary,
      additionsTotal: acc.additionsTotal + row.additionsTotal,
      holidayPremiumTotal: acc.holidayPremiumTotal + (row.holidayPremiumTotal || 0),
      conventionAllowanceTotal:
        acc.conventionAllowanceTotal + (row.conventionAllowanceTotal || 0),
      absenceDeductionTotal: acc.absenceDeductionTotal + row.absenceDeductionTotal,
      variableDeductionTotal: acc.variableDeductionTotal + row.variableDeductionTotal,
      advanceDeductionTotal: acc.advanceDeductionTotal + row.advanceDeductionTotal,
      netPay: acc.netPay + row.netPay,
    }),
    {
      baseSalary: 0,
      additionsTotal: 0,
      holidayPremiumTotal: 0,
      conventionAllowanceTotal: 0,
      absenceDeductionTotal: 0,
      variableDeductionTotal: 0,
      advanceDeductionTotal: 0,
      netPay: 0,
    },
  );
  return { months: serialized, annual };
}

export { resolveAgreementSlug };
