import { Router } from "express";
import mongoose from "mongoose";
import {
  ConsultationSession,
  Expert,
  LegalArticle,
  LegalDocument,
  LegalSection,
  Subscriber,
  User,
  WageEntry,
  WageTable,
  CollectiveAgreementCatalog,
  AgreementAllowance,
  CompanyEstablishment,
  OpeningBalance,
  TaxProfileVersion,
  FiscalParty,
  MonthlyContributionDeclaration,
  MonthlyRsDeclaration,
  MonthlyTfpDeclaration,
  MonthlyVatDeclaration,
  WorkspaceClient,
  WorkspaceDocument,
  WorkspaceEmployee,
  WorkspaceFolder,
} from "../models/index.js";
import { buildEmployeePayrollResponse } from "../services/payroll-data.js";
import { issueEmployeePayslip } from "../services/payslip-issuer.js";
import {
  getPayrollPeriod,
  listPayrollPeriods,
  serializePayrollPeriod,
  setPayrollPeriodStatus,
} from "../services/payroll-period.js";
import { payslipMetaFromDocument } from "../services/payslip-staleness.js";
import { touchPayrollFromEmployeeProfile } from "../services/payroll-staleness-hooks.js";
import {
  listAssignmentsForEmployee,
  listCatalogueForEmployee,
  loadEmployeeAndWorkspace,
  removeAssignment,
  upsertAssignment,
} from "../services/employee-convention-allowances.js";
import { authenticate, requireAdmin, requireContentAccess } from "../middleware/auth.js";
import { askGeminiLegalAssistant } from "../ai/gemini.js";
import { createWorkAssistantHandler } from "../ai/gateway/work-assistant-handler.js";
import { createWorkAttachmentHandlers } from "../ai/gateway/work-attachment-handler.js";
import { createWorkMemoryHandlers } from "../ai/gateway/work-memory-handler.js";
import { createMongooseWorkAttachmentStore } from "../ai/files/work-attachment-store.js";
import { createMongooseWorkMemoryStore } from "../ai/memory/work-memory-store.js";
import { createWorkOrchestrator } from "../ai/work-orchestrator.js";
import { calculateWageFromMongo, WageCalculationError } from "../services/wage-calculation.js";
import {
  formatWageResultAnswer,
  orchestrateConversationalWage,
} from "../services/wage-conversation.js";
import { expandQuery, failure, normalizeArabic, slugify, success, toClientId } from "../utils.js";
import { catalogPayload } from "../fiscal/company-catalog.js";
import { activateCompanyFiscal, identityFiscalFields, loadCompanyFiscal, saveCompanyFiscal } from "../fiscal/company-file.js";
import {
  approveVatPeriod,
  getOrCreateVatPeriod,
  getVatBootstrap,
  runReferenceCase,
  saveAndCalculateVat,
} from "../fiscal/vat-period.js";
import { VatError } from "../fiscal/vat-engine.js";
import {
  approveRsPeriod,
  getOrCreateRsPeriod,
  getRsBootstrap,
  runRsReferenceCase,
  saveAndCalculateRs,
} from "../fiscal/rs-period.js";
import { RsError } from "../fiscal/rs-engine.js";
import {
  approveTfpPeriod,
  getOrCreateTfpPeriod,
  getTfpBootstrap,
  runTfpReferenceCase,
  saveAndCalculateTfp,
} from "../fiscal/tfp-period.js";
import { TfpError } from "../fiscal/tfp-engine.js";
import {
  formatDeclarationExportText,
  getMonthlyDeclarationSummary,
} from "../fiscal/monthly-summary.js";
import {
  approveContributionsPeriod,
  getContributionsBootstrap,
  getOrCreateContributionsPeriod,
  saveAndCalculateContributions,
  suggestPayrollFiscalBases,
  suggestRs01FromPayroll,
} from "../fiscal/contributions-period.js";
import { ContribError } from "../fiscal/contributions-engine.js";
import { getRateScheduleSnapshot } from "../fiscal/rate-schedule.js";
import {
  createFiscalParty,
  deleteFiscalParty,
  listFiscalParties,
  PartyError,
  updateFiscalParty,
} from "../fiscal/fiscal-parties.js";

const router = Router();
const workMemoryStore = createMongooseWorkMemoryStore();
const workAttachmentStore = createMongooseWorkAttachmentStore();
const workMemoryHandlers = createWorkMemoryHandlers(workMemoryStore);
const workAttachmentHandlers = createWorkAttachmentHandlers(workAttachmentStore);
const workAssistantHandler = createWorkAssistantHandler(createWorkOrchestrator(), {
  memoryStore: workMemoryStore,
  attachmentStore: workAttachmentStore,
});

const workModes = new Set([
  "free",
  "question",
  "calculation",
  "case",
  "draft",
  "research",
  "review",
]);
const workSourceTypes = new Set(["document", "section", "article"]);
const workContexts = {
  auto: { ar: "اختيار ذكي تلقائي", fr: "Sélection intelligente automatique" },
  "labor-code": { ar: "مجلة الشغل", fr: "Code du travail" },
  "collective-agreement": { ar: "اتفاقية مشتركة", fr: "Convention collective" },
  "social-security": { ar: "الضمان الاجتماعي", fr: "Sécurité sociale" },
  tax: { ar: "القانون الجبائي", fr: "Droit fiscal" },
  business: { ar: "قانون الأعمال", fr: "Droit des affaires" },
};

const WORK_SOURCE_LIMIT = 8;
const WORK_ARTICLE_LIMIT = 40;
const WORK_ARTICLE_CHAR_LIMIT = 1400;
const WORK_EMPLOYEE_LIMIT = 60;
const WORK_FOLDER_LIMIT = 80;
const WORK_DOCUMENT_LIMIT = 120;
const workspaceKinds = new Set(["individual", "company", "case", "office", "other"]);
const creatableWorkspaceKinds = new Set(["individual", "company", "case"]);
const workspaceStatuses = new Set(["active", "archived"]);
const workspaceFileStatuses = new Set(["active", "suspended", "closed"]);
const employeeStatuses = new Set(["active", "suspended", "left"]);
const workspaceDocumentStatuses = new Set(["draft", "review", "final"]);
const MAX_WORKSPACE_FILE_SIZE = 2 * 1024 * 1024;

function cleanNullable(value, limit = 500) {
  const text = String(value ?? "")
    .trim()
    .slice(0, limit);
  return text || null;
}

function cleanTags(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanNullable(item, 80))
    .filter(Boolean)
    .slice(0, 12);
}

function cleanNumberOrNull(value, { integer = false, min = 0, max = Number.POSITIVE_INFINITY } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const normalized = integer ? Math.round(number) : number;
  if (normalized < min || normalized > max) return null;
  return normalized;
}

function cleanBoolean(value) {
  if (value === true || value === "true" || value === "1" || value === 1) return true;
  if (value === false || value === "false" || value === "0" || value === 0) return false;
  return false;
}

function mapWorkspaceClient(client) {
  const item = toClientId(client);
  return {
    ...item,
    user_id: item.user_id?.toString?.() ?? item.user_id,
    employee_count: item.employee_count ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

function mapWorkspaceEmployee(employee) {
  const item = toClientId(employee);
  return {
    ...item,
    user_id: item.user_id?.toString?.() ?? item.user_id,
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    base_salary: item.base_salary ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

function mapWorkspaceFolder(folder) {
  const item = toClientId(folder);
  return {
    ...item,
    user_id: item.user_id?.toString?.() ?? item.user_id,
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

function mapWorkspaceDocument(document) {
  const item = toClientId(document);
  delete item.file_data;
  const mapped = {
    ...item,
    user_id: item.user_id?.toString?.() ?? item.user_id,
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    folder_id: item.folder_id?.toString?.() ?? item.folder_id ?? null,
    employee_id: item.employee_id?.toString?.() ?? item.employee_id ?? null,
    file_size: item.file_size ?? 0,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
  const payslipMeta = payslipMetaFromDocument(document);
  if (payslipMeta) mapped.payslip_meta = payslipMeta;
  return mapped;
}

function workspaceFileBuffer(fileData) {
  if (!fileData) return null;
  if (Buffer.isBuffer(fileData)) return fileData;
  if (fileData.buffer) return Buffer.from(fileData.buffer);
  if (fileData.value) return Buffer.from(fileData.value);
  if (Array.isArray(fileData.data)) return Buffer.from(fileData.data);
  return null;
}

async function ownedWorkspace(userId, workspaceId) {
  if (!mongoose.isValidObjectId(workspaceId)) return null;
  return WorkspaceClient.findOne({ _id: workspaceId, user_id: userId }).lean();
}

async function syncWorkspaceEmployeeCount(userId, workspaceId) {
  const employee_count = await WorkspaceEmployee.countDocuments({
    user_id: userId,
    workspace_id: workspaceId,
    status: { $ne: "left" },
  });
  await WorkspaceClient.updateOne(
    { _id: workspaceId, user_id: userId },
    { $set: { employee_count } },
  );
  return employee_count;
}

function workspaceEmployeePayload(body, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.first_name !== undefined)
    payload.first_name = cleanNullable(body.first_name, 120);
  if (!partial || body.last_name !== undefined)
    payload.last_name = cleanNullable(body.last_name, 120);
  if (body.employee_number !== undefined)
    payload.employee_number = cleanNullable(body.employee_number, 80);
  if (body.cin !== undefined) payload.cin = cleanNullable(body.cin, 80);
  if (body.passport_number !== undefined)
    payload.passport_number = cleanNullable(body.passport_number, 80);
  if (body.birth_date !== undefined) payload.birth_date = cleanNullable(body.birth_date, 40);
  if (body.birth_place !== undefined) payload.birth_place = cleanNullable(body.birth_place, 160);
  if (body.nationality !== undefined) payload.nationality = cleanNullable(body.nationality, 80);
  if (body.address !== undefined) payload.address = cleanNullable(body.address, 300);
  if (body.phone !== undefined) payload.phone = cleanNullable(body.phone, 80);
  if (body.email !== undefined) payload.email = cleanNullable(body.email, 180);
  if (body.job_title !== undefined) payload.job_title = cleanNullable(body.job_title, 160);
  if (body.category !== undefined) payload.category = cleanNullable(body.category, 120);
  if (body.department !== undefined) payload.department = cleanNullable(body.department, 120);
  if (body.work_location !== undefined)
    payload.work_location = cleanNullable(body.work_location, 160);
  if (body.manager_name !== undefined) payload.manager_name = cleanNullable(body.manager_name, 160);
  if (body.contract_type !== undefined)
    payload.contract_type = cleanNullable(body.contract_type, 120);
  if (body.start_date !== undefined) payload.start_date = cleanNullable(body.start_date, 40);
  if (body.end_date !== undefined) payload.end_date = cleanNullable(body.end_date, 40);
  if (body.leave_reason !== undefined) payload.leave_reason = cleanNullable(body.leave_reason, 300);
  if (body.pay_unit !== undefined && ["monthly", "hourly", "daily"].includes(body.pay_unit))
    payload.pay_unit = body.pay_unit;
  if (body.base_salary !== undefined) {
    payload.base_salary = cleanNumberOrNull(body.base_salary);
  }
  if (body.allowances_total !== undefined)
    payload.allowances_total = cleanNumberOrNull(body.allowances_total);
  if (body.advances !== undefined) payload.advances = cleanNumberOrNull(body.advances);
  if (body.other_deductions !== undefined)
    payload.other_deductions = cleanNumberOrNull(body.other_deductions);
  if (body.work_days_per_month !== undefined)
    payload.work_days_per_month = cleanNumberOrNull(body.work_days_per_month, { min: 0, max: 31 });
  if (body.hours_per_month !== undefined)
    payload.hours_per_month = cleanNumberOrNull(body.hours_per_month, { min: 0, max: 400 });
  if (body.weekly_hours !== undefined)
    payload.weekly_hours = cleanNumberOrNull(body.weekly_hours, { min: 0, max: 80 });
  if (body.payment_method !== undefined)
    payload.payment_method = cleanNullable(body.payment_method, 80);
  if (body.bank_name !== undefined) payload.bank_name = cleanNullable(body.bank_name, 120);
  if (body.rib !== undefined) payload.rib = cleanNullable(body.rib, 80);
  if (body.iban !== undefined) payload.iban = cleanNullable(body.iban, 80);
  if (body.cnss_number !== undefined) payload.cnss_number = cleanNullable(body.cnss_number, 80);
  if (body.tax_identifier !== undefined)
    payload.tax_identifier = cleanNullable(body.tax_identifier, 80);
  if (body.marital_status !== undefined)
    payload.marital_status = cleanNullable(body.marital_status, 80);
  if (body.is_head_of_family !== undefined)
    payload.is_head_of_family = cleanBoolean(body.is_head_of_family);
  if (body.children_count !== undefined)
    payload.children_count = cleanNumberOrNull(body.children_count, { integer: true, min: 0, max: 20 });
  if (body.dependent_children_count !== undefined)
    payload.dependent_children_count = cleanNumberOrNull(body.dependent_children_count, {
      integer: true,
      min: 0,
      max: 20,
    });
  if (body.student_children_count !== undefined)
    payload.student_children_count = cleanNumberOrNull(body.student_children_count, {
      integer: true,
      min: 0,
      max: 20,
    });
  if (body.disabled_children_count !== undefined)
    payload.disabled_children_count = cleanNumberOrNull(body.disabled_children_count, {
      integer: true,
      min: 0,
      max: 20,
    });
  if (body.dependent_parents_count !== undefined)
    payload.dependent_parents_count = cleanNumberOrNull(body.dependent_parents_count, {
      integer: true,
      min: 0,
      max: 2,
    });
  if (body.disabled_person !== undefined) payload.disabled_person = cleanBoolean(body.disabled_person);
  if (body.sector_regime !== undefined) payload.sector_regime = cleanNullable(body.sector_regime, 80);
  if (body.collective_agreement_id !== undefined)
    payload.collective_agreement_id = cleanNullable(body.collective_agreement_id, 120);
  if (body.collective_agreement_title !== undefined)
    payload.collective_agreement_title = cleanNullable(body.collective_agreement_title, 220);
  if (body.collective_agreement_slug !== undefined)
    payload.collective_agreement_slug = cleanNullable(body.collective_agreement_slug, 220);
  if (body.wage_table_id !== undefined) payload.wage_table_id = cleanNullable(body.wage_table_id, 120);
  if (body.class_label !== undefined) payload.class_label = cleanNullable(body.class_label, 120);
  if (body.degree !== undefined) payload.degree = cleanNullable(body.degree, 80);
  if (body.seniority_years !== undefined)
    payload.seniority_years = cleanNumberOrNull(body.seniority_years, { min: 0, max: 80 });
  if (body.accident_rate !== undefined)
    payload.accident_rate = cleanNumberOrNull(body.accident_rate, { min: 0, max: 1 });
  if (body.status !== undefined && employeeStatuses.has(body.status)) payload.status = body.status;
  if (body.notes !== undefined) payload.notes = cleanNullable(body.notes, 1500);
  return payload;
}

function workspaceFolderPayload(body, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.name !== undefined) payload.name = cleanNullable(body.name, 160);
  if (body.description !== undefined) payload.description = cleanNullable(body.description, 800);
  return payload;
}

function workspaceDocumentPayload(body, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.title !== undefined) payload.title = cleanNullable(body.title, 220);
  if (!partial || body.document_type !== undefined)
    payload.document_type = cleanNullable(body.document_type, 120) || "professional-document";
  if (body.status !== undefined && workspaceDocumentStatuses.has(body.status))
    payload.status = body.status;
  if (body.notes !== undefined) payload.notes = cleanNullable(body.notes, 1500);
  if (body.folder_id !== undefined)
    payload.folder_id = mongoose.isValidObjectId(body.folder_id) ? body.folder_id : null;
  if (body.employee_id !== undefined)
    payload.employee_id = mongoose.isValidObjectId(body.employee_id) ? body.employee_id : null;
  if (body.file_name !== undefined) payload.file_name = cleanNullable(body.file_name, 220);
  if (body.file_mime !== undefined) payload.file_mime = cleanNullable(body.file_mime, 160);
  if (body.file_size !== undefined) {
    const size = Number(body.file_size);
    payload.file_size = Number.isFinite(size) && size >= 0 ? size : 0;
  }
  if (body.file_data_base64) {
    const fileBuffer = Buffer.from(String(body.file_data_base64), "base64");
    if (fileBuffer.length > MAX_WORKSPACE_FILE_SIZE) {
      const error = new Error("FILE_TOO_LARGE");
      error.status = 413;
      throw error;
    }
    payload.file_data = fileBuffer;
    payload.file_size = fileBuffer.length;
  }
  return payload;
}

function workspaceClientPayload(body, { partial = false } = {}) {
  const payload = {};
  if (!partial || body.name !== undefined) payload.name = cleanNullable(body.name, 180);
  if (!partial || body.kind !== undefined) {
    payload.kind = workspaceKinds.has(body.kind) ? body.kind : "company";
  }
  if (body.email !== undefined) payload.email = cleanNullable(body.email, 180);
  if (body.phone !== undefined) payload.phone = cleanNullable(body.phone, 80);
  if (body.identifier !== undefined) payload.identifier = cleanNullable(body.identifier, 120);
  if (body.commercial_name !== undefined) payload.commercial_name = cleanNullable(body.commercial_name, 180);
  if (body.matricule_fiscal !== undefined) payload.matricule_fiscal = cleanNullable(body.matricule_fiscal, 120);
  if (body.fiscal_regime !== undefined) payload.fiscal_regime = cleanNullable(body.fiscal_regime, 160);
  if (body.vat_status !== undefined) {
    payload.vat_status = ["subject", "not_subject", "partial", "unknown"].includes(body.vat_status)
      ? body.vat_status
      : "unknown";
  }
  if (body.bank_accounts !== undefined) payload.bank_accounts = cleanNullable(body.bank_accounts, 1500);
  if (body.accounting_exercise !== undefined) payload.accounting_exercise = cleanNullable(body.accounting_exercise, 80);
  if (body.accounting_year_start !== undefined) payload.accounting_year_start = cleanNullable(body.accounting_year_start, 40);
  if (body.accounting_year_end !== undefined) payload.accounting_year_end = cleanNullable(body.accounting_year_end, 40);
  if (body.share_capital !== undefined) payload.share_capital = cleanNumberOrNull(body.share_capital, { min: 0 });
  if (body.cnss_employer_number !== undefined) payload.cnss_employer_number = cleanNullable(body.cnss_employer_number, 120);
  if (body.legal_representative_name !== undefined) payload.legal_representative_name = cleanNullable(body.legal_representative_name, 180);
  if (body.legal_representative_role !== undefined) payload.legal_representative_role = cleanNullable(body.legal_representative_role, 120);
  if (body.legal_representative_identifier !== undefined) payload.legal_representative_identifier = cleanNullable(body.legal_representative_identifier, 120);
  if (body.legal_representative_phone !== undefined) payload.legal_representative_phone = cleanNullable(body.legal_representative_phone, 80);
  if (body.legal_representative_email !== undefined) payload.legal_representative_email = cleanNullable(body.legal_representative_email, 180);
  if (body.accountant_name !== undefined) payload.accountant_name = cleanNullable(body.accountant_name, 180);
  if (body.accountant_firm !== undefined) payload.accountant_firm = cleanNullable(body.accountant_firm, 180);
  if (body.accountant_phone !== undefined) payload.accountant_phone = cleanNullable(body.accountant_phone, 80);
  if (body.accountant_email !== undefined) payload.accountant_email = cleanNullable(body.accountant_email, 180);
  if (body.fiscal_year_archive !== undefined) payload.fiscal_year_archive = cleanNullable(body.fiscal_year_archive, 1500);
  if (body.file_status !== undefined && workspaceFileStatuses.has(body.file_status)) payload.file_status = body.file_status;
  if (body.notes !== undefined) payload.notes = cleanNullable(body.notes, 1500);
  if (body.status !== undefined && workspaceStatuses.has(body.status)) payload.status = body.status;
  if (body.legal_form !== undefined) payload.legal_form = cleanNullable(body.legal_form, 120);
  Object.assign(payload, identityFiscalFields(body));
  if (body.sector !== undefined) payload.sector = cleanNullable(body.sector, 160);
  if (body.country !== undefined) payload.country = cleanNullable(body.country, 100) || "Tunisie";
  if (body.location !== undefined) payload.location = cleanNullable(body.location, 160);
  if (body.employee_count !== undefined) {
    const count = Number(body.employee_count);
    payload.employee_count = Number.isFinite(count) && count >= 0 ? Math.round(count) : null;
  }
  if (body.collective_agreement !== undefined) {
    payload.collective_agreement = cleanNullable(body.collective_agreement, 220);
  }
  if (body.collective_agreement_slug !== undefined) {
    payload.collective_agreement_slug = cleanNullable(body.collective_agreement_slug, 220);
  }
  if (body.accident_rate !== undefined) {
    payload.accident_rate = cleanNumberOrNull(body.accident_rate, { min: 0, max: 1 });
  }
  if (body.legal_field !== undefined) payload.legal_field = cleanNullable(body.legal_field, 160);
  if (body.weekly_hours !== undefined) payload.weekly_hours = cleanNullable(body.weekly_hours, 80);
  if (body.working_hours_per_day !== undefined) {
    payload.working_hours_per_day = cleanNumberOrNull(body.working_hours_per_day, {
      min: 1,
      max: 24,
    });
  }
  if (body.rest_day !== undefined) payload.rest_day = cleanNullable(body.rest_day, 80);
  if (body.contact_name !== undefined) payload.contact_name = cleanNullable(body.contact_name, 160);
  if (body.case_type !== undefined) payload.case_type = cleanNullable(body.case_type, 160);
  if (body.case_status !== undefined) payload.case_status = cleanNullable(body.case_status, 120);
  if (body.court !== undefined) payload.court = cleanNullable(body.court, 180);
  if (body.tags !== undefined) payload.tags = cleanTags(body.tags);
  return payload;
}

function isPayslipDocument(document) {
  const text = `${document.document_type || ""} ${document.title || ""} ${
    document.file_name || ""
  }`.toLowerCase();
  return text.includes("fiche de paie") || text.includes("payslip") || text.includes("paie");
}

function documentContextItem(document, foldersById = new Map()) {
  const id = document._id?.toString?.() ?? String(document._id || "");
  const folderId = document.folder_id?.toString?.() ?? null;
  return {
    id,
    title: document.title,
    documentType: document.document_type,
    status: document.status,
    folderId,
    folderName: folderId ? foldersById.get(folderId)?.name || null : null,
    employeeId: document.employee_id?.toString?.() ?? null,
    fileName: document.file_name || null,
    fileMime: document.file_mime || null,
    fileSize: document.file_size || 0,
    downloadPath: document.file_name ? `/api/v1/workspace-documents/${id}/download` : null,
    isPayslip: isPayslipDocument(document),
    createdAt: document.created_at?.toISOString?.() ?? document.created_at ?? null,
    updatedAt: document.updated_at?.toISOString?.() ?? document.updated_at ?? null,
    notes: document.notes || null,
  };
}

function workspaceTypeProfile(workspace, employeesCount = 0) {
  const common = {
    kind: workspace.kind,
    dataIncludedForAllTypes: [
      "identity",
      "contact",
      "legalAndProfessionalContext",
      "folders",
      "workspaceDocuments",
      "tags",
      "notes",
    ],
  };

  if (workspace.kind === "company") {
    return {
      ...common,
      label: "company workspace / ملف شركة",
      relevantFor: ["payroll", "employees", "company documents", "contracts", "declarations"],
      employeesIncluded: true,
      employeesCount,
      companyFields: [
        "legalForm",
        "sector",
        "identifier",
        "collectiveAgreement",
        "weeklyWorkingHours",
        "restDay",
        "employeeCount",
      ],
    };
  }

  if (workspace.kind === "individual") {
    return {
      ...common,
      label: "individual client workspace / ملف عميل فردي",
      relevantFor: ["client consultations", "personal documents", "follow-up tasks"],
      employeesIncluded: false,
      employeeExclusionReason: "Individual client files do not contain employees by default.",
      clientFields: ["email", "phone", "identifier", "legalField", "contactName"],
    };
  }

  if (workspace.kind === "case") {
    return {
      ...common,
      label: "case workspace / ملف قضية",
      relevantFor: ["legal case analysis", "court deadlines", "evidence", "legal memos"],
      employeesIncluded: false,
      employeeExclusionReason: "Case files track parties/evidence, not company employee records.",
      caseFields: ["caseType", "caseStatus", "court", "legalField", "contactName"],
    };
  }

  if (workspace.kind === "office") {
    return {
      ...common,
      label: "office workspace / ملف مكتب",
      relevantFor: ["office documents", "client files", "internal workflows"],
      employeesIncluded: false,
      employeeExclusionReason:
        "Office workspace employees are not modeled yet; current employees belong to company folders only.",
      officeFields: ["contactName", "location", "legalField", "tags"],
    };
  }

  return {
    ...common,
    label: "other workspace / مساحة عمل أخرى",
    relevantFor: ["general professional project", "mixed documents", "research"],
    employeesIncluded: false,
    employeeExclusionReason:
      "Other/project workspaces do not contain employee records unless promoted to company type later.",
    projectFields: ["contactName", "legalField", "sector", "tags", "notes"],
  };
}

async function workspaceContextForPrompt(userId, workspace) {
  if (!workspace) return { prompt: "", payload: null };

  const [employees, folders, documents] = await Promise.all([
    workspace.kind === "company"
      ? WorkspaceEmployee.find({
          user_id: userId,
          workspace_id: workspace._id,
        })
          .sort({ status: 1, last_name: 1, first_name: 1 })
          .limit(WORK_EMPLOYEE_LIMIT)
          .lean()
      : [],
    WorkspaceFolder.find({
      user_id: userId,
      workspace_id: workspace._id,
    })
      .sort({ name: 1 })
      .limit(WORK_FOLDER_LIMIT)
      .lean(),
    WorkspaceDocument.find({
      user_id: userId,
      workspace_id: workspace._id,
    })
      .select("-file_data")
      .sort({ updated_at: -1 })
      .limit(WORK_DOCUMENT_LIMIT)
      .lean(),
  ]);

  const foldersById = new Map(folders.map((folder) => [folder._id.toString(), folder]));
  const documentsByEmployee = new Map();
  const workspaceDocuments = [];

  for (const document of documents) {
    const item = documentContextItem(document, foldersById);
    if (item.employeeId) {
      const current = documentsByEmployee.get(item.employeeId) || [];
      current.push(item);
      documentsByEmployee.set(item.employeeId, current);
    } else {
      workspaceDocuments.push(item);
    }
  }

  const payload = {
    schemaVersion: "workspace-context.v2",
    workspace: {
      id: workspace._id?.toString?.() ?? String(workspace._id || ""),
      name: workspace.name,
      type: workspace.kind,
      status: workspace.status,
      identity: {
        name: workspace.name,
        commercialName: workspace.commercial_name || null,
        type: workspace.kind,
        status: workspace.status,
        fileStatus: workspace.file_status || null,
        identifier: workspace.identifier || null,
        matriculeFiscal: workspace.matricule_fiscal || null,
        legalForm: workspace.legal_form || null,
      },
      contact: {
        email: workspace.email || null,
        phone: workspace.phone || null,
        mainContact: workspace.contact_name || null,
        country: workspace.country || null,
        location: workspace.location || null,
        address: workspace.location || null,
      },
      companyProfile: {
        fiscalRegime: workspace.fiscal_regime || null,
        vatStatus: workspace.vat_status || null,
        bankAccounts: workspace.bank_accounts || null,
        accountingExercise: workspace.accounting_exercise || null,
        accountingYearStart: workspace.accounting_year_start || null,
        accountingYearEnd: workspace.accounting_year_end || null,
        shareCapital: workspace.share_capital ?? null,
        cnssEmployerNumber: workspace.cnss_employer_number || null,
        legalRepresentative: {
          name: workspace.legal_representative_name || null,
          role: workspace.legal_representative_role || null,
          identifier: workspace.legal_representative_identifier || null,
          phone: workspace.legal_representative_phone || null,
          email: workspace.legal_representative_email || null,
        },
        accountant: {
          name: workspace.accountant_name || null,
          firm: workspace.accountant_firm || null,
          phone: workspace.accountant_phone || null,
          email: workspace.accountant_email || null,
        },
        fiscalYearArchive: workspace.fiscal_year_archive || null,
      },
      legalAndProfessionalContext: {
        legalField: workspace.legal_field || null,
        sector: workspace.sector || null,
        collectiveAgreement: workspace.collective_agreement || null,
        weeklyWorkingHours: workspace.weekly_hours || null,
        restDay: workspace.rest_day || null,
        caseType: workspace.case_type || null,
        caseStatus: workspace.case_status || null,
        court: workspace.court || null,
      },
      legalForm: workspace.legal_form || null,
      commercialName: workspace.commercial_name || null,
      matriculeFiscal: workspace.matricule_fiscal || null,
      fiscalRegime: workspace.fiscal_regime || null,
      vatStatus: workspace.vat_status || null,
      fileStatus: workspace.file_status || null,
      sector: workspace.sector || null,
      email: workspace.email || null,
      phone: workspace.phone || null,
      country: workspace.country || null,
      location: workspace.location || null,
      employeeCount: workspace.employee_count ?? employees.length,
      identifier: workspace.identifier || null,
      collectiveAgreement: workspace.collective_agreement || null,
      legalField: workspace.legal_field || null,
      weeklyWorkingHours: workspace.weekly_hours || null,
      restDay: workspace.rest_day || null,
      mainContact: workspace.contact_name || null,
      caseType: workspace.case_type || null,
      caseStatus: workspace.case_status || null,
      court: workspace.court || null,
      tags: workspace.tags || [],
      notes: workspace.notes || null,
      metadata: workspace.metadata || {},
    },
    workspaceTypeProfile: workspaceTypeProfile(workspace, employees.length),
    folders: folders.map((folder) => ({
      id: folder._id?.toString?.() ?? String(folder._id || ""),
      name: folder.name,
      description: folder.description || null,
    })),
    employees: employees.map((employee) => {
      const id = employee._id?.toString?.() ?? String(employee._id || "");
      const employeeDocuments = documentsByEmployee.get(id) || [];
      return {
        id,
        fullName: `${employee.first_name} ${employee.last_name}`.trim(),
        firstName: employee.first_name,
        lastName: employee.last_name,
        employeeNumber: employee.employee_number || null,
        cin: employee.cin || null,
        passportNumber: employee.passport_number || null,
        birthDate: employee.birth_date || null,
        birthPlace: employee.birth_place || null,
        nationality: employee.nationality || null,
        address: employee.address || null,
        phone: employee.phone || null,
        email: employee.email || null,
        jobTitle: employee.job_title || null,
        category: employee.category || null,
        department: employee.department || null,
        workLocation: employee.work_location || null,
        managerName: employee.manager_name || null,
        contractType: employee.contract_type || null,
        startDate: employee.start_date || null,
        endDate: employee.end_date || null,
        leaveReason: employee.leave_reason || null,
        payUnit: employee.pay_unit || "monthly",
        baseSalary: employee.base_salary ?? null,
        allowancesTotal: employee.allowances_total ?? null,
        advances: employee.advances ?? null,
        otherDeductions: employee.other_deductions ?? null,
        workDaysPerMonth: employee.work_days_per_month ?? null,
        hoursPerMonth: employee.hours_per_month ?? null,
        weeklyHours: employee.weekly_hours ?? null,
        paymentMethod: employee.payment_method || null,
        bankName: employee.bank_name || null,
        rib: employee.rib || null,
        iban: employee.iban || null,
        cnssNumber: employee.cnss_number || null,
        taxIdentifier: employee.tax_identifier || null,
        maritalStatus: employee.marital_status || null,
        isHeadOfFamily: Boolean(employee.is_head_of_family),
        childrenCount: employee.children_count ?? 0,
        dependentChildrenCount: employee.dependent_children_count ?? 0,
        studentChildrenCount: employee.student_children_count ?? 0,
        disabledChildrenCount: employee.disabled_children_count ?? 0,
        dependentParentsCount: employee.dependent_parents_count ?? 0,
        disabledPerson: Boolean(employee.disabled_person),
        sectorRegime: employee.sector_regime || null,
        collectiveAgreement: {
          id: employee.collective_agreement_id || null,
          title: employee.collective_agreement_title || null,
          slug: employee.collective_agreement_slug || null,
        },
        wageTable: {
          id: employee.wage_table_id || null,
          classLabel: employee.class_label || null,
          degree: employee.degree || null,
          seniorityYears: employee.seniority_years ?? null,
        },
        accidentRate: employee.accident_rate ?? null,
        status: employee.status,
        notes: employee.notes || null,
        documents: employeeDocuments,
        payslips: employeeDocuments.filter((document) => document.isPayslip),
      };
    }),
    workspaceDocuments,
    contextLimits: {
      maxEmployeesLoaded: WORK_EMPLOYEE_LIMIT,
      maxFoldersLoaded: WORK_FOLDER_LIMIT,
      maxDocumentsLoaded: WORK_DOCUMENT_LIMIT,
      note: "Document file binaries are not embedded in the prompt; use downloadPath or metadata for retrieval/export workflows.",
    },
  };

  return {
    prompt: `Active workspace folder data (JSON):\n${JSON.stringify(payload, null, 2)}`,
    payload,
  };
}

function mapDocument(doc, articleCount = 0, sectionCount = 0) {
  const d = toClientId(doc);
  return {
    ...d,
    article_count: articleCount,
    section_count: sectionCount,
  };
}

function mapWageTable(table) {
  const item = toClientId(table);
  return {
    ...item,
    legal_document_id: item.legal_document_id?.toString?.() ?? item.legal_document_id ?? null,
  };
}

function mapWageEntry(entry) {
  const item = toClientId(entry);
  return {
    ...item,
    wage_table_id: item.wage_table_id?.toString?.() ?? item.wage_table_id,
    legal_document_id: item.legal_document_id?.toString?.() ?? item.legal_document_id ?? null,
  };
}

function mapCollectiveAgreement(doc) {
  return toClientId(doc);
}

function mapAgreementAllowance(doc) {
  return toClientId(doc);
}

function regexFilter(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}

function isObjectId(value) {
  return mongoose.Types.ObjectId.isValid(String(value || ""));
}

function clipWorkSourceText(value, limit = WORK_ARTICLE_CHAR_LIMIT) {
  const text = String(value || "").trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n[...truncated for context length]`;
}

function legalDocumentContextItem(doc) {
  return {
    id: doc._id?.toString?.() ?? String(doc._id || ""),
    slug: doc.slug,
    title: doc.title,
    docType: doc.doc_type,
    locale: doc.locale,
    libraryPath: doc.library_path || null,
    sector: doc.sector || null,
    status: doc.status || null,
    accessTier: doc.access_tier || null,
    publishedAt: doc.published_at || null,
    revisedAt: doc.revised_at || null,
    description: doc.description || null,
  };
}

function legalSectionContextItem(section) {
  if (!section) return null;
  return {
    id: section._id?.toString?.() ?? String(section._id || ""),
    parentId: section.parent_id?.toString?.() ?? null,
    kind: section.kind || null,
    number: section.number || null,
    title: section.title,
    position: section.position ?? null,
  };
}

function legalArticleContextItem(article, section = null) {
  return {
    id: article._id?.toString?.() ?? String(article._id || ""),
    sectionId: article.section_id?.toString?.() ?? null,
    sectionTitle: section?.title || null,
    articleNumber: article.article_number,
    position: article.position ?? null,
    text: clipWorkSourceText(article.content),
  };
}

async function resolveWorkSources(rawSources, locale) {
  const sources = Array.isArray(rawSources)
    ? rawSources
        .slice(0, WORK_SOURCE_LIMIT)
        .map((source) => ({
          type: workSourceTypes.has(source?.type) ? source.type : null,
          id: String(source?.id || ""),
        }))
        .filter((source) => source.type && isObjectId(source.id))
    : [];

  if (!sources.length) return "";

  const payload = {
    schemaVersion: "legal-context.v2",
    locale,
    requestedSources: sources,
    resolvedSources: [],
    limits: {
      maxRequestedSources: WORK_SOURCE_LIMIT,
      maxArticlesLoaded: WORK_ARTICLE_LIMIT,
      maxArticleCharacters: WORK_ARTICLE_CHAR_LIMIT,
    },
  };
  const seenArticles = new Set();
  let articleCount = 0;

  function addArticle(sourcePayload, article, section = null) {
    if (!article || !sourcePayload || articleCount >= WORK_ARTICLE_LIMIT) return;
    const articleId = article._id.toString();
    if (seenArticles.has(articleId)) return;
    seenArticles.add(articleId);
    articleCount += 1;
    sourcePayload.articles.push(legalArticleContextItem(article, section));
  }

  for (const source of sources) {
    if (articleCount >= WORK_ARTICLE_LIMIT) break;

    if (source.type === "document") {
      const doc = await LegalDocument.findOne({
        _id: source.id,
        published: true,
        ...(locale ? { locale } : {}),
      }).lean();
      if (!doc) continue;
      const [sections, articles] = await Promise.all([
        LegalSection.find({ document_id: doc._id }).lean(),
        LegalArticle.find({ document_id: doc._id })
          .sort({ position: 1, article_number: 1 })
          .limit(Math.max(1, WORK_ARTICLE_LIMIT - articleCount))
          .lean(),
      ]);
      const sectionById = new Map(sections.map((section) => [section._id.toString(), section]));
      const sourcePayload = {
        selection: source,
        selectionType: "document",
        document: legalDocumentContextItem(doc),
        sections: sections
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .slice(0, 80)
          .map(legalSectionContextItem),
        articles: [],
      };
      for (const article of articles) {
        const section = article.section_id ? sectionById.get(article.section_id.toString()) : null;
        addArticle(sourcePayload, article, section);
      }
      payload.resolvedSources.push(sourcePayload);
    }

    if (source.type === "section") {
      const section = await LegalSection.findById(source.id).lean();
      if (!section) continue;
      const doc = await LegalDocument.findOne({
        _id: section.document_id,
        published: true,
        ...(locale ? { locale } : {}),
      }).lean();
      if (!doc) continue;
      const articles = await LegalArticle.find({
        document_id: doc._id,
        section_id: section._id,
      })
        .sort({ position: 1, article_number: 1 })
        .limit(Math.max(1, WORK_ARTICLE_LIMIT - articleCount))
        .lean();
      const sourcePayload = {
        selection: source,
        selectionType: "section",
        document: legalDocumentContextItem(doc),
        section: legalSectionContextItem(section),
        articles: [],
      };
      for (const article of articles) addArticle(sourcePayload, article, section);
      payload.resolvedSources.push(sourcePayload);
    }

    if (source.type === "article") {
      const article = await LegalArticle.findById(source.id).lean();
      if (!article) continue;
      const doc = await LegalDocument.findOne({
        _id: article.document_id,
        published: true,
        ...(locale ? { locale } : {}),
      }).lean();
      if (!doc) continue;
      const section = article.section_id
        ? await LegalSection.findById(article.section_id).lean()
        : null;
      const sourcePayload = {
        selection: source,
        selectionType: "article",
        document: legalDocumentContextItem(doc),
        section: legalSectionContextItem(section),
        articles: [],
      };
      addArticle(sourcePayload, article, section);
      payload.resolvedSources.push(sourcePayload);
    }
  }

  return `Selected legal context data (JSON):\n${JSON.stringify(payload, null, 2)}`;
}

async function selectedWorkLegalDocumentIds(rawSources) {
  const sources = Array.isArray(rawSources)
    ? rawSources
        .slice(0, WORK_SOURCE_LIMIT)
        .filter((source) => workSourceTypes.has(source?.type) && isObjectId(source?.id))
    : [];
  const documentIds = new Set(
    sources.filter((source) => source.type === "document").map((source) => String(source.id)),
  );
  const sectionIds = sources
    .filter((source) => source.type === "section")
    .map((source) => source.id);
  const articleIds = sources
    .filter((source) => source.type === "article")
    .map((source) => source.id);
  const [sections, articles] = await Promise.all([
    sectionIds.length
      ? LegalSection.find({ _id: { $in: sectionIds } })
          .select("document_id")
          .lean()
      : [],
    articleIds.length
      ? LegalArticle.find({ _id: { $in: articleIds } })
          .select("document_id")
          .lean()
      : [],
  ]);
  for (const item of [...sections, ...articles]) {
    if (item.document_id) documentIds.add(String(item.document_id));
  }
  return [...documentIds];
}

router.get("/fiscal-catalog", authenticate, (_req, res) => {
  res.json(success(catalogPayload()));
});

async function withFiscal(userId, client) {
  const fiscal = await loadCompanyFiscal(userId, client._id || client.id);
  return { ...mapWorkspaceClient(client), ...fiscal };
}

router.get("/workspace-clients", authenticate, async (req, res) => {
  const filter = { user_id: req.user._id };
  if (workspaceKinds.has(req.query.kind)) filter.kind = req.query.kind;
  if (workspaceStatuses.has(req.query.status)) filter.status = req.query.status;
  const clients = await WorkspaceClient.find(filter).sort({ updated_at: -1 }).lean();
  res.json(success(clients.map(mapWorkspaceClient)));
});

router.post("/workspace-clients", authenticate, async (req, res) => {
  if (req.body.kind && !creatableWorkspaceKinds.has(req.body.kind)) {
    return res
      .status(400)
      .json(
        failure(
          "WORKSPACE_KIND_NOT_SUPPORTED",
          "Seuls les espaces entreprise, client individuel et dossier sont disponibles pour le moment.",
        ),
      );
  }
  const payload = workspaceClientPayload(req.body);
  if (!payload.name) {
    return res.status(400).json(failure("WORKSPACE_NAME_REQUIRED", "Veuillez saisir un nom."));
  }
  if (payload.kind === "company") {
    const accountantName =
      req.user.full_name ||
      [req.user.first_name, req.user.last_name].filter(Boolean).join(" ") ||
      req.user.email;
    payload.accountant_name = accountantName;
    payload.accountant_email = req.user.email;
    payload.accountant_phone = req.user.phone || null;
    payload.accountant_firm = req.user.job || accountantName;
    payload.fiscal_status = "draft";
  }
  let client;
  try {
    client = await WorkspaceClient.create({ ...payload, user_id: req.user._id });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json(failure("MATRICULE_DUPLICATE", "Ce matricule fiscal existe deja pour ce comptable."));
    }
    throw error;
  }
  if (client.kind === "company") await saveCompanyFiscal(req.user._id, client, req.body);
  res.status(201).json(success(await withFiscal(req.user._id, client)));
});

router.get("/workspace-clients/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  }
  const client = await WorkspaceClient.findOne({
    _id: req.params.id,
    user_id: req.user._id,
  }).lean();
  if (!client) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  res.json(success(await withFiscal(req.user._id, client)));
});

router.post("/workspace-clients/:id/activate-fiscal", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  }
  const client = await WorkspaceClient.findOne({ _id: req.params.id, user_id: req.user._id });
  if (!client) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  const result = await activateCompanyFiscal(req.user, client);
  if (!result.ok) {
    return res.status(422).json(failure("FISCAL_ACTIVATION_BLOCKED", "La fiche fiscale est incomplète.", result.blockers));
  }
  const updated = await WorkspaceClient.findById(client._id).lean();
  res.json(success({ ...mapWorkspaceClient(updated), ...result.fiscal }));
});

router.get("/workspace-clients/:id/vat", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  if (workspace.kind !== "company") {
    return res.status(400).json(failure("WORKSPACE_KIND_MISMATCH", "La TVA concerne les entreprises."));
  }
  res.json(success(await getVatBootstrap(req.user._id, workspace)));
});

router.get("/workspace-clients/:id/vat/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getOrCreateVatPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof VatError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.put("/workspace-clients/:id/vat/:period/calculate", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await saveAndCalculateVat(req.user._id, workspace, req.params.period, req.body || {})));
  } catch (error) {
    if (error instanceof VatError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.post("/workspace-clients/:id/vat/:period/approve", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await approveVatPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof VatError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/fiscal/vat-reference-case", authenticate, (_req, res) => {
  res.json(success(runReferenceCase()));
});

router.get("/workspace-clients/:id/rs", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getRsBootstrap(req.user._id, workspace)));
  } catch (error) {
    if (error instanceof RsError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/rs/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getOrCreateRsPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof RsError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.put("/workspace-clients/:id/rs/:period/calculate", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await saveAndCalculateRs(req.user._id, workspace, req.params.period, req.body || {})));
  } catch (error) {
    if (error instanceof RsError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.post("/workspace-clients/:id/rs/:period/approve", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await approveRsPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof RsError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/fiscal/rs-reference-case", authenticate, (_req, res) => {
  res.json(success(runRsReferenceCase()));
});

router.get("/fiscal/rate-schedule", authenticate, (_req, res) => {
  res.json(success(getRateScheduleSnapshot()));
});

router.get("/workspace-clients/:id/fiscal-parties", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await listFiscalParties(req.user._id, workspace)));
  } catch (error) {
    if (error instanceof PartyError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.post("/workspace-clients/:id/fiscal-parties", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.status(201).json(success(await createFiscalParty(req.user._id, workspace, req.body || {})));
  } catch (error) {
    if (error instanceof PartyError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.patch("/workspace-clients/:id/fiscal-parties/:partyId", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(
      success(await updateFiscalParty(req.user._id, workspace, req.params.partyId, req.body || {})),
    );
  } catch (error) {
    if (error instanceof PartyError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.delete("/workspace-clients/:id/fiscal-parties/:partyId", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await deleteFiscalParty(req.user._id, workspace, req.params.partyId)));
  } catch (error) {
    if (error instanceof PartyError) {
      return res.status(error.status || 404).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/tfp", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getTfpBootstrap(req.user._id, workspace)));
  } catch (error) {
    if (error instanceof TfpError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/tfp/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getOrCreateTfpPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof TfpError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.put("/workspace-clients/:id/tfp/:period/calculate", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await saveAndCalculateTfp(req.user._id, workspace, req.params.period, req.body || {})));
  } catch (error) {
    if (error instanceof TfpError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.post("/workspace-clients/:id/tfp/:period/approve", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await approveTfpPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof TfpError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/fiscal/tfp-reference-case", authenticate, (_req, res) => {
  res.json(success(runTfpReferenceCase()));
});

router.get("/workspace-clients/:id/monthly-declaration/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getMonthlyDeclarationSummary(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error?.code) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/monthly-declaration/:period/export.txt", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    const summary = await getMonthlyDeclarationSummary(req.user._id, workspace, req.params.period);
    const text = formatDeclarationExportText(summary);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="declaration-${req.params.period}-${workspace._id}.txt"`,
    );
    res.send(text);
  } catch (error) {
    if (error?.code) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/contributions", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getContributionsBootstrap(req.user._id, workspace)));
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/contributions/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await getOrCreateContributionsPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.put("/workspace-clients/:id/contributions/:period/calculate", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(
      success(await saveAndCalculateContributions(req.user._id, workspace, req.params.period, req.body || {})),
    );
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.post("/workspace-clients/:id/contributions/:period/approve", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await approveContributionsPeriod(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 422).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/rs/:period/suggest-rs01", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await suggestRs01FromPayroll(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.get("/workspace-clients/:id/payroll-fiscal/:period", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  try {
    res.json(success(await suggestPayrollFiscalBases(req.user._id, workspace, req.params.period)));
  } catch (error) {
    if (error instanceof ContribError) {
      return res.status(error.status || 400).json(failure(error.code, error.message));
    }
    throw error;
  }
});

router.patch("/workspace-clients/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  }
  const payload = workspaceClientPayload(req.body, { partial: true });
  if (payload.name === null) {
    return res.status(400).json(failure("WORKSPACE_NAME_REQUIRED", "Veuillez saisir un nom."));
  }
  delete payload.accountant_name;
  delete payload.accountant_firm;
  delete payload.accountant_phone;
  delete payload.accountant_email;
  let client;
  try {
    client = await WorkspaceClient.findOneAndUpdate(
      { _id: req.params.id, user_id: req.user._id },
      { $set: payload },
      { new: true, runValidators: true },
    );
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json(failure("MATRICULE_DUPLICATE", "Ce matricule fiscal existe deja pour ce comptable."));
    }
    throw error;
  }
  if (!client) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  if (client.kind === "company" && (req.body.tax_profile || req.body.establishments || req.body.opening_balance)) {
    await saveCompanyFiscal(req.user._id, client, req.body);
  }
  res.json(success(await withFiscal(req.user._id, client)));
});

router.delete("/workspace-clients/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  }
  const result = await WorkspaceClient.deleteOne({ _id: req.params.id, user_id: req.user._id });
  if (!result.deletedCount) {
    return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  }
  await Promise.all([
    WorkspaceEmployee.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    TaxProfileVersion.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    CompanyEstablishment.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    OpeningBalance.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    MonthlyVatDeclaration.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    MonthlyRsDeclaration.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    MonthlyTfpDeclaration.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    MonthlyContributionDeclaration.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    FiscalParty.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
    WorkspaceDocument.deleteMany({ workspace_id: req.params.id, user_id: req.user._id }),
  ]);
  res.json(success({ ok: true }));
});

router.get("/workspace-clients/:id/employees", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  if (workspace.kind !== "company") return res.json(success([]));
  const employees = await WorkspaceEmployee.find({
    workspace_id: workspace._id,
    user_id: req.user._id,
  })
    .sort({ status: 1, last_name: 1, first_name: 1 })
    .lean();
  res.json(success(employees.map(mapWorkspaceEmployee)));
});

router.post("/workspace-clients/:id/employees", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  if (workspace.kind !== "company") {
    return res
      .status(400)
      .json(failure("WORKSPACE_KIND_MISMATCH", "Les employes sont reserves aux entreprises."));
  }
  const payload = workspaceEmployeePayload(req.body);
  if (!payload.first_name || !payload.last_name) {
    return res
      .status(400)
      .json(failure("EMPLOYEE_NAME_REQUIRED", "Veuillez saisir le nom et le prenom."));
  }
  const employee = await WorkspaceEmployee.create({
    ...payload,
    user_id: req.user._id,
    workspace_id: workspace._id,
  });
  await syncWorkspaceEmployeeCount(req.user._id, workspace._id);
  res.status(201).json(success(mapWorkspaceEmployee(employee)));
});

router.get("/workspace-employees/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  }
  const employee = await WorkspaceEmployee.findOne({
    _id: req.params.id,
    user_id: req.user._id,
  }).lean();
  if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  const workspace = await WorkspaceClient.findOne({
    _id: employee.workspace_id,
    user_id: req.user._id,
  }).lean();
  res.json(
    success({
      ...mapWorkspaceEmployee(employee),
      workspace: workspace ? mapWorkspaceClient(workspace) : null,
    }),
  );
});

router.patch("/workspace-employees/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  }
  const payload = workspaceEmployeePayload(req.body, { partial: true });
  if (payload.first_name === null || payload.last_name === null) {
    return res
      .status(400)
      .json(failure("EMPLOYEE_NAME_REQUIRED", "Veuillez saisir le nom et le prenom."));
  }
  const employee = await WorkspaceEmployee.findOneAndUpdate(
    { _id: req.params.id, user_id: req.user._id },
    { $set: payload },
    { new: true, runValidators: true },
  ).lean();
  if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  await syncWorkspaceEmployeeCount(req.user._id, employee.workspace_id);
  const payrollProfileTouched = [
    "base_salary",
    "allowances_total",
    "advances",
    "other_deductions",
    "contract_type",
    "marital_status",
    "is_head_of_family",
    "children_count",
    "dependent_children_count",
    "student_children_count",
    "disabled_children_count",
    "dependent_parents_count",
    "accident_rate",
  ].some((key) => Object.prototype.hasOwnProperty.call(payload, key));
  if (payrollProfileTouched) {
    await touchPayrollFromEmployeeProfile(employee.workspace_id, employee._id);
  }
  res.json(success(mapWorkspaceEmployee(employee)));
});

router.delete("/workspace-employees/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  }
  const employee = await WorkspaceEmployee.findOneAndDelete({
    _id: req.params.id,
    user_id: req.user._id,
  }).lean();
  if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
  await WorkspaceDocument.updateMany(
    { employee_id: employee._id, user_id: req.user._id },
    { $set: { employee_id: null } },
  );
  await syncWorkspaceEmployeeCount(req.user._id, employee.workspace_id);
  res.json(success({ ok: true }));
});

function parsePayrollYearParam(value) {
  const year = Number(value);
  if (!Number.isFinite(year)) return new Date().getFullYear();
  return Math.min(2100, Math.max(2000, Math.round(year)));
}

function parsePayrollMonthParam(value) {
  const month = Number(value);
  if (!Number.isFinite(month)) return null;
  return Math.min(12, Math.max(1, Math.round(month)));
}

router.get(
  "/workspace-employees/:id/convention-allowances",
  authenticate,
  async (req, res, next) => {
    try {
      if (!isObjectId(req.params.id)) {
        return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      }
      const payload = await listAssignmentsForEmployee(req.user._id, req.params.id);
      if (!payload) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      res.json(success(payload));
    } catch (error) {
      next(error);
    }
  },
);

router.get(
  "/workspace-employees/:id/convention-allowances/catalogue",
  authenticate,
  async (req, res, next) => {
    try {
      if (!isObjectId(req.params.id)) {
        return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      }
      const { employee, workspace } = await loadEmployeeAndWorkspace(req.user._id, req.params.id);
      if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      const readyOnly = req.query.ready !== "false";
      const payload = await listCatalogueForEmployee(employee, workspace, { readyOnly });
      res.json(success(payload));
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/workspace-employees/:id/convention-allowances",
  authenticate,
  async (req, res, next) => {
    try {
      if (!isObjectId(req.params.id)) {
        return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      }
      const allowanceKey = String(req.body.allowanceKey || req.body.allowance_key || "").trim();
      if (!allowanceKey) {
        return res.status(400).json(failure("VALIDATION_ERROR", "allowanceKey requis."));
      }
      const assignment = await upsertAssignment({
        ownerUserId: req.user._id,
        employeeId: req.params.id,
        allowanceKey,
        enabled: req.body.enabled !== false,
        amountOverride: req.body.amountOverride ?? req.body.amount_override ?? null,
        notes: req.body.notes ?? null,
        source: "internal",
      });
      await touchPayrollFromEmployeeProfile(assignment.workspaceId, req.params.id);
      res.status(201).json(success(assignment));
    } catch (error) {
      if (error?.code && error?.status) {
        return res.status(error.status).json(failure(error.code, error.message));
      }
      next(error);
    }
  },
);

router.patch(
  "/workspace-employees/:id/convention-allowances/:assignmentId",
  authenticate,
  async (req, res, next) => {
    try {
      if (!isObjectId(req.params.id) || !isObjectId(req.params.assignmentId)) {
        return res.status(404).json(failure("NOT_FOUND", "Assignation introuvable."));
      }
      const existing = await listAssignmentsForEmployee(req.user._id, req.params.id);
      if (!existing) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      const current = existing.assignments.find((row) => row.id === req.params.assignmentId);
      if (!current) return res.status(404).json(failure("NOT_FOUND", "Assignation introuvable."));

      const assignment = await upsertAssignment({
        ownerUserId: req.user._id,
        employeeId: req.params.id,
        allowanceKey: current.allowanceKey,
        enabled: req.body.enabled !== undefined ? Boolean(req.body.enabled) : current.enabled,
        amountOverride:
          req.body.amountOverride !== undefined
            ? req.body.amountOverride
            : current.amountOverride,
        notes: req.body.notes !== undefined ? req.body.notes : current.notes,
        source: "internal",
      });
      await touchPayrollFromEmployeeProfile(assignment.workspaceId, req.params.id);
      res.json(success(assignment));
    } catch (error) {
      if (error?.code && error?.status) {
        return res.status(error.status).json(failure(error.code, error.message));
      }
      next(error);
    }
  },
);

router.delete(
  "/workspace-employees/:id/convention-allowances/:assignmentId",
  authenticate,
  async (req, res, next) => {
    try {
      if (!isObjectId(req.params.id) || !isObjectId(req.params.assignmentId)) {
        return res.status(404).json(failure("NOT_FOUND", "Assignation introuvable."));
      }
      const { employee } = await loadEmployeeAndWorkspace(req.user._id, req.params.id);
      if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
      const ok = await removeAssignment(req.user._id, req.params.id, req.params.assignmentId);
      if (!ok) return res.status(404).json(failure("NOT_FOUND", "Assignation introuvable."));
      await touchPayrollFromEmployeeProfile(String(employee.workspace_id), req.params.id);
      res.json(success({ ok: true }));
    } catch (error) {
      next(error);
    }
  },
);

router.get("/workspace-employees/:id/payroll/:year", authenticate, async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
    }
    const employee = await WorkspaceEmployee.findOne({
      _id: req.params.id,
      user_id: req.user._id,
    }).lean();
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
    const year = parsePayrollYearParam(req.params.year);
    const payload = await buildEmployeePayrollResponse(employee, year);
    res.json(success({ year, ...payload }));
  } catch (error) {
    next(error);
  }
});

router.get("/workspace-employees/:id/payroll/:year/:month", authenticate, async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
    }
    const month = parsePayrollMonthParam(req.params.month);
    if (!month) {
      return res.status(400).json(failure("VALIDATION_ERROR", "Mois invalide."));
    }
    const employee = await WorkspaceEmployee.findOne({
      _id: req.params.id,
      user_id: req.user._id,
    }).lean();
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
    const year = parsePayrollYearParam(req.params.year);
    const payroll = await buildEmployeePayrollResponse(employee, year, month, {
      includePending: false,
    });
    res.json(success({ year, month, payroll }));
  } catch (error) {
    next(error);
  }
});

router.post("/workspace-employees/:id/payslips", authenticate, async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));
    }

    const employee = await WorkspaceEmployee.findOne({
      _id: req.params.id,
      user_id: req.user._id,
    }).lean();
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employe introuvable."));

    const workspace = await WorkspaceClient.findOne({
      _id: employee.workspace_id,
      user_id: req.user._id,
    }).lean();
    if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));

    const now = new Date();
    const year = Number(req.body.year) || now.getFullYear();
    const month = Math.min(12, Math.max(1, Number(req.body.month) || now.getMonth() + 1));
    const paymentDate =
      cleanNullable(req.body.paymentDate, 40) || now.toISOString().slice(0, 10);
    const storedFamilyStatus =
      employee.is_head_of_family || employee.marital_status === "family_head"
        ? "family_head"
        : employee.marital_status;
    const familyStatus = cleanNullable(req.body.familyStatus ?? storedFamilyStatus, 40) || "single";
    const childrenCount = Number(
      req.body.childrenCount ?? employee.dependent_children_count ?? employee.children_count ?? 0,
    );

    const { document, payroll, breakdown } = await issueEmployeePayslip({
      employee,
      workspace,
      userId: req.user._id,
      year,
      month,
      paymentDate,
      familyStatus,
      childrenCount,
      accidentRate: req.body.accidentRate ?? employee.accident_rate,
    });

    res.status(201).json(
      success({
        document: mapWorkspaceDocument(document),
        payroll,
        breakdown: {
          netPay: breakdown.netPay,
          gross: breakdown.gross,
          lineItems: breakdown.lineItems,
        },
      }),
    );
  } catch (error) {
    if (error?.code === "PAYROLL_PERIOD_LOCKED" || error?.status === 423) {
      return res
        .status(error.status || 423)
        .json(failure(error.code || "PAYROLL_PERIOD_LOCKED", error.message));
    }
    next(error);
  }
});

router.get("/workspace-clients/:id/payroll-periods", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  const year = req.query.year != null ? parsePayrollYearParam(req.query.year) : null;
  const periods = await listPayrollPeriods(workspace._id, year != null ? { year } : {});
  res.json(success({ items: periods.map(serializePayrollPeriod) }));
});

router.get(
  "/workspace-clients/:id/payroll-periods/:year/:month",
  authenticate,
  async (req, res) => {
    const workspace = await ownedWorkspace(req.user._id, req.params.id);
    if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
    const year = parsePayrollYearParam(req.params.year);
    const month = parsePayrollMonthParam(req.params.month);
    if (!month) return res.status(400).json(failure("VALIDATION_ERROR", "Mois invalide."));
    const period = await getPayrollPeriod(workspace._id, year, month);
    res.json(
      success(
        period
          ? serializePayrollPeriod(period)
          : {
              id: null,
              workspaceId: String(workspace._id),
              year,
              month,
              status: "open",
              openedAt: null,
              closedAt: null,
              lockedAt: null,
            },
      ),
    );
  },
);

router.patch(
  "/workspace-clients/:id/payroll-periods/:year/:month",
  authenticate,
  async (req, res, next) => {
    try {
      const workspace = await ownedWorkspace(req.user._id, req.params.id);
      if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
      const year = parsePayrollYearParam(req.params.year);
      const month = parsePayrollMonthParam(req.params.month);
      if (!month) return res.status(400).json(failure("VALIDATION_ERROR", "Mois invalide."));
      const status = String(req.body?.status || "").trim();
      const updated = await setPayrollPeriodStatus(
        workspace._id,
        req.user._id,
        year,
        month,
        status,
      );
      res.json(success(serializePayrollPeriod(updated)));
    } catch (error) {
      if (error?.status) {
        return res.status(error.status).json(failure(error.code || "VALIDATION_ERROR", error.message));
      }
      next(error);
    }
  },
);

router.get("/workspace-clients/:id/folders", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  const folders = await WorkspaceFolder.find({
    workspace_id: workspace._id,
    user_id: req.user._id,
  })
    .sort({ name: 1 })
    .lean();
  res.json(success(folders.map(mapWorkspaceFolder)));
});

router.post("/workspace-clients/:id/folders", authenticate, async (req, res) => {
  const workspace = await ownedWorkspace(req.user._id, req.params.id);
  if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
  const payload = workspaceFolderPayload(req.body);
  if (!payload.name) {
    return res.status(400).json(failure("FOLDER_NAME_REQUIRED", "Veuillez saisir un nom."));
  }
  const folder = await WorkspaceFolder.create({
    ...payload,
    user_id: req.user._id,
    workspace_id: workspace._id,
  });
  res.status(201).json(success(mapWorkspaceFolder(folder)));
});

router.patch("/workspace-folders/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Dossier introuvable."));
  }
  const payload = workspaceFolderPayload(req.body, { partial: true });
  if (payload.name === null) {
    return res.status(400).json(failure("FOLDER_NAME_REQUIRED", "Veuillez saisir un nom."));
  }
  const folder = await WorkspaceFolder.findOneAndUpdate(
    { _id: req.params.id, user_id: req.user._id },
    { $set: payload },
    { new: true, runValidators: true },
  ).lean();
  if (!folder) return res.status(404).json(failure("NOT_FOUND", "Dossier introuvable."));
  res.json(success(mapWorkspaceFolder(folder)));
});

router.delete("/workspace-folders/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Dossier introuvable."));
  }
  const folder = await WorkspaceFolder.findOneAndDelete({
    _id: req.params.id,
    user_id: req.user._id,
  }).lean();
  if (!folder) return res.status(404).json(failure("NOT_FOUND", "Dossier introuvable."));
  await WorkspaceDocument.updateMany(
    { folder_id: folder._id, user_id: req.user._id },
    { $set: { folder_id: null } },
  );
  res.json(success({ ok: true }));
});

router.get("/workspace-documents", authenticate, async (req, res) => {
  const filter = { user_id: req.user._id };
  if (req.query.workspaceId) {
    const workspace = await ownedWorkspace(req.user._id, req.query.workspaceId);
    if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
    filter.workspace_id = workspace._id;
  }
  if (req.query.employeeId && isObjectId(req.query.employeeId))
    filter.employee_id = req.query.employeeId;
  if (req.query.folderId && isObjectId(req.query.folderId)) filter.folder_id = req.query.folderId;
  const documents = await WorkspaceDocument.find(filter).sort({ updated_at: -1 }).lean();
  res.json(success(documents.map(mapWorkspaceDocument)));
});

router.post("/workspace-documents", authenticate, async (req, res, next) => {
  try {
    const workspaceId = req.body.workspace_id || req.body.client_id;
    const workspace = await ownedWorkspace(req.user._id, workspaceId);
    if (!workspace) return res.status(404).json(failure("NOT_FOUND", "Workspace introuvable."));
    const payload = workspaceDocumentPayload(req.body);
    if (!payload.title) {
      return res.status(400).json(failure("DOCUMENT_TITLE_REQUIRED", "Veuillez saisir un titre."));
    }
    if (payload.folder_id) {
      const folder = await WorkspaceFolder.findOne({
        _id: payload.folder_id,
        workspace_id: workspace._id,
        user_id: req.user._id,
      }).lean();
      if (!folder) payload.folder_id = null;
    }
    if (payload.employee_id) {
      const employee = await WorkspaceEmployee.findOne({
        _id: payload.employee_id,
        workspace_id: workspace._id,
        user_id: req.user._id,
      }).lean();
      if (!employee) payload.employee_id = null;
    }
    const document = await WorkspaceDocument.create({
      ...payload,
      user_id: req.user._id,
      workspace_id: workspace._id,
    });
    res.status(201).json(success(mapWorkspaceDocument(document)));
  } catch (error) {
    if (error.message === "FILE_TOO_LARGE") {
      return res
        .status(413)
        .json(failure("FILE_TOO_LARGE", "Le fichier depasse la limite de 2 Mo."));
    }
    next(error);
  }
});

router.patch("/workspace-documents/:id", authenticate, async (req, res, next) => {
  try {
    if (!isObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    }
    const payload = workspaceDocumentPayload(req.body, { partial: true });
    const document = await WorkspaceDocument.findOneAndUpdate(
      { _id: req.params.id, user_id: req.user._id },
      { $set: payload },
      { new: true, runValidators: true },
    ).lean();
    if (!document) return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    res.json(success(mapWorkspaceDocument(document)));
  } catch (error) {
    if (error.message === "FILE_TOO_LARGE") {
      return res
        .status(413)
        .json(failure("FILE_TOO_LARGE", "Le fichier depasse la limite de 2 Mo."));
    }
    next(error);
  }
});

router.get("/workspace-documents/:id/download", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
  }
  const document = await WorkspaceDocument.findOne({
    _id: req.params.id,
    user_id: req.user._id,
  }).lean();
  if (!document || !document.file_data) {
    return res.status(404).json(failure("NOT_FOUND", "Fichier introuvable."));
  }
  const fileBuffer = workspaceFileBuffer(document.file_data);
  if (!fileBuffer) {
    return res.status(404).json(failure("NOT_FOUND", "Fichier introuvable."));
  }
  res.setHeader("content-type", document.file_mime || "application/octet-stream");
  res.setHeader("content-length", String(fileBuffer.length));
  res.setHeader(
    "content-disposition",
    `attachment; filename=\"${escapeHtml(document.file_name || document.title || "document")}\"`,
  );
  res.end(fileBuffer);
});

router.delete("/workspace-documents/:id", authenticate, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
  }
  const result = await WorkspaceDocument.deleteOne({ _id: req.params.id, user_id: req.user._id });
  if (!result.deletedCount) {
    return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
  }
  res.json(success({ ok: true }));
});

router.get("/legal-documents", authenticate, async (req, res) => {
  const includeUnpublished = req.query.admin === "1" && req.user.roles?.includes("admin");
  const filter = includeUnpublished ? {} : { published: true };
  if (["ar", "fr"].includes(req.query.locale)) filter.locale = req.query.locale;
  if (req.query.libraryPath) filter.library_path = req.query.libraryPath;
  const docs = await LegalDocument.find(filter).sort({ title: 1 }).lean();
  const docIds = docs.map((d) => d._id);
  const [articleCounts, sectionCounts] = await Promise.all([
    LegalArticle.aggregate([
      { $match: { document_id: { $in: docIds } } },
      { $group: { _id: "$document_id", count: { $sum: 1 } } },
    ]),
    LegalSection.aggregate([
      { $match: { document_id: { $in: docIds } } },
      { $group: { _id: "$document_id", count: { $sum: 1 } } },
    ]),
  ]);
  const ac = new Map(articleCounts.map((x) => [x._id.toString(), x.count]));
  const sc = new Map(sectionCounts.map((x) => [x._id.toString(), x.count]));
  res.json(
    success(
      docs.map((d) => mapDocument(d, ac.get(d._id.toString()) || 0, sc.get(d._id.toString()) || 0)),
    ),
  );
});

router.get("/collective-agreements", authenticate, requireContentAccess, async (req, res) => {
  const filter = { active: { $ne: false } };
  if (req.query.slug) filter.slug = String(req.query.slug);
  const search = regexFilter(req.query.q);
  if (search) {
    filter.$or = [{ title: search }, { original_title: search }, { slug: search }];
  }
  const limit = Math.min(Number(req.query.limit) || 200, 500);
  const rows = await CollectiveAgreementCatalog.find(filter)
    .sort({ title: 1 })
    .limit(limit)
    .lean();
  res.json(success(rows.map(mapCollectiveAgreement), { count: rows.length }));
});

router.get(
  "/collective-agreements/:slug/allowances",
  authenticate,
  requireContentAccess,
  async (req, res) => {
    const slug = String(req.params.slug || "").trim();
    if (!slug) {
      return res.status(400).json(failure("SLUG_REQUIRED", "Slug de convention requis."));
    }

    const agreement = await CollectiveAgreementCatalog.findOne({ slug }).lean();
    if (!agreement) {
      return res.status(404).json(failure("NOT_FOUND", "Convention collective introuvable."));
    }

    const filter = { agreement_slug: slug, active: { $ne: false } };
    if (req.query.needsReview === "true") filter.needs_review = true;
    if (req.query.needsReview === "false") filter.needs_review = false;
    const andClauses = [];
    if (req.query.ready === "true") {
      filter.needs_review = false;
      andClauses.push({
        $or: [
          { amount_dt: { $ne: null } },
          { rate: { $ne: null } },
          { salary_multiplier: { $ne: null } },
        ],
      });
    }
    const search = regexFilter(req.query.q);
    if (search) {
      andClauses.push({
        $or: [{ name: search }, { chapter_title: search }, { original_value: search }],
      });
    }
    if (andClauses.length) filter.$and = andClauses;

    const limit = Math.min(Number(req.query.limit) || 500, 2000);
    const rows = await AgreementAllowance.find(filter).sort({ name: 1, key: 1 }).limit(limit).lean();
    res.json(
      success(
        {
          agreement: mapCollectiveAgreement(agreement),
          allowances: rows.map(mapAgreementAllowance),
        },
        { count: rows.length },
      ),
    );
  },
);

router.get("/wage-tables", authenticate, requireContentAccess, async (req, res) => {
  const filter = {};
  if (["ar", "fr"].includes(req.query.locale)) filter.locale = req.query.locale;
  if (req.query.agreementSlug) filter.agreement_slug = String(req.query.agreementSlug);
  if (req.query.tableNumber) filter.table_number = String(req.query.tableNumber);
  if (req.query.payUnit) filter.pay_unit = String(req.query.payUnit);
  if (req.query.legalDocumentId && isObjectId(req.query.legalDocumentId)) {
    filter.legal_document_id = req.query.legalDocumentId;
  }

  const search = regexFilter(req.query.q);
  if (search) {
    filter.$or = [{ title: search }, { agreement_title: search }, { worker_group: search }];
  }

  const limit = Math.min(Number(req.query.limit) || 100, 300);
  const tables = await WageTable.find(filter)
    .sort({ agreement_title: 1, table_number: 1, worker_group: 1 })
    .limit(limit)
    .lean();
  res.json(success(tables.map(mapWageTable), { count: tables.length }));
});

router.get("/wage-tables/:id", authenticate, requireContentAccess, async (req, res) => {
  if (!isObjectId(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Table salariale introuvable."));
  }
  const table = await WageTable.findById(req.params.id).lean();
  if (!table) return res.status(404).json(failure("NOT_FOUND", "Table salariale introuvable."));

  const entries = await WageEntry.find({ wage_table_id: table._id })
    .sort({ source_row: 1, source_col: 1 })
    .lean();
  res.json(success({ table: mapWageTable(table), entries: entries.map(mapWageEntry) }));
});

router.get("/wage-entries", authenticate, requireContentAccess, async (req, res) => {
  const filter = {};
  if (req.query.wageTableId && isObjectId(req.query.wageTableId)) {
    filter.wage_table_id = req.query.wageTableId;
  }
  if (req.query.legalDocumentId && isObjectId(req.query.legalDocumentId)) {
    filter.legal_document_id = req.query.legalDocumentId;
  }
  if (req.query.agreementSlug) filter.agreement_slug = String(req.query.agreementSlug);
  if (req.query.tableNumber) filter.table_number = String(req.query.tableNumber);
  if (req.query.classLabel) filter.class_label = String(req.query.classLabel);
  if (req.query.degree) filter.degree = String(req.query.degree);
  if (req.query.valueType) filter.value_type = String(req.query.valueType);
  if (req.query.payUnit) filter.pay_unit = String(req.query.payUnit);

  const limit = Math.min(Number(req.query.limit) || 200, 1000);
  const entries = await WageEntry.find(filter)
    .sort({ agreement_title: 1, table_number: 1, source_row: 1, source_col: 1 })
    .limit(limit)
    .lean();
  res.json(success(entries.map(mapWageEntry), { count: entries.length }));
});

router.post("/wage-calculations", authenticate, requireContentAccess, async (req, res) => {
  try {
    const result = await calculateWageFromMongo(req.body || {});
    res.json(success(result));
  } catch (err) {
    if (err instanceof WageCalculationError) {
      return res.status(err.status).json(
        failure(err.code, err.message, {
          missingInputs: err.missingInputs,
          candidates: err.candidates,
        }),
      );
    }
    throw err;
  }
});

router.get("/legal-documents/:slug", authenticate, requireContentAccess, async (req, res) => {
  const filter = { slug: req.params.slug, published: true };
  if (["ar", "fr"].includes(req.query.locale)) filter.locale = req.query.locale;
  const doc = await LegalDocument.findOne(filter).lean();
  if (!doc) return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
  const [sections, articles] = await Promise.all([
    LegalSection.find({ document_id: doc._id }).sort({ position: 1 }).lean(),
    LegalArticle.find({ document_id: doc._id }).sort({ position: 1 }).lean(),
  ]);
  res.json(
    success({
      doc: toClientId(doc),
      sections: sections.map(toClientId).map((s) => ({
        ...s,
        document_id: s.document_id?.toString(),
        parent_id: s.parent_id?.toString?.() ?? null,
      })),
      articles: articles.map(toClientId).map((a) => ({
        ...a,
        document_id: a.document_id?.toString(),
        section_id: a.section_id?.toString?.() ?? null,
      })),
    }),
  );
});

router.post(
  "/legal-documents/:slug/assistant",
  authenticate,
  requireContentAccess,
  async (req, res) => {
    const filter = { slug: req.params.slug, published: true };
    if (["ar", "fr"].includes(req.query.locale)) filter.locale = req.query.locale;
    const doc = await LegalDocument.findOne(filter).lean();
    if (!doc) return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));

    const mode = ["summary", "explain", "obligations", "related", "chat"].includes(req.body.mode)
      ? req.body.mode
      : "chat";
    const question = String(req.body.question || "")
      .trim()
      .slice(0, 800);
    if (!question) {
      return res.status(400).json(failure("QUESTION_REQUIRED", "Veuillez saisir une question."));
    }

    const sectionId = req.body.sectionId ? String(req.body.sectionId) : null;
    const articleId = req.body.articleId ? String(req.body.articleId) : null;
    const articleFilter = { document_id: doc._id };
    if (articleId) articleFilter._id = articleId;
    else if (sectionId) articleFilter.section_id = sectionId;

    const articles = await LegalArticle.find(articleFilter).sort({ position: 1 }).limit(80).lean();
    if (!articles.length) {
      return res
        .status(400)
        .json(failure("NO_CONTEXT", "Aucun texte juridique disponible pour cette demande."));
    }

    const sectionIds = [
      ...new Set(
        articles
          .filter((article) => article.section_id)
          .map((article) => article.section_id.toString()),
      ),
    ];
    const sections = sectionIds.length
      ? await LegalSection.find({ _id: { $in: sectionIds } }).lean()
      : [];
    const sectionById = new Map(sections.map((section) => [section._id.toString(), section]));
    const sources = articles.map((article, index) => {
      const section = article.section_id ? sectionById.get(article.section_id.toString()) : null;
      return {
        source_id: `A${index + 1}`,
        article_id: article._id.toString(),
        article_number: article.article_number,
        section_title: section?.title || null,
        content: article.content,
      };
    });

    try {
      const ai = await askGeminiLegalAssistant({
        locale: doc.locale || req.query.locale || "ar",
        documentTitle: doc.title,
        mode,
        question,
        sources,
      });
      res.json(success(ai));
    } catch (err) {
      res
        .status(err.status || 502)
        .json(failure(err.code || "AI_ERROR", err.message || "Assistant unavailable."));
    }
  },
);

router.get("/work/sessions", authenticate, requireContentAccess, workMemoryHandlers.list);
router.post("/work/sessions", authenticate, requireContentAccess, workMemoryHandlers.create);
router.get("/work/sessions/:id", authenticate, requireContentAccess, workMemoryHandlers.read);
router.patch("/work/sessions/:id", authenticate, requireContentAccess, workMemoryHandlers.update);
router.post(
  "/work/sessions/:id/archive",
  authenticate,
  requireContentAccess,
  workMemoryHandlers.archive,
);
router.post(
  "/work/sessions/:sessionId/attachments",
  authenticate,
  requireContentAccess,
  workAttachmentHandlers.upload,
);
router.get(
  "/work/sessions/:sessionId/attachments",
  authenticate,
  requireContentAccess,
  workAttachmentHandlers.list,
);
router.get(
  "/work/sessions/:sessionId/attachments/:attachmentId",
  authenticate,
  requireContentAccess,
  workAttachmentHandlers.read,
);
router.delete(
  "/work/sessions/:sessionId/attachments/:attachmentId",
  authenticate,
  requireContentAccess,
  workAttachmentHandlers.remove,
);
router.post("/work/assistant", authenticate, requireContentAccess, workAssistantHandler);

router.get("/sections", authenticate, requireAdmin, async (req, res) => {
  const filter = req.query.documentId ? { document_id: req.query.documentId } : {};
  const sections = await LegalSection.find(filter).sort({ position: 1 }).lean();
  res.json(success(sections.map(toClientId)));
});

router.get("/search", authenticate, requireContentAccess, async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json(success([]));
  const docFilter = { published: true };
  if (["ar", "fr"].includes(req.query.locale)) docFilter.locale = req.query.locale;
  const terms = expandQuery(q).filter(Boolean);
  const regexes = terms.map((term) => new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  const articles = await LegalArticle.find({
    $or: [
      { article_number: { $regex: q, $options: "i" } },
      ...regexes.map((r) => ({ normalized_content: r })),
    ],
  })
    .limit(50)
    .lean();

  const docIds = [...new Set(articles.map((a) => a.document_id.toString()))];
  const secIds = [
    ...new Set(articles.filter((a) => a.section_id).map((a) => a.section_id.toString())),
  ];
  const [docs, sections] = await Promise.all([
    LegalDocument.find({ _id: { $in: docIds }, ...docFilter }).lean(),
    LegalSection.find({ _id: { $in: secIds } }).lean(),
  ]);
  const docMap = new Map(docs.map((d) => [d._id.toString(), d]));
  const secMap = new Map(sections.map((s) => [s._id.toString(), s]));
  const results = articles
    .filter((a) => docMap.has(a.document_id.toString()))
    .map((a) => {
      const doc = docMap.get(a.document_id.toString());
      const section = a.section_id ? secMap.get(a.section_id.toString()) : null;
      const idx = Math.max(0, normalizeArabic(a.content).indexOf(terms[0] || "") - 60);
      const raw = a.content.slice(idx, idx + 220);
      return {
        article_id: a._id.toString(),
        document_id: doc._id.toString(),
        document_title: doc.title,
        document_slug: doc.slug,
        section_title: section?.title || null,
        article_number: a.article_number,
        headline: escapeHtml(raw),
        rank: 1,
      };
    });
  res.json(success(results));
});

router.get("/experts", authenticate, requireContentAccess, async (_req, res) => {
  const experts = await Expert.find({})
    .sort({ online: -1, rating: -1, years_experience: -1, created_at: -1 })
    .lean();
  res.json(success(experts.map(toClientId)));
});

router.get("/experts/online", authenticate, requireContentAccess, async (_req, res) => {
  const experts = await Expert.find({ online: true })
    .sort({ rating: -1, response_time_minutes: 1 })
    .lean();
  res.json(success(experts.map(toClientId)));
});

router.get("/experts/:id", authenticate, requireContentAccess, async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(404).json(failure("NOT_FOUND", "Expert introuvable."));
  }
  const expert = await Expert.findById(req.params.id).lean();
  if (!expert) return res.status(404).json(failure("NOT_FOUND", "Expert introuvable."));
  res.json(success(toClientId(expert)));
});

router.get("/admin/experts", authenticate, requireAdmin, async (_req, res) => {
  const experts = await Expert.find({}).sort({ online: -1, rating: -1, created_at: -1 }).lean();
  res.json(success(experts.map(toClientId)));
});

router.get("/admin/users", authenticate, requireAdmin, async (_req, res) => {
  const users = await User.find({}).sort({ created_at: -1 }).lean();
  const subscribers = await Subscriber.find({
    user_id: { $in: users.map((user) => user._id) },
  }).lean();
  const subscriberByUser = new Map(
    subscribers.map((subscriber) => [subscriber.user_id.toString(), toClientId(subscriber)]),
  );

  res.json(
    success(
      users.map((user) => {
        const safeUser = toClientId(user);
        delete safeUser.password_hash;
        return {
          ...safeUser,
          subscriber: subscriberByUser.get(user._id.toString()) || null,
        };
      }),
    ),
  );
});

router.patch("/admin/users/:id", authenticate, requireAdmin, async (req, res) => {
  const user = await User.findById(req.params.id);
  if (!user) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على المستخدم."));

  if (Array.isArray(req.body.roles)) {
    user.roles = req.body.roles.filter((role) => ["admin", "user"].includes(role));
    if (!user.roles.length) user.roles = ["user"];
  }
  if (req.body.full_name !== undefined) user.full_name = req.body.full_name || null;
  if (req.body.phone !== undefined) user.phone = req.body.phone || null;
  if (req.body.job !== undefined) user.job = req.body.job || null;
  await user.save();

  const subscriber = await Subscriber.findOneAndUpdate(
    { user_id: user._id },
    {
      $set: {
        subscribed: Boolean(req.body.subscribed),
        trial_ends_at: req.body.trial_ends_at ? new Date(req.body.trial_ends_at) : new Date(),
        subscription_ends_at: req.body.subscription_ends_at
          ? new Date(req.body.subscription_ends_at)
          : null,
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  ).lean();

  const safeUser = toClientId(user.toObject());
  delete safeUser.password_hash;
  res.json(success({ ...safeUser, subscriber: toClientId(subscriber) }));
});

router.post("/admin/experts", authenticate, requireAdmin, async (req, res) => {
  const name = String(req.body.name || "").trim();
  const title = String(req.body.title || "").trim();
  if (!name || !title) {
    return res.status(400).json(failure("INVALID_EXPERT", "يجب إدخال اسم الخبير وصفته المهنية."));
  }

  const initials =
    String(req.body.avatar_initials || "")
      .trim()
      .slice(0, 3) ||
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("");

  const expert = await Expert.create({
    name,
    title,
    avatar_initials: initials,
    image_url: req.body.image_url || "",
    location: req.body.location || "",
    specialties: Array.isArray(req.body.specialties) ? req.body.specialties.filter(Boolean) : [],
    languages: Array.isArray(req.body.languages) ? req.body.languages.filter(Boolean) : ["العربية"],
    years_experience: Number(req.body.years_experience || 0),
    rating: Number(req.body.rating || 4.8),
    online: Boolean(req.body.online),
    response_time_minutes: Number(req.body.response_time_minutes || 5),
    consultation_methods: Array.isArray(req.body.consultation_methods)
      ? req.body.consultation_methods.filter(Boolean)
      : ["call", "chat"],
    bio: req.body.bio || "",
    files: Array.isArray(req.body.files) ? req.body.files : [],
  });

  res.status(201).json(success(toClientId(expert)));
});

router.patch("/admin/experts/:id", authenticate, requireAdmin, async (req, res) => {
  const update = {};
  const fields = [
    "name",
    "title",
    "avatar_initials",
    "image_url",
    "location",
    "specialties",
    "languages",
    "years_experience",
    "rating",
    "online",
    "response_time_minutes",
    "consultation_methods",
    "bio",
    "files",
  ];
  fields.forEach((field) => {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  });

  if (update.name !== undefined) update.name = String(update.name).trim();
  if (update.title !== undefined) update.title = String(update.title).trim();
  if (update.specialties !== undefined && !Array.isArray(update.specialties))
    delete update.specialties;
  if (update.languages !== undefined && !Array.isArray(update.languages)) delete update.languages;
  if (update.consultation_methods !== undefined && !Array.isArray(update.consultation_methods))
    delete update.consultation_methods;
  if (update.files !== undefined && !Array.isArray(update.files)) delete update.files;

  const expert = await Expert.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!expert) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الخبير."));
  res.json(success(toClientId(expert)));
});

router.delete("/admin/experts/:id", authenticate, requireAdmin, async (req, res) => {
  const deleted = await Expert.findByIdAndDelete(req.params.id).lean();
  if (!deleted) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الخبير."));
  res.json(success({ ok: true }));
});

router.post("/consultations/start", authenticate, requireContentAccess, async (req, res) => {
  const expert = await Expert.findOne({ _id: req.body.expert_id, online: true }).lean();
  if (!expert)
    return res.status(404).json(failure("EXPERT_UNAVAILABLE", "هذا الخبير غير متاح حالياً."));

  const topic = req.body.topic || "استشارة عاجلة";
  const session = await ConsultationSession.create({
    user_id: req.user._id,
    expert_id: expert._id,
    topic,
    status: "active",
    messages: [
      {
        sender: "system",
        body: "تم فتح غرفة الاستشارة المباشرة. يمكنك بدء المحادثة الآن.",
      },
      {
        sender: "expert",
        body: `مرحباً، أنا ${expert.name}. صف لي حالتك باختصار وسأساعدك مباشرة.`,
      },
    ],
  });

  res.status(201).json(
    success({
      session: toClientId(session),
      expert: toClientId(expert),
    }),
  );
});

router.get("/admin/consultations", authenticate, requireAdmin, async (_req, res) => {
  const sessions = await ConsultationSession.find({})
    .sort({ started_at: -1, created_at: -1 })
    .populate("expert_id")
    .populate("user_id", "email full_name")
    .lean();

  res.json(
    success(
      sessions.map((session) => ({
        ...toClientId(session),
        expert: session.expert_id ? toClientId(session.expert_id) : null,
        user: session.user_id ? toClientId(session.user_id) : null,
        expert_id: session.expert_id?._id?.toString?.() ?? session.expert_id?.toString?.() ?? null,
        user_id: session.user_id?._id?.toString?.() ?? session.user_id?.toString?.() ?? null,
      })),
    ),
  );
});

router.post("/admin/consultations", authenticate, requireAdmin, async (req, res) => {
  const expert = req.body.expert_id
    ? await Expert.findById(req.body.expert_id).lean()
    : await Expert.findOne({ online: true }).sort({ rating: -1 }).lean();
  if (!expert)
    return res
      .status(400)
      .json(failure("EXPERT_REQUIRED", "يجب إضافة خبير متاح قبل إنشاء استشارة."));

  const session = await ConsultationSession.create({
    user_id: req.user._id,
    expert_id: expert._id,
    topic: req.body.topic || "استشارة إدارية",
    status: req.body.status || "requested",
    messages: [
      {
        sender: "system",
        body: "تم إنشاء الاستشارة من لوحة الإدارة.",
      },
    ],
  });

  res.status(201).json(success(toClientId(session)));
});

router.delete("/admin/consultations/:id", authenticate, requireAdmin, async (req, res) => {
  const deleted = await ConsultationSession.findByIdAndDelete(req.params.id).lean();
  if (!deleted) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الاستشارة."));
  res.json(success({ ok: true }));
});

router.patch("/admin/consultations/:id", authenticate, requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.topic !== undefined) update.topic = req.body.topic;
  if (req.body.status !== undefined) update.status = req.body.status;
  if (req.body.expert_id !== undefined) update.expert_id = req.body.expert_id;
  if (Array.isArray(req.body.messages)) update.messages = req.body.messages;

  const session = await ConsultationSession.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!session) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الاستشارة."));
  res.json(success(toClientId(session)));
});

router.get("/admin/legal-articles", authenticate, requireAdmin, async (req, res) => {
  const filter = req.query.documentId ? { document_id: req.query.documentId } : {};
  const articles = await LegalArticle.find(filter).sort({ position: 1, article_number: 1 }).lean();
  res.json(
    success(
      articles.map(toClientId).map((article) => ({
        ...article,
        document_id: article.document_id?.toString(),
        section_id: article.section_id?.toString?.() ?? null,
      })),
    ),
  );
});

router.post("/admin/legal-documents", authenticate, requireAdmin, async (req, res) => {
  const doc = await LegalDocument.create({
    title: req.body.title,
    slug: req.body.slug || slugify(req.body.title),
    doc_type: req.body.doc_type || "code",
    locale: req.body.locale || "ar",
    library_path: req.body.library_path || null,
    source_file: req.body.source_file || null,
    description: req.body.description || null,
    sector: req.body.sector || null,
    published: req.body.published !== undefined ? Boolean(req.body.published) : true,
    status: req.body.status || "active",
    access_tier: req.body.access_tier || "subscription",
    published_at: req.body.published_at || null,
    revised_at: req.body.revised_at || null,
  });
  res.status(201).json(success(toClientId(doc)));
});

router.patch("/admin/legal-documents/:id", authenticate, requireAdmin, async (req, res) => {
  const update = {};
  [
    "title",
    "slug",
    "doc_type",
    "locale",
    "library_path",
    "source_file",
    "description",
    "published",
    "sector",
    "status",
    "access_tier",
    "published_at",
    "revised_at",
  ].forEach((field) => {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  });
  if (update.slug === undefined && update.title) update.slug = slugify(update.title);

  const doc = await LegalDocument.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!doc) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الوثيقة."));
  res.json(success(toClientId(doc)));
});

router.delete("/admin/legal-documents/:id", authenticate, requireAdmin, async (req, res) => {
  const deleted = await LegalDocument.findByIdAndDelete(req.params.id).lean();
  if (!deleted) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الوثيقة."));
  await Promise.all([
    LegalSection.deleteMany({ document_id: req.params.id }),
    LegalArticle.deleteMany({ document_id: req.params.id }),
  ]);
  res.json(success({ ok: true }));
});

router.post("/admin/legal-sections", authenticate, requireAdmin, async (req, res) => {
  const section = await LegalSection.create({
    document_id: req.body.document_id,
    parent_id: req.body.parent_id || null,
    kind: req.body.kind || "chapitre",
    number: req.body.number || null,
    title: req.body.title,
    position: Number(req.body.position) || 0,
  });
  res.status(201).json(success(toClientId(section)));
});

router.patch("/admin/legal-sections/:id", authenticate, requireAdmin, async (req, res) => {
  const update = {};
  ["document_id", "parent_id", "kind", "number", "title", "position"].forEach((field) => {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  });
  if (update.position !== undefined) update.position = Number(update.position) || 0;
  if (update.parent_id === "") update.parent_id = null;

  const section = await LegalSection.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!section) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على القسم."));
  res.json(success(toClientId(section)));
});

router.delete("/admin/legal-sections/:id", authenticate, requireAdmin, async (req, res) => {
  const deleted = await LegalSection.findByIdAndDelete(req.params.id).lean();
  if (!deleted) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على القسم."));
  await LegalArticle.updateMany({ section_id: req.params.id }, { $set: { section_id: null } });
  res.json(success({ ok: true }));
});

router.post("/admin/legal-articles", authenticate, requireAdmin, async (req, res) => {
  const content = req.body.content || "";
  const article = await LegalArticle.create({
    document_id: req.body.document_id,
    section_id: req.body.section_id || null,
    article_number: req.body.article_number,
    content,
    normalized_content: normalizeArabic(content),
    position: Number(req.body.position) || 0,
  });
  res.status(201).json(success(toClientId(article)));
});

router.patch("/admin/legal-articles/:id", authenticate, requireAdmin, async (req, res) => {
  const update = {};
  ["document_id", "section_id", "article_number", "content", "position"].forEach((field) => {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  });
  if (update.section_id === "") update.section_id = null;
  if (update.position !== undefined) update.position = Number(update.position) || 0;
  if (update.content !== undefined)
    update.normalized_content = normalizeArabic(update.content || "");

  const article = await LegalArticle.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).lean();
  if (!article) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الفصل."));
  res.json(success(toClientId(article)));
});

router.delete("/admin/legal-articles/:id", authenticate, requireAdmin, async (req, res) => {
  const deleted = await LegalArticle.findByIdAndDelete(req.params.id).lean();
  if (!deleted) return res.status(404).json(failure("NOT_FOUND", "لم يتم العثور على الفصل."));
  res.json(success({ ok: true }));
});

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export default router;




