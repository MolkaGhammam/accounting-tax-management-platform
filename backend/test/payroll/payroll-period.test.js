import test from "node:test";
import assert from "node:assert/strict";
import {
  isPayrollPeriodIssuable,
  isPayrollPeriodWritable,
  payrollPeriodLockError,
} from "../../src/services/payroll-period.js";

test("writable only when open", () => {
  assert.equal(isPayrollPeriodWritable("open"), true);
  assert.equal(isPayrollPeriodWritable(null), true);
  assert.equal(isPayrollPeriodWritable("closed"), false);
  assert.equal(isPayrollPeriodWritable("locked"), false);
});

test("issuable when open or closed, not locked", () => {
  assert.equal(isPayrollPeriodIssuable("open"), true);
  assert.equal(isPayrollPeriodIssuable("closed"), true);
  assert.equal(isPayrollPeriodIssuable("locked"), false);
});

test("lock errors carry HTTP codes", () => {
  const writeErr = payrollPeriodLockError("write");
  assert.equal(writeErr.status, 423);
  assert.equal(writeErr.code, "PAYROLL_PERIOD_CLOSED");
  const issueErr = payrollPeriodLockError("issue");
  assert.equal(issueErr.code, "PAYROLL_PERIOD_LOCKED");
});
