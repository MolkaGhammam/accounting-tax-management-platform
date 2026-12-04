import {
  WorkspaceClient,
  WorkspaceDocument,
  WorkspaceEmployee,
  WorkspaceFolder,
} from "../../models/index.js";

const LIMITS = Object.freeze({ employees: 30, folders: 40, documents: 60, history: 8 });
const EMPLOYEE_INTENTS = new Set(["calculation", "draft", "review", "case_analysis"]);

function idOf(value) {
  return value?._id?.toString?.() ?? value?.id?.toString?.() ?? null;
}

function dateOf(value) {
  return value?.toISOString?.() ?? value ?? null;
}

function workspaceProfile(workspace, employeeCount) {
  const shared = {
    kind: workspace.kind,
    relevantFields: ["identity", "contact", "legalContext", "folders", "documents"],
  };
  if (workspace.kind === "company") {
    return {
      ...shared,
      relevantFor: ["payroll", "employees", "contracts", "company obligations"],
      employeesIncluded: true,
      employeeCount,
    };
  }
  if (workspace.kind === "case") {
    return {
      ...shared,
      relevantFor: ["case analysis", "deadlines", "evidence", "legal drafting"],
      employeesIncluded: false,
    };
  }
  if (workspace.kind === "individual") {
    return {
      ...shared,
      relevantFor: ["individual consultation", "personal documents", "follow-up"],
      employeesIncluded: false,
    };
  }
  return { ...shared, relevantFor: ["professional work", "documents"], employeesIncluded: false };
}

export function createMongooseContextLoaders() {
  return {
    findOwnedWorkspace: ({ userId, workspaceId }) =>
      WorkspaceClient.findOne({
        _id: workspaceId,
        user_id: userId,
        status: { $ne: "archived" },
      }).lean(),
    loadEmployees: ({ userId, workspaceId, limit }) =>
      WorkspaceEmployee.find({ user_id: userId, workspace_id: workspaceId })
        .sort({ status: 1, last_name: 1, first_name: 1 })
        .limit(limit)
        .lean(),
    loadFolders: ({ userId, workspaceId, limit }) =>
      WorkspaceFolder.find({ user_id: userId, workspace_id: workspaceId })
        .sort({ name: 1 })
        .limit(limit)
        .lean(),
    loadDocuments: ({ userId, workspaceId, limit }) =>
      WorkspaceDocument.find({ user_id: userId, workspace_id: workspaceId })
        .select("-file_data")
        .sort({ updated_at: -1 })
        .limit(limit)
        .lean(),
  };
}

function mapEmployee(employee) {
  return {
    id: idOf(employee),
    fullName: `${employee.first_name || ""} ${employee.last_name || ""}`.trim(),
    employeeNumber: employee.employee_number || null,
    cin: employee.cin || null,
    passportNumber: employee.passport_number || null,
    birthDate: employee.birth_date || null,
    nationality: employee.nationality || null,
    jobTitle: employee.job_title || null,
    category: employee.category || null,
    department: employee.department || null,
    contractType: employee.contract_type || null,
    startDate: employee.start_date || null,
    endDate: employee.end_date || null,
    payUnit: employee.pay_unit || "monthly",
    baseSalary: employee.base_salary ?? null,
    allowancesTotal: employee.allowances_total ?? null,
    advances: employee.advances ?? null,
    otherDeductions: employee.other_deductions ?? null,
    workDaysPerMonth: employee.work_days_per_month ?? null,
    hoursPerMonth: employee.hours_per_month ?? null,
    weeklyHours: employee.weekly_hours ?? null,
    cnssNumber: employee.cnss_number || null,
    taxIdentifier: employee.tax_identifier || null,
    maritalStatus: employee.marital_status || null,
    isHeadOfFamily: Boolean(employee.is_head_of_family),
    childrenCount: employee.children_count ?? 0,
    dependentChildrenCount: employee.dependent_children_count ?? 0,
    studentChildrenCount: employee.student_children_count ?? 0,
    disabledChildrenCount: employee.disabled_children_count ?? 0,
    dependentParentsCount: employee.dependent_parents_count ?? 0,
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
    status: employee.status || null,
  };
}

function mapDocument(document, folderById) {
  const folderId = document.folder_id?.toString?.() ?? null;
  return {
    id: idOf(document),
    title: document.title,
    documentType: document.document_type,
    status: document.status,
    folderId,
    folderName: folderId ? folderById.get(folderId)?.name || null : null,
    employeeId: document.employee_id?.toString?.() ?? null,
    fileName: document.file_name || null,
    fileMime: document.file_mime || null,
    fileSize: document.file_size || 0,
    notes: document.notes || null,
    updatedAt: dateOf(document.updated_at),
  };
}

export async function buildWorkContext(
  { userId, workspace, intent, quickFacts = "", history = [], attachments = [] },
  { loaders = createMongooseContextLoaders() } = {},
) {
  const normalizedHistory = history.slice(-LIMITS.history).map((item) => ({
    role: item.role,
    body: String(item.body || "").slice(0, 1200),
  }));

  if (!workspace) {
    return {
      schemaVersion: "work-context.v1",
      workspace: null,
      workspaceProfile: null,
      quickFacts,
      history: normalizedHistory,
      attachments,
      employees: [],
      folders: [],
      documents: [],
      warnings: [],
      limits: LIMITS,
    };
  }

  const includeEmployees = workspace.kind === "company" && EMPLOYEE_INTENTS.has(intent);
  const [employees, folders, documents] = await Promise.all([
    includeEmployees
      ? loaders.loadEmployees({ userId, workspaceId: workspace._id, limit: LIMITS.employees })
      : [],
    loaders.loadFolders({ userId, workspaceId: workspace._id, limit: LIMITS.folders }),
    loaders.loadDocuments({ userId, workspaceId: workspace._id, limit: LIMITS.documents }),
  ]);
  const folderById = new Map(folders.map((folder) => [idOf(folder), folder]));
  const warnings = [];
  if (employees.length >= LIMITS.employees) warnings.push("workspace_employees_truncated");
  if (folders.length >= LIMITS.folders) warnings.push("workspace_folders_truncated");
  if (documents.length >= LIMITS.documents) warnings.push("workspace_documents_truncated");

  return {
    schemaVersion: "work-context.v1",
    workspace: {
      id: idOf(workspace),
      name: workspace.name,
      kind: workspace.kind,
      status: workspace.status,
      identity: {
        identifier: workspace.identifier || null,
        commercialName: workspace.commercial_name || null,
        matriculeFiscal: workspace.matricule_fiscal || null,
        legalForm: workspace.legal_form || null,
        fileStatus: workspace.file_status || null,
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
      legalContext: {
        sector: workspace.sector || null,
        collectiveAgreement: workspace.collective_agreement || null,
        legalField: workspace.legal_field || null,
        weeklyWorkingHours: workspace.weekly_hours || null,
        restDay: workspace.rest_day || null,
        caseType: workspace.case_type || null,
        caseStatus: workspace.case_status || null,
        court: workspace.court || null,
      },
      tags: workspace.tags || [],
      notes: workspace.notes || null,
    },
    workspaceProfile: workspaceProfile(workspace, employees.length),
    quickFacts,
    history: normalizedHistory,
    attachments,
    employees: employees.map(mapEmployee),
    folders: folders.map((folder) => ({
      id: idOf(folder),
      name: folder.name,
      description: folder.description || null,
    })),
    documents: documents.map((document) => mapDocument(document, folderById)),
    warnings,
    limits: LIMITS,
  };
}

export function serializeWorkContext(context) {
  return JSON.stringify(context, null, 2);
}

