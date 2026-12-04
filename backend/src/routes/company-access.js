import { Router } from "express";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import {
  AuditEvent,
  ExternalCompanyAccess,
  User,
  WorkspaceClient,
  WorkspaceEmployee,
} from "../models/index.js";
import { authenticate } from "../middleware/auth.js";
import {
  authenticateCompanyAccess,
  requireCompanyPermission,
} from "../middleware/company-access.js";
import {
  COMPANY_PERMISSION_KEYS,
  companyAccessDenial,
  createCompanySessionToken,
  createCompanyToken,
  expandCompanyPermissions,
  hashCompanyToken,
  normalizeCompanyPermissions,
  serializeCompanyAccess,
} from "../services/company-access.js";
import { auditPortal } from "../services/portal-submissions.js";
import {
  generateCompanyPassword,
  sendCompanyAccessCredentialsEmail,
  sendPortalContactAccountantEmail,
} from "../services/mail.js";
import { failure, success } from "../utils.js";

const router = Router();
const permissionSchema = z.array(z.enum(COMPANY_PERMISSION_KEYS)).min(1).max(COMPANY_PERMISSION_KEYS.length);
const accessInputSchema = z
  .object({
    permissions: permissionSchema,
    expiresAt: z.string().datetime().nullable().optional(),
    loginEmail: z.string().email().max(180),
  })
  .strict();
const accessUpdateSchema = z
  .object({
    permissions: permissionSchema.optional(),
    expiresAt: z.string().datetime().nullable().optional(),
    loginEmail: z.string().email().max(180).optional(),
    password: z.string().min(6).max(128).optional(),
    /** Regenerate password and resend credentials by email */
    resendCredentials: z.boolean().optional(),
  })
  .strict();
const credentialsSchema = z
  .object({
    email: z.string().email().max(180),
    password: z.string().min(1).max(128),
  })
  .strict();
// Constant-time compare baseline when email is unknown.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("company-access-dummy-password", 10);

function parseAccessInput(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json(failure("VALIDATION_ERROR", "Paramètres d'accès invalides.", parsed.error.flatten()));
    return null;
  }
  if (parsed.data.expiresAt && new Date(parsed.data.expiresAt) <= new Date()) {
    res.status(400).json(failure("EXPIRY_IN_PAST", "La date d'expiration doit être future."));
    return null;
  }
  return parsed.data;
}

async function ownedCompany(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).json(failure("NOT_FOUND", "Entreprise introuvable."));
    return null;
  }
  const workspace = await WorkspaceClient.findOne({
    _id: req.params.id,
    user_id: req.user._id,
    kind: "company",
  }).lean();
  if (!workspace) {
    res.status(404).json(failure("NOT_FOUND", "Entreprise introuvable."));
    return null;
  }
  return workspace;
}

async function auditAccess(req, access, action, previousValue, newValue) {
  await AuditEvent.create({
    workspace_id: access.workspace_id,
    actor_type: "user",
    actor_id: req.user._id,
    action,
    entity_type: "ExternalCompanyAccess",
    entity_id: access._id,
    previous_value: previousValue,
    new_value: newValue,
    ip: String(req.ip || "").slice(0, 80),
    user_agent: String(req.headers["user-agent"] || "").slice(0, 300),
  });
}

async function ensureLoginEmailAvailable(loginEmail, excludeId = null) {
  const filter = {
    login_email: loginEmail,
    status: "active",
  };
  if (excludeId) filter._id = { $ne: excludeId };
  return !(await ExternalCompanyAccess.exists(filter));
}

async function markLogin(accessId, req) {
  const now = new Date();
  return ExternalCompanyAccess.findByIdAndUpdate(
    accessId,
    {
      $set: {
        last_login_at: now,
        last_access_at: now,
        last_ip: String(req.ip || "").slice(0, 80),
        last_user_agent: String(req.headers["user-agent"] || "").slice(0, 300),
      },
    },
    { new: true },
  ).lean();
}

async function resolvePortalSession(access, req, res) {
  const now = new Date();
  const usable =
    access &&
    access.status === "active" &&
    (!access.expires_at || new Date(access.expires_at) > now);
  if (!usable) {
    return denyLogin(res, companyAccessDenial(access, now));
  }

  const workspace = await WorkspaceClient.findOne({
    _id: access.workspace_id,
    user_id: access.owner_user_id,
    kind: "company",
    status: "active",
  }).lean();
  if (!workspace) {
    return denyLogin(res, {
      httpStatus: 403,
      code: "COMPANY_ACCESS_UNAVAILABLE",
      message: "Cet accès n'est plus disponible. Contactez votre comptable.",
    });
  }

  const updated = await markLogin(access._id, req);
  const current = updated || access;
  res.set("Cache-Control", "no-store");
  return res.json(
    success({
      token: createCompanySessionToken(current),
      company: { id: String(workspace._id), name: workspace.name },
      permissions: expandCompanyPermissions(current.permissions),
      expiresAt: current.expires_at ?? null,
      loginEmail: current.login_email ?? null,
      mustChangePassword: Boolean(current.must_change_password),
    }),
  );
}

function denyLogin(res, denial) {
  return res.status(denial.httpStatus).json(failure(denial.code, denial.message));
}

router.get("/workspace-clients/:id/external-access", authenticate, async (req, res) => {
  const workspace = await ownedCompany(req, res);
  if (!workspace) return;
  const access = await ExternalCompanyAccess.findOne({
    workspace_id: workspace._id,
    owner_user_id: req.user._id,
    status: "active",
  }).lean();
  res.set("Cache-Control", "no-store");
  res.json(success(serializeCompanyAccess(access, new Date())));
});

router.post("/workspace-clients/:id/external-access", authenticate, async (req, res) => {
  const workspace = await ownedCompany(req, res);
  if (!workspace) return;
  if (workspace.status !== "active") {
    return res.status(409).json(failure("WORKSPACE_INACTIVE", "Ce dossier n'est pas actif."));
  }
  const input = parseAccessInput(accessInputSchema, req.body, res);
  if (!input) return;

  await ExternalCompanyAccess.updateMany(
    { workspace_id: workspace._id, status: "active", expires_at: { $lte: new Date() } },
    { $set: { status: "disabled" } },
  );
  const existing = await ExternalCompanyAccess.findOne({
    workspace_id: workspace._id,
    status: "active",
  }).lean();
  if (existing) {
    return res.status(409).json(failure("COMPANY_ACCESS_EXISTS", "Un accès actif existe déjà pour cette entreprise."));
  }

  const loginEmail = input.loginEmail.toLowerCase().trim();
  if (!(await ensureLoginEmailAvailable(loginEmail))) {
    return res.status(409).json(failure("COMPANY_LOGIN_EMAIL_TAKEN", "Cet e-mail de connexion est déjà utilisé."));
  }

  const plainPassword = generateCompanyPassword();
  const token = createCompanyToken();
  let access;
  try {
    access = await ExternalCompanyAccess.create({
      workspace_id: workspace._id,
      owner_user_id: req.user._id,
      created_by_user_id: req.user._id,
      token_hash: hashCompanyToken(token),
      login_email: loginEmail,
      password_hash: await bcrypt.hash(plainPassword, 12),
      must_change_password: true,
      permissions: normalizeCompanyPermissions(input.permissions),
      fiscal_permissions_configured_at: new Date(),
      expires_at: input.expiresAt ? new Date(input.expiresAt) : null,
    });
  } catch (error) {
    if (error?.code === 11000) {
      const field = error?.keyPattern?.login_email ? "COMPANY_LOGIN_EMAIL_TAKEN" : "COMPANY_ACCESS_EXISTS";
      const message =
        field === "COMPANY_LOGIN_EMAIL_TAKEN"
          ? "Cet e-mail de connexion est déjà utilisé."
          : "Un accès actif existe déjà pour cette entreprise.";
      return res.status(409).json(failure(field, message));
    }
    throw error;
  }

  try {
    await sendCompanyAccessCredentialsEmail({
      to: loginEmail,
      companyName: workspace.name || workspace.commercial_name || "Entreprise",
      email: loginEmail,
      password: plainPassword,
    });
  } catch (error) {
    await ExternalCompanyAccess.deleteOne({ _id: access._id });
    console.error("[mail] company access credentials failed:", error);
    return res.status(502).json(
      failure(
        "MAIL_SEND_FAILED",
        "Impossible d'envoyer l'e-mail d'accès. Vérifiez la configuration SMTP et réessayez.",
      ),
    );
  }

  try {
    await auditAccess(req, access, "company_access.created", null, serializeCompanyAccess(access));
  } catch (error) {
    await ExternalCompanyAccess.deleteOne({ _id: access._id });
    throw error;
  }
  const serialized = serializeCompanyAccess(access, new Date());
  res.set("Cache-Control", "no-store");
  res.status(201).json(success({ access: serialized, credentialsEmailed: true }));
});

router.patch("/workspace-clients/:id/external-access/:accessId", authenticate, async (req, res) => {
  const workspace = await ownedCompany(req, res);
  if (!workspace) return;
  if (!mongoose.isValidObjectId(req.params.accessId)) {
    return res.status(404).json(failure("NOT_FOUND", "Accès introuvable."));
  }
  const input = parseAccessInput(accessUpdateSchema, req.body, res);
  if (!input) return;
  if (!Object.keys(input).length) {
    return res.status(400).json(failure("VALIDATION_ERROR", "Aucun paramètre à modifier."));
  }
  const filter = {
    _id: req.params.accessId,
    workspace_id: workspace._id,
    owner_user_id: req.user._id,
    status: "active",
  };
  const before = await ExternalCompanyAccess.findOne(filter).lean();
  if (!before) return res.status(404).json(failure("NOT_FOUND", "Accès actif introuvable."));
  const changes = {};
  if (input.permissions) {
    changes.permissions = normalizeCompanyPermissions(input.permissions);
    changes.fiscal_permissions_configured_at = new Date();
  }
  if (input.expiresAt !== undefined) {
    changes.expires_at = input.expiresAt ? new Date(input.expiresAt) : null;
  }
  if (input.loginEmail) {
    const loginEmail = input.loginEmail.toLowerCase().trim();
    if (!(await ensureLoginEmailAvailable(loginEmail, before._id))) {
      return res.status(409).json(failure("COMPANY_LOGIN_EMAIL_TAKEN", "Cet e-mail de connexion est déjà utilisé."));
    }
    changes.login_email = loginEmail;
  }

  let plainPassword = null;
  if (input.resendCredentials) {
    plainPassword = generateCompanyPassword();
    changes.password_hash = await bcrypt.hash(plainPassword, 12);
    changes.must_change_password = true;
  } else if (input.password) {
    changes.password_hash = await bcrypt.hash(input.password, 12);
    changes.must_change_password = false;
  }

  const access = await ExternalCompanyAccess.findOneAndUpdate(
    filter,
    { $set: changes },
    { new: true, runValidators: true },
  );
  if (!access) return res.status(409).json(failure("COMPANY_ACCESS_CHANGED", "Cet accès a changé. Actualisez la page."));

  if (plainPassword) {
    const targetEmail = access.login_email || before.login_email;
    try {
      await sendCompanyAccessCredentialsEmail({
        to: targetEmail,
        companyName: workspace.name || workspace.commercial_name || "Entreprise",
        email: targetEmail,
        password: plainPassword,
      });
    } catch (error) {
      console.error("[mail] resend company credentials failed:", error);
      return res.status(502).json(
        failure(
          "MAIL_SEND_FAILED",
          "Accès mis à jour mais l'e-mail n'a pas pu être envoyé. Vérifiez SMTP.",
        ),
      );
    }
  }

  await auditAccess(req, access, "company_access.updated", serializeCompanyAccess(before), serializeCompanyAccess(access));
  res.json(success(serializeCompanyAccess(access, new Date())));
});

router.post("/workspace-clients/:id/external-access/:accessId/revoke", authenticate, async (req, res) => {
  const workspace = await ownedCompany(req, res);
  if (!workspace) return;
  if (!mongoose.isValidObjectId(req.params.accessId)) {
    return res.status(404).json(failure("NOT_FOUND", "Accès introuvable."));
  }
  const filter = {
    _id: req.params.accessId,
    workspace_id: workspace._id,
    owner_user_id: req.user._id,
    status: { $ne: "revoked" },
  };
  const before = await ExternalCompanyAccess.findOne(filter).lean();
  if (!before) return res.status(404).json(failure("NOT_FOUND", "Accès introuvable."));
  const access = await ExternalCompanyAccess.findOneAndUpdate(
    filter,
    { $set: { status: "revoked", revoked_at: new Date(), revoked_by_user_id: req.user._id } },
    { new: true },
  );
  if (!access) return res.status(409).json(failure("COMPANY_ACCESS_CHANGED", "Cet accès a changé. Actualisez la page."));
  await auditAccess(req, access, "company_access.revoked", serializeCompanyAccess(before), serializeCompanyAccess(access));
  res.json(success(serializeCompanyAccess(access, new Date())));
});

function serializeAuditEvent(doc, actorLabel = null) {
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    actorType: doc.actor_type,
    actorId: String(doc.actor_id),
    actorLabel,
    action: doc.action,
    entityType: doc.entity_type,
    entityId: String(doc.entity_id),
    previousValue: doc.previous_value ?? null,
    newValue: doc.new_value ?? null,
    ip: doc.ip ?? null,
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

router.get("/workspace-clients/:id/portal-audit", authenticate, async (req, res) => {
  const workspace = await ownedCompany(req, res);
  if (!workspace) return;

  const page = Math.max(1, Math.min(100000, Number.parseInt(String(req.query.page || "1"), 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(String(req.query.limit || "30"), 10) || 30));
  const actorType = typeof req.query.actorType === "string" ? req.query.actorType.trim() : "";
  const actionFamily = typeof req.query.actionFamily === "string" ? req.query.actionFamily.trim() : "";
  const entityType = typeof req.query.entityType === "string" ? req.query.entityType.trim() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const from = typeof req.query.from === "string" ? req.query.from.trim() : "";
  const to = typeof req.query.to === "string" ? req.query.to.trim() : "";

  const and = [{ workspace_id: workspace._id }];

  if (actorType && ["user", "external_access", "system"].includes(actorType)) {
    and.push({ actor_type: actorType });
  }
  if (actionFamily) {
    const safe = actionFamily.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    and.push({ action: { $regex: `^${safe}\\.`, $options: "i" } });
  }
  if (entityType) {
    and.push({ entity_type: entityType });
  }
  if (from || to) {
    const range = {};
    if (from) {
      const d = new Date(from);
      if (!Number.isNaN(d.getTime())) range.$gte = d;
    }
    if (to) {
      const d = new Date(to);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        range.$lte = d;
      }
    }
    if (Object.keys(range).length) and.push({ created_at: range });
  }
  if (q) {
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matchingAccesses = await ExternalCompanyAccess.find({
      workspace_id: workspace._id,
      login_email: { $regex: safe, $options: "i" },
    })
      .select("_id")
      .lean();
    const or = [
      { action: { $regex: safe, $options: "i" } },
      { entity_type: { $regex: safe, $options: "i" } },
    ];
    if (matchingAccesses.length) {
      or.push({ actor_id: { $in: matchingAccesses.map((a) => a._id) } });
    }
    and.push({ $or: or });
  }

  const filter = and.length === 1 ? and[0] : { $and: and };

  const [total, items] = await Promise.all([
    AuditEvent.countDocuments(filter),
    AuditEvent.find(filter)
      .sort({ created_at: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  const externalIds = [
    ...new Set(
      items
        .filter((row) => row.actor_type === "external_access")
        .map((row) => String(row.actor_id)),
    ),
  ].filter((id) => mongoose.isValidObjectId(id));

  const accesses = externalIds.length
    ? await ExternalCompanyAccess.find({ _id: { $in: externalIds } })
        .select("_id login_email")
        .lean()
    : [];
  const emailById = new Map(accesses.map((a) => [String(a._id), a.login_email || null]));

  res.json(
    success({
      items: items.map((row) =>
        serializeAuditEvent(
          row,
          row.actor_type === "external_access"
            ? emailById.get(String(row.actor_id)) || null
            : row.actor_type === "user"
              ? "comptable"
              : "system",
        ),
      ),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    }),
  );
});

router.post("/company-portal/login", async (req, res) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(failure("VALIDATION_ERROR", "E-mail ou mot de passe invalide."));
  }
  const email = parsed.data.email.toLowerCase().trim();
  const access =
    (await ExternalCompanyAccess.findOne({ login_email: email, status: "active" })
      .select("+password_hash")
      .lean()) ||
    (await ExternalCompanyAccess.findOne({ login_email: email }).select("+password_hash").lean());

  const hash = access?.password_hash || DUMMY_PASSWORD_HASH;
  const ok = await bcrypt.compare(parsed.data.password, hash);
  if (!access || !access.password_hash || !ok) {
    return denyLogin(res, {
      httpStatus: 401,
      code: "COMPANY_ACCESS_INVALID",
      message: "E-mail ou mot de passe incorrect.",
    });
  }
  return resolvePortalSession(access, req, res);
});

router.get("/company-portal/bootstrap", authenticateCompanyAccess, (req, res) => {
  res.json(
    success({
      company: { id: String(req.companyWorkspace._id), name: req.companyWorkspace.name },
      permissions: req.companyAccess.permissions,
      expiresAt: req.companyAccess.expires_at ?? null,
      loginEmail: req.companyAccess.login_email ?? null,
      mustChangePassword: Boolean(req.companyAccess.must_change_password),
    }),
  );
});

const changePasswordSchema = z
  .object({
    newPassword: z.string().min(6).max(128),
  })
  .strict();

router.post("/company-portal/change-password", authenticateCompanyAccess, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(
      failure("VALIDATION_ERROR", "Mot de passe invalide (6 caractères minimum)."),
    );
  }
  if (!req.companyAccess.must_change_password) {
    return res.status(400).json(
      failure("PASSWORD_CHANGE_NOT_REQUIRED", "Aucun changement de mot de passe requis."),
    );
  }

  await ExternalCompanyAccess.updateOne(
    { _id: req.companyAccess._id },
    {
      $set: {
        password_hash: await bcrypt.hash(parsed.data.newPassword, 12),
        must_change_password: false,
      },
    },
  );

  res.json(success({ ok: true, mustChangePassword: false }));
});

const contactAccountantSchema = z
  .object({
    message: z.string().trim().min(1).max(5000),
  })
  .strict();

router.post("/company-portal/contact-accountant", authenticateCompanyAccess, async (req, res) => {
  const parsed = contactAccountantSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json(failure("VALIDATION_ERROR", "Message invalide."));
  }

  const accountant = await User.findById(req.companyAccess.created_by_user_id)
    .select("email first_name last_name full_name")
    .lean();
  if (!accountant?.email) {
    return res.status(404).json(
      failure("ACCOUNTANT_NOT_FOUND", "Comptable introuvable. Contactez le support."),
    );
  }

  const accountantName =
    accountant.full_name ||
    [accountant.first_name, accountant.last_name].filter(Boolean).join(" ") ||
    "Comptable";
  const companyName =
    req.companyWorkspace.name || req.companyWorkspace.commercial_name || "Entreprise";
  const senderEmail = req.companyAccess.login_email;

  try {
    await sendPortalContactAccountantEmail({
      to: accountant.email,
      accountantName,
      companyName,
      senderEmail,
      message: parsed.data.message,
    });
  } catch (error) {
    console.error("[mail] portal contact accountant failed:", error);
    return res.status(502).json(
      failure(
        "MAIL_SEND_FAILED",
        "Impossible d'envoyer le message. Réessayez plus tard.",
      ),
    );
  }

  await auditPortal(req, {
    workspaceId: req.companyWorkspace._id,
    actorType: "external_access",
    actorId: req.companyAccess._id,
    action: "portal.contact_accountant",
    entityType: "ExternalCompanyAccess",
    entityId: req.companyAccess._id,
    newValue: {
      recipientEmail: accountant.email,
      senderEmail,
      messageLength: parsed.data.message.length,
    },
  });

  res.json(success({ ok: true }));
});

router.get(
  "/company-portal/employees",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const page = Math.max(1, Math.min(100000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20));
    const filter = {
      workspace_id: req.companyWorkspace._id,
      user_id: req.companyAccess.owner_user_id,
    };
    const statusFilter = typeof req.query.status === "string" ? req.query.status.trim() : "";
    if (statusFilter && ["active", "suspended", "left"].includes(statusFilter)) {
      Object.assign(filter, { status: statusFilter });
    }
    const department =
      typeof req.query.department === "string" ? req.query.department.trim() : "";
    if (department) {
      Object.assign(filter, {
        department: new RegExp(`^${department.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      });
    }
    const contractType =
      typeof req.query.contractType === "string" ? req.query.contractType.trim() : "";
    if (contractType) {
      Object.assign(filter, {
        contract_type: new RegExp(
          `^${contractType.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i",
        ),
      });
    }
    const search =
      typeof req.query.q === "string"
        ? req.query.q.trim()
        : typeof req.query.search === "string"
          ? req.query.search.trim()
          : "";
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rx = new RegExp(escaped, "i");
      Object.assign(filter, {
        $or: [
          { first_name: rx },
          { last_name: rx },
          { phone: rx },
          { job_title: rx },
          { employee_number: rx },
          { email: rx },
          { department: rx },
        ],
      });
    }
    const [employees, total] = await Promise.all([
      WorkspaceEmployee.find(filter)
        .select(
          "first_name last_name employee_number job_title status phone email contract_type base_salary start_date department",
        )
        .sort({ last_name: 1, first_name: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      WorkspaceEmployee.countDocuments(filter),
    ]);
    res.json(
      success({
        items: employees.map((employee) => ({
          id: String(employee._id),
          firstName: employee.first_name,
          lastName: employee.last_name,
          employeeNumber: employee.employee_number,
          position: employee.job_title,
          status: employee.status,
          phone: employee.phone ?? null,
          email: employee.email ?? null,
          contractType: employee.contract_type ?? null,
          baseSalary: employee.base_salary ?? null,
          startDate: employee.start_date ?? null,
          department: employee.department ?? null,
        })),
        page,
        limit,
        total,
      }),
    );
  },
);

export default router;
