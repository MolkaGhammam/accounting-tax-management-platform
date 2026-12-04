import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

export const COMPANY_PERMISSION_KEYS = Object.freeze([
  "view_employees",
  "upload_documents",
  "upload_invoices",
  "view_uploaded_documents",
  "manage_sales",
  "manage_purchases",
]);

/** Legacy RH keys — no longer grantable independently; covered by view_employees. */
const LEGACY_EMPLOYEE_MODULE_KEYS = Object.freeze([
  "manage_absences",
  "submit_salary_advances",
  "submit_payroll_variables",
]);

/** Keep only grantable access permissions. */
export function normalizeCompanyPermissions(permissions) {
  const allowed = new Set(COMPANY_PERMISSION_KEYS);
  return [...new Set((permissions || []).filter((key) => allowed.has(key)))];
}

/** Effective portal rights: Employés implies absences / avances / primes. */
export function expandCompanyPermissions(permissions) {
  const set = new Set(normalizeCompanyPermissions(permissions));
  if (set.has("view_employees")) {
    for (const key of LEGACY_EMPLOYEE_MODULE_KEYS) set.add(key);
  }
  return [...set];
}

/**
 * Existing company accesses predate the fiscal-entry permissions.  They retain
 * the access scope already granted by their accountant and receive the two new
 * draft-entry permissions once.  New or later-edited records are explicit.
 */
export function legacyFiscalPermissions(permissions, fiscalPermissionsConfiguredAt) {
  const normalized = normalizeCompanyPermissions(permissions);
  if (fiscalPermissionsConfiguredAt) return normalized;
  return [...new Set([...normalized, "manage_sales", "manage_purchases"])];
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SESSION_TYP = "company_access";

function sessionSecret() {
  return process.env.JWT_ACCESS_SECRET || "dev-change-this-access-secret";
}

export function createCompanyToken() {
  return randomBytes(32).toString("base64url");
}

export function hashCompanyToken(token) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) return null;
  return createHash("sha256").update(token).digest("hex");
}

export function createCompanySessionToken(access) {
  return jwt.sign(
    {
      typ: SESSION_TYP,
      aid: String(access._id),
      wid: String(access.workspace_id),
    },
    sessionSecret(),
    { expiresIn: "12h" },
  );
}

export function verifyCompanySessionToken(token) {
  if (typeof token !== "string" || !token) return null;
  try {
    const payload = jwt.verify(token, sessionSecret());
    if (payload?.typ !== SESSION_TYP || !payload.aid || !payload.wid) return null;
    return { aid: String(payload.aid), wid: String(payload.wid) };
  } catch {
    return null;
  }
}

export function companyAccessStatus(access, now = new Date()) {
  if (!access) return null;
  if (access.status === "active" && access.expires_at && new Date(access.expires_at) <= now) {
    return "expired";
  }
  return access.status;
}

export function companyAccessDenial(access, now = new Date()) {
  if (!access) {
    return {
      httpStatus: 401,
      code: "COMPANY_ACCESS_INVALID",
      message: "Lien d'accès invalide ou identifiants incorrects.",
    };
  }
  const status = companyAccessStatus(access, now);
  if (status === "expired") {
    return {
      httpStatus: 403,
      code: "COMPANY_ACCESS_EXPIRED",
      message: "Cet accès a expiré. Contactez votre comptable.",
    };
  }
  if (status === "revoked") {
    return {
      httpStatus: 403,
      code: "COMPANY_ACCESS_REVOKED",
      message: "Cet accès a été révoqué. Contactez votre comptable.",
    };
  }
  if (status === "disabled") {
    return {
      httpStatus: 403,
      code: "COMPANY_ACCESS_DISABLED",
      message: "Cet accès n'est plus disponible. Contactez votre comptable.",
    };
  }
  return {
    httpStatus: 403,
    code: "COMPANY_ACCESS_UNAVAILABLE",
    message: "Cet accès n'est plus disponible. Contactez votre comptable.",
  };
}

export function serializeCompanyAccess(access, now = new Date()) {
  if (!access) return null;
  return {
    id: String(access._id),
    workspaceId: String(access.workspace_id),
    status: companyAccessStatus(access, now),
    permissions: normalizeCompanyPermissions(access.permissions),
    loginEmail: access.login_email ?? null,
    expiresAt: access.expires_at ?? null,
    createdAt: access.created_at,
    createdByUserId: String(access.created_by_user_id),
    lastAccessAt: access.last_access_at ?? null,
    lastLoginAt: access.last_login_at ?? null,
    revokedAt: access.revoked_at ?? null,
  };
}
