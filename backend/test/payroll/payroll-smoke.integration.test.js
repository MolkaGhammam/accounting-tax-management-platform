import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import test from "node:test";
import {
  AbsenceRecord,
  WorkspaceClient,
  WorkspaceDocument,
  WorkspaceEmployee,
} from "../../src/models/index.js";
import { buildEmployeePayrollResponse } from "../../src/services/payroll-data.js";
import { touchPayrollFromAbsence } from "../../src/services/payroll-staleness-hooks.js";
import { issueEmployeePayslip } from "../../src/services/payslip-issuer.js";
import { payslipMetaFromDocument } from "../../src/services/payslip-staleness.js";

const mongoUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/lango";
const SMOKE_YEAR = 2026;
const SMOKE_MONTH = 9;

function countPayslipsForPeriod(documents, year, month) {
  return documents.filter((doc) => {
    const meta = payslipMetaFromDocument(doc);
    return meta?.period?.year === year && meta?.period?.month === month;
  }).length;
}

test("payroll smoke — issue, stale flag, regenerate without duplicate", async (t) => {
  await mongoose.connect(mongoUri);

  const employee = await WorkspaceEmployee.findOne({ base_salary: { $gt: 0 } }).lean();
  if (!employee) {
    t.skip("No employee with base_salary found — run npm run seed:workspaces first.");
    return;
  }

  const workspace = await WorkspaceClient.findById(employee.workspace_id).lean();
  assert.ok(workspace, "Workspace must exist for smoke employee.");

  const absenceFilter = {
    workspace_id: employee.workspace_id,
    employee_id: employee._id,
    start_date: `${SMOKE_YEAR}-09-15`,
    reason: "__payroll_smoke_test__",
  };

  let createdAbsenceId = null;
  let issuedDocumentId = null;

  await AbsenceRecord.deleteMany(absenceFilter);
  const priorDocs = await WorkspaceDocument.find({
    workspace_id: employee.workspace_id,
    employee_id: employee._id,
  }).lean();
  const priorSmokePayslipIds = priorDocs
    .filter((doc) => {
      const meta = payslipMetaFromDocument(doc);
      return meta?.period?.year === SMOKE_YEAR && meta?.period?.month === SMOKE_MONTH;
    })
    .map((doc) => doc._id);
  if (priorSmokePayslipIds.length) {
    await WorkspaceDocument.deleteMany({ _id: { $in: priorSmokePayslipIds } });
  }

  t.after(async () => {
    if (createdAbsenceId) {
      await AbsenceRecord.deleteOne({ _id: createdAbsenceId });
    }
    await mongoose.disconnect();
  });

  const payrollBefore = await buildEmployeePayrollResponse(employee, SMOKE_YEAR, SMOKE_MONTH);
  assert.ok(payrollBefore?.netPay != null, "Portal/accounting breakdown must expose netPay.");

  const firstIssue = await issueEmployeePayslip({
    employee,
    workspace,
    userId: employee.user_id,
    year: SMOKE_YEAR,
    month: SMOKE_MONTH,
    paymentDate: `${SMOKE_YEAR}-09-28`,
  });
  issuedDocumentId = firstIssue.document._id;
  assert.ok(firstIssue.document?._id, "First issue must return a payslip document.");
  assert.equal(
    Math.round(firstIssue.breakdown.netPay * 1000),
    Math.round(payrollBefore.netPay * 1000),
    "Issued payslip net must match payroll API breakdown.",
  );

  const absence = await AbsenceRecord.create({
    workspace_id: employee.workspace_id,
    owner_user_id: employee.user_id,
    employee_id: employee._id,
    start_date: `${SMOKE_YEAR}-09-15`,
    end_date: `${SMOKE_YEAR}-09-16`,
    absence_type: "unjustified",
    justified: false,
    reason: "__payroll_smoke_test__",
    source: "internal",
    review_status: "approved",
  });
  createdAbsenceId = absence._id;

  const marked = await touchPayrollFromAbsence(
    employee.workspace_id,
    employee._id,
    absence.toObject(),
  );
  assert.ok(marked >= 1, "Absence change must mark at least one payslip stale.");

  const staleDoc = await WorkspaceDocument.findById(issuedDocumentId).lean();
  const staleMeta = payslipMetaFromDocument(staleDoc);
  assert.equal(staleMeta?.needsRecalculation, true, "Payslip card must require recalculation.");

  const payrollAfterAbsence = await buildEmployeePayrollResponse(employee, SMOKE_YEAR, SMOKE_MONTH);
  assert.ok(
    payrollAfterAbsence.netPay < payrollBefore.netPay,
    "Unpaid absence must reduce net pay in breakdown.",
  );

  const secondIssue = await issueEmployeePayslip({
    employee,
    workspace,
    userId: employee.user_id,
    year: SMOKE_YEAR,
    month: SMOKE_MONTH,
    paymentDate: `${SMOKE_YEAR}-09-28`,
  });
  assert.equal(secondIssue.replaced, true, "Regeneration must replace the existing payslip.");
  assert.equal(
    String(secondIssue.document._id),
    String(issuedDocumentId),
    "Regeneration must update the same document id, not create a new row.",
  );
  assert.equal(
    Math.round(secondIssue.breakdown.netPay * 1000),
    Math.round(payrollAfterAbsence.netPay * 1000),
    "Regenerated payslip net must match updated breakdown.",
  );

  const freshMeta = payslipMetaFromDocument(secondIssue.document);
  assert.equal(freshMeta?.needsRecalculation, false, "Regenerated payslip must clear stale flag.");

  const employeeDocs = await WorkspaceDocument.find({
    workspace_id: employee.workspace_id,
    employee_id: employee._id,
  }).lean();
  assert.equal(
    countPayslipsForPeriod(employeeDocs, SMOKE_YEAR, SMOKE_MONTH),
    1,
    "Regeneration must not create duplicate payslip cards for the same month.",
  );
});
