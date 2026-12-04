import { Decimal } from "decimal.js";
import { WorkspaceDocument, WorkspaceEmployee } from "../models/index.js";
import { parsePayslipNotes } from "./payslip-staleness.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const REQUIRED_FISCAL_VALUES = Object.freeze([
  "gross",
  "irpp",
  "css",
  "employeeCnss",
  "employerCnss",
  "accidentInsurance",
]);

function isPayslipDocument(document) {
  const text = `${document.document_type || ""} ${document.title || ""} ${
    document.file_name || ""
  }`.toLowerCase();
  return text.includes("fiche de paie") || text.includes("payslip");
}

function periodFromDocument(document, notes) {
  if (notes?.period?.year && notes?.period?.month) {
    return { year: Number(notes.period.year), month: Number(notes.period.month) };
  }
  if (document.period_year && document.period_month) {
    return { year: Number(document.period_year), month: Number(document.period_month) };
  }
  return null;
}

function decimalOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  try {
    const decimal = new Decimal(String(value).replace(",", "."));
    return decimal.isFinite() ? decimal : null;
  } catch {
    return null;
  }
}

function fixedMoney(value) {
  return value.toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toFixed(3);
}

function anomaly(code, message, details = {}) {
  return {
    code,
    severity: "blocking",
    section: "payroll",
    message,
    details,
  };
}

/**
 * Aggregate already-issued payslips without invoking the payroll calculator.
 *
 * This is deliberately exported as a pure function so the source-locking
 * invariant can be verified without MongoDB. Amounts stay null when the
 * source is incomplete: a missing value must never become a silent zero.
 */
export function buildPersistedPayrollPeriodSnapshot({
  year,
  month,
  employees,
  documents,
  frozenAt = new Date(),
}) {
  const activeEmployees = (employees || []).filter((employee) => employee.status === "active");
  const activeIds = new Set(activeEmployees.map((employee) => String(employee._id)));
  const candidatesByEmployee = new Map();

  for (const document of documents || []) {
    if (document.status !== "final" || !isPayslipDocument(document)) continue;
    const notes = parsePayslipNotes(document.notes);
    if (!notes?.generated) continue;
    const period = periodFromDocument(document, notes);
    if (period?.year !== year || period?.month !== month) continue;

    const employeeId = document.employee_id ? String(document.employee_id) : null;
    if (!employeeId || !activeIds.has(employeeId)) continue;
    const rows = candidatesByEmployee.get(employeeId) || [];
    rows.push({ document, notes });
    candidatesByEmployee.set(employeeId, rows);
  }

  const anomalies = [];
  const lines = [];
  const totals = {
    gross: new Decimal(0),
    irpp: new Decimal(0),
    css: new Decimal(0),
    employeeCnss: new Decimal(0),
    employerCnss: new Decimal(0),
    accidentInsurance: new Decimal(0),
  };

  for (const employee of activeEmployees) {
    const employeeId = String(employee._id);
    const payslips = candidatesByEmployee.get(employeeId) || [];
    if (payslips.length === 0) {
      anomalies.push(
        anomaly(
          "PAYROLL_PAYSLIP_MISSING",
          "Une fiche de paie finale est requise pour chaque employé actif avant le verrouillage.",
          { employee_id: employeeId },
        ),
      );
      continue;
    }
    if (payslips.length !== 1) {
      anomalies.push(
        anomaly(
          "PAYROLL_PAYSLIP_DUPLICATE",
          "Plusieurs fiches de paie finales existent pour un même employé et une même période.",
          { employee_id: employeeId, document_ids: payslips.map((item) => String(item.document._id)) },
        ),
      );
      continue;
    }

    const { document, notes } = payslips[0];
    if (notes.needsRecalculation) {
      anomalies.push(
        anomaly(
          "PAYROLL_PAYSLIP_STALE",
          "Une fiche de paie doit être régénérée avant le verrouillage de la période.",
          { employee_id: employeeId, document_id: String(document._id) },
        ),
      );
      continue;
    }

    const fiscalValues = notes.fiscalValues;
    const values = {};
    const missing = [];
    for (const field of REQUIRED_FISCAL_VALUES) {
      const amount = decimalOrNull(fiscalValues?.[field]);
      if (amount === null) missing.push(field);
      else values[field] = amount;
    }
    if (missing.length) {
      anomalies.push(
        anomaly(
          "PAYROLL_FISCAL_VALUES_MISSING",
          "La fiche de paie ne contient pas tous les montants fiscaux figés requis.",
          { employee_id: employeeId, document_id: String(document._id), missing_fields: missing },
        ),
      );
      continue;
    }

    for (const field of REQUIRED_FISCAL_VALUES) totals[field] = totals[field].plus(values[field]);
    lines.push({
      employee_id: employeeId,
      payslip_document_id: String(document._id),
      gross: fixedMoney(values.gross),
      irpp: fixedMoney(values.irpp),
      css: fixedMoney(values.css),
      employee_cnss: fixedMoney(values.employeeCnss),
      employer_cnss: fixedMoney(values.employerCnss),
      accident_insurance: fixedMoney(values.accidentInsurance),
      issued_at: notes.issuedAt ?? null,
    });
  }

  const isConfirmed = anomalies.length === 0;
  return {
    version: 1,
    frozen_at: new Date(frozenAt).toISOString(),
    period: `${year}-${String(month).padStart(2, "0")}`,
    payroll_validation_status: "locked",
    is_confirmed: isConfirmed,
    employee_count: activeEmployees.length,
    employees_with_payroll: lines.length,
    gross_payroll: isConfirmed ? fixedMoney(totals.gross) : null,
    irpp: isConfirmed ? fixedMoney(totals.irpp) : null,
    css: isConfirmed ? fixedMoney(totals.css) : null,
    employee_cnss: isConfirmed ? fixedMoney(totals.employeeCnss) : null,
    employer_cnss: isConfirmed ? fixedMoney(totals.employerCnss) : null,
    accident_insurance: isConfirmed ? fixedMoney(totals.accidentInsurance) : null,
    employee_lines: lines,
    anomalies,
    source_note:
      "Agrégat figé de fiches de paie finales; aucune règle de paie n'a été recalculée.",
  };
}

export async function freezePayrollPeriodSnapshot({ workspaceId, userId, year, month, frozenAt }) {
  const [employees, documents] = await Promise.all([
    WorkspaceEmployee.find({
      user_id: userId,
      workspace_id: workspaceId,
      status: "active",
    })
      .select("_id status")
      .lean(),
    WorkspaceDocument.find({
      user_id: userId,
      workspace_id: workspaceId,
      status: "final",
    })
      .select("_id employee_id status document_type title file_name period_year period_month notes")
      .lean(),
  ]);

  return buildPersistedPayrollPeriodSnapshot({
    year,
    month,
    employees,
    documents,
    frozenAt,
  });
}
