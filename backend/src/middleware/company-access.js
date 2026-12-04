import mongoose from "mongoose";
import { ExternalCompanyAccess, WorkspaceClient } from "../models/index.js";
import {
  companyAccessDenial,
  expandCompanyPermissions,
  legacyFiscalPermissions,
  verifyCompanySessionToken,
} from "../services/company-access.js";
import { failure } from "../utils.js";

async function touchAccess(accessId, req, { isLogin = false } = {}) {
  const now = new Date();
  const updates = {
    last_access_at: now,
    last_ip: String(req.ip || "").slice(0, 80),
    last_user_agent: String(req.headers["user-agent"] || "").slice(0, 300),
  };
  if (isLogin) updates.last_login_at = now;
  return ExternalCompanyAccess.findByIdAndUpdate(accessId, { $set: updates }, { new: true }).lean();
}

async function loadActiveWorkspace(access) {
  return WorkspaceClient.findOne({
    _id: access.workspace_id,
    user_id: access.owner_user_id,
    kind: "company",
    status: "active",
  }).lean();
}

function deny(res, denial) {
  return res.status(denial.httpStatus).json(failure(denial.code, denial.message));
}

export async function authenticateCompanyAccess(req, res, next) {
  res.set("Cache-Control", "no-store");
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) {
    return deny(res, companyAccessDenial(null));
  }

  try {
    const now = new Date();
    const session = verifyCompanySessionToken(token);
    if (!session) {
      return deny(res, companyAccessDenial(null));
    }
    if (!mongoose.isValidObjectId(session.aid)) {
      return deny(res, companyAccessDenial(null));
    }
    let access = await ExternalCompanyAccess.findById(session.aid).lean();
    const statusOk =
      access &&
      access.status === "active" &&
      (!access.expires_at || new Date(access.expires_at) > now) &&
      String(access.workspace_id) === String(session.wid);
    if (!statusOk) {
      return deny(res, companyAccessDenial(access, now));
    }
    if (!access.fiscal_permissions_configured_at) {
      access = await ExternalCompanyAccess.findByIdAndUpdate(
        access._id,
        {
          $set: {
            permissions: legacyFiscalPermissions(access.permissions, access.fiscal_permissions_configured_at),
            fiscal_permissions_configured_at: now,
          },
        },
        { new: true },
      ).lean();
    }
    access = await touchAccess(access._id, req);

    const workspace = await loadActiveWorkspace(access);
    if (!workspace) {
      return deny(res, {
        httpStatus: 403,
        code: "COMPANY_ACCESS_UNAVAILABLE",
        message: "Cet accès n'est plus disponible. Contactez votre comptable.",
      });
    }

    req.companyAccess = {
      ...access,
      permissions: expandCompanyPermissions(access.permissions || []),
    };
    req.companyWorkspace = workspace;
    next();
  } catch (error) {
    next(error);
  }
}

export function requireCompanyPermission(permission) {
  return (req, res, next) => {
    if (!req.companyAccess?.permissions?.includes(permission)) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    next();
  };
}

export function requireCompanyAnyPermission(...permissions) {
  return (req, res, next) => {
    if (!permissions.some((permission) => req.companyAccess?.permissions?.includes(permission))) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    next();
  };
}
