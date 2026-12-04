import test from "node:test";
import assert from "node:assert/strict";
import {
  calculatePayslip,
  computeFamilyDeductionAnnual,
} from "../../src/services/payroll.js";

test("married alone is not chef de famille (art. 5)", () => {
  const married = calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "married",
    childrenCount: 0,
  });
  const single = calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "single",
    childrenCount: 0,
  });
  assert.equal(married.familyDeductionAnnual, 0);
  assert.equal(married.irppMonthly, single.irppMonthly);
});

test("family_head gets 300 DT chef deduction", () => {
  const head = calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "family_head",
    childrenCount: 0,
  });
  assert.equal(head.familyDeductionAnnual, 300);
  assert.ok(head.irppAnnual > 0);
});

test("art. 40: 2 children + 1 student + chef", () => {
  const breakdown = computeFamilyDeductionAnnual({
    isFamilyHead: true,
    childrenCount: 2,
    studentChildrenCount: 1,
    disabledChildrenCount: 0,
    dependentParentsCount: 0,
    annualNetBeforeParents: 30_000,
  });
  // 300 + 2*100 + 1000 = 1500
  assert.equal(breakdown.total, 1500);

  const slip = calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "family_head",
    childrenCount: 2,
    studentChildrenCount: 1,
  });
  assert.equal(slip.familyDeductionAnnual, 1500);
  assert.ok(slip.irppMonthly < calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "single",
  }).irppMonthly);
});

test("disabled child: 2000 DT; parent capped at 450", () => {
  const breakdown = computeFamilyDeductionAnnual({
    isFamilyHead: false,
    childrenCount: 0,
    studentChildrenCount: 0,
    disabledChildrenCount: 1,
    dependentParentsCount: 1,
    annualNetBeforeParents: 40_000,
  });
  assert.equal(breakdown.disabledDeduction, 2000);
  assert.equal(breakdown.parentsDeduction, 450);
  assert.equal(breakdown.total, 2450);
});

test("single 2500 DT: CNSS 9.68% and positive IRPP/CSS", () => {
  const slip = calculatePayslip({
    contractType: "CDI",
    baseSalary: 2500,
    familyStatus: "single",
  });
  assert.equal(slip.employeeCnss, 242);
  assert.equal(slip.gross, 2500);
  assert.ok(slip.irppMonthly > 0);
  assert.ok(slip.cssMonthly > 0);
  assert.ok(slip.netPayable < 2500 - 242);
});

test("CIVP: no CNSS / IRPP / CSS", () => {
  const slip = calculatePayslip({
    contractType: "CIVP",
    baseSalary: 2500,
    familyStatus: "family_head",
    childrenCount: 2,
  });
  assert.equal(slip.employeeCnss, 0);
  assert.equal(slip.irppMonthly, 0);
  assert.equal(slip.cssMonthly, 0);
  assert.equal(slip.netPayable, 2500);
});
