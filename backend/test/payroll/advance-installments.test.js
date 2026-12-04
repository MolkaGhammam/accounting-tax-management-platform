import test from "node:test";
import assert from "node:assert/strict";
import {
  advanceDeductionsForMonth,
  installmentDueForMonth,
} from "../../src/services/advance-installments.js";

const advance = {
  _id: "adv1",
  amount: 1200,
  date: "2026-01-15",
  installments: 3,
  repayment_status: "repaying",
};

test("installmentDueForMonth — middle month uses equal installment", () => {
  assert.equal(installmentDueForMonth(advance, 2026, 2), 400);
});

test("installmentDueForMonth — last month pays remainder", () => {
  assert.equal(installmentDueForMonth(advance, 2026, 3), 400);
});

test("installmentDueForMonth — before start returns 0", () => {
  assert.equal(installmentDueForMonth(advance, 2025, 12), 0);
});

test("installmentDueForMonth — after schedule returns 0", () => {
  assert.equal(installmentDueForMonth(advance, 2026, 5), 0);
});

test("installmentDueForMonth — cancelled and paid advances are ignored", () => {
  assert.equal(
    installmentDueForMonth({ ...advance, repayment_status: "cancelled" }, 2026, 2),
    0,
  );
  assert.equal(
    installmentDueForMonth({ ...advance, repayment_status: "paid" }, 2026, 2),
    0,
  );
});

test("advanceDeductionsForMonth — sums multiple active advances", () => {
  const second = {
    _id: "adv2",
    amount: 600,
    date: "2026-02-01",
    installments: 2,
    repayment_status: "repaying",
  };
  const feb = advanceDeductionsForMonth([advance, second], 2026, 2);
  assert.equal(feb.total, 700);
  assert.equal(feb.items.length, 2);
});
