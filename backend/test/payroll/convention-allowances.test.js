import test from "node:test";
import assert from "node:assert/strict";
import {
  amountForMonth,
  computeConventionAllowancesForMonth,
  resolveAllowanceAmount,
} from "../../src/services/convention-allowances.js";
import { computeEmployeePayrollMonth } from "../../src/services/payroll-month-aggregator.js";

test("resolveAllowanceAmount: fixed DT, multiplier, rate %", () => {
  assert.equal(resolveAllowanceAmount({ amount_dt: 30.199 }, 2000), 30.199);
  assert.equal(resolveAllowanceAmount({ salary_multiplier: 1 }, 2200), 2200);
  assert.equal(resolveAllowanceAmount({ rate: 5 }, 2000), 100);
  assert.equal(resolveAllowanceAmount({ rate: 0.05 }, 2000), 100);
  assert.equal(
    resolveAllowanceAmount({ amount_dt: 10 }, 2000, { amountOverride: 55 }),
    55,
  );
  assert.equal(resolveAllowanceAmount({ needs_review: true }, 2000), null);
});

test("amountForMonth: annual /12, monthly full, occasional skipped", () => {
  assert.equal(amountForMonth({ periodicity: "شهري" }, 120), 120);
  assert.equal(amountForMonth({ periodicity: "سنوي" }, 1200), 100);
  assert.equal(amountForMonth({ periodicity: "عند مناسبة" }, 200), null);
});

test("computeConventionAllowancesForMonth sums ready assignments", () => {
  const catalogueByKey = new Map([
    [
      "conv::prime-001",
      {
        key: "conv::prime-001",
        name: "منحة النقل",
        amount_dt: 40,
        periodicity: "شهري",
        needs_review: false,
        active: true,
      },
    ],
    [
      "conv::prime-002",
      {
        key: "conv::prime-002",
        name: "منحة سنوية",
        amount_dt: 1200,
        periodicity: "سنوي",
        needs_review: false,
        active: true,
      },
    ],
  ]);

  const result = computeConventionAllowancesForMonth({
    employee: {
      base_salary: 2000,
      collective_agreement_slug: "conv",
    },
    assignments: [
      { _id: "a1", allowance_key: "conv::prime-001", agreement_slug: "conv", enabled: true },
      { _id: "a2", allowance_key: "conv::prime-002", agreement_slug: "conv", enabled: true },
      { _id: "a3", allowance_key: "missing", agreement_slug: "conv", enabled: true },
    ],
    catalogueByKey,
    year: 2026,
    month: 3,
  });

  assert.equal(result.total, 140); // 40 + 100
  assert.equal(result.items.length, 2);
  assert.equal(result.skipped.some((row) => row.reason === "catalogue_missing"), true);
});

test("aggregator includes convention primes in gross", () => {
  const result = computeEmployeePayrollMonth({
    employee: {
      _id: "emp1",
      base_salary: 2000,
      contract_type: "CDI",
      marital_status: "single",
      collective_agreement_slug: "conv",
    },
    year: 2026,
    month: 3,
    conventionAssignments: [
      { _id: "a1", allowance_key: "conv::prime-001", agreement_slug: "conv", enabled: true },
    ],
    agreementAllowances: [
      {
        key: "conv::prime-001",
        name: "Transport",
        amount_dt: 50,
        periodicity: "شهري",
        needs_review: false,
        active: true,
      },
    ],
  });

  assert.equal(result.conventionAllowanceTotal, 50);
  assert.equal(result.gross, 2050);
  assert.ok(result.lineItems.some((row) => row.code === "convention_allowance"));
});
