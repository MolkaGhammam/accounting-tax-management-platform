import mongoose from "mongoose";
import {
  AbsenceRecord,
  AuditEvent,
  PayrollVariable,
  SalaryAdvance,
  WorkspaceDocument,
  WorkspaceEmployee,
} from "../models/index.js";
import { ensurePayrollPeriod as ensurePayrollPeriodDoc } from "./payroll-period.js";

export const REVIEW_STATUSES = Object.freeze([
  "pending_review",
  "approved",
  "rejected",
  "applied_to_payroll",
]);

/** Saisies encore modifiables / supprimables depuis le portail société. */
export const PORTAL_MUTABLE_REVIEW_STATUSES = new Set(["pending_review", "rejected"]);

export function isPortalSubmissionMutable(row) {
  if (!row) return false;
  const status = row.review_status || row.reviewStatus || "pending_review";
  return PORTAL_MUTABLE_REVIEW_STATUSES.has(status);
}

const MAX_PORTAL_FILE_SIZE = 10 * 1024 * 1024;

export function serializeAbsence(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    employeeId: String(doc.employee_id),
    startDate: doc.start_date,
    endDate: doc.end_date,
    absenceType: doc.absence_type,
    justified: Boolean(doc.justified),
    reason: doc.reason ?? null,
    supportingDocumentId: doc.supporting_document_id ? String(doc.supporting_document_id) : null,
    source: doc.source,
    reviewStatus: doc.review_status,
    reviewNotes: doc.review_notes ?? null,
    reviewedAt: doc.reviewed_at ? new Date(doc.reviewed_at).toISOString() : null,
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export function serializeAdvance(doc) {
  if (!doc) return null;
  const amount = Number(doc.amount) || 0;
  const remaining =
    doc.remaining_amount == null ? amount : Number(doc.remaining_amount) || 0;
  const installments = Math.max(1, Number(doc.installments) || 1);
  const monthly =
    doc.monthly_installment != null
      ? Number(doc.monthly_installment)
      : Math.round((amount / installments) * 1000) / 1000;
  let paidInstallments = Number(doc.paid_installments);
  if (!Number.isFinite(paidInstallments) || paidInstallments < 0) {
    if (remaining <= 0) paidInstallments = installments;
    else if (monthly > 0) {
      paidInstallments = Math.min(
        installments,
        Math.max(0, Math.round((amount - remaining) / monthly)),
      );
    } else {
      paidInstallments = 0;
    }
  }
  paidInstallments = Math.min(installments, Math.max(0, paidInstallments));
  const repaymentStatus =
    doc.repayment_status ||
    (remaining <= 0 || paidInstallments >= installments ? "paid" : "repaying");
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    employeeId: String(doc.employee_id),
    kind: doc.kind === "loan" ? "loan" : "advance",
    operationNumber: doc.operation_number ?? 1,
    amount,
    date: doc.date,
    reason: doc.reason ?? null,
    documentId: doc.document_id ? String(doc.document_id) : null,
    installments,
    paidInstallments,
    monthlyInstallment: monthly,
    remainingAmount: remaining,
    repaymentStatus,
    source: doc.source,
    reviewStatus: doc.review_status,
    reviewNotes: doc.review_notes ?? null,
    reviewedAt: doc.reviewed_at ? new Date(doc.reviewed_at).toISOString() : null,
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export function serializePayrollVariable(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    employeeId: String(doc.employee_id),
    payrollPeriodId: doc.payroll_period_id ? String(doc.payroll_period_id) : null,
    type: doc.type,
    amount: doc.amount,
    quantity: doc.quantity ?? null,
    date: doc.date ?? null,
    description: doc.description ?? null,
    referencePeriod: doc.reference_period ?? null,
    source: doc.source,
    reviewStatus: doc.review_status,
    reviewNotes: doc.review_notes ?? null,
    reviewedAt: doc.reviewed_at ? new Date(doc.reviewed_at).toISOString() : null,
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export function serializeCompanyHoliday(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    date: doc.date,
    label: doc.label,
    code: doc.code ?? null,
    source: doc.source || "manual",
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export function serializeHolidayWorked(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    employeeId: String(doc.employee_id),
    date: doc.date,
    note: doc.note ?? null,
    source: doc.source,
    reviewStatus: doc.review_status,
    reviewNotes: doc.review_notes ?? null,
    reviewedAt: doc.reviewed_at ? new Date(doc.reviewed_at).toISOString() : null,
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export function serializePortalDocument(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspace_id),
    employeeId: doc.employee_id ? String(doc.employee_id) : null,
    title: doc.title,
    documentType: doc.document_type,
    documentCategory: doc.document_category || "general",
    processingStatus: doc.processing_status || "uploaded",
    periodYear: doc.period_year ?? null,
    periodMonth: doc.period_month ?? null,
    notes: doc.notes ?? null,
    reviewNotes: doc.review_notes ?? null,
    fileName: doc.file_name ?? null,
    fileMime: doc.file_mime ?? null,
    fileSize: doc.file_size ?? 0,
    uploadedByType: doc.uploaded_by_type || "user",
    createdAt: doc.created_at ? new Date(doc.created_at).toISOString() : null,
  };
}

export async function findOwnedEmployee(workspaceId, ownerUserId, employeeId) {
  if (!mongoose.isValidObjectId(employeeId)) return null;
  return WorkspaceEmployee.findOne({
    _id: employeeId,
    workspace_id: workspaceId,
    user_id: ownerUserId,
  }).lean();
}

export async function ensurePayrollPeriod(workspaceId, ownerUserId, year, month) {
  return ensurePayrollPeriodDoc(workspaceId, ownerUserId, year, month);
}

export async function auditPortal(req, {
  workspaceId,
  actorType,
  actorId,
  action,
  entityType,
  entityId,
  previousValue = null,
  newValue = null,
}) {
  await AuditEvent.create({
    workspace_id: workspaceId,
    actor_type: actorType,
    actor_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    previous_value: previousValue,
    new_value: newValue,
    ip: String(req.ip || "").slice(0, 80),
    user_agent: String(req.headers["user-agent"] || "").slice(0, 300),
  });
}

export function decodePortalFile(fileDataBase64) {
  const fileBuffer = Buffer.from(String(fileDataBase64 || ""), "base64");
  if (!fileBuffer.length) {
    const error = new Error("EMPTY_FILE");
    error.code = "EMPTY_FILE";
    error.status = 400;
    throw error;
  }
  if (fileBuffer.length > MAX_PORTAL_FILE_SIZE) {
    const error = new Error("FILE_TOO_LARGE");
    error.code = "FILE_TOO_LARGE";
    error.status = 413;
    throw error;
  }
  return fileBuffer;
}

export async function listPendingSubmissions(workspaceId, ownerUserId) {
  const filter = {
    workspace_id: workspaceId,
    owner_user_id: ownerUserId,
    review_status: "pending_review",
  };
  const docFilter = {
    workspace_id: workspaceId,
    user_id: ownerUserId,
    uploaded_by_type: "external_portal",
    processing_status: "pending_review",
  };

  const [absences, advances, variables, documents] = await Promise.all([
    AbsenceRecord.find(filter).sort({ created_at: -1 }).limit(100).lean(),
    SalaryAdvance.find(filter).sort({ created_at: -1 }).limit(100).lean(),
    PayrollVariable.find(filter).sort({ created_at: -1 }).limit(100).lean(),
    WorkspaceDocument.find(docFilter).select("-file_data").sort({ created_at: -1 }).limit(100).lean(),
  ]);

  return {
    absences: absences.map(serializeAbsence),
    advances: advances.map(serializeAdvance),
    payrollVariables: variables.map(serializePayrollVariable),
    documents: documents.map(serializePortalDocument),
    counts: {
      absences: absences.length,
      advances: advances.length,
      payrollVariables: variables.length,
      documents: documents.length,
      total:
        absences.length +
        advances.length +
        variables.length +
        documents.length,
    },
  };
}

const MODEL_BY_KIND = {
  absence: AbsenceRecord,
  advance: SalaryAdvance,
  payroll_variable: PayrollVariable,
};

const SERIALIZE_BY_KIND = {
  absence: serializeAbsence,
  advance: serializeAdvance,
  payroll_variable: serializePayrollVariable,
};

export async function reviewSubmission({
  kind,
  id,
  workspaceId,
  ownerUserId,
  decision,
  reviewNotes,
  reviewerUserId,
  req,
}) {
  if (kind === "document") {
    const before = await WorkspaceDocument.findOne({
      _id: id,
      workspace_id: workspaceId,
      user_id: ownerUserId,
      uploaded_by_type: "external_portal",
    })
      .select("-file_data")
      .lean();
    if (!before) return null;
    if (before.processing_status !== "pending_review") {
      const error = new Error("NOT_PENDING");
      error.code = "NOT_PENDING";
      error.status = 409;
      throw error;
    }
    const nextStatus = decision === "approve" ? "approved" : "rejected";
    const updated = await WorkspaceDocument.findOneAndUpdate(
      { _id: id, workspace_id: workspaceId, user_id: ownerUserId },
      {
        $set: {
          processing_status: nextStatus,
          status: decision === "approve" ? "final" : "review",
          reviewed_by_user_id: reviewerUserId,
          reviewed_at: new Date(),
          review_notes: reviewNotes || null,
        },
      },
      { new: true },
    )
      .select("-file_data")
      .lean();
    await auditPortal(req, {
      workspaceId,
      actorType: "user",
      actorId: reviewerUserId,
      action: decision === "approve" ? "portal_document.approved" : "portal_document.rejected",
      entityType: "WorkspaceDocument",
      entityId: updated._id,
      previousValue: serializePortalDocument(before),
      newValue: serializePortalDocument(updated),
    });
    return serializePortalDocument(updated);
  }

  const Model = MODEL_BY_KIND[kind];
  const serialize = SERIALIZE_BY_KIND[kind];
  if (!Model || !serialize) {
    const error = new Error("UNKNOWN_KIND");
    error.code = "UNKNOWN_KIND";
    error.status = 400;
    throw error;
  }

  const before = await Model.findOne({
    _id: id,
    workspace_id: workspaceId,
    owner_user_id: ownerUserId,
  }).lean();
  if (!before) return null;
  if (before.review_status !== "pending_review") {
    const error = new Error("NOT_PENDING");
    error.code = "NOT_PENDING";
    error.status = 409;
    throw error;
  }

  const nextStatus = decision === "approve" ? "approved" : "rejected";
  const updated = await Model.findOneAndUpdate(
    { _id: id, workspace_id: workspaceId, owner_user_id: ownerUserId },
    {
      $set: {
        review_status: nextStatus,
        reviewed_by_user_id: reviewerUserId,
        reviewed_at: new Date(),
        review_notes: reviewNotes || null,
      },
    },
    { new: true },
  ).lean();

  await auditPortal(req, {
    workspaceId,
    actorType: "user",
    actorId: reviewerUserId,
    action: `portal_${kind}.${decision === "approve" ? "approved" : "rejected"}`,
    entityType: Model.modelName,
    entityId: updated._id,
    previousValue: serialize(before),
    newValue: serialize(updated),
  });

  return serialize(updated);
}
