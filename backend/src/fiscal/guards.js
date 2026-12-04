/** Shared fiscal API guards — keep calculate endpoints consistent and safe. */

export function assertCompanyWorkspace(workspace, ErrorClass, taxLabel = "Cette taxe") {
  if (!workspace || workspace.kind !== "company") {
    const error = new ErrorClass(
      "WORKSPACE_KIND_MISMATCH",
      `${taxLabel} concerne uniquement les entreprises.`,
    );
    error.status = 400;
    throw error;
  }
}

export function assertPeriod(period, ErrorClass) {
  if (typeof period !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period.trim())) {
    const error = new ErrorClass("PERIOD_INVALID", "Période attendue au format YYYY-MM.");
    error.status = 400;
    throw error;
  }
  return period.trim();
}

export function assertNotLocked(doc, ErrorClass, label = "période") {
  if (doc?.status === "approved" || doc?.locked_at) {
    const error = new ErrorClass("PERIOD_LOCKED", `Cette ${label} est verrouillée.`);
    error.status = 423;
    throw error;
  }
}

const MONEY_RE = /^\d+(\.\d{1,3})?$/;
const MAX_MONEY = 999999999.999;

export function sanitizeMoney(value, field, ErrorClass) {
  const text = value == null || value === "" ? "0.000" : String(value).trim().replace(",", ".");
  if (!MONEY_RE.test(text)) {
    const error = new ErrorClass("MONTANT_INVALIDE", `Montant invalide (${field}).`);
    error.status = 422;
    throw error;
  }
  if (Number(text) > MAX_MONEY) {
    const error = new ErrorClass("MONTANT_TROP_ELEVE", `Montant trop élevé (${field}).`);
    error.status = 422;
    throw error;
  }
  const dot = text.indexOf(".");
  return dot >= 0 ? text.padEnd(dot + 4, "0").slice(0, dot + 4) : `${text}.000`;
}
