import { isOvertimeType } from "./overtime-payroll-impact.js";
import { isIncludedInPayroll, money, parseYearMonth, pick } from "./payroll-utils.js";

/**
 * HS gérées par overtime-payroll-impact (recalcul heures × taux × majoration).
 * Exclues ici pour éviter un double comptage sur le montant saisi.
 */
function isExcludedFromVariableAggregation(type) {
  return isOvertimeType(type);
}

const ADDITION_TYPES = new Set([
  "bonus",
  "prime",
  "allowance",
  "transport",
  "meal",
  "performance",
  "eid",
  "other_allowance",
  "occasional",
  "rappel",
  "salary_increase",
  "regularisation",
]);

const DEDUCTION_TYPES = new Set(["deduction", "other", "regularisation_deduction"]);

/** Primes manuelles : soumises CNSS/IRPP sauf transport (souvent exonéré partiel — défaut prudent: soumis). */
const DEFAULT_SUBJECT = {
  transport: { cnss: true, irpp: true },
  meal: { cnss: true, irpp: true },
  rappel: { cnss: true, irpp: true },
  salary_increase: { cnss: true, irpp: true },
  regularisation: { cnss: true, irpp: true },
};

function variableInMonth(row, year, month) {
  const ym = parseYearMonth(pick(row, "date", "date") || pick(row, "created_at", "createdAt"));
  return ym?.year === year && ym?.month === month;
}

function labelForType(type) {
  const map = {
    bonus: "bonus",
    prime: "bonus",
    allowance: "allowance",
    transport: "transport",
    meal: "meal",
    performance: "performance",
    eid: "eid_bonus",
    other_allowance: "allowance",
    occasional: "occasional_bonus",
    rappel: "rappel",
    salary_increase: "salary_increase",
    regularisation: "regularisation",
    regularisation_deduction: "regularisation",
    deduction: "deduction",
    other: "other",
  };
  return map[type] || type;
}

/** Split payroll variables into additions and deductions for a month. */
export function aggregatePayrollVariables(variables, year, month, options = {}) {
  const additions = [];
  const deductions = [];
  const ids = [];

  for (const row of variables || []) {
    if (!isIncludedInPayroll(row, options)) continue;
    if (!variableInMonth(row, year, month)) continue;

    const type = pick(row, "type", "type") || "other";
    if (isExcludedFromVariableAggregation(type)) continue;
    const rawAmount = Number(pick(row, "amount", "amount")) || 0;
    // Régularisation signée : négatif → déduction
    if (type === "regularisation" && rawAmount < 0) {
      const amount = money(Math.abs(rawAmount));
      if (amount <= 0) continue;
      const id = String(pick(row, "_id", "id") || "");
      if (id) ids.push(id);
      deductions.push({
        id,
        type: "regularisation_deduction",
        label: "regularisation",
        amount,
        description: pick(row, "description", "description") || null,
      });
      continue;
    }

    const amount = money(rawAmount);
    if (amount <= 0) continue;

    const id = String(pick(row, "_id", "id") || "");
    if (id) ids.push(id);

    const defaults = DEFAULT_SUBJECT[type] || { cnss: true, irpp: true };
    const entry = {
      id,
      type,
      label: labelForType(type),
      amount,
      description: pick(row, "description", "description") || null,
      subjectToCnss: defaults.cnss,
      subjectToIrpp: defaults.irpp,
    };

    if (ADDITION_TYPES.has(type)) additions.push(entry);
    else if (DEDUCTION_TYPES.has(type)) deductions.push(entry);
    else additions.push(entry);
  }

  const additionsTotal = money(additions.reduce((sum, row) => sum + row.amount, 0));
  const deductionsTotal = money(deductions.reduce((sum, row) => sum + row.amount, 0));

  return {
    additions,
    deductions,
    additionsTotal,
    deductionsTotal,
    variableIds: ids,
  };
}
