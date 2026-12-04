import {
  isIncludedInPayroll,
  money,
  parseYearMonth,
  pick,
} from "./payroll-utils.js";

/** Majorations légales usuelles (Code du travail) pour le régime non agricole. */
export const OVERTIME_RATES = {
  overtime: 0.25,
  overtime_25: 0.25,
  overtime_50: 0.5,
  overtime_75: 0.75,
};

export function isOvertimeType(type) {
  return Object.prototype.hasOwnProperty.call(OVERTIME_RATES, String(type || ""));
}

export function overtimePremiumRate(type) {
  return OVERTIME_RATES[String(type || "")] ?? null;
}

/**
 * Montant HS = heures × taux horaire × (1 + majoration).
 * Si `amount` est déjà fourni et > 0, il est conservé (saisie manuelle).
 */
export function computeOvertimeAmount({ hours, hourlyRate, premiumRate, amountOverride = null }) {
  if (amountOverride != null && Number(amountOverride) > 0) {
    return money(Number(amountOverride));
  }
  const h = Number(hours) || 0;
  const rate = Number(hourlyRate) || 0;
  const premium = Number(premiumRate);
  if (h <= 0 || rate <= 0 || !Number.isFinite(premium)) return 0;
  return money(h * rate * (1 + premium));
}

function variableInMonth(row, year, month) {
  const ym = parseYearMonth(pick(row, "date", "date") || pick(row, "created_at", "createdAt"));
  return ym?.year === year && ym?.month === month;
}

/**
 * Agrège les heures supplémentaires d'un mois.
 */
export function overtimePremiumForMonth(
  variables,
  year,
  month,
  hourlyRate,
  reviewOptions = {},
) {
  const items = [];
  const ids = [];
  let hoursTotal = 0;

  for (const row of variables || []) {
    if (!isIncludedInPayroll(row, reviewOptions)) continue;
    if (!variableInMonth(row, year, month)) continue;
    const type = pick(row, "type", "type") || "";
    const premiumRate = overtimePremiumRate(type);
    if (premiumRate == null) continue;

    const hours = Number(pick(row, "quantity", "quantity")) || 0;
    const storedAmount = Number(pick(row, "amount", "amount")) || 0;
    // Prefer recomputation from hours when quantity is present
    const payable =
      hours > 0
        ? computeOvertimeAmount({ hours, hourlyRate, premiumRate, amountOverride: null })
        : money(storedAmount);
    if (payable <= 0) continue;

    hoursTotal += hours > 0 ? hours : 0;
    const id = String(pick(row, "_id", "id") || "");
    if (id) ids.push(id);
    items.push({
      id,
      type,
      label: `overtime_${Math.round(premiumRate * 100)}`,
      hours: hours > 0 ? hours : null,
      premiumRate,
      hourlyRate: money(hourlyRate),
      amount: payable,
      description: pick(row, "description", "description") || null,
      date: pick(row, "date", "date") || null,
    });
  }

  return {
    total: money(items.reduce((sum, row) => sum + row.amount, 0)),
    hoursTotal: money(hoursTotal),
    items,
    variableIds: ids,
  };
}
