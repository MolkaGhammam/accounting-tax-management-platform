import test from "node:test";
import assert from "node:assert/strict";
import {
  isAllowanceActiveInMonth,
  splitAdditionBases,
} from "../../src/services/payroll-bases.js";
import { calculatePayslip } from "../../src/services/payroll.js";
import { computeConventionAllowancesForMonth } from "../../src/services/convention-allowances.js";
import { computeEmployeePayrollMonth } from "../../src/services/payroll-month-aggregator.js";

test("splitAdditionBases separates CNSS / IRPP exempt", () => {
  const bases = splitAdditionBases([
    { amount: 100, subjectToCnss: true, subjectToIrpp: true },
    { amount: 50, subjectToCnss: false, subjectToIrpp: false },
    { amount: 20, subjectToCnss: true, subjectToIrpp: false },
  ]);
  assert.equal(bases.allowancesTotal, 170);
  assert.equal(bases.cnssSubjectAllowances, 120);
  assert.equal(bases.irppExemptAllowances, 70);
});

test("null subject flags default to submitted", () => {
  const bases = splitAdditionBases([{ amount: 80, subjectToCnss: null, subjectToIrpp: null }]);
  assert.equal(bases.cnssSubjectAllowances, 80);
  assert.equal(bases.irppExemptAllowances, 0);
});

test("calculatePayslip uses cnss base distinct from gross", () => {
  const slip = calculatePayslip({
    contractType: "CDI",
    baseSalary: 1000,
    allowances: 200,
    cnssSubjectAllowances: 100,
    irppExemptAllowances: 50,
    familyStatus: "single",
  });
  assert.equal(slip.gross, 1200);
  assert.equal(slip.cnssBase, 1100);
  assert.equal(slip.employeeCnss, 106.48); // 1100 * 0.0968
  assert.ok(slip.employerCnss > 0);
});

test("effective dates filter convention primes", () => {
  const result = computeConventionAllowancesForMonth({
    employee: { base_salary: 1000, collective_agreement_slug: "test" },
    workspace: { collective_agreement_slug: "test" },
    year: 2026,
    month: 3,
    assignments: [{ _id: "a1", allowance_key: "p1", enabled: true, agreement_slug: "test" }],
    catalogueByKey: new Map([
      [
        "p1",
        {
          key: "p1",
          name: "Portfolio Sample 1",
          amount_dt: 100,
          periodicity: "monthly",
          needs_review: false,
          active: true,
          effective_from: "2026-06-01",
          effective_to: null,
          subject_to_cnss: true,
          subject_to_irpp: true,
        },
      ],
    ]),
  });
  assert.equal(result.total, 0);
  assert.equal(result.skipped[0]?.reason, "outside_effective_dates");
  assert.equal(isAllowanceActiveInMonth({ effective_from: "2026-01-01" }, 2026, 3), true);
});

test("rappel and regularisation enter payroll month", () => {
  const result = computeEmployeePayrollMonth({
    employee: {
      _id: "e1",
      base_salary: 2000,
      contract_type: "CIVP",
      marital_status: "single",
    },
    year: 2026,
    month: 4,
    payrollVariables: [
      {
        _id: "r1",
        type: "rappel",
        amount: 150,
        date: "2026-04-10",
        review_status: "approved",
        reference_period: "2026-03",
      },
      {
        _id: "g1",
        type: "regularisation",
        amount: -40,
        date: "2026-04-12",
        review_status: "approved",
      },
    ],
  });
  assert.equal(result.additionsTotal, 150);
  assert.equal(result.variableDeductionTotal, 40);
  assert.equal(result.netPay, 2110);
});
