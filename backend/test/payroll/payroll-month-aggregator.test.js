import test from "node:test";
import assert from "node:assert/strict";
import { computeEmployeePayrollMonth } from "../../src/services/payroll-month-aggregator.js";

const employee = {
  _id: "emp1",
  base_salary: 2200,
  contract_type: "CIVP",
  marital_status: "single",
  children_count: 0,
};

test("manual fixture — base + bonus − advance (CIVP, no statutory tax)", () => {
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 3,
    payrollVariables: [
      {
        _id: "pv1",
        type: "bonus",
        amount: 150,
        date: "2026-03-10",
        review_status: "approved",
      },
    ],
    advances: [
      {
        _id: "adv1",
        amount: 600,
        date: "2026-03-01",
        installments: 2,
        repayment_status: "repaying",
      },
    ],
    absences: [],
  });

  // CIVP: net = (2200 - 0) + 150 - 300 advance = 2050
  assert.equal(result.baseSalary, 2200);
  assert.equal(result.additionsTotal, 150);
  assert.equal(result.advanceDeductionTotal, 300);
  assert.equal(result.netPay, 2050);
  assert.equal(result.gross, 2350);
});

test("unpaid absence reduces base pro-rata; authorized absence does not", () => {
  const withUnpaid = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 4,
    absences: [
      {
        _id: "abs1",
        absence_type: "unjustified",
        start_date: "2026-04-01",
        end_date: "2026-04-03",
        review_status: "approved",
      },
    ],
  });

  // 3 unpaid days / 22 working days * 2200 ≈ 300
  assert.equal(withUnpaid.absenceDeductionTotal, 300);
  assert.equal(withUnpaid.adjustedBase, 1900);

  const withPaid = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 4,
    absences: [
      {
        _id: "abs2",
        absence_type: "authorized",
        start_date: "2026-04-01",
        end_date: "2026-04-05",
        review_status: "approved",
      },
    ],
  });

  assert.equal(withPaid.absenceDeductionTotal, 0);
  assert.equal(withPaid.adjustedBase, 2200);
});

test("zero base salary employee returns zero net", () => {
  const result = computeEmployeePayrollMonth({
    employee: { ...employee, base_salary: 0 },
    year: 2026,
    month: 1,
  });
  assert.equal(result.netPay, 0);
});

test("no records for month — net equals base (CIVP)", () => {
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 6,
    advances: [],
    payrollVariables: [],
    absences: [],
  });
  assert.equal(result.netPay, 2200);
  assert.equal(result.lineItems.some((line) => line.kind === "net"), true);
});

test("line items include base, addition, deduction and net", () => {
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 3,
    payrollVariables: [
      {
        _id: "pv1",
        type: "transport",
        amount: 80,
        date: "2026-03-05",
        review_status: "approved",
      },
    ],
    advances: [
      {
        _id: "adv1",
        amount: 200,
        date: "2026-03-01",
        installments: 1,
        repayment_status: "repaying",
      },
    ],
  });

  const kinds = result.lineItems.map((line) => line.kind);
  assert.ok(kinds.includes("base"));
  assert.ok(kinds.includes("addition"));
  assert.ok(kinds.includes("deduction"));
  assert.ok(kinds.includes("net"));

  const netLine = result.lineItems.find((line) => line.kind === "net");
  assert.equal(netLine.amount, result.netPay);
});

test("overtime hours are included with legal premiums", () => {
  // base 2200 / 22 days / 8 h = 12.5 DT/h ; 4 h × 12.5 × 1.25 = 62.5
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 5,
    payrollVariables: [
      {
        _id: "ot1",
        type: "overtime_25",
        quantity: 4,
        amount: 0,
        date: "2026-05-10",
        review_status: "approved",
      },
      {
        _id: "pv2",
        type: "bonus",
        amount: 100,
        date: "2026-05-10",
        review_status: "approved",
      },
    ],
  });

  assert.equal(result.overtimePremiumTotal, 62.5);
  assert.equal(result.overtimeHoursTotal, 4);
  assert.equal(result.additionsTotal, 162.5);
  assert.equal(result.netPay, 2362.5);
  assert.ok(result.lineItems.some((line) => line.code === "overtime_25"));
});

test("rejected submissions are excluded from payroll", () => {
  const result = computeEmployeePayrollMonth({
    employee,
    year: 2026,
    month: 5,
    payrollVariables: [
      {
        _id: "pv1",
        type: "bonus",
        amount: 500,
        date: "2026-05-01",
        review_status: "rejected",
      },
    ],
  });
  assert.equal(result.additionsTotal, 0);
  assert.equal(result.netPay, 2200);
});
