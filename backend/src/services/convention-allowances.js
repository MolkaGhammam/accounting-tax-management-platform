import { isAllowanceActiveInMonth } from "./payroll-bases.js";
import { money, pick } from "./payroll-utils.js";

function cleanText(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function periodicityKind(periodicity) {
  const text = cleanText(periodicity).toLowerCase();
  if (!text) return "monthly";
  if (text.includes("سنوي") || text.includes("annuel") || text.includes("annual")) return "annual";
  if (
    text.includes("مناسب") ||
    text.includes("occasion") ||
    text.includes("événement") ||
    text.includes("event")
  ) {
    return "occasional";
  }
  if (text.includes("يومي") || text.includes("jour") || text.includes("daily")) return "daily";
  if (text.includes("ساع") || text.includes("hour")) return "hourly";
  return "monthly";
}

/**
 * Resolve payable amount for one catalogue allowance against a base salary.
 * Returns null when the line cannot be auto-computed (needs manual review).
 */
export function resolveAllowanceAmount(allowance, baseSalary, { amountOverride = null } = {}) {
  if (amountOverride != null && Number.isFinite(Number(amountOverride))) {
    return money(Number(amountOverride));
  }

  const amountDt = allowance?.amount_dt ?? allowance?.amountDt;
  if (amountDt != null && Number.isFinite(Number(amountDt)) && Number(amountDt) > 0) {
    return money(Number(amountDt));
  }

  const multiplier = allowance?.salary_multiplier ?? allowance?.salaryMultiplier;
  if (multiplier != null && Number.isFinite(Number(multiplier)) && Number(multiplier) > 0) {
    return money(baseSalary * Number(multiplier));
  }

  const rate = allowance?.rate;
  if (rate != null && Number.isFinite(Number(rate)) && Number(rate) > 0) {
    // Catalog rates are stored as percent points (e.g. 5) or fraction — treat >1 as %
    const ratio = Number(rate) > 1 ? Number(rate) / 100 : Number(rate);
    return money(baseSalary * ratio);
  }

  return null;
}

/**
 * Apply periodicity to a computed gross amount for a given month.
 * Occasional / daily / hourly without override → skipped (manual variable).
 */
export function amountForMonth(allowance, computedAmount) {
  if (computedAmount == null || computedAmount <= 0) return null;
  const kind = periodicityKind(allowance?.periodicity);
  if (kind === "annual") return money(computedAmount / 12);
  if (kind === "monthly") return money(computedAmount);
  // occasional / daily / hourly: not auto-applied every month
  return null;
}

export function resolveAgreementSlug(employee, workspace) {
  return (
    cleanText(pick(employee, "collective_agreement_slug", "collectiveAgreementSlug")) ||
    cleanText(pick(workspace, "collective_agreement_slug", "collectiveAgreementSlug")) ||
    ""
  );
}

/**
 * Compute convention primes for one employee/month from assignments + catalogue.
 */
export function computeConventionAllowancesForMonth({
  employee,
  workspace = null,
  assignments = [],
  catalogueByKey = new Map(),
  year,
  month,
  unpaidAbsenceDays = 0,
  workingDaysPerMonth = 22,
} = {}) {
  const baseSalary = money(Number(pick(employee, "base_salary", "baseSalary")) || 0);
  const slug = resolveAgreementSlug(employee, workspace);
  const items = [];
  const skipped = [];

  for (const assignment of assignments || []) {
    if (pick(assignment, "enabled", "enabled") === false) continue;
    const key = cleanText(pick(assignment, "allowance_key", "allowanceKey"));
    if (!key) continue;

    const allowance = catalogueByKey.get(key) || catalogueByKey.get(String(key));
    if (!allowance || allowance.active === false) {
      skipped.push({ key, reason: "catalogue_missing" });
      continue;
    }

    if (year && month && !isAllowanceActiveInMonth(allowance, year, month)) {
      skipped.push({
        key,
        reason: "outside_effective_dates",
        name: cleanText(allowance.name),
        effectiveFrom: allowance.effective_from ?? allowance.effectiveFrom ?? null,
        effectiveTo: allowance.effective_to ?? allowance.effectiveTo ?? null,
      });
      continue;
    }

    const assignmentSlug = cleanText(pick(assignment, "agreement_slug", "agreementSlug"));
    if (slug && assignmentSlug && assignmentSlug !== slug) {
      skipped.push({ key, reason: "slug_mismatch" });
      continue;
    }

    const override = pick(assignment, "amount_override", "amountOverride");
    const rawAmount = resolveAllowanceAmount(allowance, baseSalary, {
      amountOverride: override,
    });
    if (rawAmount == null) {
      skipped.push({
        key,
        reason: allowance.needs_review ? "needs_review" : "unresolvable",
        name: cleanText(allowance.name),
      });
      continue;
    }

    let payable = amountForMonth(allowance, rawAmount);
    if (payable == null) {
      skipped.push({
        key,
        reason: "periodicity_manual",
        name: cleanText(allowance.name),
        periodicity: allowance.periodicity || null,
      });
      continue;
    }

    if (
      allowance.prorate_by_presence === true &&
      unpaidAbsenceDays > 0 &&
      workingDaysPerMonth > 0
    ) {
      const presentRatio = Math.max(0, (workingDaysPerMonth - unpaidAbsenceDays) / workingDaysPerMonth);
      payable = money(payable * presentRatio);
    }

    if (payable <= 0) continue;

    items.push({
      id: String(pick(assignment, "_id", "id") || key),
      type: "prime",
      label: "convention_allowance",
      amount: payable,
      description: cleanText(allowance.name),
      allowanceKey: key,
      agreementSlug: assignmentSlug || slug || null,
      subjectToCnss: allowance.subject_to_cnss ?? null,
      subjectToIrpp: allowance.subject_to_irpp ?? null,
      year,
      month,
    });
  }

  const total = money(items.reduce((sum, row) => sum + row.amount, 0));
  return {
    agreementSlug: slug || null,
    items,
    total,
    skipped,
    assignmentIds: items.map((row) => row.id).filter(Boolean),
  };
}

export function catalogueMap(rows = []) {
  const map = new Map();
  for (const row of rows) {
    const key = cleanText(pick(row, "key", "key"));
    if (key) map.set(key, row);
  }
  return map;
}
