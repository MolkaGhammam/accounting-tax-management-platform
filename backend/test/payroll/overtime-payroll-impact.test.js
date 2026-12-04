import test from "node:test";
import assert from "node:assert/strict";
import {
  computeOvertimeAmount,
  overtimePremiumForMonth,
} from "../../src/services/overtime-payroll-impact.js";
import { hourlyRateFromEmployee } from "../../src/services/payroll-utils.js";

test("hourly rate from monthly base", () => {
  const rate = hourlyRateFromEmployee({ base_salary: 2200, work_days_per_month: 22 }, null, {
    working_hours_per_day: 8,
  });
  assert.equal(rate, 12.5);
});

test("computeOvertimeAmount applies premium", () => {
  assert.equal(
    computeOvertimeAmount({ hours: 4, hourlyRate: 12.5, premiumRate: 0.25 }),
    62.5,
  );
  assert.equal(
    computeOvertimeAmount({ hours: 2, hourlyRate: 10, premiumRate: 0.5 }),
    30,
  );
  assert.equal(
    computeOvertimeAmount({ hours: 1, hourlyRate: 10, premiumRate: 0.75 }),
    17.5,
  );
});

test("overtimePremiumForMonth aggregates approved HS", () => {
  const result = overtimePremiumForMonth(
    [
      {
        _id: "a",
        type: "overtime_50",
        quantity: 2,
        amount: 0,
        date: "2026-06-03",
        review_status: "approved",
      },
      {
        _id: "b",
        type: "overtime_75",
        quantity: 1,
        amount: 0,
        date: "2026-06-04",
        review_status: "approved",
      },
      {
        _id: "c",
        type: "transport",
        amount: 50,
        date: "2026-06-01",
        review_status: "approved",
      },
    ],
    2026,
    6,
    10,
  );

  // 2×10×1.5 + 1×10×1.75 = 30 + 17.5
  assert.equal(result.total, 47.5);
  assert.equal(result.hoursTotal, 3);
  assert.equal(result.items.length, 2);
});
