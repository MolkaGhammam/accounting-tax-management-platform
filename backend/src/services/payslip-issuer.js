import { WorkspaceDocument, WorkspaceFolder } from "../models/index.js";
import { computeEmployeePayrollMonth } from "./payroll-month-aggregator.js";
import { loadEmployeePayrollRecords } from "./payroll-data.js";
import { assertPayrollPeriodIssuable } from "./payroll-period.js";
import { buildPayslipNotes, parsePayslipNotes } from "./payslip-staleness.js";
import { generatePayslipWorkbook, PAYSLIP_MIME, payslipFileName } from "./payroll.js";

function isPayslipDocument(document) {
  const text = `${document.document_type || ""} ${document.title || ""} ${
    document.file_name || ""
  }`.toLowerCase();
  return text.includes("fiche de paie") || text.includes("payslip");
}

function periodFromDocument(document) {
  const notes = parsePayslipNotes(document.notes);
  if (notes?.period?.year && notes?.period?.month) {
    return { year: Number(notes.period.year), month: Number(notes.period.month) };
  }
  if (document.period_year && document.period_month) {
    return { year: Number(document.period_year), month: Number(document.period_month) };
  }
  return null;
}

async function findPayslipsForPeriod({ userId, workspaceId, employeeId, year, month }) {
  const docs = await WorkspaceDocument.find({
    user_id: userId,
    workspace_id: workspaceId,
    employee_id: employeeId,
  })
    .select("_id notes document_type title file_name period_year period_month created_at")
    .sort({ created_at: 1 })
    .lean();

  return docs.filter((doc) => {
    if (!isPayslipDocument(doc)) return false;
    const period = periodFromDocument(doc);
    return period?.year === year && period?.month === month;
  });
}

function familyStatusFromEmployee(employee, override) {
  if (override) return override;
  if (employee.is_head_of_family || employee.marital_status === "family_head") {
    return "family_head";
  }
  return employee.marital_status || "single";
}

function childrenCountFromEmployee(employee, override) {
  if (override != null) return Number(override);
  return Number(employee.dependent_children_count ?? employee.children_count ?? 0);
}

/**
 * Issue a payslip from aggregated portal/accounting data (not employee scalar fields).
 */
export async function issueEmployeePayslip({
  employee,
  workspace,
  userId,
  year,
  month,
  paymentDate,
  familyStatus,
  childrenCount,
  accidentRate,
}) {
  await assertPayrollPeriodIssuable(employee.workspace_id, userId, year, month);

  const {
    absences,
    advances,
    payrollVariables,
    holidayWorked,
    conventionAssignments,
    agreementAllowances,
    workspace: loadedWorkspace,
  } = await loadEmployeePayrollRecords(employee.workspace_id, employee._id);

  const breakdown = computeEmployeePayrollMonth({
    employee,
    workspace: workspace || loadedWorkspace,
    year,
    month,
    absences,
    advances,
    payrollVariables,
    holidayWorked,
    conventionAssignments,
    agreementAllowances,
    // Fiche officielle : uniquement les saisies approuvées / appliquées.
    options: { includePending: false },
  });

  const payroll = breakdown.statutory;
  const resolvedFamilyStatus = familyStatusFromEmployee(employee, familyStatus);
  const resolvedChildrenCount = childrenCountFromEmployee(employee, childrenCount);

  const period = {
    year,
    month,
    paymentDate: paymentDate || new Date().toISOString().slice(0, 10),
  };

  const fileData = await generatePayslipWorkbook({
    employee,
    workspace,
    payroll,
    period,
    familyStatus: resolvedFamilyStatus,
    childrenCount: resolvedChildrenCount,
    breakdown,
  });

  const folder = await WorkspaceFolder.findOneAndUpdate(
    {
      user_id: userId,
      workspace_id: workspace._id,
      name: "Fiches de paie",
    },
    {
      $setOnInsert: {
        user_id: userId,
        workspace_id: workspace._id,
        name: "Fiches de paie",
        description: "Bulletins de paie generes pour les employes.",
      },
    },
    { new: true, upsert: true },
  );

  const title = `Fiche de paie ${String(month).padStart(2, "0")}/${year} - ${employee.first_name} ${employee.last_name}`;
  const notes = buildPayslipNotes({ period, breakdown, payroll });
  const fileName = payslipFileName(employee, period);
  const payload = {
    title,
    document_type: "fiche de paie",
    status: "final",
    period_year: year,
    period_month: month,
    notes: JSON.stringify(notes),
    file_name: fileName,
    file_mime: PAYSLIP_MIME,
    file_size: fileData.length,
    file_data: fileData,
    folder_id: folder._id,
  };

  const existing = await findPayslipsForPeriod({
    userId,
    workspaceId: workspace._id,
    employeeId: employee._id,
    year,
    month,
  });

  let document;
  if (existing.length) {
    const [primary, ...duplicates] = existing;
    document = await WorkspaceDocument.findByIdAndUpdate(primary._id, { $set: payload }, { new: true });
    if (duplicates.length) {
      await WorkspaceDocument.deleteMany({ _id: { $in: duplicates.map((row) => row._id) } });
    }
  } else {
    document = await WorkspaceDocument.create({
      user_id: userId,
      workspace_id: workspace._id,
      employee_id: employee._id,
      ...payload,
    });
  }

  return { document, payroll, breakdown, notes, replaced: existing.length > 0 };
}
