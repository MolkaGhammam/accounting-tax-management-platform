import mongoose from "mongoose";

const { Schema, model, models } = mongoose;

const dateDefaults = { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } };

const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password_hash: { type: String, required: true },
    first_name: { type: String, default: null, trim: true },
    last_name: { type: String, default: null, trim: true },
    full_name: { type: String, default: null },
    phone: { type: String, default: null, trim: true },
    job: { type: String, default: null, trim: true },
    profession: {
      type: String,
      enum: ["comptable", "avocat", "business_owner", "hr_admin", "other"],
      default: "other",
    },
    roles: { type: [String], enum: ["admin", "user"], default: ["user"] },
  },
  dateDefaults,
);

const subscriberSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    subscribed: { type: Boolean, default: false },
    trial_ends_at: { type: Date, required: true },
    subscription_ends_at: { type: Date, default: null },
  },
  dateDefaults,
);

const legalDocumentSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    doc_type: { type: String, enum: ["code", "convention"], default: "code" },
    locale: { type: String, enum: ["ar", "fr"], default: "ar", index: true },
    library_path: { type: String, default: null, index: true },
    source_file: { type: String, default: null },
    description: { type: String, default: null },
    published: { type: Boolean, default: true },
    sector: { type: String, default: null },
    status: { type: String, default: "active" },
    access_tier: { type: String, default: "subscription" },
    published_at: { type: String, default: null },
    revised_at: { type: String, default: null },
  },
  dateDefaults,
);

const legalSectionSchema = new Schema(
  {
    document_id: { type: Schema.Types.ObjectId, ref: "LegalDocument", required: true, index: true },
    parent_id: { type: Schema.Types.ObjectId, ref: "LegalSection", default: null },
    kind: { type: String, default: "chapitre" },
    number: { type: String, default: null },
    title: { type: String, required: true },
    position: { type: Number, default: 0 },
  },
  { timestamps: false },
);

const legalArticleSchema = new Schema(
  {
    document_id: { type: Schema.Types.ObjectId, ref: "LegalDocument", required: true, index: true },
    section_id: { type: Schema.Types.ObjectId, ref: "LegalSection", default: null, index: true },
    article_number: { type: String, required: true },
    content: { type: String, required: true },
    normalized_content: { type: String, default: "" },
    position: { type: Number, default: 0 },
  },
  dateDefaults,
);

legalArticleSchema.index({ article_number: "text", content: "text", normalized_content: "text" });
legalArticleSchema.index({ document_id: 1, position: 1 });

const wageTableSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    locale: { type: String, enum: ["ar", "fr"], default: "ar", index: true },
    agreement_title: { type: String, required: true, index: true },
    agreement_slug: { type: String, default: null, index: true },
    legal_document_id: {
      type: Schema.Types.ObjectId,
      ref: "LegalDocument",
      default: null,
      index: true,
    },
    table_number: { type: String, default: null, index: true },
    table_title: { type: String, default: null },
    worker_group: { type: String, default: null },
    effective_text: { type: String, default: null },
    effective_from: { type: String, default: null, index: true },
    pay_unit: {
      type: String,
      enum: ["hourly", "monthly", "mixed", "unknown"],
      default: "unknown",
      index: true,
    },
    source_file: { type: String, default: null, index: true },
    sheet_name: { type: String, default: null },
    columns: { type: [Schema.Types.Mixed], default: [] },
    rows: { type: [Schema.Types.Mixed], default: [] },
    raw_dimensions: { type: Schema.Types.Mixed, default: {} },
  },
  dateDefaults,
);

wageTableSchema.index({ title: "text", agreement_title: "text", worker_group: "text" });
wageTableSchema.index({ agreement_slug: 1, table_number: 1, worker_group: 1 });

const wageEntrySchema = new Schema(
  {
    wage_table_id: { type: Schema.Types.ObjectId, ref: "WageTable", required: true, index: true },
    agreement_title: { type: String, required: true, index: true },
    agreement_slug: { type: String, default: null, index: true },
    legal_document_id: {
      type: Schema.Types.ObjectId,
      ref: "LegalDocument",
      default: null,
      index: true,
    },
    table_number: { type: String, default: null, index: true },
    worker_group: { type: String, default: null },
    effective_from: { type: String, default: null, index: true },
    pay_unit: {
      type: String,
      enum: ["hourly", "monthly", "mixed", "unknown"],
      default: "unknown",
      index: true,
    },
    class_label: { type: String, required: true, index: true },
    value_type: { type: String, default: "الأجر", index: true },
    degree: { type: String, default: null, index: true },
    tenure_years: { type: Number, default: null },
    tenure_label: { type: String, default: null },
    seniority_label: { type: String, default: null },
    value: { type: Number, default: null, index: true },
    raw_value: { type: String, default: null },
    source_file: { type: String, default: null },
    source_row: { type: Number, default: null },
    source_col: { type: Number, default: null },
  },
  dateDefaults,
);

wageEntrySchema.index({ class_label: "text", worker_group: "text", agreement_title: "text" });
wageEntrySchema.index({
  agreement_slug: 1,
  table_number: 1,
  class_label: 1,
  degree: 1,
  value_type: 1,
});

/** Catalogue des conventions collectives (import primes-by-collective-agreement.xlsx). */
const collectiveAgreementCatalogSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, index: true },
    title: { type: String, required: true, trim: true, index: true },
    original_title: { type: String, default: null, trim: true },
    agreement_type: { type: String, default: null, trim: true },
    source_file: { type: String, default: null, trim: true },
    link_status: { type: String, default: null, trim: true },
    prime_line_count: { type: Number, default: 0 },
    review_needed_count: { type: Number, default: 0 },
    no_fixed_value_count: { type: Number, default: 0 },
    active: { type: Boolean, default: true, index: true },
  },
  dateDefaults,
);

collectiveAgreementCatalogSchema.index({ title: "text", original_title: "text", slug: "text" });

/**
 * Primes / indemnités liées à une convention collective.
 * Flags CNSS/IRPP/prorata : null = non renseigné dans le référentiel source.
 */
const agreementAllowanceSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    agreement_slug: { type: String, required: true, trim: true, index: true },
    agreement_title: { type: String, required: true, trim: true, index: true },
    original_title: { type: String, default: null, trim: true },
    agreement_type: { type: String, default: null, trim: true },
    name: { type: String, required: true, trim: true, index: true },
    chapter: { type: String, default: null, trim: true },
    chapter_title: { type: String, default: null, trim: true },
    original_value: { type: String, default: null, trim: true },
    amount_dt: { type: Number, default: null },
    rate: { type: Number, default: null },
    salary_multiplier: { type: Number, default: null },
    value_type: { type: String, default: null, trim: true, index: true },
    periodicity: { type: String, default: null, trim: true, index: true },
    value_status: { type: String, default: null, trim: true, index: true },
    needs_review: { type: Boolean, default: true, index: true },
    source_file: { type: String, default: null, trim: true },
    source_line_start: { type: Number, default: null },
    source_line_end: { type: Number, default: null },
    value_context: { type: String, default: null, trim: true },
    source_text: { type: String, default: null, trim: true },
    link_status: { type: String, default: null, trim: true },
    subject_to_cnss: { type: Boolean, default: null },
    subject_to_irpp: { type: Boolean, default: null },
    prorate_by_presence: { type: Boolean, default: null },
    effective_from: { type: String, default: null, trim: true },
    effective_to: { type: String, default: null, trim: true },
    active: { type: Boolean, default: true, index: true },
  },
  dateDefaults,
);

agreementAllowanceSchema.index({ agreement_slug: 1, name: 1 });
agreementAllowanceSchema.index({
  name: "text",
  agreement_title: "text",
  chapter_title: "text",
});

/**
 * Primes de convention activées pour un salarié (sans resaisie mensuelle).
 * Le montant peut être forcé via amount_override ; sinon calcul catalogue.
 */
const employeeAgreementAllowanceSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employee_id: { type: Schema.Types.ObjectId, ref: "WorkspaceEmployee", required: true, index: true },
    agreement_slug: { type: String, required: true, trim: true, index: true },
    allowance_key: { type: String, required: true, trim: true, index: true },
    enabled: { type: Boolean, default: true, index: true },
    amount_override: { type: Number, default: null },
    notes: { type: String, default: null, trim: true },
    source: { type: String, enum: ["external_portal", "internal"], default: "internal" },
  },
  dateDefaults,
);
employeeAgreementAllowanceSchema.index(
  { employee_id: 1, allowance_key: 1 },
  { unique: true },
);

const expertSchema = new Schema(
  {
    name: { type: String, required: true },
    title: { type: String, required: true },
    avatar_initials: { type: String, required: true },
    image_url: { type: String, default: "" },
    location: { type: String, default: "" },
    specialties: { type: [String], default: [] },
    languages: { type: [String], default: [] },
    years_experience: { type: Number, default: 0 },
    rating: { type: Number, default: 0 },
    online: { type: Boolean, default: false },
    response_time_minutes: { type: Number, default: 5 },
    consultation_methods: { type: [String], default: ["call", "chat"] },
    bio: { type: String, default: "" },
    files: [
      {
        title: { type: String, required: true },
        type: { type: String, required: true },
        size: { type: String, required: true },
      },
    ],
  },
  dateDefaults,
);

const consultationSessionSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    expert_id: { type: Schema.Types.ObjectId, ref: "Expert", required: true, index: true },
    topic: { type: String, default: "urgent" },
    status: {
      type: String,
      enum: ["requested", "active", "completed", "cancelled"],
      default: "active",
    },
    started_at: { type: Date, default: Date.now },
    messages: {
      type: [
        {
          sender: { type: String, enum: ["user", "expert", "system"], default: "system" },
          body: String,
          created_at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  dateDefaults,
);

const workAiSessionSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", default: null },
    locale: { type: String, enum: ["ar", "fr"], default: "ar" },
    mode: { type: String, default: "free" },
    context_source: { type: String, default: "auto" },
    facts: { type: String, default: "" },
    sources: {
      type: [
        {
          type: { type: String, enum: ["document", "section", "article"], required: true },
          id: { type: Schema.Types.ObjectId, required: true },
        },
      ],
      default: [],
    },
    title: { type: String, required: true },
    summary: { type: String, default: "" },
    status: { type: String, enum: ["active", "archived"], default: "active", index: true },
    message_count: { type: Number, default: 0 },
    last_message_at: { type: Date, default: Date.now, index: true },
    archived_at: { type: Date, default: null },
    delete_after: { type: Date, default: null, index: true },
  },
  dateDefaults,
);

workAiSessionSchema.index({ user_id: 1, status: 1, last_message_at: -1 });
workAiSessionSchema.index({ workspace_id: 1, user_id: 1, status: 1 });

const workAiEventSchema = new Schema(
  {
    session_id: { type: Schema.Types.ObjectId, ref: "WorkAiSession", required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", default: null },
    type: {
      type: String,
      enum: ["user_message", "assistant_message", "tool", "citation", "action", "error"],
      required: true,
    },
    role: { type: String, enum: ["user", "assistant", "system"], required: true },
    body: { type: String, default: "" },
    request_id: { type: String, default: null },
    payload: { type: Schema.Types.Mixed, default: null },
    delete_after: { type: Date, default: null, index: true },
  },
  dateDefaults,
);

workAiEventSchema.index({ session_id: 1, user_id: 1, created_at: 1 });

const workAiAttachmentSchema = new Schema(
  {
    session_id: { type: Schema.Types.ObjectId, ref: "WorkAiSession", required: true, index: true },
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", default: null },
    file_name: { type: String, required: true },
    file_mime: { type: String, required: true },
    file_size: { type: Number, required: true },
    file_data: { type: Buffer, default: null },
    checksum_sha256: { type: String, required: true, index: true },
    parse_status: {
      type: String,
      enum: ["processing", "completed", "needs_ocr", "failed"],
      default: "processing",
    },
    parser_version: { type: String, default: null },
    extracted_text: { type: String, default: "" },
    text_length: { type: Number, default: 0 },
    chunks: { type: [Schema.Types.Mixed], default: [] },
    chunk_count: { type: Number, default: 0 },
    page_count: { type: Number, default: null },
    paragraph_count: { type: Number, default: null },
    sheet_count: { type: Number, default: null },
    cell_count: { type: Number, default: null },
    parse_warnings: { type: [String], default: [] },
    ocr_provider: { type: String, default: null },
    ocr_model: { type: String, default: null },
    ocr_confidence: { type: Number, default: null },
    ocr_language: { type: String, default: null },
    ocr_applied_at: { type: Date, default: null },
    error_code: { type: String, default: null },
    error_message: { type: String, default: null },
    delete_after: { type: Date, default: null, index: true },
  },
  dateDefaults,
);

workAiAttachmentSchema.index({ session_id: 1, user_id: 1, created_at: -1 });
workAiAttachmentSchema.index({ session_id: 1, user_id: 1, checksum_sha256: 1 });

const workspaceClientSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true, trim: true },
    kind: {
      type: String,
      enum: ["individual", "company", "case", "office", "other"],
      default: "company",
      index: true,
    },
    email: { type: String, default: null, trim: true },
    phone: { type: String, default: null, trim: true },
    identifier: { type: String, default: null, trim: true },
    commercial_name: { type: String, default: null, trim: true },
    matricule_fiscal: { type: String, default: null, trim: true },
    fiscal_regime: { type: String, default: null, trim: true },
    taxpayer_kind: { type: String, enum: ["moral", "physical", null], default: null },
    vat_code: { type: String, default: null, trim: true },
    category_code: { type: String, default: null, trim: true },
    address_street: { type: String, default: null, trim: true },
    postal_code: { type: String, default: null, trim: true },
    city: { type: String, default: null, trim: true },
    governorate: { type: String, default: null, trim: true },
    activity_label: { type: String, default: null, trim: true },
    activity_code: { type: String, default: null, trim: true },
    activity_start_date: { type: String, default: null, trim: true },
    activity_end_date: { type: String, default: null, trim: true },
    follow_up_start: { type: String, default: null, trim: true },
    rne_number: { type: String, default: null, trim: true },
    fiscal_status: { type: String, enum: ["draft", "active"], default: "draft", index: true },
    withholding_collector: { type: Boolean, default: false },
    withholding_codes: { type: [String], default: [] },
    tfp_applicable: { type: Boolean, default: false },
    tfp_activity_category: { type: String, default: null, trim: true },
    tfp_exemption_ref: { type: String, default: null, trim: true },
    foprolos_applicable: { type: Boolean, default: false },
    tcl_method: {
      type: String,
      enum: ["turnover", "admin_price", "income_tax", null],
      default: null,
    },
    hotel_applicable: { type: Boolean, default: false },
    hotel_allocation_status: { type: String, default: "RULE_UNCONFIRMED", trim: true },
    license_applicable: { type: Boolean, default: false },
    stamp_applicable: { type: Boolean, default: false },
    consumption_applicable: { type: Boolean, default: false },
    prorata_current: { type: String, default: null, trim: true },
    prorata_previous: { type: String, default: null, trim: true },
    vat_status: {
      type: String,
      enum: ["subject", "not_subject", "partial", "unknown", null],
      default: "unknown",
    },
    bank_accounts: { type: String, default: null, trim: true },
    accounting_exercise: { type: String, default: null, trim: true },
    accounting_year_start: { type: String, default: null, trim: true },
    accounting_year_end: { type: String, default: null, trim: true },
    share_capital: { type: Number, default: null },
    cnss_employer_number: { type: String, default: null, trim: true },
    legal_representative_name: { type: String, default: null, trim: true },
    legal_representative_role: { type: String, default: null, trim: true },
    legal_representative_identifier: { type: String, default: null, trim: true },
    legal_representative_phone: { type: String, default: null, trim: true },
    legal_representative_email: { type: String, default: null, trim: true },
    accountant_name: { type: String, default: null, trim: true },
    accountant_firm: { type: String, default: null, trim: true },
    accountant_phone: { type: String, default: null, trim: true },
    accountant_email: { type: String, default: null, trim: true },
    fiscal_year_archive: { type: String, default: null, trim: true },
    file_status: {
      type: String,
      enum: ["active", "suspended", "closed", null],
      default: "active",
      index: true,
    },
    member_user_ids: [{ type: Schema.Types.ObjectId, ref: "User" }],
    notes: { type: String, default: null, trim: true },
    status: { type: String, enum: ["active", "archived"], default: "active", index: true },
    legal_form: { type: String, default: null, trim: true },
    sector: { type: String, default: null, trim: true },
    country: { type: String, default: "Tunisie", trim: true },
    location: { type: String, default: null, trim: true },
    employee_count: { type: Number, default: null },
    collective_agreement: { type: String, default: null, trim: true },
    collective_agreement_slug: { type: String, default: null, trim: true, index: true },
    accident_rate: { type: Number, default: null },
    legal_field: { type: String, default: null, trim: true },
    weekly_hours: { type: String, default: null, trim: true },
    working_hours_per_day: { type: Number, default: null },
    rest_day: { type: String, default: null, trim: true },
    contact_name: { type: String, default: null, trim: true },
    case_type: { type: String, default: null, trim: true },
    case_status: { type: String, default: null, trim: true },
    court: { type: String, default: null, trim: true },
    tags: { type: [String], default: [] },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  dateDefaults,
);

workspaceClientSchema.index(
  { user_id: 1, matricule_fiscal: 1 },
  { unique: true, partialFilterExpression: { matricule_fiscal: { $type: "string" } } },
);

workspaceClientSchema.index({
  name: "text",
  identifier: "text",
  sector: "text",
  collective_agreement: "text",
  commercial_name: "text",
  matricule_fiscal: "text",
  cnss_employer_number: "text",
  tags: "text",
});

const workspaceEmployeeSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceClient",
      required: true,
      index: true,
    },
    first_name: { type: String, required: true, trim: true },
    last_name: { type: String, required: true, trim: true },
    employee_number: { type: String, default: null, trim: true },
    cin: { type: String, default: null, trim: true },
    passport_number: { type: String, default: null, trim: true },
    birth_date: { type: String, default: null, trim: true },
    birth_place: { type: String, default: null, trim: true },
    nationality: { type: String, default: null, trim: true },
    address: { type: String, default: null, trim: true },
    phone: { type: String, default: null, trim: true },
    email: { type: String, default: null, trim: true },
    job_title: { type: String, default: null, trim: true },
    category: { type: String, default: null, trim: true },
    department: { type: String, default: null, trim: true },
    work_location: { type: String, default: null, trim: true },
    manager_name: { type: String, default: null, trim: true },
    contract_type: { type: String, default: null, trim: true },
    start_date: { type: String, default: null, trim: true },
    end_date: { type: String, default: null, trim: true },
    leave_reason: { type: String, default: null, trim: true },
    pay_unit: { type: String, enum: ["monthly", "hourly", "daily"], default: "monthly" },
    base_salary: { type: Number, default: null },
    allowances_total: { type: Number, default: null },
    advances: { type: Number, default: null },
    other_deductions: { type: Number, default: null },
    work_days_per_month: { type: Number, default: null },
    hours_per_month: { type: Number, default: null },
    weekly_hours: { type: Number, default: null },
    payment_method: { type: String, default: null, trim: true },
    bank_name: { type: String, default: null, trim: true },
    rib: { type: String, default: null, trim: true },
    iban: { type: String, default: null, trim: true },
    cnss_number: { type: String, default: null, trim: true },
    tax_identifier: { type: String, default: null, trim: true },
    marital_status: { type: String, default: null, trim: true },
    is_head_of_family: { type: Boolean, default: false },
    children_count: { type: Number, default: 0 },
    dependent_children_count: { type: Number, default: 0 },
    student_children_count: { type: Number, default: 0 },
    disabled_children_count: { type: Number, default: 0 },
    dependent_parents_count: { type: Number, default: 0 },
    disabled_person: { type: Boolean, default: false },
    sector_regime: { type: String, default: null, trim: true },
    collective_agreement_id: { type: String, default: null, trim: true },
    collective_agreement_title: { type: String, default: null, trim: true },
    collective_agreement_slug: { type: String, default: null, trim: true },
    wage_table_id: { type: String, default: null, trim: true },
    class_label: { type: String, default: null, trim: true },
    degree: { type: String, default: null, trim: true },
    seniority_years: { type: Number, default: null },
    accident_rate: { type: Number, default: null },
    status: {
      type: String,
      enum: ["active", "suspended", "left"],
      default: "active",
      index: true,
    },
    notes: { type: String, default: null, trim: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  dateDefaults,
);

workspaceEmployeeSchema.index({
  first_name: "text",
  last_name: "text",
  employee_number: "text",
  cin: "text",
  cnss_number: "text",
  job_title: "text",
  category: "text",
  collective_agreement_title: "text",
});

const workspaceFolderSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceClient",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: null, trim: true },
  },
  dateDefaults,
);

const workspaceDocumentSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceClient",
      required: true,
      index: true,
    },
    folder_id: { type: Schema.Types.ObjectId, ref: "WorkspaceFolder", default: null, index: true },
    employee_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceEmployee",
      default: null,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    document_type: { type: String, default: "professional-document", trim: true },
    document_category: {
      type: String,
      enum: ["general", "invoice", "receipt", "contract", "justification", "other"],
      default: "general",
      index: true,
    },
    status: { type: String, enum: ["draft", "review", "final"], default: "draft", index: true },
    processing_status: {
      type: String,
      enum: ["uploaded", "pending_review", "approved", "rejected"],
      default: "uploaded",
      index: true,
    },
    period_year: { type: Number, default: null },
    period_month: { type: Number, default: null },
    uploaded_by_type: {
      type: String,
      enum: ["user", "external_portal"],
      default: "user",
      index: true,
    },
    external_access_id: {
      type: Schema.Types.ObjectId,
      ref: "ExternalCompanyAccess",
      default: null,
      index: true,
    },
    reviewed_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: null, trim: true },
    notes: { type: String, default: null, trim: true },
    file_name: { type: String, default: null, trim: true },
    file_mime: { type: String, default: null, trim: true },
    file_size: { type: Number, default: 0 },
    file_data: { type: Buffer, default: null },
    monthly_declaration_id: {
      type: Schema.Types.ObjectId,
      ref: "MonthlyDeclaration",
      default: null,
      index: true,
    },
    artifact_type: {
      type: String,
      enum: ["xml", "xlsx", "pdf"],
      default: null,
      index: true,
    },
    artifact_version: { type: Number, default: null },
    snapshot_sha256: { type: String, default: null, trim: true },
    artifact_sha256: { type: String, default: null, trim: true },
    artifact_generated_at: { type: Date, default: null },
  },
  dateDefaults,
);

workspaceDocumentSchema.index({ title: "text", document_type: "text", file_name: "text" });
workspaceDocumentSchema.index({ workspace_id: 1, processing_status: 1, created_at: -1 });
workspaceDocumentSchema.index(
  { workspace_id: 1, monthly_declaration_id: 1, artifact_type: 1, artifact_version: 1 },
  { unique: true, partialFilterExpression: { monthly_declaration_id: { $type: "objectId" }, artifact_type: { $type: "string" } } },
);

const externalCompanyAccessSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    created_by_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    token_hash: { type: String, required: true, unique: true, select: false },
    access_token: { type: String, default: null, select: false },
    login_email: { type: String, default: null, lowercase: true, trim: true, index: true },
    password_hash: { type: String, default: null, select: false },
    must_change_password: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "disabled", "revoked"], default: "active" },
    permissions: { type: [String], default: [] },
    // Null identifies access records created before fiscal entry permissions existed.
    fiscal_permissions_configured_at: { type: Date, default: null },
    expires_at: { type: Date, default: null },
    last_access_at: { type: Date, default: null },
    last_login_at: { type: Date, default: null },
    last_ip: { type: String, default: null },
    last_user_agent: { type: String, default: null },
    revoked_at: { type: Date, default: null },
    revoked_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  dateDefaults,
);
externalCompanyAccessSchema.index(
  { workspace_id: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
externalCompanyAccessSchema.index(
  { login_email: 1 },
  { unique: true, partialFilterExpression: { status: "active", login_email: { $type: "string" } } },
);

const auditEventSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    actor_type: { type: String, enum: ["user", "external_access", "system"], required: true },
    actor_id: { type: Schema.Types.ObjectId, required: true },
    action: { type: String, required: true },
    entity_type: { type: String, required: true },
    entity_id: { type: Schema.Types.ObjectId, required: true },
    previous_value: { type: Schema.Types.Mixed, default: null },
    new_value: { type: Schema.Types.Mixed, default: null },
    ip: { type: String, default: null },
    user_agent: { type: String, default: null },
  },
  dateDefaults,
);
auditEventSchema.index({ workspace_id: 1, created_at: -1 });

const REVIEW_STATUSES = ["pending_review", "approved", "rejected", "applied_to_payroll"];

const absenceRecordSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employee_id: { type: Schema.Types.ObjectId, ref: "WorkspaceEmployee", required: true, index: true },
    external_access_id: {
      type: Schema.Types.ObjectId,
      ref: "ExternalCompanyAccess",
      default: null,
      index: true,
    },
    start_date: { type: String, required: true, trim: true },
    end_date: { type: String, required: true, trim: true },
    absence_type: {
      type: String,
      enum: ["sick", "unjustified", "authorized", "other"],
      default: "other",
    },
    justified: { type: Boolean, default: false },
    reason: { type: String, default: null, trim: true },
    supporting_document_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceDocument",
      default: null,
    },
    source: { type: String, enum: ["external_portal", "internal"], default: "external_portal" },
    review_status: { type: String, enum: REVIEW_STATUSES, default: "pending_review", index: true },
    reviewed_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: null, trim: true },
  },
  dateDefaults,
);
absenceRecordSchema.index({ workspace_id: 1, employee_id: 1, start_date: 1 });

const payrollPeriodSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    year: { type: Number, required: true },
    month: { type: Number, required: true, min: 1, max: 12 },
    status: { type: String, enum: ["open", "closed", "locked"], default: "open", index: true },
    opened_at: { type: Date, default: Date.now },
    closed_at: { type: Date, default: null },
    locked_at: { type: Date, default: null },
    /*
     * Immutable aggregate of the final payslips at the instant the period is
     * locked. It is intentionally Mixed: it is an audit snapshot, not a
     * second payroll-calculation model.
     */
    fiscal_snapshot: { type: Schema.Types.Mixed, default: null },
  },
  dateDefaults,
);
payrollPeriodSchema.index({ workspace_id: 1, year: 1, month: 1 }, { unique: true });

const payrollVariableSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employee_id: { type: Schema.Types.ObjectId, ref: "WorkspaceEmployee", required: true, index: true },
    payroll_period_id: {
      type: Schema.Types.ObjectId,
      ref: "PayrollPeriod",
      default: null,
      index: true,
    },
    external_access_id: {
      type: Schema.Types.ObjectId,
      ref: "ExternalCompanyAccess",
      default: null,
      index: true,
    },
    type: {
      type: String,
      enum: [
        "bonus",
        "deduction",
        "allowance",
        "prime",
        "other",
        "transport",
        "meal",
        "performance",
        "eid",
        "other_allowance",
        "occasional",
        "overtime",
        "overtime_25",
        "overtime_50",
        "overtime_75",
        "rappel",
        "salary_increase",
        "regularisation",
        "regularisation_deduction",
      ],
      default: "other",
    },
    amount: { type: Number, required: true },
    quantity: { type: Number, default: null },
    date: { type: String, default: null, trim: true },
    description: { type: String, default: null, trim: true },
    /** Période cible pour rappel / régularisation (YYYY-MM). */
    reference_period: { type: String, default: null, trim: true },
    source: { type: String, enum: ["external_portal", "internal"], default: "external_portal" },
    review_status: { type: String, enum: REVIEW_STATUSES, default: "pending_review", index: true },
    reviewed_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: null, trim: true },
  },
  dateDefaults,
);
payrollVariableSchema.index({ workspace_id: 1, employee_id: 1, created_at: -1 });

const salaryAdvanceSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employee_id: { type: Schema.Types.ObjectId, ref: "WorkspaceEmployee", required: true, index: true },
    external_access_id: {
      type: Schema.Types.ObjectId,
      ref: "ExternalCompanyAccess",
      default: null,
      index: true,
    },
    kind: { type: String, enum: ["advance", "loan"], default: "advance", index: true },
    operation_number: { type: Number, default: 1 },
    amount: { type: Number, required: true },
    date: { type: String, required: true, trim: true },
    reason: { type: String, default: null, trim: true },
    document_id: { type: Schema.Types.ObjectId, ref: "WorkspaceDocument", default: null },
    installments: { type: Number, default: 1 },
    paid_installments: { type: Number, default: 0 },
    monthly_installment: { type: Number, default: null },
    remaining_amount: { type: Number, default: null },
    repayment_status: {
      type: String,
      enum: ["repaying", "paid", "cancelled"],
      default: "repaying",
      index: true,
    },
    payroll_period_id: { type: Schema.Types.ObjectId, ref: "PayrollPeriod", default: null },
    payroll_variable_id: { type: Schema.Types.ObjectId, ref: "PayrollVariable", default: null },
    source: { type: String, enum: ["external_portal", "internal"], default: "external_portal" },
    review_status: { type: String, enum: REVIEW_STATUSES, default: "pending_review", index: true },
    reviewed_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: null, trim: true },
  },
  dateDefaults,
);
salaryAdvanceSchema.index({ workspace_id: 1, employee_id: 1, created_at: -1 });

const companyHolidaySchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    date: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    code: { type: String, default: null, trim: true, index: true },
    source: { type: String, enum: ["manual", "seed"], default: "manual" },
  },
  dateDefaults,
);
companyHolidaySchema.index({ workspace_id: 1, date: 1 }, { unique: true });

const holidayWorkedRecordSchema = new Schema(
  {
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    owner_user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    employee_id: { type: Schema.Types.ObjectId, ref: "WorkspaceEmployee", required: true, index: true },
    external_access_id: {
      type: Schema.Types.ObjectId,
      ref: "ExternalCompanyAccess",
      default: null,
      index: true,
    },
    date: { type: String, required: true, trim: true },
    note: { type: String, default: null, trim: true },
    source: { type: String, enum: ["external_portal", "internal"], default: "external_portal" },
    review_status: { type: String, enum: REVIEW_STATUSES, default: "pending_review", index: true },
    reviewed_by_user_id: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewed_at: { type: Date, default: null },
    review_notes: { type: String, default: null, trim: true },
  },
  dateDefaults,
);
holidayWorkedRecordSchema.index({ workspace_id: 1, employee_id: 1, date: 1 }, { unique: true });

const customerFiscalDocumentSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["vat_suspension", "exemption", "other"],
      required: true,
    },

    reference: {
      type: String,
      default: null,
      trim: true,
    },

    valid_from: {
      type: String,
      default: null,
      trim: true,
    },

    valid_to: {
      type: String,
      default: null,
      trim: true,
    },

    notes: {
      type: String,
      default: null,
      trim: true,
    },
  },
  {
    _id: true,
    timestamps: false,
  },
);
const workspaceCustomerSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    workspace_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceClient",
      required: true,
      index: true,
    },
     
    customer_code: {
      type: String,
      default: null,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },

    tax_identifier: {
      type: String,
      default: null,
      trim: true,
    },

    entity_type: {
      type: String,
      enum: ["company", "individual"],
      default: "company",
    },

    residency: {
      type: String,
      enum: ["resident", "non_resident"],
      default: "resident",
    },

    country: {
      type: String,
      default: "Tunisie",
      trim: true,
    },

    vat_status: {
      type: String,
      enum: ["subject", "not_subject", "partial", "unknown"],
      default: "unknown",
    },

   fiscal_regime: {
  type: String,
  default: null,
  trim: true,
},

fiscal_documents: {
  type: [customerFiscalDocumentSchema],
  default: [],
},



    address: {
      type: String,
      default: null,
      trim: true,
    },

    phone: {
      type: String,
      default: null,
      trim: true,
    },

    email: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
    },
   
    notes: {
      type: String,
      default: null,
      trim: true,
    },
  
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
      index: true,
    },
  },
  dateDefaults,
);
workspaceCustomerSchema.index({
  customer_code: "text",
  name: "text",
  tax_identifier: "text",
  email: "text",
});

workspaceCustomerSchema.index({
  workspace_id: 1,
  status: 1,
  name: 1,
});

workspaceCustomerSchema.index({
  workspace_id: 1,
  tax_identifier: 1,
});


const supplierFiscalDocumentSchema =
  new Schema(
    {
      type: {
        type: String,
        enum: [
          "vat_suspension",
          "exemption",
          "other",
        ],
        required: true,
      },

      reference: {
        type: String,
        default: null,
        trim: true,
      },

      valid_from: {
        type: String,
        default: null,
        trim: true,
      },

      valid_to: {
        type: String,
        default: null,
        trim: true,
      },

      notes: {
        type: String,
        default: null,
        trim: true,
      },
    },
    {
      _id: true,
      timestamps: false,
    },
  );

  const workspaceSupplierSchema =
  new Schema(
    {
      user_id: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      workspace_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceClient",
        required: true,
        index: true,
      },

      supplier_code: {
        type: String,
        default: null,
        trim: true,
      },

      name: {
        type: String,
        required: true,
        trim: true,
      },

      tax_identifier: {
        type: String,
        default: null,
        trim: true,
      },

      entity_type: {
        type: String,
        enum: [
          "company",
          "individual",
        ],
        default: "company",
      },

      residency: {
        type: String,
        enum: [
          "resident",
          "non_resident",
        ],
        default: "resident",
      },

      country: {
        type: String,
        default: "Tunisie",
        trim: true,
      },

      vat_status: {
        type: String,
        enum: [
          "subject",
          "not_subject",
          "partial",
          "unknown",
        ],
        default: "unknown",
      },

      fiscal_regime: {
        type: String,
        default: null,
        trim: true,
      },

      fiscal_documents: {
        type: [
          supplierFiscalDocumentSchema
        ],
        default: [],
      },

      address: {
        type: String,
        default: null,
        trim: true,
      },

      phone: {
        type: String,
        default: null,
        trim: true,
      },

      email: {
        type: String,
        default: null,
        lowercase: true,
        trim: true,
      },

      notes: {
        type: String,
        default: null,
        trim: true,
      },

      status: {
        type: String,
        enum: [
          "active",
          "inactive",
        ],
        default: "active",
        index: true,
      },
    },
    dateDefaults,
  );

  workspaceSupplierSchema.index({
  supplier_code: "text",
  name: "text",
  tax_identifier: "text",
  email: "text",
});

workspaceSupplierSchema.index({
  workspace_id: 1,
  status: 1,
  name: 1,
});

workspaceSupplierSchema.index({
  workspace_id: 1,
  tax_identifier: 1,
});


const monthlyDeclarationAnomalySchema =
  new Schema(
    {
      code: {
        type: String,
        required: true,
        trim: true,
      },

      severity: {
        type: String,
        enum: [
          "info",
          "warning",
          "blocking",
        ],
        default: "warning",
      },

      section: {
        type: String,
        default: null,
        trim: true,
      },

      source: {
        type: String,
        default: null,
        trim: true,
      },

      title: {
        type: String,
        default: null,
        trim: true,
      },

      message: {
        type: String,
        required: true,
        trim: true,
      },

      details: {
        type: Schema.Types.Mixed,
        default: {},
      },

      corrective_action: {
        type: Schema.Types.Mixed,
        default: null,
      },

      deduplication_key: {
        type: String,
        default: null,
        trim: true,
      },

      resolved: {
        type: Boolean,
        default: false,
      },

      resolved_at: {
        type: Date,
        default: null,
      },

      resolved_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
    },
    {
      _id: true,
      timestamps: false,
    },
  );

  const monthlySalesSourceSchema =
  new Schema(
    {
      sale_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceSale",
        required: true,
      },

      document_type: {
        type: String,
        enum: [
          "invoice",
          "credit_note",
        ],
        required: true,
      },

      document_number: {
        type: String,
        required: true,
        trim: true,
      },

      document_date: {
        type: String,
        required: true,
        trim: true,
      },

      source_version: {
        type: Number,
        default: 0,
      },

      source_updated_at: {
        type: Date,
        default: null,
      },

      source_validated_at: {
        type: Date,
        default: null,
      },

      total_ht: {
        type: Number,
        default: 0,
      },

      total_vat: {
        type: Number,
        default: 0,
      },

      total_fodec: {
        type: Number,
        default: 0,
      },

      stamp_duty: {
        type: Number,
        default: 0,
      },

      total_ttc: {
        type: Number,
        default: 0,
      },

      /*
       * Immutable per-line fiscal evidence.  The declaration engine verifies
       * the dated parameter recorded at validation time; it must not rebuild
       * this evidence from a mutable sales document later.
       */
      fiscal_lines: {
        type: [Schema.Types.Mixed],
        default: [],
      },

      fiscal_metadata: {
        type: Schema.Types.Mixed,
        default: null,
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );

  const monthlyVatSummarySchema =
  new Schema(
    {
      vat_rate: {
        type: Number,
        required: true,
      },

      base_ht: {
        type: Number,
        default: 0,
      },

      vat_amount: {
        type: Number,
        default: 0,
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );


  const monthlyFiscalNatureSummarySchema =
  new Schema(
    {
      fiscal_nature: {
        type: String,
        enum: [
          "normal",
          "exempt",
          "suspension",
          "export",
        ],
        required: true,
      },

      base_ht: {
        type: Number,
        default: 0,
      },

      fodec_amount: {
        type: Number,
        default: 0,
      },

      vat_amount: {
        type: Number,
        default: 0,
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  ); 

  const monthlySalesSnapshotSchema =
  new Schema(
    {
      calculated_at: {
        type: Date,
        default: null,
      },

      period_start: {
        type: String,
        required: true,
      },

      period_end_exclusive: {
        type: String,
        required: true,
      },

      document_count: {
        type: Number,
        default: 0,
      },

      invoice_count: {
        type: Number,
        default: 0,
      },

      credit_note_count: {
        type: Number,
        default: 0,
      },

      net_ht: {
        type: Number,
        default: 0,
      },

      net_fodec: {
        type: Number,
        default: 0,
      },

      net_vat: {
        type: Number,
        default: 0,
      },

      net_total_before_stamp: {
        type: Number,
        default: 0,
      },

      stamp_summary: {
        invoice_stamp_duty: {
          type: Number,
          default: 0,
        },

        credit_note_stamp_duty: {
          type: Number,
          default: 0,
        },
      },

      vat_summary: {
        type: [
          monthlyVatSummarySchema
        ],
        default: [],
      },

      fiscal_nature_summary: {
        type: [
          monthlyFiscalNatureSummarySchema
        ],
        default: [],
      },

      source_documents: {
        type: [
          monthlySalesSourceSchema
        ],
        default: [],
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );

  const monthlyDeclarationSchema =
  new Schema(
    {
      user_id: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      workspace_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceClient",
        required: true,
        index: true,
      },

      year: {
        type: Number,
        required: true,
        min: 2000,
        max: 2100,
      },

      month: {
        type: Number,
        required: true,
        min: 1,
        max: 12,
      },

      /*
       * Original = première déclaration.
       * Rectifying = déclaration rectificative.
       */
      declaration_type: {
        type: String,
        enum: [
          "original",
          "internal_revision",
          "rectifying",
        ],
        default: "original",
        required: true,
      },

      /*
       * Original     -> 0
       * 1ère rectif. -> 1
       * 2ème rectif. -> 2
       * etc.
       */
      revision_number: {
        type: Number,
        default: 0,
        min: 0,
        required: true,
      },

      based_on_declaration_id: {
        type: Schema.Types.ObjectId,
        ref: "MonthlyDeclaration",
        default: null,
      },

      /*
       * Workflow demandé :
       *
       * draft
       * → calculated
       * → review
       * → validated
       * → approved
       * → generated
       */
      status: {
        type: String,
        enum: [
          "draft",
          "calculated",
          "review",
          "validated",
          "approved",
          "generated",
          "superseded",
          "corrective",
          "cancelled",
        ],
        default: "draft",
        required: true,
        index: true,
      },

      /*
       * ------------------------
       * SOURCES / SNAPSHOTS
       * ------------------------
       *
       * Sales existe déjà et est structuré.
       *
       * Les autres blocs seront figés
       * lorsque nous les développerons.
       * On ne leur invente pas une structure.
       */
      company_snapshot: {
  type: Schema.Types.Mixed,
  default: null,
},

mandate_snapshot: {
  type: Schema.Types.Mixed,
  default: null,
},
      sales_snapshot: {
        type: monthlySalesSnapshotSchema,
        default: null,
      },

      payroll_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      purchases_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      payments_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      opening_vat_credit_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      /*
       * Résultat futur du moteur fiscal :
       * TVA, TCL, FODEC, retenues,
       * TFP/FOPROLOS, etc.
       *
       * Pas encore de formule ici.
       */
      tax_calculation_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      /*
       * Récapitulatif / montant final dû.
       * Sa structure sera définie avec
       * le vrai moteur de déclaration.
       */
      recap_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      /*
       * Carte immuable ID _Champs -> valeur typée utilisée pour l'export.
       * Elle est construite à partir de tax_calculation_snapshot, jamais
       * recalculée dans le générateur XLSX/XML.
       */
      field_map_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      anomalies: {
        type: [
          monthlyDeclarationAnomalySchema
        ],
        default: [],
      },

      /*
       * ------------------------
       * WORKFLOW
       * ------------------------
       */

      calculated_at: {
        type: Date,
        default: null,
      },

      calculated_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      reviewed_at: {
        type: Date,
        default: null,
      },

      reviewed_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      validated_at: {
        type: Date,
        default: null,
      },

      validated_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      approved_at: {
        type: Date,
        default: null,
      },

      approved_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      generated_at: {
        type: Date,
        default: null,
      },

      generated_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      /* Generation, official filing and payment are deliberately distinct. */
      filing_status: {
        type: String,
        enum: ["not_filed", "filed"],
        default: "not_filed",
        required: true,
      },
      filing_snapshot: { type: Schema.Types.Mixed, default: null },
      filed_at: { type: Date, default: null },
      filed_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
      payment_status: {
        type: String,
        enum: ["unknown", "pending", "paid"],
        default: "unknown",
        required: true,
      },
      payment_snapshot: { type: Schema.Types.Mixed, default: null },
      paid_at: { type: Date, default: null },

      /*
       * Snapshot du JSON envoyé plus tard
       * au générateur field_map /
       * fill_declaration.py.
       */
      generation_snapshot: {
        type: Schema.Types.Mixed,
        default: null,
      },

      metadata: {
        type: Schema.Types.Mixed,
        default: {},
      },
    },
    dateDefaults,
  );


  monthlyDeclarationSchema.pre(
  "validate",
  function validateMonthlyDeclaration(next) {
    if (
      this.declaration_type === "original"
    ) {
      if (this.revision_number !== 0) {
        return next(
          new Error(
            "MONTHLY_DECLARATION_ORIGINAL_REVISION_MUST_BE_ZERO",
          ),
        );
      }

      this.based_on_declaration_id =
        null;
    }

    if (["internal_revision", "rectifying"].includes(this.declaration_type)) {
      if (
        !Number.isInteger(
          this.revision_number,
        ) ||
        this.revision_number < 1
      ) {
        return next(
          new Error(
            "MONTHLY_DECLARATION_RECTIFYING_REVISION_REQUIRED",
          ),
        );
      }

      if (
        !this.based_on_declaration_id
      ) {
        return next(
          new Error(
            "MONTHLY_DECLARATION_BASE_REQUIRED",
          ),
        );
      }
    }

    return next();
  },
); 
  monthlyDeclarationSchema.index(
  {
    workspace_id: 1,
    year: 1,
    month: 1,
    revision_number: 1,
  },
  {
    unique: true,
  },
);

monthlyDeclarationSchema.index({
  workspace_id: 1,
  year: 1,
  month: 1,
  status: 1,
});

monthlyDeclarationSchema.index({
  user_id: 1,
  workspace_id: 1,
  status: 1,
});
const saleLineSchema = new Schema(
  {
    description: {
      type: String,
      required: true,
      trim: true,
    },

    quantity: {
      type: Number,
      required: true,
      min: 0,
    },

    unit_price_ht: {
      type: Number,
      required: true,
      min: 0,
    },

    discount_rate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    fiscal_nature: {
      type: String,
      enum: [
        "normal",
        "exempt",
        "suspension",
        "export",
      ],
      default: "normal",
    },

    vat_rate_code: {
  type: String,
  default: null,
  trim: true,
},

    vat_rate: {
      type: Number,
      default: 0,
      min: 0,
    },

    fodec_eligible: {
      type: Boolean,
      default: false,
    },
    
    fodec_code: {
  type: String,
  default: null,
  trim: true,
},

    fodec_rate: {
      type: Number,
      default: 0,
      min: 0,
    },

    total_ht: {
      type: Number,
      default: 0,
      min: 0,
    },

    vat_amount: {
      type: Number,
      default: 0,
      min: 0,
    },

    fodec_amount: {
      type: Number,
      default: 0,
      min: 0,
    },

    total_ttc: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    _id: true,
    timestamps: false,
  },
);

const saleFiscalDocumentSnapshotSchema = new Schema(
  {
    type: {
      type: String,
      enum: [
        "vat_suspension",
        "exemption",
        "other",
      ],
      required: true,
    },

    reference: {
      type: String,
      default: null,
    },

    valid_from: {
      type: String,
      default: null,
    },

    valid_to: {
      type: String,
      default: null,
    },

    notes: {
      type: String,
      default: null,
    },
  },
  {
    _id: false,
    timestamps: false,
  },
);
const saleCustomerSnapshotSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    customer_code: {
      type: String,
      default: null,
    },

    tax_identifier: {
      type: String,
      default: null,
    },

    entity_type: {
      type: String,
      default: null,
    },

    residency: {
      type: String,
      default: null,
    },

    country: {
      type: String,
      default: null,
    },

    vat_status: {
      type: String,
      default: null,
    },

    fiscal_regime: {
      type: String,
      default: null,
    },
    fiscal_documents: {
  type: [saleFiscalDocumentSnapshotSchema],
  default: [],
},
  },
  {
    _id: false,
    timestamps: false,
  },
  
);

const workspaceSaleSchema = new Schema(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    workspace_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceClient",
      required: true,
      index: true,
    },

    customer_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceCustomer",
      required: true,
      index: true,
    },

    document_type: {
      type: String,
      enum: ["invoice", "credit_note"],
      default: "invoice",
      required: true,
    },

    original_sale_id: {
      type: Schema.Types.ObjectId,
      ref: "WorkspaceSale",
      default: null,
    },

    document_number: {
      type: String,
      required: true,
      trim: true,
    },

    document_date: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },

    status: {
      type: String,
      enum: [
        "draft",
        "validated",
        "cancelled",
      ],
      default: "draft",
      index: true,
    },

    customer_snapshot: {
      type: saleCustomerSnapshotSchema,
      default: null,
    },

    lines: {
      type: [saleLineSchema],
      default: [],
    },

    total_ht: {
      type: Number,
      default: 0,
    },

    total_fodec: {
      type: Number,
      default: 0,
    },

    total_vat: {
      type: Number,
      default: 0,
    },

    stamp_duty: {
      type: Number,
      default: 0,
    },

    total_ttc: {
      type: Number,
      default: 0,
    },

    vat_summary: {
      type: [
        {
          vat_rate: Number,
          base_ht: Number,
          vat_amount: Number,
        },
      ],
      default: [],
    },

    notes: {
      type: String,
      default: null,
      trim: true,
    },

    validated_at: {
      type: Date,
      default: null,
    },

    validated_by: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    cancelled_at: {
      type: Date,
      default: null,
    },

    cancelled_by: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  dateDefaults,
);

workspaceSaleSchema.index({
  workspace_id: 1,
  document_date: -1,
});

workspaceSaleSchema.index({
  workspace_id: 1,
  status: 1,
  document_date: -1,
});

workspaceSaleSchema.index({
  workspace_id: 1,
  customer_id: 1,
  document_date: -1,
});

workspaceSaleSchema.index(
   {
    workspace_id: 1,
    document_type: 1,
    document_number: 1,
  },
  {
    unique: true,
  },
);

const purchaseLineSchema =
  new Schema(
    {
      description: {
        type: String,
        required: true,
        trim: true,
      },

      quantity: {
        type: Number,
        required: true,
        min: 0,
      },

      unit_price_ht: {
        type: Number,
        required: true,
        min: 0,
      },

      discount_rate: {
        type: Number,
        default: 0,
        min: 0,
        max: 100,
      },

      fiscal_nature: {
        type: String,
        enum: [
          "normal",
          "exempt",
          "suspension",
          "import",
          "other",
        ],
        default: "normal",
      },

      vat_rate_code: {
        type: String,
        default: null,
        trim: true,
      },

      vat_rate: {
        type: Number,
        default: 0,
        min: 0,
      },

      fodec_eligible: {
        type: Boolean,
        default: false,
      },

      fodec_code: {
        type: String,
        default: null,
        trim: true,
      },

      fodec_rate: {
        type: Number,
        default: 0,
        min: 0,
      },

      /*
       * La TVA figurant sur une facture fournisseur ne prouve pas le droit
       * à déduction. La décision et sa catégorie de présentation sont donc
       * explicitement portées par chaque ligne.
       */
      vat_deductibility: {
        type: String,
        enum: ["unknown", "deductible", "non_deductible"],
        default: "unknown",
      },

      vat_deduction_category: {
        type: String,
        enum: [
          "unknown",
          "immovable",
          "equipment_local",
          "equipment_import",
          "other_local",
          "other_import",
        ],
        default: "unknown",
      },

      vat_deductibility_reference: {
        type: String,
        default: null,
        trim: true,
        maxlength: 500,
      },

      total_ht: {
        type: Number,
        default: 0,
        min: 0,
      },

      fodec_amount: {
        type: Number,
        default: 0,
        min: 0,
      },

      vat_amount: {
        type: Number,
        default: 0,
        min: 0,
      },

      total_ttc: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    {
      _id: true,
      timestamps: false,
    },
  );

const purchaseFiscalDocumentSnapshotSchema =
  new Schema(
    {
      type: {
        type: String,
        enum: [
          "vat_suspension",
          "exemption",
          "other",
        ],
        required: true,
      },

      reference: {
        type: String,
        default: null,
        trim: true,
      },

      valid_from: {
        type: String,
        default: null,
        trim: true,
      },

      valid_to: {
        type: String,
        default: null,
        trim: true,
      },

      notes: {
        type: String,
        default: null,
        trim: true,
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );

  const purchaseSupplierSnapshotSchema =
  new Schema(
    {
      name: {
        type: String,
        required: true,
        trim: true,
      },

      supplier_code: {
        type: String,
        default: null,
        trim: true,
      },

      tax_identifier: {
        type: String,
        default: null,
        trim: true,
      },

      entity_type: {
        type: String,
        enum: [
          "company",
          "individual",
        ],
        default: "company",
      },

      residency: {
        type: String,
        enum: [
          "resident",
          "non_resident",
        ],
        default: "resident",
      },

      country: {
        type: String,
        default: "Tunisie",
        trim: true,
      },

      vat_status: {
        type: String,
        enum: [
          "subject",
          "not_subject",
          "partial",
          "unknown",
        ],
        default: "unknown",
      },

      fiscal_regime: {
        type: String,
        default: null,
        trim: true,
      },

      fiscal_documents: {
        type: [
          purchaseFiscalDocumentSnapshotSchema
        ],
        default: [],
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );


  const purchaseVatSummarySchema =
  new Schema(
    {
      vat_rate: {
        type: Number,
        required: true,
        min: 0,
      },

      base_ht: {
        type: Number,
        default: 0,
      },

      vat_amount: {
        type: Number,
        default: 0,
      },
    },
    {
      _id: false,
      timestamps: false,
    },
  );


  const workspacePurchaseSchema =
  new Schema(
    {
      user_id: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      workspace_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceClient",
        required: true,
        index: true,
      },

      supplier_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceSupplier",
        required: true,
        index: true,
      },

      /*
       * invoice     = facture fournisseur
       * credit_note = avoir fournisseur
       */
      document_type: {
        type: String,
        enum: [
          "invoice",
          "credit_note",
        ],
        default: "invoice",
        required: true,
      },

      /*
       * Utilisé uniquement pour
       * un avoir fournisseur.
       */
      original_purchase_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspacePurchase",
        default: null,
      },

      /*
       * Numéro figurant sur le
       * document fournisseur.
       */
      document_number: {
        type: String,
        required: true,
        trim: true,
      },

      document_date: {
        type: String,
        required: true,
        trim: true,
        index: true,
      },

      status: {
        type: String,
        enum: [
          "draft",
          "validated",
          "cancelled",
        ],
        default: "draft",
        index: true,
      },

      /*
       * Profil fournisseur figé.
       */
      supplier_snapshot: {
        type:
          purchaseSupplierSnapshotSchema,

        default: null,
      },

      lines: {
        type: [
          purchaseLineSchema
        ],
        default: [],
      },

      total_ht: {
        type: Number,
        default: 0,
        min: 0,
      },

      total_fodec: {
        type: Number,
        default: 0,
        min: 0,
      },

      total_vat: {
        type: Number,
        default: 0,
        min: 0,
      },

      /*
       * On stocke le montant présent
       * sur le document.
       *
       * Son traitement fiscal final
       * viendra du moteur.
       */
      stamp_duty: {
        type: Number,
        default: 0,
        min: 0,
      },

      /*
       * Montant recopié de la facture fournisseur.
       * Distinct du timbre dû par l'entreprise sur ses propres ventes.
       */
      stamp_duty_supported: {
        type: Number,
        default: 0,
        min: 0,
      },

      total_ttc: {
        type: Number,
        default: 0,
        min: 0,
      },

      vat_summary: {
        type: [
          purchaseVatSummarySchema
        ],
        default: [],
      },

      notes: {
        type: String,
        default: null,
        trim: true,
      },

      validated_at: {
        type: Date,
        default: null,
      },

      validated_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      cancelled_at: {
        type: Date,
        default: null,
      },

      cancelled_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      metadata: {
        type: Schema.Types.Mixed,
        default: {},
      },
    },
    dateDefaults,
  );


  workspacePurchaseSchema.index({
  workspace_id: 1,
  document_date: -1,
});

workspacePurchaseSchema.index({
  workspace_id: 1,
  status: 1,
  document_date: -1,
});

workspacePurchaseSchema.index({
  workspace_id: 1,
  supplier_id: 1,
  document_date: -1,
});


workspacePurchaseSchema.index(
  {
    workspace_id: 1,
    supplier_id: 1,
    document_type: 1,
    document_number: 1,
  },
  {
    unique: true,
  },
);



const supplierPaymentSchema =
  new Schema(
    {
      user_id: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
        index: true,
      },

      workspace_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceClient",
        required: true,
        index: true,
      },

      supplier_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspaceSupplier",
        required: true,
        index: true,
      },

      /*
       * Facture fournisseur payée.
       *
       * Une facture peut avoir plusieurs
       * paiements partiels.
       */
      purchase_id: {
        type: Schema.Types.ObjectId,
        ref: "WorkspacePurchase",
        required: true,
        index: true,
      },

      payment_date: {
        type: String,
        required: true,
        trim: true,
        index: true,
      },

      /*
       * Montant TTC concerné
       * par ce paiement.
       */
      amount_ttc: {
        type: Number,
        required: true,
        min: 0,
      },

      payment_method: {
        type: String,
        enum: [
          "cash",
          "bank_transfer",
          "cheque",
          "card",
          "bill_of_exchange",
          "other",
        ],
        required: true,
      },

      payment_reference: {
        type: String,
        default: null,
        trim: true,
      },

      /*
       * Nature fiscale du paiement.
       *
       * Exemples/règles exactes seront
       * configurés plus tard.
       */
      fiscal_nature_code: {
        type: String,
        default: null,
        trim: true,
      },

      /*
       * ----------------------------
       * RETENUE À LA SOURCE
       * ----------------------------
       *
       * Ces valeurs seront remplies
       * par le moteur fiscal.
       *
       * Jamais calculées directement
       * par le frontend.
       */
      withholding_parameter_code: {
        type: String,
        default: null,
        trim: true,
      },

      withholding_rate: {
        type: Number,
        default: 0,
        min: 0,
      },

      withholding_base: {
        type: Number,
        default: 0,
        min: 0,
      },

      withholding_amount: {
        type: Number,
        default: 0,
        min: 0,
      },

      /*
       * Ce sera plus tard :
       *
       * amount TTC
       * - retenue applicable
       *
       * Mais aucune formule ici.
       */
      net_paid_amount: {
        type: Number,
        default: 0,
        min: 0,
      },

      status: {
        type: String,
        enum: [
          "draft",
          "validated",
          "cancelled",
        ],
        default: "draft",
        required: true,
        index: true,
      },

      notes: {
        type: String,
        default: null,
        trim: true,
      },

      validated_at: {
        type: Date,
        default: null,
      },

      validated_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      cancelled_at: {
        type: Date,
        default: null,
      },

      cancelled_by: {
        type: Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },

      metadata: {
        type: Schema.Types.Mixed,
        default: {},
      },
    },
    dateDefaults,
  );



  supplierPaymentSchema.index({
  workspace_id: 1,
  payment_date: -1,
});

supplierPaymentSchema.index({
  workspace_id: 1,
  supplier_id: 1,
  payment_date: -1,
});

supplierPaymentSchema.index({
  workspace_id: 1,
  purchase_id: 1,
  payment_date: -1,
});

supplierPaymentSchema.index({
  workspace_id: 1,
  status: 1,
  payment_date: -1,
});




const taxParameterSchema = new Schema(
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      index: true,
    },

    category: {
      type: String,
      enum: [
        "vat",
        "fodec",
        "stamp_duty",
        "tcl",
        "withholding",
        "tfp",
        "foprolos",
        "other",
      ],
      required: true,
      index: true,
    },

    label: {
      type: String,
      required: true,
      trim: true,
    },

    calculation_type: {
      type: String,
      enum: [
        "percentage",
        "fixed_amount",
      ],
      required: true,
    },

    rate_percent: {
      type: Number,
      default: null,
      min: 0,
    },

    amount_tnd: {
      type: Number,
      default: null,
      min: 0,
    },

    effective_from: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },

    effective_to: {
      type: String,
      default: null,
      trim: true,
      index: true,
    },

    active: {
      type: Boolean,
      default: true,
      index: true,
    },

    source_reference: {
      type: String,
      default: null,
      trim: true,
    },

    metadata: {
      type: Schema.Types.Mixed,
      default: {},
    },
  },
  dateDefaults,
);

taxParameterSchema.pre(
  "validate",
  function validateTaxParameter(next) {
    if (
      this.effective_to &&
      this.effective_from &&
      this.effective_to <
        this.effective_from
    ) {
      return next(
        new Error(
          "TAX_PARAMETER_INVALID_DATE_RANGE",
        ),
      );
    }

    if (
      this.calculation_type ===
      "percentage"
    ) {
      if (
        !Number.isFinite(
          this.rate_percent,
        )
      ) {
        return next(
          new Error(
            "TAX_PARAMETER_RATE_REQUIRED",
          ),
        );
      }

      this.amount_tnd = null;
    }

    if (
      this.calculation_type ===
      "fixed_amount"
    ) {
      if (
        !Number.isFinite(
          this.amount_tnd,
        )
      ) {
        return next(
          new Error(
            "TAX_PARAMETER_AMOUNT_REQUIRED",
          ),
        );
      }

      this.rate_percent = null;
    }

    return next();
  },
);

taxParameterSchema.index(
  {
    code: 1,
    effective_from: 1,
  },
  {
    unique: true,
  },
);

taxParameterSchema.index({
  category: 1,
  active: 1,
  effective_from: -1,
});


export const User = models.User || model("User", userSchema);
export const Subscriber = models.Subscriber || model("Subscriber", subscriberSchema);
export const LegalDocument = models.LegalDocument || model("LegalDocument", legalDocumentSchema);
export const LegalSection = models.LegalSection || model("LegalSection", legalSectionSchema);
export const LegalArticle = models.LegalArticle || model("LegalArticle", legalArticleSchema);
export const WageTable = models.WageTable || model("WageTable", wageTableSchema);
export const WageEntry = models.WageEntry || model("WageEntry", wageEntrySchema);
export const CollectiveAgreementCatalog =
  models.CollectiveAgreementCatalog ||
  model("CollectiveAgreementCatalog", collectiveAgreementCatalogSchema);
export const AgreementAllowance =
  models.AgreementAllowance || model("AgreementAllowance", agreementAllowanceSchema);
export const EmployeeAgreementAllowance =
  models.EmployeeAgreementAllowance ||
  model("EmployeeAgreementAllowance", employeeAgreementAllowanceSchema);
export const Expert = models.Expert || model("Expert", expertSchema);
export const ConsultationSession =
  models.ConsultationSession || model("ConsultationSession", consultationSessionSchema);
export const WorkAiSession = models.WorkAiSession || model("WorkAiSession", workAiSessionSchema);
export const WorkAiEvent = models.WorkAiEvent || model("WorkAiEvent", workAiEventSchema);
export const WorkAiAttachment =
  models.WorkAiAttachment || model("WorkAiAttachment", workAiAttachmentSchema);
const taxProfileVersionSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    valid_from: { type: String, required: true, trim: true },
    valid_to: { type: String, default: null, trim: true },
    taxpayer_kind: { type: String, enum: ["moral", "physical", null], default: null },
    fiscal_regime: { type: String, enum: ["reel", "forfaitaire", null], default: null },
    vat_status: { type: String, enum: ["subject", "not_subject", "partial", "unknown"], default: "unknown" },
    prorata_current: { type: String, default: null, trim: true },
    prorata_previous: { type: String, default: null, trim: true },
    withholding_collector: { type: Boolean, default: false },
    withholding_codes: { type: [String], default: [] },
    tfp_applicable: { type: Boolean, default: false },
    tfp_activity_category: { type: String, default: null, trim: true },
    tfp_exemption_ref: { type: String, default: null, trim: true },
    foprolos_applicable: { type: Boolean, default: false },
    tcl_method: { type: String, enum: ["turnover", "admin_price", "income_tax", null], default: null },
    hotel_applicable: { type: Boolean, default: false },
    hotel_allocation_status: { type: String, default: "RULE_UNCONFIRMED" },
    license_applicable: { type: Boolean, default: false },
    stamp_applicable: { type: Boolean, default: false },
    consumption_applicable: { type: Boolean, default: false },
    coverage: { type: String, enum: ["partial", "complete"], default: "partial" },
    status: { type: String, enum: ["draft", "approved"], default: "draft" },
    approved_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approved_at: { type: Date, default: null },
  },
  dateDefaults,
);

const companyEstablishmentSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    code: { type: Number, required: true, default: 0 },
    name: { type: String, required: true, trim: true },
    street: { type: String, default: null, trim: true },
    postal_code: { type: String, default: null, trim: true },
    city: { type: String, default: null, trim: true },
    governorate: { type: String, default: null, trim: true },
    municipality: { type: String, default: null, trim: true },
    activity_start: { type: String, default: null, trim: true },
    activity_end: { type: String, default: null, trim: true },
    built_surface: { type: String, default: null, trim: true },
    unbuilt_surface: { type: String, default: null, trim: true },
    hotel_class: { type: String, default: null, trim: true },
    license_cat1: { type: Number, default: 0 },
    license_cat2: { type: Number, default: 0 },
    license_cat3: { type: Number, default: 0 },
    is_quarry: { type: Boolean, default: false },
  },
  dateDefaults,
);

const openingBalanceSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, unique: true },
    period: { type: String, default: null, trim: true },
    reference: { type: String, default: null, trim: true },
    vat_credit: { type: String, default: "0.000", trim: true },
    vat_credit_confirmed_zero: { type: Boolean, default: false },
    tfp_balance: { type: String, default: "0.000", trim: true },
    tfp_confirmed_zero: { type: Boolean, default: false },
    tcl_cumulative: { type: String, default: "0.000", trim: true },
    tcl_confirmed_zero: { type: Boolean, default: false },
    proof_note: { type: String, default: null, trim: true },
  },
  dateDefaults,
);

const monthlyVatDeclarationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    period: { type: String, required: true, trim: true },
    status: { type: String, enum: ["draft", "calculated", "approved"], default: "draft" },
    sales_base_7: { type: String, default: "0.000" },
    sales_base_13: { type: String, default: "0.000" },
    sales_base_19: { type: String, default: "0.000" },
    sales_base_export_0: { type: String, default: "0.000" },
    purchases_local_tax: { type: String, default: "0.000" },
    purchases_import_tax: { type: String, default: "0.000" },
    opening_credit: { type: String, default: "0.000" },
    opening_credit_source: { type: String, default: null, trim: true },
    prorata_current: { type: String, default: null, trim: true },
    result: { type: Schema.Types.Mixed, default: null },
    calculated_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    calculated_at: { type: Date, default: null },
    locked_at: { type: Date, default: null },
  },
  dateDefaults,
);
monthlyVatDeclarationSchema.index({ user_id: 1, workspace_id: 1, period: 1 }, { unique: true });

const monthlyRsLineSchema = new Schema(
  {
    code: { type: String, required: true, trim: true },
    base: { type: String, default: "0.000", trim: true },
    rate: { type: String, default: null, trim: true },
    tax: { type: String, default: null, trim: true },
    beneficiary_is: { type: String, default: null, trim: true },
    nr_band: { type: String, default: null, trim: true },
    party_id: { type: String, default: null, trim: true },
  },
  { _id: false },
);

const monthlyRsDeclarationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    period: { type: String, required: true, trim: true },
    status: { type: String, enum: ["draft", "calculated", "approved"], default: "draft" },
    lines: { type: [monthlyRsLineSchema], default: [] },
    result: { type: Schema.Types.Mixed, default: null },
    calculated_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    calculated_at: { type: Date, default: null },
    locked_at: { type: Date, default: null },
  },
  dateDefaults,
);
monthlyRsDeclarationSchema.index({ user_id: 1, workspace_id: 1, period: 1 }, { unique: true });

const monthlyTfpDeclarationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    period: { type: String, required: true, trim: true },
    status: { type: String, enum: ["draft", "calculated", "approved"], default: "draft" },
    wage_base: { type: String, default: "0.000" },
    training_credit: { type: String, default: "0.000" },
    rate: { type: String, default: "0.01" },
    category: { type: String, enum: ["industry", "other"], default: "other" },
    opening_balance: { type: String, default: "0.000" },
    result: { type: Schema.Types.Mixed, default: null },
    calculated_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    calculated_at: { type: Date, default: null },
    locked_at: { type: Date, default: null },
  },
  dateDefaults,
);
monthlyTfpDeclarationSchema.index({ user_id: 1, workspace_id: 1, period: 1 }, { unique: true });

export const WorkspaceClient =
  models.WorkspaceClient || model("WorkspaceClient", workspaceClientSchema);
export const TaxProfileVersion =
  models.TaxProfileVersion || model("TaxProfileVersion", taxProfileVersionSchema);
export const CompanyEstablishment =
  models.CompanyEstablishment || model("CompanyEstablishment", companyEstablishmentSchema);
export const OpeningBalance =
  models.OpeningBalance || model("OpeningBalance", openingBalanceSchema);
export const MonthlyVatDeclaration =
  models.MonthlyVatDeclaration || model("MonthlyVatDeclaration", monthlyVatDeclarationSchema);
export const MonthlyRsDeclaration =
  models.MonthlyRsDeclaration || model("MonthlyRsDeclaration", monthlyRsDeclarationSchema);
export const MonthlyTfpDeclaration =
  models.MonthlyTfpDeclaration || model("MonthlyTfpDeclaration", monthlyTfpDeclarationSchema);

const monthlyContributionDeclarationSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    period: { type: String, required: true, trim: true },
    status: { type: String, enum: ["draft", "calculated", "approved"], default: "draft" },
    foprolos_wage_base: { type: String, default: "0.000" },
    foprolos_result: { type: Schema.Types.Mixed, default: null },
    tcl_ca_local: { type: String, default: "0.000" },
    tcl_ca_export: { type: String, default: "0.000" },
    tcl_result: { type: Schema.Types.Mixed, default: null },
    calculated_by: { type: Schema.Types.ObjectId, ref: "User", default: null },
    calculated_at: { type: Date, default: null },
    locked_at: { type: Date, default: null },
  },
  dateDefaults,
);
monthlyContributionDeclarationSchema.index({ user_id: 1, workspace_id: 1, period: 1 }, { unique: true });

export const MonthlyContributionDeclaration =
  models.MonthlyContributionDeclaration ||
  model("MonthlyContributionDeclaration", monthlyContributionDeclarationSchema);

const fiscalPartySchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    workspace_id: { type: Schema.Types.ObjectId, ref: "WorkspaceClient", required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    tax_id: { type: String, default: null, trim: true, maxlength: 40 },
    person_type: { type: String, enum: ["pm", "pp"], default: "pm" },
    is_rate: { type: String, enum: ["10", "20", "35", "40"], default: null },
    regime: { type: String, enum: ["reel", "forfait"], default: null },
    resident: { type: Boolean, default: true },
    nr_band: { type: String, enum: ["15", "20"], default: null },
    notes: { type: String, default: null, trim: true, maxlength: 500 },
  },
  dateDefaults,
);
fiscalPartySchema.index({ user_id: 1, workspace_id: 1, name: 1 });

export const FiscalParty = models.FiscalParty || model("FiscalParty", fiscalPartySchema);

export const WorkspaceEmployee =
  models.WorkspaceEmployee || model("WorkspaceEmployee", workspaceEmployeeSchema);
export const WorkspaceFolder =
  models.WorkspaceFolder || model("WorkspaceFolder", workspaceFolderSchema);
export const WorkspaceDocument =
  models.WorkspaceDocument || model("WorkspaceDocument", workspaceDocumentSchema);
export const ExternalCompanyAccess =
  models.ExternalCompanyAccess || model("ExternalCompanyAccess", externalCompanyAccessSchema);
export const AuditEvent = models.AuditEvent || model("AuditEvent", auditEventSchema);
export const AbsenceRecord = models.AbsenceRecord || model("AbsenceRecord", absenceRecordSchema);
export const PayrollPeriod = models.PayrollPeriod || model("PayrollPeriod", payrollPeriodSchema);
export const PayrollVariable =
  models.PayrollVariable || model("PayrollVariable", payrollVariableSchema);
export const SalaryAdvance = models.SalaryAdvance || model("SalaryAdvance", salaryAdvanceSchema);
export const CompanyHoliday =
  models.CompanyHoliday || model("CompanyHoliday", companyHolidaySchema);
export const HolidayWorkedRecord =
  models.HolidayWorkedRecord || model("HolidayWorkedRecord", holidayWorkedRecordSchema);

export const WorkspaceCustomer =
  models.WorkspaceCustomer ||
  model("WorkspaceCustomer", workspaceCustomerSchema);

  export const WorkspaceSupplier =
  models.WorkspaceSupplier ||
  model(
    "WorkspaceSupplier",
    workspaceSupplierSchema,
  );

  export const WorkspaceSale =
  models.WorkspaceSale ||
  model(
    "WorkspaceSale",
    workspaceSaleSchema,
  );

  export const WorkspacePurchase =
  models.WorkspacePurchase ||
  model(
    "WorkspacePurchase",
    workspacePurchaseSchema,
  );


  export const MonthlyDeclaration =
  models.MonthlyDeclaration ||
  model(
    "MonthlyDeclaration",
    monthlyDeclarationSchema,
  );
export const TaxParameter =
  models.TaxParameter ||
  model(
    "TaxParameter",
    taxParameterSchema,
  );

  export const SupplierPayment =
  models.SupplierPayment ||
  model(
    "SupplierPayment",
    supplierPaymentSchema,
  );
