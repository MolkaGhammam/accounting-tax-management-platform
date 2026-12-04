import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPayslipNotes,
  monthsSpannedByAdvance,
  monthsSpannedByDateRange,
  payrollSnapshotHash,
} from "../../src/services/payslip-staleness.js";
import { computeEmployeePayrollMonth } from "../../src/services/payroll-month-aggregator.js";

test("monthsSpannedByDateRange covers each month in range", () => {
  const months = monthsSpannedByDateRange("2026-01-28", "2026-03-02");
  assert.deepEqual(months, [
    { year: 2026, month: 1 },
    { year: 2026, month: 2 },
    { year: 2026, month: 3 },
  ]);
});

test("monthsSpannedByAdvance follows installment schedule", () => {
  const months = monthsSpannedByAdvance({ date: "2026-04-15", installments: 2 });
  assert.deepEqual(months, [
    { year: 2026, month: 4 },
    { year: 2026, month: 5 },
  ]);
});

test("buildPayslipNotes stores snapshot hash and clears needsRecalculation", () => {
  const employee = {
    _id: "emp1",
    base_salary: 2000,
    contract_type: "CIVP",
    marital_status: "single",
    children_count: 0,
  };
  const breakdown = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 6,
    advances: [],
    payrollVariables: [],
    absences: [],
  });
  const notes = buildPayslipNotes({
    period: { year: 2026, month: 6, paymentDate: "2026-06-30" },
    breakdown,
    payroll: breakdown.statutory,
  });
  assert.equal(notes.needsRecalculation, false);
  assert.equal(notes.snapshotHash, payrollSnapshotHash(breakdown));
  assert.equal(notes.netPay, 2000);
  assert.equal(notes.fiscalValues.gross, 2000);
  assert.equal(notes.fiscalValues.irpp, 0);
  assert.equal(notes.fiscalValues.css, 0);
});

test("payrollSnapshotHash changes when net pay changes", () => {
  const employee = {
    _id: "emp1",
    base_salary: 2000,
    contract_type: "CIVP",
    marital_status: "single",
    children_count: 0,
  };
  const base = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 6,
    advances: [],
    payrollVariables: [],
    absences: [],
  });
  const withBonus = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 6,
    advances: [],
    payrollVariables: [
      {
        _id: "pv1",
        type: "bonus",
        amount: 100,
        date: "2026-06-01",
        review_status: "approved",
      },
    ],
    absences: [],
  });
  assert.notEqual(payrollSnapshotHash(base), payrollSnapshotHash(withBonus));
});
