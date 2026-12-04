import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import {
  MonthlyContributionDeclaration,
  MonthlyTfpDeclaration,
  PayrollPeriod,
  WorkspaceClient,
} from "../../src/models/index.js";
import { buildMonthlyPayrollSourceSnapshot } from "../../src/services/monthly-payroll-source-service.js";

const URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/lango";
const WORKSPACE_FISCAL_ID = "1452789/A/M/000";
const YEAR = 2026;
const MONTH = 10;

test("monthly declaration copies the locked persisted payroll snapshot and traceable source IDs", async (context) => {
  const parsed = new URL(URI);
  if (!["localhost", "127.0.0.1", "::1"].includes(parsed.hostname) || parsed.pathname !== "/lango") {
    context.skip("local lango database required");
    return;
  }
  await mongoose.connect(URI);
  try {
    const workspace = await WorkspaceClient.findOne({ matricule_fiscal: WORKSPACE_FISCAL_ID });
    if (!workspace) {
      context.skip("run seed:monthly-declaration:e2e-alpha first");
      return;
    }
    const period = await PayrollPeriod.findOne({ workspace_id: workspace._id, year: YEAR, month: MONTH }).lean();
    assert.equal(period?.status, "locked");
    assert.equal(period?.fiscal_snapshot?.is_confirmed, true);

    const snapshot = await buildMonthlyPayrollSourceSnapshot({
      workspace,
      userId: workspace.user_id,
      year: YEAR,
      month: MONTH,
    });
    assert.equal(snapshot.payroll_period.id, String(period._id));
    for (const field of ["gross_payroll", "irpp", "css", "employee_cnss", "employer_cnss", "accident_insurance"]) {
      assert.equal(snapshot[field], period.fiscal_snapshot[field], `${field} must be copied, not recalculated`);
    }
    assert.ok(snapshot.employee_lines.length > 0);
    assert.ok(snapshot.employee_lines.every((line) => mongoose.isValidObjectId(line.payslip_document_id)));

    const [tfp, contributions] = await Promise.all([
      MonthlyTfpDeclaration.findOne({ workspace_id: workspace._id, period: "2026-10" }).lean(),
      MonthlyContributionDeclaration.findOne({ workspace_id: workspace._id, period: "2026-10" }).lean(),
    ]);
    assert.equal(snapshot.tfp.source_document_id, String(tfp._id));
    assert.equal(snapshot.foprolos.source_document_id, String(contributions._id));
    assert.equal(snapshot.tcl.source_document_id, String(contributions._id));
    assert.equal(snapshot.tcl.result.ca_local, "21500.000");
    assert.deepEqual(snapshot.anomalies, []);
  } finally {
    await mongoose.disconnect();
  }
});
