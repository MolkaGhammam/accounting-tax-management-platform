import test from "node:test";
import assert from "node:assert/strict";
import { computeEmployeePayrollMonth } from "../../src/services/payroll-month-aggregator.js";
import { isPortalSubmissionMutable } from "../../src/services/portal-submissions.js";

const employee = {
  _id: "emp-review",
  base_salary: 2000,
  contract_type: "CIVP",
  marital_status: "single",
  children_count: 0,
};

test("pending_review is excluded when includePending is false (payslip mode)", () => {
  const pendingOnly = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 3,
    payrollVariables: [
      {
        _id: "pv1",
        type: "transport",
        amount: 100,
        date: "2026-03-10",
        review_status: "pending_review",
      },
    ],
    options: { includePending: false },
  });
  assert.equal(pendingOnly.additionsTotal, 0);
  assert.equal(pendingOnly.netPay, 2000);

  const approved = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 3,
    payrollVariables: [
      {
        _id: "pv1",
        type: "transport",
        amount: 100,
        date: "2026-03-10",
        review_status: "approved",
      },
    ],
    options: { includePending: false },
  });
  assert.equal(approved.additionsTotal, 100);
  assert.equal(approved.netPay, 2100);
});

test("pending_review still included in default preview aggregation", () => {
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 3,
    payrollVariables: [
      {
        _id: "pv1",
        type: "transport",
        amount: 80,
        date: "2026-03-10",
        review_status: "pending_review",
      },
    ],
  });
  assert.equal(result.additionsTotal, 80);
});

test("isPortalSubmissionMutable allows pending/rejected only", () => {
  assert.equal(isPortalSubmissionMutable({ review_status: "pending_review" }), true);
  assert.equal(isPortalSubmissionMutable({ review_status: "rejected" }), true);
  assert.equal(isPortalSubmissionMutable({ review_status: "approved" }), false);
  assert.equal(isPortalSubmissionMutable({ review_status: "applied_to_payroll" }), false);
  assert.equal(isPortalSubmissionMutable({ reviewStatus: "approved" }), false);
});
