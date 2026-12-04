const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1";
const TOKEN_KEY = "lango_access_token";
const COMPANY_TOKEN_KEY = "lango_company_access_token";

export type CompanyPermission =
  | "view_employees"
  | "manage_absences"
  | "submit_salary_advances"
  | "submit_payroll_variables"
  | "upload_documents"
  | "upload_invoices"
  | "view_uploaded_documents"
  | "manage_sales"
  | "manage_purchases";

/** Permissions grantable when creating/editing company access. */
export type CompanyAccessGrantPermission =
  | "view_employees"
  | "upload_documents"
  | "upload_invoices"
  | "view_uploaded_documents"
  | "manage_sales"
  | "manage_purchases";

export type CompanyAccess = {
  id: string;
  workspaceId: string;
  status: "active" | "expired" | "disabled" | "revoked";
  permissions: CompanyPermission[];
  loginEmail: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdByUserId: string;
  lastAccessAt: string | null;
  lastLoginAt: string | null;
  revokedAt: string | null;
};

export type CompanyAccessInput = {
  permissions: CompanyAccessGrantPermission[];
  expiresAt?: string | null;
  loginEmail: string;
  password?: string;
  resendCredentials?: boolean;
};

export type CompanyPortalBootstrap = {
  company: { id: string; name: string };
  permissions: CompanyPermission[];
  expiresAt: string | null;
  loginEmail: string | null;
  mustChangePassword: boolean;
};

export type CompanyPortalOverview = {
  kpis: {
    employeesTotal: number;
    employeesActive: number;
    employeesSuspended: number;
    employeesLeft: number;
    contractTypes: number;
    departments: number;
    avgSalary: number | null;
    salaryMass: number | null;
    salaryMassAnnual: number | null;
    minSalary: number | null;
    maxSalary: number | null;
    avgChildren: number;
    pendingReview: number;
    documentsTotal: number;
    documentsPending: number;
  };
  employees: {
    byStatus: Array<{ key: string; count: number }>;
    byDepartment: Array<{ key: string; count: number }>;
    byContractType: Array<{ key: string; count: number }>;
    byPosition: Array<{ key: string; count: number }>;
    byMaritalStatus: Array<{ key: string; count: number }>;
    bySeniority: Array<{ key: string; count: number }>;
  };
  submissions: {
    byType: Array<{ key: string; count: number }>;
    byReviewStatus: Array<{ key: string; count: number }>;
  };
  monthlyActivity: Array<{
    month: string;
    absences: number;
    advances: number;
    payroll: number;
    documents: number;
  }>;
  modules: {
    employees: boolean;
    absences: boolean;
    advances: boolean;
    payroll: boolean;
    documents: boolean;
  };
};

export type CompanyPortalLoginResult = {
  token: string;
  company: { id: string; name: string };
  permissions: CompanyPermission[];
  expiresAt: string | null;
  loginEmail: string | null;
  mustChangePassword: boolean;
};

/** Source documents used to prepare a monthly tax declaration. */
export type FiscalSourceParty = {
  id: string;
  workspaceId: string;
  name: string;
  customerCode?: string | null;
  supplierCode?: string | null;
  taxIdentifier: string | null;
  entityType: "company" | "individual";
  residency: "resident" | "non_resident";
  country: string | null;
  vatStatus: "subject" | "not_subject" | "partial" | "unknown";
  fiscalRegime: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  status: "active" | "inactive";
};

export type FiscalPartyInput = {
  name: string;
  customerCode?: string | null;
  supplierCode?: string | null;
  taxIdentifier?: string | null;
  entityType?: "company" | "individual";
  residency?: "resident" | "non_resident";
  country?: string | null;
  vatStatus?: "subject" | "not_subject" | "partial" | "unknown";
  fiscalRegime?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  notes?: string | null;
};

export type FiscalDocumentLineInput = {
  description: string;
  quantity: number;
  unitPriceHT: number;
  discountRate?: number;
  fiscalNature?: "normal" | "exempt" | "suspension" | "export" | "import" | "other";
  /** A dated TaxParameter code, for example the TVA code configured by the administrator. */
  vatRateCode?: string | null;
  /** Explicit legal treatment; the frontend never assumes that recorded VAT is deductible. */
  vatDeductibility?: "unknown" | "deductible" | "non_deductible";
  /** Required only when the VAT is explicitly deductible. */
  vatDeductionCategory?: "unknown" | "immovable" | "equipment_local" | "equipment_import" | "other_local" | "other_import";
  vatDeductibilityReference?: string | null;
  fodecEligible?: boolean;
  fodecCode?: string | null;
};

export type FiscalDocumentPartySnapshot = {
  name?: string;
  customer_code?: string | null;
  supplier_code?: string | null;
  tax_identifier?: string | null;
  entity_type?: "company" | "individual" | null;
  residency?: "resident" | "non_resident" | null;
  country?: string | null;
  vat_status?: "subject" | "not_subject" | "partial" | "unknown" | null;
  fiscal_regime?: string | null;
};

export type FiscalTaxParameter = {
  code: string;
  category: "vat" | "fodec";
  label: string;
  ratePercent: number | null;
  sourceReference: string | null;
  /** Test configuration is clearly identified and must not be used for filing. */
  testOnly: boolean;
};

export type MonthlyPayrollSnapshot = {
  calculated_at: string | null;
  period: string;
  payroll_validation_status: string;
  payroll_period: {
    id: string | null;
    status: string;
    validated_at: string | null;
  };
  is_confirmed: boolean;
  is_complete: boolean;
  employee_count: number | null;
  employees_with_payroll: number | null;
  gross_payroll: string | null;
  irpp: string | null;
  css: string | null;
  employee_cnss: string | null;
  employer_cnss: string | null;
  accident_insurance: string | null;
  tfp: {
    applicable: boolean;
    status: string;
    wage_base: string | null;
    tax: string | null;
    debt: string | null;
    credit: string | null;
    source_document_id: string | null;
    locked_at: string | null;
  };
  foprolos: {
    applicable: boolean;
    status: string;
    wage_base: string | null;
    tax: string | null;
    debt: string | null;
    source_document_id: string | null;
    locked_at: string | null;
  };
  tcl: {
    applicable: boolean;
    status: string;
    wage_base: string | null;
    tax: string | null;
    debt: string | null;
    credit: string | null;
    source_document_id: string | null;
    locked_at: string | null;
  };
  source_note: string;
};

export type FiscalDocument = {
  id: string;
  workspaceId: string;
  customerId?: string;
  supplierId?: string;
  documentType: "invoice" | "credit_note";
  originalSaleId?: string | null;
  originalPurchaseId?: string | null;
  documentNumber: string;
  documentDate: string;
  status: "draft" | "validated" | "cancelled";
  customerSnapshot?: FiscalDocumentPartySnapshot | null;
  supplierSnapshot?: FiscalDocumentPartySnapshot | null;
  lines: Array<{
    description: string;
    quantity: number;
    unitPriceHT: number;
    discountRate: number;
    fiscalNature: string;
    vatRateCode: string | null;
    vatRate: number;
    vatDeductibility?: "unknown" | "deductible" | "non_deductible";
    vatDeductionCategory?: "unknown" | "immovable" | "equipment_local" | "equipment_import" | "other_local" | "other_import";
    vatDeductibilityReference?: string | null;
    fodecEligible: boolean;
    fodecCode: string | null;
    fodecRate: number;
    totalHT: number;
    fodecAmount: number;
    vatAmount: number;
    totalTTC: number;
  }>;
  totalHT: number;
  totalFodec: number;
  totalVAT: number;
  stampDuty: number;
  totalTTCBeforeStamp: number;
  stampDutyDue?: number;
  stampDutySupported?: number;
  netToPay: number;
  totalTTC: number;
  notes: string | null;
  validatedAt: string | null;
};

export type MonthlyDeclarationSnapshot = {
  id: string;
  year: number;
  month: number;
  declarationType?: "original" | "internal_revision" | "rectifying";
  revisionNumber?: number;
  basedOnDeclarationId?: string | null;
  status: "draft" | "calculated" | "review" | "validated" | "approved" | "generated" | "superseded" | "corrective" | "cancelled";
  companySnapshot?: {
    name?: string | null;
    commercial_name?: string | null;
    matricule_fiscal?: string | null;
    identifier?: string | null;
    vat_code?: string | null;
    category_code?: string | null;
    address_street?: string | null;
    location?: string | null;
    postal_code?: string | null;
    activity_label?: string | null;
    sector?: string | null;
    city?: string | null;
    legal_representative_name?: string | null;
    legal_representative_role?: string | null;
    tfp_applicable?: boolean;
    foprolos_applicable?: boolean;
    tcl_method?: string | null;
  } | null;
  salesSnapshot: {
    calculated_at?: string;
    document_count: number;
    invoice_count: number;
    credit_note_count: number;
    net_ht: number;
    net_vat: number;
    net_total_before_stamp: number;
  } | null;
  purchasesSnapshot: {
    calculated_at?: string;
    document_count: number;
    invoice_count: number;
    credit_note_count: number;
    net_ht: number;
    net_vat: number;
    net_total_before_stamp: number;
  } | null;
  paymentsSnapshot: {
    payment_count: number;
    period_start: string;
    period_end_exclusive: string;
    calculated_at?: string;
  } | null;
  openingVatCreditSnapshot: {
    credit: string | null;
    confirmed_zero: boolean;
    period?: string | null;
    reference?: string | null;
  } | null;
  payrollSnapshot: MonthlyPayrollSnapshot | null;
  taxCalculationSnapshot: {
    calculated_at?: string;
    calculations?: Record<string, unknown>;
    legal_sources?: Array<{
      code?: string;
      category?: string;
      effective_from?: string;
      effective_to?: string | null;
      source_reference?: string;
      source_url?: string;
      article?: string | null;
    }>;
  } | null;
  recapSnapshot: {
    totals?: Record<string, string>;
    total_to_pay?: string;
    total_credit?: string;
  } | null;
  fieldMapSnapshot?: {
    field_count: number;
    values: Record<string, { value: string | number | boolean }>;
  } | null;
  artifacts?: {
    xlsx: { documentId: string; downloadPath: string } | null;
    xml: { documentId: string; downloadPath: string } | null;
    pdf: { documentId: string; downloadPath: string } | null;
  } | null;
  anomalies: Array<{
    code?: string;
    severity?: "blocking" | "warning" | "info";
    section?: string;
    source?: string;
    title?: string;
    message?: string;
    correctiveAction?: { label?: string; tab?: string } | null;
    deduplicationKey?: string;
    details?: unknown;
  } | string>;
  calculatedAt?: string | null;
  reviewedAt?: string | null;
  validatedAt?: string | null;
  approvedAt?: string | null;
  generatedAt?: string | null;
  filingStatus?: "not_filed" | "filed";
  filingSnapshot?: Record<string, unknown> | null;
  filedAt?: string | null;
  paymentStatus?: "unknown" | "pending" | "paid";
  paymentSnapshot?: Record<string, unknown> | null;
  paidAt?: string | null;
  generationSnapshot?: {
    generated_at?: string;
    xsd_validated?: boolean;
    reconciled?: boolean;
    field_map_sha256?: string;
  } | null;
  metadata?: {
    demo_marker?: string;
    [key: string]: unknown;
  };
};

export class ApiError extends Error {
  code: string;
  details: unknown;
  constructor(code: string, message: string, details: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.details = details;
  }
}

export type CompanyPortalEmployee = {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string | null;
  position: string | null;
  status: string;
  phone?: string | null;
  email?: string | null;
  contractType?: string | null;
  baseSalary?: number | null;
  startDate?: string | null;
  department?: string | null;
};

export type CompanyPortalEmployeeDetail = {
  id: string;
  firstName: string;
  lastName: string;
  employeeNumber: string | null;
  position: string | null;
  department: string | null;
  contractType: string | null;
  phone: string | null;
  email: string | null;
  startDate: string | null;
  endDate?: string | null;
  birthDate: string | null;
  birthPlace?: string | null;
  nationality?: string | null;
  baseSalary: number | null;
  status: string;
  cin: string | null;
  address: string | null;
  maritalStatus: string | null;
  childrenCount: number | null;
  category?: string | null;
  workLocation?: string | null;
  managerName?: string | null;
  leaveReason?: string | null;
  payUnit?: "monthly" | "hourly" | "daily" | null;
  allowancesTotal?: number | null;
  advances?: number | null;
  workDaysPerMonth?: number | null;
  hoursPerMonth?: number | null;
  weeklyHours?: number | null;
  paymentMethod?: string | null;
  bankName?: string | null;
  rib?: string | null;
  iban?: string | null;
  cnssNumber?: string | null;
  taxIdentifier?: string | null;
  isHeadOfFamily?: boolean;
  dependentChildrenCount?: number | null;
  studentChildrenCount?: number | null;
  disabledChildrenCount?: number | null;
  dependentParentsCount?: number | null;
  disabledPerson?: boolean;
  sectorRegime?: string | null;
  collectiveAgreementTitle?: string | null;
  wageTableId?: string | null;
  classLabel?: string | null;
  degree?: string | null;
  seniorityYears?: number | null;
  accidentRate?: number | null;
  notes?: string | null;
};

export type CompanyPortalEmployeeInput = {
  firstName: string;
  lastName: string;
  employeeNumber?: string | null;
  cin?: string | null;
  phone?: string | null;
  email?: string | null;
  position?: string | null;
  department?: string | null;
  contractType?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  baseSalary?: number | null;
  status?: "active" | "suspended" | "left";
  birthDate?: string | null;
  birthPlace?: string | null;
  nationality?: string | null;
  address?: string | null;
  maritalStatus?: "single" | "married" | "divorced" | "widowed" | "family_head" | null;
  childrenCount?: number | null;
  category?: string | null;
  workLocation?: string | null;
  managerName?: string | null;
  leaveReason?: string | null;
  payUnit?: "monthly" | "hourly" | "daily";
  allowancesTotal?: number | null;
  advances?: number | null;
  workDaysPerMonth?: number | null;
  hoursPerMonth?: number | null;
  weeklyHours?: number | null;
  paymentMethod?: string | null;
  bankName?: string | null;
  rib?: string | null;
  iban?: string | null;
  cnssNumber?: string | null;
  taxIdentifier?: string | null;
  isHeadOfFamily?: boolean;
  dependentChildrenCount?: number | null;
  studentChildrenCount?: number | null;
  disabledChildrenCount?: number | null;
  dependentParentsCount?: number | null;
  disabledPerson?: boolean;
  sectorRegime?: string | null;
  collectiveAgreementTitle?: string | null;
  wageTableId?: string | null;
  classLabel?: string | null;
  degree?: string | null;
  seniorityYears?: number | null;
  accidentRate?: number | null;
  notes?: string | null;
};

export type ReviewStatus = "pending_review" | "approved" | "rejected" | "applied_to_payroll";

export type PortalAbsence = {
  id: string;
  workspaceId: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  absenceType: string;
  justified: boolean;
  reason: string | null;
  supportingDocumentId: string | null;
  source: string;
  reviewStatus: ReviewStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string | null;
};

export type PortalAdvance = {
  id: string;
  workspaceId: string;
  employeeId: string;
  kind: "advance" | "loan";
  operationNumber: number;
  amount: number;
  date: string;
  reason: string | null;
  documentId: string | null;
  installments: number;
  paidInstallments: number;
  monthlyInstallment: number | null;
  remainingAmount: number;
  repaymentStatus: "repaying" | "paid" | "cancelled";
  source: string;
  reviewStatus: ReviewStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string | null;
};

export type PortalPayrollVariable = {
  id: string;
  workspaceId: string;
  employeeId: string;
  payrollPeriodId: string | null;
  type: string;
  amount: number;
  quantity: number | null;
  date: string | null;
  description: string | null;
  source: string;
  reviewStatus: ReviewStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string | null;
};

export type CompanyHoliday = {
  id: string;
  workspaceId: string;
  date: string;
  label: string;
  code?: string | null;
  source: string;
  createdAt: string | null;
};

export type PortalHolidayWorked = {
  id: string;
  workspaceId: string;
  employeeId: string;
  date: string;
  note: string | null;
  source: string;
  reviewStatus: ReviewStatus;
  reviewNotes: string | null;
  reviewedAt: string | null;
  createdAt: string | null;
  holidayLabel?: string;
  dailyRate?: number;
};

export type PayrollLineItem = {
  kind: string;
  code: string;
  label: string;
  amount: number;
  sourceId?: string | null;
  meta?: Record<string, unknown> | null;
};

export type PayrollMonthBreakdown = {
  month: number;
  baseSalary: number;
  adjustedBase: number;
  additionsTotal: number;
  holidayPremiumTotal?: number;
  holidayWorkedDays?: number;
  absenceDeductionTotal: number;
  variableDeductionTotal: number;
  advanceDeductionTotal: number;
  gross: number;
  netPay: number;
  additions: Array<{
    id: string | null;
    type: string;
    label: string;
    amount: number;
    description: string | null;
  }>;
  deductions: Array<{
    id: string | null;
    category: string;
    type: string | null;
    label: string;
    amount: number;
    days: number | null;
  }>;
  lineItems: PayrollLineItem[];
  statutory: {
    contractType: string;
    employeeCnss: number;
    irppMonthly: number;
    cssMonthly: number;
    netSalary: number;
    netPayable: number;
  };
};

export type PayrollYearResponse = {
  year: number;
  months: PayrollMonthBreakdown[];
  annual: {
    baseSalary: number;
    additionsTotal: number;
    absenceDeductionTotal: number;
    variableDeductionTotal: number;
    advanceDeductionTotal: number;
    netPay: number;
  };
};

export type PortalDocument = {
  id: string;
  workspaceId: string;
  employeeId: string | null;
  title: string;
  documentType: string;
  documentCategory: string;
  processingStatus: string;
  periodYear: number | null;
  periodMonth: number | null;
  notes: string | null;
  reviewNotes: string | null;
  fileName: string | null;
  fileMime: string | null;
  fileSize: number;
  uploadedByType: string;
  createdAt: string | null;
};

export type PortalSubmissions = {
  absences: PortalAbsence[];
  advances: PortalAdvance[];
  payrollVariables: PortalPayrollVariable[];
  documents: PortalDocument[];
  counts: {
    absences: number;
    advances: number;
    payrollVariables: number;
    documents: number;
    total: number;
  };
};

export type PortalAuditEvent = {
  id: string;
  workspaceId: string;
  actorType: "user" | "external_access" | "system";
  actorId: string;
  actorLabel: string | null;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: unknown;
  newValue: unknown;
  ip: string | null;
  createdAt: string | null;
};

export type AccessState = {
  userId: string;
  email: string | null;
  profession: Profession;
  isAdmin: boolean;
  subscribed: boolean;
  trialEndsAt: string | null;
  hasAccess: boolean;
  trialDaysLeft: number;
};

export type Profession = "comptable" | "avocat" | "business_owner" | "hr_admin" | "other";

export type LegalDocument = {
  id: string;
  slug: string;
  title: string;
  doc_type: "code" | "convention";
  locale?: "ar" | "fr";
  library_path?: string | null;
  source_file?: string | null;
  description: string | null;
  published?: boolean;
  sector: string | null;
  status: string;
  access_tier: string;
  published_at: string | null;
  revised_at: string | null;
  article_count?: number;
  section_count?: number;
};

export type LegalSection = {
  id: string;
  document_id: string;
  parent_id: string | null;
  kind: string;
  number: string | null;
  title: string;
  position: number;
};

export type LegalArticle = {
  id: string;
  document_id: string;
  section_id: string | null;
  article_number: string;
  content: string;
  position: number;
};

export type WageColumn = {
  degree: string | null;
  tenure_years: number | null;
  tenure_label: string | null;
  seniority_label: string | null;
  source_col: number;
};

export type WageRowValue = Omit<WageColumn, "source_col"> & {
  value: number | null;
  raw_value: string | null;
};

export type WageRow = {
  class_label: string;
  value_type: string;
  source_row: number;
  values: WageRowValue[];
};

export type WageTable = {
  id: string;
  key: string;
  title: string;
  locale: "ar" | "fr";
  agreement_title: string;
  agreement_slug: string | null;
  legal_document_id: string | null;
  table_number: string | null;
  table_title: string | null;
  worker_group: string | null;
  effective_text: string | null;
  effective_from: string | null;
  pay_unit: "hourly" | "monthly" | "mixed" | "unknown";
  source_file: string | null;
  sheet_name: string | null;
  columns: WageColumn[];
  rows: WageRow[];
  raw_dimensions?: { rows?: number; columns?: number };
};

export type CollectiveAgreement = {
  id: string;
  slug: string;
  title: string;
  original_title?: string | null;
  agreement_type?: string | null;
  source_file?: string | null;
  link_status?: string | null;
  prime_line_count?: number;
  review_needed_count?: number;
  no_fixed_value_count?: number;
  active?: boolean;
};

export type AgreementAllowance = {
  id: string;
  key: string;
  agreement_slug: string;
  agreement_title: string;
  name: string;
  chapter?: string | null;
  chapter_title?: string | null;
  original_value?: string | null;
  amount_dt?: number | null;
  rate?: number | null;
  salary_multiplier?: number | null;
  value_type?: string | null;
  periodicity?: string | null;
  value_status?: string | null;
  needs_review?: boolean;
  subject_to_cnss?: boolean | null;
  subject_to_irpp?: boolean | null;
  prorate_by_presence?: boolean | null;
  active?: boolean;
};

export type EmployeeConventionCatalogueItem = {
  key: string;
  name: string;
  amountDt?: number | null;
  rate?: number | null;
  salaryMultiplier?: number | null;
  valueType?: string | null;
  periodicity?: string | null;
  needsReview?: boolean;
  subjectToCnss?: boolean | null;
  subjectToIrpp?: boolean | null;
  prorateByPresence?: boolean | null;
  suggestedAmount?: number | null;
  chapterTitle?: string | null;
};

export type EmployeeConventionAssignment = {
  id: string;
  employeeId: string;
  workspaceId: string;
  agreementSlug: string;
  allowanceKey: string;
  enabled: boolean;
  amountOverride?: number | null;
  notes?: string | null;
  suggestedAmount?: number | null;
  allowance?: {
    key: string;
    name: string;
    amountDt?: number | null;
    rate?: number | null;
    salaryMultiplier?: number | null;
    valueType?: string | null;
    periodicity?: string | null;
    needsReview?: boolean;
    subjectToCnss?: boolean | null;
    subjectToIrpp?: boolean | null;
    prorateByPresence?: boolean | null;
  } | null;
};

export type EmployeeConventionAllowancesResponse = {
  agreementSlug: string | null;
  assignments: EmployeeConventionAssignment[];
  monthlyPreviewTotal?: number;
  monthlyPreviewItems?: Array<{
    id: string;
    amount: number;
    description?: string | null;
    allowanceKey?: string;
  }>;
  skipped?: Array<{ key: string; reason: string; name?: string }>;
};

export type WageEntry = {
  id: string;
  wage_table_id: string;
  agreement_title: string;
  agreement_slug: string | null;
  legal_document_id: string | null;
  table_number: string | null;
  worker_group: string | null;
  effective_from: string | null;
  pay_unit: "hourly" | "monthly" | "mixed" | "unknown";
  class_label: string;
  value_type: string;
  degree: string | null;
  tenure_years: number | null;
  tenure_label: string | null;
  seniority_label: string | null;
  value: number | null;
  raw_value: string | null;
  source_file: string | null;
  source_row: number | null;
  source_col: number | null;
};

export type WageCalculationInput = {
  wageTableId?: string;
  agreementSlug?: string;
  legalDocumentId?: string;
  tableNumber?: string;
  classLabel: string;
  degree?: string;
  tenureYears?: number;
  calculationDate?: string;
  weeklyHours?: number;
  actualBaseSalary?: number;
  allowances?: number;
  overtimeAmount?: number;
  benefits?: number;
  advances?: number;
  otherDeductions?: number;
  contractType?: "CDI" | "CIVP";
  familyStatus?: "single" | "married" | "family_head";
  childrenCount?: number;
  accidentRate?: number;
};

export type WageCalculationResult = {
  tool: "wage.calculate";
  status: "completed";
  input: Record<string, string | number | null>;
  source: {
    wageTableId: string | null;
    legalDocumentId: string | null;
    agreementSlug: string | null;
    agreementTitle: string | null;
    tableNumber: string | null;
    tableTitle: string | null;
    workerGroup: string | null;
    effectiveFrom: string | null;
    classLabel: string;
    degree: string | null;
    tenureYears: number | null;
    tenureLabel: string | null;
    valueType: string | null;
    sourceFile: string | null;
    sourceRow: number | null;
    sourceCol: number | null;
  };
  breakdown: {
    payUnit: "hourly" | "monthly";
    tableValue: number;
    monthlyHours: number | null;
    tableMinimumBase: number;
    calculationBase: number;
    additions: { allowances: number; overtime: number; benefits: number; total: number };
    grossSalary: number;
  };
  payroll: {
    gross: number;
    employeeCnss: number;
    irppMonthly: number;
    cssMonthly: number;
    netSalary: number;
    advances: number;
    otherDeductions: number;
    netPayable: number;
    [key: string]: unknown;
  };
  warnings: Array<{ code: string; message: string; shortfall?: number }>;
};

export type LegalAssistantMode = "summary" | "explain" | "obligations" | "related" | "chat";

export type LegalAssistantCitation = {
  id: number;
  source_id: string;
  article_id: string;
  article_number: string;
  section_title: string | null;
  exact_text: string;
  note: string;
};

export type LegalAssistantResponse = {
  answer: string;
  citations: LegalAssistantCitation[];
};

export type WorkAssistantMode =
  "free" | "question" | "calculation" | "case" | "draft" | "research" | "review";

export type WorkAssistantContext =
  "auto" | "labor-code" | "collective-agreement" | "social-security" | "tax" | "business";

export type WorkAssistantMessage = {
  role: "user" | "assistant" | "system";
  body: string;
};

export type WorkAssistantSource = {
  type: "document" | "section" | "article";
  id: string;
};

export type WorkAssistantLegalCitation = {
  id: string;
  type: "legal";
  documentId: string;
  documentTitle: string;
  documentSlug?: string | null;
  sectionId: string | null;
  sectionTitle: string | null;
  articleId: string;
  articleNumber: string;
  excerpt: string;
  score: number;
};

export type WorkAssistantFileCitation = {
  id: string;
  type: "file";
  attachmentId: string;
  fileName: string;
  mimeType: string;
  locator: Record<string, unknown>;
  excerpt: string;
  score: number;
};

export type WorkAssistantCitation = WorkAssistantLegalCitation | WorkAssistantFileCitation;

export type WorkAssistantMissingInput = {
  field: string;
  label: string;
  reason: string;
};

export type WorkAssistantNextStep = {
  type: "provide_inputs" | "review_sources" | "generate_payslip" | "open_document";
  label: string;
  payload?: Record<string, unknown>;
};

export type WorkAssistantToolResult = {
  tool: string;
  success: boolean;
  data: Record<string, unknown> | null;
  missingInputs: WorkAssistantMissingInput[];
  error: { code: string; message: string } | null;
};

export type WorkAssistantCoverage = {
  mode: "fast" | "exhaustive";
  scope: "automatic" | "selected";
  documents: Array<{ id: string; title: string; slug: string | null }>;
  totalArticles: number | null;
  articlesScanned: number | null;
  matchingArticles: number | null;
  matchesCollected: number | null;
  eligibleArticles: number;
  citationsReturned: number;
  scanComplete: boolean;
  matchesCollectedComplete: boolean;
  answerCoverageComplete: boolean | null;
  hardLimit: number;
};

export type WorkAssistantResponse = {
  requestId: string;
  sessionId: string | null;
  intent:
    | "legal_question"
    | "calculation"
    | "case_analysis"
    | "draft"
    | "research"
    | "review"
    | "context_update"
    | "context_recall";
  status: "completed" | "needs_input" | "blocked";
  answer: string;
  citations: WorkAssistantCitation[];
  coverage: WorkAssistantCoverage | null;
  toolResults: WorkAssistantToolResult[];
  missingInputs: WorkAssistantMissingInput[];
  warnings: string[];
  nextSteps: WorkAssistantNextStep[];
  toolResult?: WageCalculationResult | null;
  explanationFallback?: boolean;
  toolRequest?: {
    missingInputs?: string[];
    candidates?: unknown[];
    extractedInput?: WageCalculationInput;
    [key: string]: unknown;
  } | null;
};

export type WorkAiSession = {
  id: string;
  workspaceId: string | null;
  locale: "ar" | "fr";
  mode: WorkAssistantMode;
  contextSource: WorkAssistantContext;
  facts: string;
  sources: WorkAssistantSource[];
  title: string;
  summary: string;
  status: "active" | "archived";
  messageCount: number;
  lastMessageAt: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type WorkAiEvent = {
  id: string;
  sessionId: string;
  type: "user_message" | "assistant_message" | "tool" | "citation" | "action" | "error";
  role: "user" | "assistant" | "system";
  body: string;
  requestId: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
};

export type WorkAiAttachment = {
  id: string;
  sessionId: string;
  workspaceId: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  checksumSha256: string;
  parseStatus: "processing" | "completed" | "needs_ocr" | "failed";
  parserVersion: string | null;
  textLength: number;
  chunkCount: number;
  pageCount: number | null;
  paragraphCount: number | null;
  sheetCount: number | null;
  cellCount: number | null;
  warnings: string[];
  ocr: {
    provider: string | null;
    model: string | null;
    confidence: number | null;
    language: string | null;
    appliedAt: string | null;
  } | null;
  errorCode: string | null;
  errorMessage: string | null;
  chunks?: Array<Record<string, unknown>>;
  createdAt: string;
  updatedAt?: string;
};

export type SearchResult = {
  article_id: string;
  document_id: string;
  document_title: string;
  document_slug: string;
  section_title: string | null;
  article_number: string;
  headline: string;
  rank: number;
};

export type ExpertFile = {
  title: string;
  type: string;
  size: string;
};

export type Expert = {
  id: string;
  name: string;
  title: string;
  avatar_initials: string;
  image_url?: string;
  location?: string;
  specialties: string[];
  languages: string[];
  years_experience: number;
  rating: number;
  online: boolean;
  response_time_minutes: number;
  consultation_methods: string[];
  bio: string;
  files: ExpertFile[];
};

export type ConsultationMessage = {
  sender: "user" | "expert" | "system";
  body: string;
  created_at: string;
};

export type ConsultationSession = {
  id: string;
  user_id: string;
  expert_id: string;
  topic: string;
  status: "requested" | "active" | "completed" | "cancelled";
  started_at: string;
  messages: ConsultationMessage[];
};

export type AdminConsultation = ConsultationSession & {
  expert?: Expert | null;
  user?: { id: string; email?: string; full_name?: string | null } | null;
};

export type AdminSubscriber = {
  id: string;
  user_id: string;
  subscribed: boolean;
  trial_ends_at: string;
  subscription_ends_at: string | null;
};

export type AdminUser = {
  id: string;
  email: string;
  first_name?: string | null;
  last_name?: string | null;
  full_name?: string | null;
  phone?: string | null;
  job?: string | null;
  roles: string[];
  created_at?: string;
  subscriber: AdminSubscriber | null;
};

export type WorkspaceClient = {
  id: string;
  name: string;
  kind: "individual" | "company" | "case" | "office" | "other";
  email: string | null;
  phone: string | null;
  identifier: string | null;
  commercial_name?: string | null;
  matricule_fiscal?: string | null;
  fiscal_regime?: string | null;
  taxpayer_kind?: "moral" | "physical" | null;
  vat_code?: string | null;
  category_code?: string | null;
  address_street?: string | null;
  postal_code?: string | null;
  city?: string | null;
  governorate?: string | null;
  activity_label?: string | null;
  activity_code?: string | null;
  activity_start_date?: string | null;
  activity_end_date?: string | null;
  follow_up_start?: string | null;
  rne_number?: string | null;
  fiscal_status?: "draft" | "active" | null;
  withholding_collector?: boolean;
  withholding_codes?: string[];
  tfp_applicable?: boolean;
  tfp_activity_category?: string | null;
  tfp_exemption_ref?: string | null;
  foprolos_applicable?: boolean;
  tcl_method?: "turnover" | "admin_price" | "income_tax" | null;
  hotel_applicable?: boolean;
  hotel_allocation_status?: string | null;
  license_applicable?: boolean;
  stamp_applicable?: boolean;
  consumption_applicable?: boolean;
  prorata_current?: string | null;
  prorata_previous?: string | null;
  tax_profile?: Record<string, unknown> | null;
  establishments?: CompanyEstablishment[];
  opening_balance?: OpeningBalance | null;
  vat_status?: "subject" | "not_subject" | "partial" | "unknown" | null;
  bank_accounts?: string | null;
  accounting_exercise?: string | null;
  accounting_year_start?: string | null;
  accounting_year_end?: string | null;
  share_capital?: number | null;
  cnss_employer_number?: string | null;
  legal_representative_name?: string | null;
  legal_representative_role?: string | null;
  legal_representative_identifier?: string | null;
  legal_representative_phone?: string | null;
  legal_representative_email?: string | null;
  accountant_name?: string | null;
  accountant_firm?: string | null;
  accountant_phone?: string | null;
  accountant_email?: string | null;
  fiscal_year_archive?: string | null;
  file_status?: "active" | "suspended" | "closed" | null;
  notes: string | null;
  status: "active" | "archived";
  legal_form?: string | null;
  sector?: string | null;
  country?: string | null;
  location?: string | null;
  employee_count?: number | null;
  collective_agreement?: string | null;
  collective_agreement_slug?: string | null;
  accident_rate?: number | null;
  legal_field?: string | null;
  weekly_hours?: string | null;
  rest_day?: string | null;
  contact_name?: string | null;
  case_type?: string | null;
  case_status?: string | null;
  court?: string | null;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
};

export type CompanyEstablishment = {
  id?: string;
  code: number;
  name: string;
  street?: string | null;
  postal_code?: string | null;
  city?: string | null;
  governorate?: string | null;
  municipality?: string | null;
  built_surface?: string | null;
  unbuilt_surface?: string | null;
  hotel_class?: string | null;
  license_cat1?: number;
  license_cat2?: number;
  license_cat3?: number;
  is_quarry?: boolean;
};

export type OpeningBalance = {
  id?: string;
  period?: string | null;
  reference?: string | null;
  vat_credit?: string | null;
  vat_credit_confirmed_zero?: boolean;
  tfp_balance?: string | null;
  tfp_confirmed_zero?: boolean;
  tcl_cumulative?: string | null;
  tcl_confirmed_zero?: boolean;
  proof_note?: string | null;
};

export type MonthlyVatDeclaration = {
  id: string;
  workspace_id: string;
  period: string;
  status: "draft" | "calculated" | "approved";
  sales_base_7: string;
  sales_base_13: string;
  sales_base_19: string;
  purchases_local_tax: string;
  purchases_import_tax: string;
  opening_credit: string;
  result: {
    tax_due: string;
    deductions: string;
    debt: string;
    credit: string;
    explanation: string;
    sales_lines?: Array<{ rate_code: string; base: string; tax: string }>;
  } | null;
};

export type MonthlyRsLine = {
  code: string;
  base?: string | null;
  rate?: string | null;
  tax?: string | null;
  /** IS du bénéficiaire pour RS17 : 10 | 20 | 35 | 40 | pp */
  beneficiary_is?: "10" | "20" | "35" | "40" | "pp" | string | null;
  /** Bande non-résident RS02/RS23/RS24 : 15 | 20 */
  nr_band?: "15" | "20" | string | null;
  party_id?: string | null;
};

export type FiscalParty = {
  id: string;
  workspace_id: string;
  name: string;
  tax_id?: string | null;
  person_type: "pm" | "pp";
  is_rate?: "10" | "20" | "35" | "40" | null;
  regime?: "reel" | "forfait" | null;
  resident: boolean;
  nr_band?: "15" | "20" | null;
  notes?: string | null;
};

export type MonthlyRsDeclaration = {
  id: string;
  workspace_id: string;
  period: string;
  status: "draft" | "calculated" | "approved";
  lines: MonthlyRsLine[];
  result: {
    total_tax: string;
    debt: string;
    credit: string;
    explanation: string;
    lines?: Array<{ code: string; base: string; rate: string | null; tax: string }>;
  } | null;
};

export type WorkspaceDocument = {
  id: string;
  title: string;
  document_type: string;
  document_category?: string | null;
  workspace_id: string;
  client_id?: string | null;
  folder_id: string | null;
  employee_id?: string | null;
  client?: WorkspaceClient | null;
  status: "draft" | "review" | "final";
  processing_status?: "uploaded" | "pending_review" | "approved" | "rejected" | null;
  uploaded_by_type?: "user" | "external_portal" | string | null;
  period_year?: number | null;
  period_month?: number | null;
  notes: string | null;
  payslip_meta?: {
    needsRecalculation: boolean;
    period: { year: number; month: number; paymentDate?: string } | null;
    netPayable: number | null;
    issuedAt: string | null;
  } | null;
  file_name: string | null;
  file_mime: string | null;
  file_size: number;
  created_at: string;
  updated_at?: string;
};

export type WorkspaceFolder = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at?: string;
};

export type WorkspaceEmployee = {
  id: string;
  workspace_id: string;
  first_name: string;
  last_name: string;
  employee_number: string | null;
  cin: string | null;
  passport_number: string | null;
  birth_date: string | null;
  birth_place: string | null;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  job_title: string | null;
  category: string | null;
  department: string | null;
  work_location: string | null;
  manager_name: string | null;
  contract_type: string | null;
  start_date: string | null;
  end_date: string | null;
  leave_reason: string | null;
  pay_unit: "monthly" | "hourly" | "daily";
  base_salary: number | null;
  allowances_total: number | null;
  advances: number | null;
  other_deductions: number | null;
  work_days_per_month: number | null;
  hours_per_month: number | null;
  weekly_hours: number | null;
  payment_method: string | null;
  bank_name: string | null;
  rib: string | null;
  iban: string | null;
  cnss_number: string | null;
  tax_identifier: string | null;
  marital_status: string | null;
  is_head_of_family: boolean;
  children_count: number;
  dependent_children_count: number;
  student_children_count: number;
  disabled_children_count: number;
  dependent_parents_count: number;
  disabled_person: boolean;
  sector_regime: string | null;
  collective_agreement_id: string | null;
  collective_agreement_title: string | null;
  collective_agreement_slug: string | null;
  wage_table_id: string | null;
  class_label: string | null;
  degree: string | null;
  seniority_years: number | null;
  accident_rate: number | null;
  status: "active" | "suspended" | "left";
  notes: string | null;
  workspace?: WorkspaceClient | null;
  created_at: string;
  updated_at?: string;
};

export type WorkspaceTask = {
  id: string;
  title: string;
  client_id: string | null;
  client?: WorkspaceClient | null;
  deadline: string | null;
  status: "todo" | "in_progress" | "done";
  notes: string | null;
  category: string;
  template_id: string | null;
  related_documents: string[];
  created_at: string;
};

type CreateDocumentInput = Pick<LegalDocument, "title" | "slug" | "doc_type"> & {
  description: string | null;
  locale?: "ar" | "fr";
  library_path?: string | null;
  source_file?: string | null;
  sector?: string | null;
  published?: boolean;
  status?: string;
  access_tier?: string;
  published_at?: string | null;
  revised_at?: string | null;
};
type UpdateDocumentInput = Partial<CreateDocumentInput>;
type CreateSectionInput = Pick<
  LegalSection,
  "document_id" | "kind" | "number" | "title" | "position"
> & { parent_id?: string | null };
type UpdateSectionInput = Partial<CreateSectionInput>;
type CreateArticleInput = Pick<
  LegalArticle,
  "document_id" | "section_id" | "article_number" | "content" | "position"
>;
type UpdateArticleInput = Partial<CreateArticleInput>;
type WageTableQuery = {
  locale?: "ar" | "fr";
  agreementSlug?: string;
  legalDocumentId?: string;
  tableNumber?: string;
  payUnit?: WageTable["pay_unit"];
  q?: string;
  limit?: number;
};
type WageEntryQuery = {
  wageTableId?: string;
  legalDocumentId?: string;
  agreementSlug?: string;
  tableNumber?: string;
  classLabel?: string;
  degree?: string;
  valueType?: string;
  payUnit?: WageEntry["pay_unit"];
  limit?: number;
};
type CreateConsultationInput = {
  topic: string;
  expert_id?: string;
  status?: "requested" | "active" | "completed" | "cancelled";
};
type UpdateConsultationInput = Partial<CreateConsultationInput> & {
  messages?: ConsultationMessage[];
};
type CreateExpertInput = Pick<
  Expert,
  | "name"
  | "title"
  | "image_url"
  | "location"
  | "specialties"
  | "languages"
  | "years_experience"
  | "rating"
  | "online"
  | "response_time_minutes"
  | "consultation_methods"
  | "bio"
> & {
  avatar_initials?: string;
};
type UpdateExpertInput = Partial<CreateExpertInput>;
type UpdateUserInput = {
  full_name?: string | null;
  phone?: string | null;
  job?: string | null;
  roles?: string[];
  subscribed?: boolean;
  trial_ends_at?: string;
  subscription_ends_at?: string | null;
};
type CreateWorkspaceClientInput = Pick<WorkspaceClient, "name" | "kind"> &
  Partial<
    Pick<
      WorkspaceClient,
      | "email"
      | "phone"
      | "identifier"
      | "commercial_name"
      | "matricule_fiscal"
      | "fiscal_regime"
      | "taxpayer_kind"
      | "vat_code"
      | "category_code"
      | "address_street"
      | "postal_code"
      | "city"
      | "governorate"
      | "activity_label"
      | "activity_code"
      | "activity_start_date"
      | "activity_end_date"
      | "follow_up_start"
      | "rne_number"
      | "withholding_collector"
      | "withholding_codes"
      | "tfp_applicable"
      | "tfp_activity_category"
      | "tfp_exemption_ref"
      | "foprolos_applicable"
      | "tcl_method"
      | "hotel_applicable"
      | "license_applicable"
      | "stamp_applicable"
      | "consumption_applicable"
      | "prorata_current"
      | "prorata_previous"
      | "vat_status"
      | "bank_accounts"
      | "accounting_exercise"
      | "accounting_year_start"
      | "accounting_year_end"
      | "share_capital"
      | "cnss_employer_number"
      | "legal_representative_name"
      | "legal_representative_role"
      | "legal_representative_identifier"
      | "legal_representative_phone"
      | "legal_representative_email"
      | "accountant_name"
      | "accountant_firm"
      | "accountant_phone"
      | "accountant_email"
      | "fiscal_year_archive"
      | "file_status"
      | "notes"
      | "legal_form"
      | "sector"
      | "country"
      | "location"
      | "employee_count"
      | "collective_agreement"
      | "legal_field"
      | "weekly_hours"
      | "rest_day"
      | "contact_name"
      | "case_type"
      | "case_status"
      | "court"
      | "tags"
    >
  > & {
    tax_profile?: Record<string, unknown>;
    establishments?: CompanyEstablishment[];
    opening_balance?: OpeningBalance;
  };
type UpdateWorkspaceClientInput = Partial<WorkspaceClient>;
type CreateWorkspaceDocumentInput = Pick<WorkspaceDocument, "title" | "document_type" | "status"> &
  Partial<
    Pick<
      WorkspaceDocument,
      | "workspace_id"
      | "client_id"
      | "folder_id"
      | "employee_id"
      | "notes"
      | "file_name"
      | "file_mime"
      | "file_size"
    >
  > & { file_data_base64?: string };
type UpdateWorkspaceDocumentInput = Partial<WorkspaceDocument>;
type CreateWorkspaceFolderInput = Pick<WorkspaceFolder, "name"> &
  Partial<Pick<WorkspaceFolder, "description">>;
type UpdateWorkspaceFolderInput = Partial<WorkspaceFolder>;
type CreateWorkspaceEmployeeInput = Pick<WorkspaceEmployee, "first_name" | "last_name"> &
  Partial<
    Pick<
      WorkspaceEmployee,
      | "employee_number"
      | "cin"
      | "passport_number"
      | "birth_date"
      | "birth_place"
      | "nationality"
      | "address"
      | "phone"
      | "email"
      | "job_title"
      | "category"
      | "department"
      | "work_location"
      | "manager_name"
      | "contract_type"
      | "start_date"
      | "end_date"
      | "leave_reason"
      | "pay_unit"
      | "base_salary"
      | "allowances_total"
      | "advances"
      | "other_deductions"
      | "work_days_per_month"
      | "hours_per_month"
      | "weekly_hours"
      | "payment_method"
      | "bank_name"
      | "rib"
      | "iban"
      | "cnss_number"
      | "tax_identifier"
      | "marital_status"
      | "is_head_of_family"
      | "children_count"
      | "dependent_children_count"
      | "student_children_count"
      | "disabled_children_count"
      | "dependent_parents_count"
      | "disabled_person"
      | "sector_regime"
      | "collective_agreement_id"
      | "collective_agreement_title"
      | "collective_agreement_slug"
      | "wage_table_id"
      | "class_label"
      | "degree"
      | "seniority_years"
      | "accident_rate"
      | "status"
      | "notes"
    >
  >;
type UpdateWorkspaceEmployeeInput = Partial<WorkspaceEmployee>;
type GeneratePayslipInput = {
  year?: number;
  month?: number;
  paymentDate?: string;
  contractType?: string;
  baseSalary?: number;
  allowances?: number;
  advances?: number;
  otherDeductions?: number;
  familyStatus?: "single" | "married" | "head" | "family_head" | string;
  childrenCount?: number;
  accidentRate?: number;
};

export type PayrollPeriodStatus = "open" | "closed" | "locked";

export type PayrollPeriod = {
  id: string | null;
  workspaceId: string;
  year: number;
  month: number;
  status: PayrollPeriodStatus;
  openedAt: string | null;
  closedAt: string | null;
  lockedAt: string | null;
};
type CreateWorkspaceTaskInput = Pick<WorkspaceTask, "title" | "status" | "category"> &
  Partial<
    Pick<WorkspaceTask, "client_id" | "deadline" | "notes" | "template_id" | "related_documents">
  >;
type UpdateWorkspaceTaskInput = Partial<WorkspaceTask>;
type UpdateProfileInput = {
  profession: Profession;
};

export type RegisterInput = {
  firstName: string;
  lastName: string;
  phone: string;
  job: string;
  email: string;
  password: string;
};

export function getToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.dispatchEvent(new Event("lango-auth-change"));
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.dispatchEvent(new Event("lango-auth-change"));
}

export function getCompanyToken() {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(COMPANY_TOKEN_KEY);
}

export function setCompanyToken(token: string) {
  window.localStorage.setItem(COMPANY_TOKEN_KEY, token);
}

export function clearCompanyToken() {
  window.localStorage.removeItem(COMPANY_TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new ApiError(
      payload?.error?.code || "UNEXPECTED_ERROR",
      payload?.error?.message || "حدث خطأ غير متوقع",
      payload?.error?.details ?? null,
    );
  }
  return payload.data as T;
}

async function portalRequest<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new ApiError(
      payload?.error?.code || "COMPANY_ACCESS_UNAVAILABLE",
      payload?.error?.message || "Accès entreprise indisponible.",
    );
  }
  return payload.data as T;
}

async function portalFileRequest(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<Blob> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw new ApiError(
      payload?.error?.code || "COMPANY_ACCESS_UNAVAILABLE",
      payload?.error?.message || "Accès entreprise indisponible.",
    );
  }
  return res.blob();
}

async function publicPortalRequest<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok || !payload?.success) {
    throw new ApiError(
      payload?.error?.code || "COMPANY_ACCESS_INVALID",
      payload?.error?.message || "Accès entreprise indisponible.",
    );
  }
  return payload.data as T;
}

function queryString(params: Record<string, string | number | boolean | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

function fiscalDocumentDetailPath(workspaceId: string, documentId: string, kind: "sales" | "purchases") {
  const workspace = workspaceId.trim();
  const document = documentId.trim();
  if (!workspace || !document) {
    throw new ApiError("INVALID_DOCUMENT_REFERENCE", "L’identifiant de l’espace ou du document est manquant.");
  }
  return `/workspace-clients/${encodeURIComponent(workspace)}/${kind}/${encodeURIComponent(document)}`;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: { id: string; email: string } }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (body: RegisterInput) =>
    request<{ token: string; user: { id: string; email: string } }>("/auth/register", {
      method: "POST",
      body: JSON.stringify({
        ...body,
        fullName: `${body.firstName} ${body.lastName}`.trim(),
      }),
    }),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST" }),
  me: () => request<AccessState>("/auth/me"),
  updateProfile: (body: UpdateProfileInput) =>
    request<AccessState>("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  legalDocuments: (admin = false, locale?: "ar" | "fr", libraryPath?: string) => {
    const params = new URLSearchParams();
    if (admin) params.set("admin", "1");
    if (locale) params.set("locale", locale);
    if (libraryPath) params.set("libraryPath", libraryPath);
    const query = params.toString();
    return request<LegalDocument[]>(`/legal-documents${query ? `?${query}` : ""}`);
  },
  legalDocument: (slug: string, locale?: "ar" | "fr") =>
    request<{ doc: LegalDocument; sections: LegalSection[]; articles: LegalArticle[] }>(
      `/legal-documents/${encodeURIComponent(slug)}${locale ? `?locale=${locale}` : ""}`,
    ),
  wageTables: (params: WageTableQuery = {}) =>
    request<WageTable[]>(`/wage-tables${queryString(params)}`),
  collectiveAgreements: (params: { q?: string; slug?: string; limit?: number } = {}) =>
    request<CollectiveAgreement[]>(`/collective-agreements${queryString(params)}`),
  collectiveAgreementAllowances: (
    slug: string,
    params: { q?: string; needsReview?: string; ready?: string; limit?: number } = {},
  ) =>
    request<{ agreement: CollectiveAgreement; allowances: AgreementAllowance[] }>(
      `/collective-agreements/${encodeURIComponent(slug)}/allowances${queryString(params)}`,
    ),
  wageTable: (id: string) =>
    request<{ table: WageTable; entries: WageEntry[] }>(`/wage-tables/${encodeURIComponent(id)}`),
  wageEntries: (params: WageEntryQuery = {}) =>
    request<WageEntry[]>(`/wage-entries${queryString(params)}`),
  calculateWage: (body: WageCalculationInput) =>
    request<WageCalculationResult>("/wage-calculations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  askLegalAssistant: (
    slug: string,
    body: {
      question: string;
      mode?: LegalAssistantMode;
      sectionId?: string | null;
      articleId?: string | null;
    },
    locale?: "ar" | "fr",
  ) =>
    request<LegalAssistantResponse>(
      `/legal-documents/${encodeURIComponent(slug)}/assistant${locale ? `?locale=${locale}` : ""}`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),
  askWorkAssistant: (body: {
    locale: "ar" | "fr";
    mode: WorkAssistantMode;
    contextSource: WorkAssistantContext;
    facts?: string;
    message: string;
    sessionId?: string;
    attachmentIds?: string[];
    workspaceId?: string;
    sources?: WorkAssistantSource[];
    history?: WorkAssistantMessage[];
    wageCalculation?: WageCalculationInput;
    toolInput?: Record<string, unknown>;
  }) =>
    request<WorkAssistantResponse>("/work/assistant", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  workSessions: (
    params: { workspaceId?: string; includeArchived?: boolean; limit?: number } = {},
  ) => request<WorkAiSession[]>(`/work/sessions${queryString(params)}`),
  createWorkSession: (body: {
    locale: "ar" | "fr";
    mode: WorkAssistantMode;
    contextSource: WorkAssistantContext;
    facts?: string;
    workspaceId?: string;
    sources?: WorkAssistantSource[];
    title?: string;
  }) =>
    request<WorkAiSession>("/work/sessions", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  workSession: (id: string) =>
    request<{ session: WorkAiSession; events: WorkAiEvent[] }>(
      `/work/sessions/${encodeURIComponent(id)}`,
    ),
  updateWorkSession: (
    id: string,
    body: Partial<
      Pick<WorkAiSession, "title" | "mode" | "contextSource" | "facts" | "sources" | "status">
    >,
  ) =>
    request<WorkAiSession>(`/work/sessions/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  archiveWorkSession: (id: string) =>
    request<WorkAiSession>(`/work/sessions/${encodeURIComponent(id)}/archive`, {
      method: "POST",
    }),
  workAttachments: (sessionId: string) =>
    request<WorkAiAttachment[]>(`/work/sessions/${encodeURIComponent(sessionId)}/attachments`),
  uploadWorkAttachment: (
    sessionId: string,
    body: { fileName: string; mimeType: string; fileDataBase64: string },
  ) =>
    request<WorkAiAttachment>(`/work/sessions/${encodeURIComponent(sessionId)}/attachments`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteWorkAttachment: (sessionId: string, attachmentId: string) =>
    request<{ ok: boolean }>(
      `/work/sessions/${encodeURIComponent(sessionId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { method: "DELETE" },
    ),
  sections: (documentId: string) =>
    request<LegalSection[]>(`/sections?documentId=${encodeURIComponent(documentId)}`),
  search: (query: string, locale?: "ar" | "fr") => {
    const params = new URLSearchParams({ q: query });
    if (locale) params.set("locale", locale);
    return request<SearchResult[]>(`/search?${params.toString()}`);
  },
  createDocument: (body: CreateDocumentInput) =>
    request<LegalDocument>("/admin/legal-documents", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateDocument: (id: string, body: UpdateDocumentInput) =>
    request<LegalDocument>(`/admin/legal-documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteDocument: (id: string) =>
    request<{ ok: boolean }>(`/admin/legal-documents/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  createSection: (body: CreateSectionInput) =>
    request<LegalSection>("/admin/legal-sections", { method: "POST", body: JSON.stringify(body) }),
  updateSection: (id: string, body: UpdateSectionInput) =>
    request<LegalSection>(`/admin/legal-sections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteSection: (id: string) =>
    request<{ ok: boolean }>(`/admin/legal-sections/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  adminArticles: (documentId?: string) =>
    request<LegalArticle[]>(
      `/admin/legal-articles${documentId ? `?documentId=${encodeURIComponent(documentId)}` : ""}`,
    ),
  createArticle: (body: CreateArticleInput) =>
    request<LegalArticle>("/admin/legal-articles", { method: "POST", body: JSON.stringify(body) }),
  updateArticle: (id: string, body: UpdateArticleInput) =>
    request<LegalArticle>(`/admin/legal-articles/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteArticle: (id: string) =>
    request<{ ok: boolean }>(`/admin/legal-articles/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  adminUsers: () => request<AdminUser[]>("/admin/users"),
  updateAdminUser: (id: string, body: UpdateUserInput) =>
    request<AdminUser>(`/admin/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  adminConsultations: () => request<AdminConsultation[]>("/admin/consultations"),
  createAdminConsultation: (body: CreateConsultationInput) =>
    request<ConsultationSession>("/admin/consultations", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateAdminConsultation: (id: string, body: UpdateConsultationInput) =>
    request<ConsultationSession>(`/admin/consultations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteAdminConsultation: (id: string) =>
    request<{ ok: boolean }>(`/admin/consultations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  adminExperts: () => request<Expert[]>("/admin/experts"),
  createAdminExpert: (body: CreateExpertInput) =>
    request<Expert>("/admin/experts", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateAdminExpert: (id: string, body: UpdateExpertInput) =>
    request<Expert>(`/admin/experts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteAdminExpert: (id: string) =>
    request<{ ok: boolean }>(`/admin/experts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  experts: () => request<Expert[]>("/experts"),
  expert: (id: string) => request<Expert>(`/experts/${encodeURIComponent(id)}`),
  onlineExperts: () => request<Expert[]>("/experts/online"),
  startConsultation: (expertId: string, topic: string) =>
    request<{ session: ConsultationSession; expert: Expert }>("/consultations/start", {
      method: "POST",
      body: JSON.stringify({ expert_id: expertId, topic }),
    }),
  companyAccess: (workspaceId: string) =>
    request<CompanyAccess | null>(`/workspace-clients/${encodeURIComponent(workspaceId)}/external-access`),
  createCompanyAccess: (workspaceId: string, body: CompanyAccessInput) =>
    request<{ access: CompanyAccess; credentialsEmailed: boolean }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/external-access`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  updateCompanyAccess: (workspaceId: string, accessId: string, body: Partial<CompanyAccessInput>) =>
    request<CompanyAccess>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/external-access/${encodeURIComponent(accessId)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  revokeCompanyAccess: (workspaceId: string, accessId: string) =>
    request<CompanyAccess>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/external-access/${encodeURIComponent(accessId)}/revoke`,
      { method: "POST" },
    ),
  companyPortalBootstrap: (token: string) =>
    portalRequest<CompanyPortalBootstrap>("/company-portal/bootstrap", token),
  companyPortalOverview: (token: string) =>
    portalRequest<CompanyPortalOverview>("/company-portal/overview", token),
  companyPortalTaxParameters: (token: string, date: string) =>
    portalRequest<{ effectiveDate: string; items: FiscalTaxParameter[] }>(
      `/company-portal/tax-parameters?date=${encodeURIComponent(date)}`,
      token,
    ),
  companyPortalCustomers: (token: string, search = "") =>
    portalRequest<{ items: FiscalSourceParty[] }>(
      `/company-portal/customers${queryString({ search: search || undefined })}`,
      token,
    ),
  createCompanyPortalCustomer: (token: string, body: FiscalPartyInput) =>
    portalRequest<FiscalSourceParty>("/company-portal/customers", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  companyPortalSuppliers: (token: string, search = "") =>
    portalRequest<{ items: FiscalSourceParty[] }>(
      `/company-portal/suppliers${queryString({ search: search || undefined })}`,
      token,
    ),
  createCompanyPortalSupplier: (token: string, body: FiscalPartyInput) =>
    portalRequest<FiscalSourceParty>("/company-portal/suppliers", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createCompanyPortalSale: (
    token: string,
    body: { customerId: string; documentNumber: string; documentDate: string; lines: FiscalDocumentLineInput[]; notes?: string | null },
  ) => portalRequest<FiscalDocument>("/company-portal/sales", token, { method: "POST", body: JSON.stringify(body) }),
  createCompanyPortalPurchase: (
    token: string,
    body: { supplierId: string; documentNumber: string; documentDate: string; stampDuty?: number; lines: FiscalDocumentLineInput[]; notes?: string | null },
  ) => portalRequest<FiscalDocument>("/company-portal/purchases", token, { method: "POST", body: JSON.stringify(body) }),
  companyPortalSales: (token: string) =>
    portalRequest<{ items: FiscalDocument[]; total: number; limit: number }>("/company-portal/sales", token),
  companyPortalSale: (token: string, saleId: string) =>
    portalRequest<FiscalDocument>(`/company-portal/sales/${encodeURIComponent(saleId)}`, token),
  companyPortalPurchases: (token: string) =>
    portalRequest<{ items: FiscalDocument[]; total: number; limit: number }>("/company-portal/purchases", token),
  companyPortalPurchase: (token: string, purchaseId: string) =>
    portalRequest<FiscalDocument>(`/company-portal/purchases/${encodeURIComponent(purchaseId)}`, token),
  companyPortalEmployees: (
    token: string,
    page = 1,
    limit = 10,
    status?: string,
    q?: string,
    filters?: { department?: string; contractType?: string },
  ) => {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (status) params.set("status", status);
    if (q?.trim()) params.set("q", q.trim());
    if (filters?.department?.trim()) params.set("department", filters.department.trim());
    if (filters?.contractType?.trim()) params.set("contractType", filters.contractType.trim());
    return portalRequest<{ items: CompanyPortalEmployee[]; page: number; limit: number; total: number }>(
      `/company-portal/employees?${params.toString()}`,
      token,
    );
  },
  createCompanyPortalEmployee: (token: string, body: CompanyPortalEmployeeInput) =>
    portalRequest<CompanyPortalEmployee>("/company-portal/employees", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCompanyPortalEmployee: (
    token: string,
    employeeId: string,
    body: {
      [K in keyof CompanyPortalEmployeeInput]?: CompanyPortalEmployeeInput[K] | null;
    },
  ) =>
    portalRequest<CompanyPortalEmployeeDetail>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}`,
      token,
      {
        method: "PATCH",
        body: JSON.stringify(body),
      },
    ),
  companyPortalEmployee: (token: string, employeeId: string) =>
    portalRequest<{
      employee: CompanyPortalEmployeeDetail;
      absences: PortalAbsence[];
      advances: PortalAdvance[];
      payrollVariables: PortalPayrollVariable[];
      holidayWorked: PortalHolidayWorked[];
      holidayDailyRate: number;
      documents: PortalDocument[];
      modules: {
        employees: boolean;
        absences: boolean;
        advances: boolean;
        payroll: boolean;
        documents: boolean;
      };
      navigation: {
        index: number;
        total: number;
        prevId: string | null;
        nextId: string | null;
      };
    }>(`/company-portal/employees/${encodeURIComponent(employeeId)}`, token),
  companyPortalEmployeePayroll: (token: string, employeeId: string, year: number) =>
    portalRequest<PayrollYearResponse>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/payroll/${year}`,
      token,
    ),
  companyPortalEmployeePayrollMonth: (
    token: string,
    employeeId: string,
    year: number,
    month: number,
  ) =>
    portalRequest<{ year: number; month: number; payroll: PayrollMonthBreakdown }>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/payroll/${year}/${month}`,
      token,
    ),
  companyPortalEmployeeConventionAllowances: (token: string, employeeId: string) =>
    portalRequest<EmployeeConventionAllowancesResponse>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/convention-allowances`,
      token,
    ),
  companyPortalEmployeeConventionCatalogue: (
    token: string,
    employeeId: string,
    ready = true,
  ) =>
    portalRequest<{ agreementSlug: string | null; allowances: EmployeeConventionCatalogueItem[] }>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/convention-allowances/catalogue${
        ready ? "" : "?ready=false"
      }`,
      token,
    ),
  companyPortalAssignConventionAllowance: (
    token: string,
    employeeId: string,
    body: {
      allowanceKey: string;
      enabled?: boolean;
      amountOverride?: number | null;
      notes?: string | null;
    },
  ) =>
    portalRequest<EmployeeConventionAssignment>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/convention-allowances`,
      token,
      { method: "POST", body: JSON.stringify(body) },
    ),
  companyPortalRemoveConventionAllowance: (
    token: string,
    employeeId: string,
    assignmentId: string,
  ) =>
    portalRequest<{ id: string }>(
      `/company-portal/employees/${encodeURIComponent(employeeId)}/convention-allowances/${encodeURIComponent(assignmentId)}`,
      token,
      { method: "DELETE" },
    ),
  workspaceEmployeePayroll: (employeeId: string, year: number) =>
    request<PayrollYearResponse>(`/workspace-employees/${encodeURIComponent(employeeId)}/payroll/${year}`),
  createCompanyPortalAbsence: (
    token: string,
    body: {
      employeeId: string;
      startDate: string;
      endDate: string;
      absenceType?: string;
      justified?: boolean;
      reason?: string | null;
      supportingDocumentId?: string | null;
      fileName?: string;
      fileMime?: string;
      fileDataBase64?: string;
    },
  ) =>
    portalRequest<PortalAbsence>("/company-portal/absences", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCompanyPortalAbsence: (
    token: string,
    absenceId: string,
    body: {
      startDate?: string;
      endDate?: string;
      absenceType?: string;
      justified?: boolean;
      reason?: string | null;
      supportingDocumentId?: string | null;
      fileName?: string;
      fileMime?: string;
      fileDataBase64?: string;
    },
  ) =>
    portalRequest<PortalAbsence>(`/company-portal/absences/${encodeURIComponent(absenceId)}`, token, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteCompanyPortalAbsence: (token: string, absenceId: string) =>
    portalRequest<{ id: string }>(`/company-portal/absences/${encodeURIComponent(absenceId)}`, token, {
      method: "DELETE",
    }),
  companyPortalHolidays: (token: string, year?: number) =>
    portalRequest<{ items: CompanyHoliday[] }>(
      `/company-portal/holidays${year != null ? `?year=${year}` : ""}`,
      token,
    ),
  createCompanyPortalHoliday: (token: string, body: { date: string; label: string }) =>
    portalRequest<CompanyHoliday>("/company-portal/holidays", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  seedCompanyPortalHolidays: (token: string, year: number) =>
    portalRequest<{ year: number; createdCount: number; items: CompanyHoliday[] }>(
      "/company-portal/holidays/seed",
      token,
      {
        method: "POST",
        body: JSON.stringify({ year }),
      },
    ),
  updateCompanyPortalHoliday: (
    token: string,
    holidayId: string,
    body: { date?: string; label?: string },
  ) =>
    portalRequest<CompanyHoliday>(`/company-portal/holidays/${encodeURIComponent(holidayId)}`, token, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteCompanyPortalHoliday: (token: string, holidayId: string) =>
    portalRequest<{ id: string }>(`/company-portal/holidays/${encodeURIComponent(holidayId)}`, token, {
      method: "DELETE",
    }),
  createCompanyPortalHolidayWorked: (
    token: string,
    body: { employeeId: string; date: string; note?: string | null },
  ) =>
    portalRequest<PortalHolidayWorked>("/company-portal/holiday-worked", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteCompanyPortalHolidayWorked: (token: string, id: string) =>
    portalRequest<{ id: string }>(
      `/company-portal/holiday-worked/${encodeURIComponent(id)}`,
      token,
      { method: "DELETE" },
    ),
  createCompanyPortalAdvance: (
    token: string,
    body: {
      employeeId: string;
      kind?: "advance" | "loan";
      amount: number;
      date: string;
      reason?: string | null;
      installments?: number;
      monthlyInstallment?: number | null;
    },
  ) =>
    portalRequest<PortalAdvance>("/company-portal/advances", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCompanyPortalAdvance: (
    token: string,
    advanceId: string,
    body: {
      kind?: "advance" | "loan";
      amount?: number;
      date?: string;
      remainingAmount?: number;
      paidInstallments?: number;
      repaymentStatus?: "repaying" | "paid" | "cancelled";
      reason?: string | null;
      installments?: number;
      monthlyInstallment?: number | null;
    },
  ) =>
    portalRequest<PortalAdvance>(`/company-portal/advances/${encodeURIComponent(advanceId)}`, token, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteCompanyPortalAdvance: (token: string, advanceId: string) =>
    portalRequest<{ id: string }>(`/company-portal/advances/${encodeURIComponent(advanceId)}`, token, {
      method: "DELETE",
    }),
  createCompanyPortalPayrollVariable: (
    token: string,
    body: {
      employeeId: string;
      type: string;
      amount: number;
      quantity?: number | null;
      date?: string | null;
      description?: string | null;
      year?: number;
      month?: number;
    },
  ) =>
    portalRequest<PortalPayrollVariable>("/company-portal/payroll-variables", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCompanyPortalPayrollVariable: (
    token: string,
    variableId: string,
    body: {
      type?: string;
      amount?: number;
      quantity?: number | null;
      date?: string | null;
      description?: string | null;
    },
  ) =>
    portalRequest<PortalPayrollVariable>(
      `/company-portal/payroll-variables/${encodeURIComponent(variableId)}`,
      token,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  deleteCompanyPortalPayrollVariable: (token: string, variableId: string) =>
    portalRequest<{ id: string }>(
      `/company-portal/payroll-variables/${encodeURIComponent(variableId)}`,
      token,
      { method: "DELETE" },
    ),
  companyPortalDocuments: (token: string, employeeId?: string) =>
    portalRequest<{ items: PortalDocument[] }>(
      `/company-portal/documents${employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : ""}`,
      token,
    ),
  createCompanyPortalDocument: (
    token: string,
    body: {
      title: string;
      documentType?: string;
      documentCategory?: string;
      employeeId?: string | null;
      periodYear?: number | null;
      periodMonth?: number | null;
      notes?: string | null;
      fileName: string;
      fileMime?: string;
      fileDataBase64: string;
    },
  ) =>
    portalRequest<PortalDocument>("/company-portal/documents", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  fetchCompanyPortalDocumentBlob: (
    token: string,
    documentId: string,
    mode: "download" | "inline" = "download",
  ) =>
    portalFileRequest(
      `/company-portal/documents/${encodeURIComponent(documentId)}/download${mode === "inline" ? "?inline=1" : ""}`,
      token,
    ),
  portalSubmissions: (workspaceId: string) =>
    request<PortalSubmissions>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/portal-submissions`,
    ),
  portalAuditLog: (
    workspaceId: string,
    params?: {
      page?: number;
      limit?: number;
      actorType?: string;
      actionFamily?: string;
      q?: string;
      from?: string;
      to?: string;
    },
  ) => {
    const q = new URLSearchParams();
    if (params?.page) q.set("page", String(params.page));
    if (params?.limit) q.set("limit", String(params.limit));
    if (params?.actorType) q.set("actorType", params.actorType);
    if (params?.actionFamily) q.set("actionFamily", params.actionFamily);
    if (params?.q) q.set("q", params.q);
    if (params?.from) q.set("from", params.from);
    if (params?.to) q.set("to", params.to);
    const qs = q.toString();
    return request<{
      items: PortalAuditEvent[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/portal-audit${qs ? `?${qs}` : ""}`);
  },
  reviewPortalSubmission: (
    workspaceId: string,
    kind: string,
    submissionId: string,
    body: { decision: "approve" | "reject"; reviewNotes?: string | null },
  ) =>
    request<unknown>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/portal-submissions/${encodeURIComponent(kind)}/${encodeURIComponent(submissionId)}/review`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  companyPortalLogin: (email: string, password: string) =>
    publicPortalRequest<CompanyPortalLoginResult>("/company-portal/login", { email, password }),
  companyPortalChangePassword: (token: string, body: { newPassword: string }) =>
    portalRequest<{ ok: boolean; mustChangePassword: boolean }>(
      "/company-portal/change-password",
      token,
      { method: "POST", body: JSON.stringify(body) },
    ),
  companyPortalContactAccountant: (token: string, body: { message: string }) =>
    portalRequest<{ ok: boolean }>("/company-portal/contact-accountant", token, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  workspaceClients: () => request<WorkspaceClient[]>("/workspace-clients"),
  workspaceClient: (id: string) =>
    request<WorkspaceClient>(`/workspace-clients/${encodeURIComponent(id)}`),
  fiscalCatalog: () =>
    request<{
      version: string;
      legal_forms: { code: string; label: string }[];
      vat_codes: { code: string; label: string }[];
      category_codes: { code: string; label: string }[];
      withholding_natures: { code: string; label: string }[];
      tfp_activity_categories: { code: string; label: string }[];
      tcl_methods: { code: string; label: string }[];
      hotel_allocation_status: string;
    }>("/fiscal-catalog"),
  activateWorkspaceFiscal: (id: string) =>
    request<WorkspaceClient>(`/workspace-clients/${encodeURIComponent(id)}/activate-fiscal`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  workspaceVatBootstrap: (workspaceId: string) =>
    request<{
      catalog: unknown;
      company: {
        id: string;
        name: string;
        vat_status?: string | null;
        vat_code?: string | null;
        fiscal_status?: string | null;
        fiscal_regime?: string | null;
      };
      opening_credit: string;
      declarations: MonthlyVatDeclaration[];
      reference_case: {
        period: string;
        inputs: Record<string, string>;
        expected: Record<string, string>;
      };
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/vat`),
  workspaceVatPeriod: (workspaceId: string, period: string) =>
    request<MonthlyVatDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/vat/${encodeURIComponent(period)}`,
    ),
  calculateWorkspaceVat: (
    workspaceId: string,
    period: string,
    body: {
      sales_base_7?: string;
      sales_base_13?: string;
      sales_base_19?: string;
      sales_base_export_0?: string;
      purchases_local_tax?: string;
      purchases_import_tax?: string;
      opening_credit?: string;
    },
  ) =>
    request<MonthlyVatDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/vat/${encodeURIComponent(period)}/calculate`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  approveWorkspaceVat: (workspaceId: string, period: string) =>
    request<MonthlyVatDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/vat/${encodeURIComponent(period)}/approve`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  fiscalRateSchedule: () =>
    request<{
      version: string;
      effective_from: string;
      source: string;
      coverage: { rs_codes: number; rs_expected: number; complete: boolean };
      rs: Array<{ code: string; mode: string; rate: string | null; legal: string }>;
    }>("/fiscal/rate-schedule"),
  workspaceFiscalParties: (workspaceId: string) =>
    request<FiscalParty[]>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/fiscal-parties`,
    ),
  createWorkspaceFiscalParty: (
    workspaceId: string,
    body: {
      name: string;
      tax_id?: string | null;
      person_type?: "pm" | "pp";
      is_rate?: string | null;
      regime?: string | null;
      resident?: boolean;
      nr_band?: string | null;
    },
  ) =>
    request<FiscalParty>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/fiscal-parties`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  deleteWorkspaceFiscalParty: (workspaceId: string, partyId: string) =>
    request<{ ok: boolean }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/fiscal-parties/${encodeURIComponent(partyId)}`,
      { method: "DELETE" },
    ),
  workspaceRsBootstrap: (workspaceId: string) =>
    request<{
      catalog: unknown;
      company: {
        id: string;
        name: string;
        withholding_collector?: boolean;
        withholding_codes?: string[];
        fiscal_status?: string | null;
        fiscal_regime?: string | null;
      };
      parties?: FiscalParty[];
      declarations: MonthlyRsDeclaration[];
      reference_case: {
        period: string;
        inputs: { lines: MonthlyRsLine[] };
        expected: Record<string, string | number>;
      };
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/rs`),
  workspaceRsPeriod: (workspaceId: string, period: string) =>
    request<MonthlyRsDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/rs/${encodeURIComponent(period)}`,
    ),
  calculateWorkspaceRs: (
    workspaceId: string,
    period: string,
    body: { lines: MonthlyRsLine[] },
  ) =>
    request<MonthlyRsDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/rs/${encodeURIComponent(period)}/calculate`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  approveWorkspaceRs: (workspaceId: string, period: string) =>
    request<MonthlyRsDeclaration>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/rs/${encodeURIComponent(period)}/approve`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  suggestWorkspaceRs01: (workspaceId: string, period: string) =>
    request<{
      period: string;
      code: string;
      suggested_tax: string;
      wage_base?: string;
      rs01?: { code: string; suggested_tax: string };
      rs03?: { code: string; suggested_tax: string };
      employee_count: number;
      lines: Array<{ employee_id: string; name: string; irpp: string; css?: string; gross?: string }>;
      note: string;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/rs/${encodeURIComponent(period)}/suggest-rs01`,
    ),
  workspacePayrollFiscal: (workspaceId: string, period: string) =>
    request<{
      period: string;
      wage_base: string;
      rs01: { code: string; suggested_tax: string };
      rs03: { code: string; suggested_tax: string };
      employee_count: number;
      lines: Array<{ employee_id: string; name: string; gross: string; irpp: string; css: string }>;
      note: string;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/payroll-fiscal/${encodeURIComponent(period)}`,
    ),
  workspaceTfpBootstrap: (workspaceId: string) =>
    request<{
      catalog: unknown;
      company: {
        id: string;
        name: string;
        tfp_applicable?: boolean;
        tfp_activity_category?: string | null;
      };
      opening_balance: string;
      declarations: Array<{
        id: string;
        period: string;
        status: string;
        wage_base: string;
        opening_balance: string;
        result: { tax: string; debt: string; credit: string; explanation: string } | null;
      }>;
      reference_case: {
        period: string;
        inputs: { wage_base: string; rate?: string; opening_balance?: string };
        expected: Record<string, string>;
      };
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/tfp`),
  workspaceTfpPeriod: (workspaceId: string, period: string) =>
    request<{
      id: string;
      period: string;
      status: string;
      wage_base: string;
      rate: string;
      category: string;
      opening_balance: string;
      result: { tax: string; debt: string; credit: string; explanation: string } | null;
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/tfp/${encodeURIComponent(period)}`),
  calculateWorkspaceTfp: (
    workspaceId: string,
    period: string,
    body: { wage_base?: string; rate?: string; training_credit?: string },
  ) =>
    request<{
      id: string;
      period: string;
      status: string;
      wage_base: string;
      opening_balance: string;
      result: { tax: string; debt: string; credit: string; explanation: string } | null;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/tfp/${encodeURIComponent(period)}/calculate`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  approveWorkspaceTfp: (workspaceId: string, period: string) =>
    request<{
      id: string;
      period: string;
      status: string;
      wage_base: string;
      opening_balance: string;
      result: { tax: string; debt: string; credit: string; explanation: string } | null;
      locked_at?: string | null;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/tfp/${encodeURIComponent(period)}/approve`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  workspaceContributionsBootstrap: (workspaceId: string) =>
    request<{
      catalog: unknown;
      company: {
        id: string;
        name: string;
        foprolos_applicable?: boolean;
        tcl_method?: string | null;
      };
      opening_tcl_cumulative: string;
      declarations: Array<{
        id: string;
        period: string;
        status: string;
        foprolos_wage_base: string;
        tcl_ca_local: string;
        tcl_ca_export: string;
        foprolos_result: { debt: string; explanation: string } | null;
        tcl_result: { debt: string; explanation: string } | null;
        locked_at?: string | null;
      }>;
    }>(`/workspace-clients/${encodeURIComponent(workspaceId)}/contributions`),
  workspaceContributionsPeriod: (workspaceId: string, period: string) =>
    request<{
      id: string;
      period: string;
      status: string;
      foprolos_wage_base: string;
      tcl_ca_local: string;
      tcl_ca_export: string;
      foprolos_result: { debt: string; explanation: string } | null;
      tcl_result: { debt: string; explanation: string } | null;
      locked_at?: string | null;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/contributions/${encodeURIComponent(period)}`,
    ),
  calculateWorkspaceContributions: (
    workspaceId: string,
    period: string,
    body: { foprolos_wage_base?: string; tcl_ca_local?: string; tcl_ca_export?: string },
  ) =>
    request<{
      id: string;
      period: string;
      status: string;
      foprolos_wage_base: string;
      tcl_ca_local: string;
      tcl_ca_export: string;
      foprolos_result: { debt: string; explanation: string } | null;
      tcl_result: { debt: string; explanation: string } | null;
      locked_at?: string | null;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/contributions/${encodeURIComponent(period)}/calculate`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  approveWorkspaceContributions: (workspaceId: string, period: string) =>
    request<{
      id: string;
      period: string;
      status: string;
      foprolos_wage_base: string;
      tcl_ca_local: string;
      tcl_ca_export: string;
      foprolos_result: { debt: string; explanation: string } | null;
      tcl_result: { debt: string; explanation: string } | null;
      locked_at?: string | null;
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/contributions/${encodeURIComponent(period)}/approve`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  workspaceTaxParameters: (workspaceId: string, date: string) =>
    request<{ effectiveDate: string; items: FiscalTaxParameter[] }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/tax-parameters${queryString({ date })}`,
    ),
  workspaceCustomers: (workspaceId: string, search = "") =>
    request<{ items: FiscalSourceParty[] }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/customers${queryString({ search: search || undefined })}`,
    ),
  createWorkspaceCustomer: (workspaceId: string, body: FiscalPartyInput) =>
    request<FiscalSourceParty>(`/workspace-clients/${encodeURIComponent(workspaceId)}/customers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  workspaceSuppliers: (workspaceId: string, search = "") =>
    request<{ items: FiscalSourceParty[] }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/suppliers${queryString({ search: search || undefined })}`,
    ),
  createWorkspaceSupplier: (workspaceId: string, body: FiscalPartyInput) =>
    request<FiscalSourceParty>(`/workspace-clients/${encodeURIComponent(workspaceId)}/suppliers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  workspaceSales: (
    workspaceId: string,
    filters: { status?: string; documentType?: string; customerId?: string; dateFrom?: string; dateTo?: string } = {},
  ) =>
    request<{ items: FiscalDocument[]; total: number; limit: number }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/sales${queryString({ ...filters, limit: 100 })}`,
      { cache: "no-store" },
    ),
  workspaceSale: (workspaceId: string, saleId: string) =>
    request<FiscalDocument>(fiscalDocumentDetailPath(workspaceId, saleId, "sales")),
  createWorkspaceSale: (
    workspaceId: string,
    body: {
      customerId: string;
      documentNumber: string;
      documentDate: string;
      lines: FiscalDocumentLineInput[];
      notes?: string | null;
    },
  ) =>
    request<FiscalDocument>(`/workspace-clients/${encodeURIComponent(workspaceId)}/sales`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createWorkspaceSaleCreditNote: (
    workspaceId: string,
    saleId: string,
    body: { documentNumber: string; documentDate: string; lines: FiscalDocumentLineInput[]; notes?: string | null },
  ) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/sales/${encodeURIComponent(saleId)}/credit-notes`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  validateWorkspaceSale: (workspaceId: string, saleId: string) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/sales/${encodeURIComponent(saleId)}/validate`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  validateWorkspaceSaleCreditNote: (workspaceId: string, saleId: string, creditNoteId: string) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/sales/${encodeURIComponent(saleId)}/credit-notes/${encodeURIComponent(creditNoteId)}/validate`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  workspacePurchases: (
    workspaceId: string,
    filters: { status?: string; documentType?: string; supplierId?: string; dateFrom?: string; dateTo?: string } = {},
  ) =>
    request<{ items: FiscalDocument[]; total: number; limit: number }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/purchases${queryString({ ...filters, limit: 100 })}`,
      { cache: "no-store" },
    ),
  workspacePurchase: (workspaceId: string, purchaseId: string) =>
    request<FiscalDocument>(fiscalDocumentDetailPath(workspaceId, purchaseId, "purchases")),
  createWorkspacePurchase: (
    workspaceId: string,
    body: {
      supplierId: string;
      documentNumber: string;
      documentDate: string;
      stampDuty?: number;
      lines: FiscalDocumentLineInput[];
      notes?: string | null;
    },
  ) =>
    request<FiscalDocument>(`/workspace-clients/${encodeURIComponent(workspaceId)}/purchases`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  createWorkspacePurchaseCreditNote: (
    workspaceId: string,
    purchaseId: string,
    body: { documentNumber: string; documentDate: string; lines: FiscalDocumentLineInput[]; notes?: string | null },
  ) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/purchases/${encodeURIComponent(purchaseId)}/credit-notes`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  validateWorkspacePurchase: (workspaceId: string, purchaseId: string) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/purchases/${encodeURIComponent(purchaseId)}/validate`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  validateWorkspacePurchaseCreditNote: (workspaceId: string, purchaseId: string, creditNoteId: string) =>
    request<FiscalDocument>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/purchases/${encodeURIComponent(purchaseId)}/credit-notes/${encodeURIComponent(creditNoteId)}/validate`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  refreshMonthlyDeclarationSales: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/sales/refresh`,
      { method: "POST", body: JSON.stringify({ year, month }) },
    ),
  refreshMonthlyDeclarationPurchases: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/purchases/refresh`,
      { method: "POST", body: JSON.stringify({ year, month }) },
    ),
  refreshMonthlyDeclarationPayroll: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/payroll/refresh`,
      { method: "POST", body: JSON.stringify({ year, month }) },
    ),
  refreshMonthlyDeclarationSupportingSources: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/supporting-sources/refresh`,
      { method: "POST", body: JSON.stringify({ year, month }) },
    ),
  workspaceMonthlyDeclarationSnapshot: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations${queryString({ year, month })}`,
    ),
  workspaceMonthlyDeclarationHistory: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot[]>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/history${queryString({ year, month })}`,
    ),
  calculateMonthlyDeclaration: (workspaceId: string, year: number, month: number) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/calculate`,
      { method: "POST", body: JSON.stringify({ year, month }) },
    ),
  transitionMonthlyDeclaration: (
    workspaceId: string,
    declarationId: string,
    action: "review" | "validate" | "approve",
  ) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/workflow/${action}`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  generateMonthlyDeclaration: (workspaceId: string, declarationId: string) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/generate`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  createCorrectiveMonthlyDeclaration: (workspaceId: string, declarationId: string) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/corrective`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  createInternalMonthlyDeclarationRevision: (workspaceId: string, declarationId: string) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/internal-revision`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  cancelMonthlyDeclarationRevision: (workspaceId: string, declarationId: string) =>
    request<MonthlyDeclarationSnapshot>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/cancel-revision`,
      { method: "POST", body: JSON.stringify({}) },
    ),
  downloadMonthlyDeclarationArtifact: async (
    workspaceId: string,
    declarationId: string,
    kind: "xlsx" | "xml" | "pdf",
  ) => {
    const token = getToken();
    const res = await fetch(
      `${API_BASE}/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declarations/${encodeURIComponent(declarationId)}/artifacts/${kind}`,
      { headers: token ? { authorization: `Bearer ${token}` } : {} },
    );
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      throw new ApiError(payload?.error?.code || "DECLARATION_ARTIFACT_DOWNLOAD_FAILED", payload?.error?.message || "Impossible de télécharger l'artefact.");
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const disposition = res.headers.get("content-disposition") || "";
    const encodedName = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
    const quotedName = disposition.match(/filename="([^"]+)"/i)?.[1];
    anchor.download = encodedName
      ? decodeURIComponent(encodedName)
      : quotedName || `declaration-mensuelle.${kind}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
    return { ok: true };
  },
  workspaceMonthlyDeclaration: (workspaceId: string, period: string) =>
    request<{
      period: string;
      company: { id: string; name: string };
      taxes: {
        vat: { status: string; debt: string; credit: string; explanation: string | null };
        rs: { status: string; debt: string; credit: string; explanation: string | null };
        tfp: { status: string; debt: string; credit: string; explanation: string | null };
        foprolos: { status: string; debt: string; credit: string; explanation: string | null };
        tcl: { status: string; debt: string; credit: string; explanation: string | null };
      };
      totals: { total_to_pay: string; note: string };
    }>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declaration/${encodeURIComponent(period)}`,
    ),
  downloadMonthlyDeclarationExport: async (workspaceId: string, period: string) => {
    const token = getToken();
    const res = await fetch(
      `${API_BASE}/workspace-clients/${encodeURIComponent(workspaceId)}/monthly-declaration/${encodeURIComponent(period)}/export.txt`,
      { headers: token ? { authorization: `Bearer ${token}` } : {} },
    );
    if (!res.ok) throw new Error("Impossible de telecharger l'export.");
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `declaration-${period}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
    return { ok: true };
  },
  createWorkspaceClient: (body: CreateWorkspaceClientInput) =>
    request<WorkspaceClient>("/workspace-clients", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateWorkspaceClient: (id: string, body: UpdateWorkspaceClientInput) =>
    request<WorkspaceClient>(`/workspace-clients/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteWorkspaceClient: (id: string) =>
    request<{ ok: boolean }>(`/workspace-clients/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  workspaceEmployees: (workspaceId: string) =>
    request<WorkspaceEmployee[]>(`/workspace-clients/${encodeURIComponent(workspaceId)}/employees`),
  workspaceEmployee: (id: string) =>
    request<WorkspaceEmployee>(`/workspace-employees/${encodeURIComponent(id)}`),
  createWorkspaceEmployee: (workspaceId: string, body: CreateWorkspaceEmployeeInput) =>
    request<WorkspaceEmployee>(`/workspace-clients/${encodeURIComponent(workspaceId)}/employees`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateWorkspaceEmployee: (id: string, body: UpdateWorkspaceEmployeeInput) =>
    request<WorkspaceEmployee>(`/workspace-employees/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteWorkspaceEmployee: (id: string) =>
    request<{ ok: boolean }>(`/workspace-employees/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  generateEmployeePayslip: (id: string, body: GeneratePayslipInput = {}) =>
    request<{ document: WorkspaceDocument; payroll: Record<string, number | string | object> }>(
      `/workspace-employees/${encodeURIComponent(id)}/payslips`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    ),
  workspacePayrollPeriod: (workspaceId: string, year: number, month: number) =>
    request<PayrollPeriod>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/payroll-periods/${year}/${month}`,
    ),
  setWorkspacePayrollPeriodStatus: (
    workspaceId: string,
    year: number,
    month: number,
    status: PayrollPeriodStatus,
  ) =>
    request<PayrollPeriod>(
      `/workspace-clients/${encodeURIComponent(workspaceId)}/payroll-periods/${year}/${month}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      },
    ),
  workspaceFolders: (workspaceId: string) =>
    request<WorkspaceFolder[]>(`/workspace-clients/${encodeURIComponent(workspaceId)}/folders`),
  employeeConventionAllowances: (employeeId: string) =>
    request<EmployeeConventionAllowancesResponse>(
      `/workspace-employees/${encodeURIComponent(employeeId)}/convention-allowances`,
    ),
  employeeConventionCatalogue: (employeeId: string, ready = true) =>
    request<{ agreementSlug: string | null; allowances: EmployeeConventionCatalogueItem[] }>(
      `/workspace-employees/${encodeURIComponent(employeeId)}/convention-allowances/catalogue${
        ready ? "" : "?ready=false"
      }`,
    ),
  assignEmployeeConventionAllowance: (
    employeeId: string,
    body: {
      allowanceKey: string;
      enabled?: boolean;
      amountOverride?: number | null;
      notes?: string | null;
    },
  ) =>
    request<EmployeeConventionAssignment>(
      `/workspace-employees/${encodeURIComponent(employeeId)}/convention-allowances`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  updateEmployeeConventionAllowance: (
    employeeId: string,
    assignmentId: string,
    body: { enabled?: boolean; amountOverride?: number | null; notes?: string | null },
  ) =>
    request<EmployeeConventionAssignment>(
      `/workspace-employees/${encodeURIComponent(employeeId)}/convention-allowances/${encodeURIComponent(assignmentId)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  removeEmployeeConventionAllowance: (employeeId: string, assignmentId: string) =>
    request<{ ok: boolean }>(
      `/workspace-employees/${encodeURIComponent(employeeId)}/convention-allowances/${encodeURIComponent(assignmentId)}`,
      { method: "DELETE" },
    ),
  createWorkspaceFolder: (workspaceId: string, body: CreateWorkspaceFolderInput) =>
    request<WorkspaceFolder>(`/workspace-clients/${encodeURIComponent(workspaceId)}/folders`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateWorkspaceFolder: (id: string, body: UpdateWorkspaceFolderInput) =>
    request<WorkspaceFolder>(`/workspace-folders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteWorkspaceFolder: (id: string) =>
    request<{ ok: boolean }>(`/workspace-folders/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  workspaceDocuments: (workspaceIdOrContext?: unknown) => {
    const params = new URLSearchParams();
    const workspaceId = typeof workspaceIdOrContext === "string" ? workspaceIdOrContext : "";
    if (workspaceId) params.set("workspaceId", workspaceId);
    const query = params.toString();
    return request<WorkspaceDocument[]>(`/workspace-documents${query ? `?${query}` : ""}`);
  },
  createWorkspaceDocument: (body: CreateWorkspaceDocumentInput) =>
    request<WorkspaceDocument>("/workspace-documents", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateWorkspaceDocument: (id: string, body: UpdateWorkspaceDocumentInput) =>
    request<WorkspaceDocument>(`/workspace-documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  fetchWorkspaceDocumentBlob: async (id: string) => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/workspace-documents/${encodeURIComponent(id)}/download`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error("Impossible de telecharger le fichier.");
    return res.blob();
  },
  downloadWorkspaceDocument: async (id: string, fileName: string) => {
    const blob = await api.fetchWorkspaceDocumentBlob(id);
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName || "document";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.URL.revokeObjectURL(url);
    return { ok: true };
  },
  deleteWorkspaceDocument: (id: string) =>
    request<{ ok: boolean }>(`/workspace-documents/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  workspaceTasks: async () => [] as WorkspaceTask[],
  createWorkspaceTask: async (body: CreateWorkspaceTaskInput) => ({
    id: `local-task-${Date.now()}`,
    title: body.title,
    client_id: body.client_id || null,
    client: null,
    deadline: body.deadline || null,
    status: body.status,
    notes: body.notes || null,
    category: body.category,
    template_id: body.template_id || null,
    related_documents: body.related_documents || [],
    created_at: new Date().toISOString(),
  }),
  updateWorkspaceTask: async (id: string, body: UpdateWorkspaceTaskInput) => ({
    id,
    title: body.title || "",
    client_id: body.client_id || null,
    client: null,
    deadline: body.deadline || null,
    status: body.status || "todo",
    notes: body.notes || null,
    category: body.category || "general",
    template_id: body.template_id || null,
    related_documents: body.related_documents || [],
    created_at: body.created_at || new Date().toISOString(),
  }),
  deleteWorkspaceTask: async (_id: string) => ({ ok: true }),
};

