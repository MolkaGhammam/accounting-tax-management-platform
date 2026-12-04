import { money } from "./payroll-utils.js";

/** null / undefined = soumis (comportement prudent tant que le catalogue n'est pas renseigné). */
export function isSubjectToCnss(flag) {
  return flag !== false;
}

export function isSubjectToIrpp(flag) {
  return flag !== false;
}

/**
 * Répartit les gains pour assiettes CNSS / IRPP.
 * @param {Array<{ amount: number, subjectToCnss?: boolean|null, subjectToIrpp?: boolean|null }>} additions
 */
export function splitAdditionBases(additions = []) {
  let total = 0;
  let cnssSubject = 0;
  let irppExempt = 0;

  for (const row of additions) {
    const amount = money(Number(row?.amount) || 0);
    if (amount <= 0) continue;
    total = money(total + amount);
    if (isSubjectToCnss(row.subjectToCnss)) {
      cnssSubject = money(cnssSubject + amount);
    }
    if (!isSubjectToIrpp(row.subjectToIrpp)) {
      irppExempt = money(irppExempt + amount);
    }
  }

  return {
    allowancesTotal: total,
    cnssSubjectAllowances: cnssSubject,
    irppExemptAllowances: irppExempt,
  };
}

/**
 * Mois calendaire inclus dans [effectiveFrom, effectiveTo] (YYYY-MM-DD ou YYYY-MM).
 */
export function isAllowanceActiveInMonth(allowance, year, month) {
  const from = allowance?.effective_from ?? allowance?.effectiveFrom ?? null;
  const to = allowance?.effective_to ?? allowance?.effectiveTo ?? null;
  if (!from && !to) return true;

  const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

  if (from) {
    const fromDay = String(from).length === 7 ? `${from}-01` : String(from).slice(0, 10);
    if (fromDay > monthEnd) return false;
  }
  if (to) {
    const toRaw = String(to);
    const toDay =
      toRaw.length === 7
        ? `${toRaw}-${String(new Date(Number(toRaw.slice(0, 4)), Number(toRaw.slice(5, 7)), 0).getDate()).padStart(2, "0")}`
        : toRaw.slice(0, 10);
    if (toDay < monthStart) return false;
  }
  return true;
}
