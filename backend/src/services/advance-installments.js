import { money, monthIndexFromStart, parseYearMonth, pick } from "./payroll-utils.js";

/**
 * Installment due for a single advance in a calendar month.
 * Skips cancelled/paid advances and installments already marked paid.
 */
export function installmentDueForMonth(advance, year, month) {
  const status = pick(advance, "repayment_status", "repaymentStatus");
  if (status === "cancelled" || status === "paid") return 0;

  const start = parseYearMonth(pick(advance, "date", "date"));
  if (!start) return 0;

  const idx = monthIndexFromStart(start, year, month);
  const total = Math.max(1, Number(pick(advance, "installments", "installments")) || 1);
  if (idx < 0 || idx >= total) return 0;

  const paidCount = Number(pick(advance, "paid_installments", "paidInstallments")) || 0;
  if (idx < paidCount) return 0;

  const amount = Number(pick(advance, "amount", "amount")) || 0;
  const monthly =
    Number(pick(advance, "monthly_installment", "monthlyInstallment")) ||
    money(amount / total);

  if (idx === total - 1) {
    const paidBefore = money(monthly * (total - 1));
    return Math.max(0, money(amount - paidBefore));
  }
  return monthly;
}

/** All advance deductions due in a month with per-advance detail. */
export function advanceDeductionsForMonth(advances, year, month, { filter = () => true } = {}) {
  const items = [];
  let total = 0;

  for (const advance of advances || []) {
    if (!filter(advance)) continue;
    const amount = installmentDueForMonth(advance, year, month);
    if (amount <= 0) continue;
    const id = String(pick(advance, "_id", "id") || "");
    items.push({
      id,
      kind: pick(advance, "kind", "kind") || "advance",
      amount,
      label:
        (pick(advance, "kind", "kind") || "advance") === "loan"
          ? "loan_installment"
          : "advance_installment",
    });
    total = money(total + amount);
  }

  return { total, items };
}
