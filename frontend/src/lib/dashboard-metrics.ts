import type { WorkspaceClient } from "@/lib/api";

export type DashboardMetrics = {
  activeCompanies: number;
  archivedCompanies: number;
  totalEmployees: number;
  incompleteCompanies: number;
  individuals: number;
  cases: number;
  other: number;
  totalActive: number;
};

/** Fiscal edit step: 2 identity, 3 regime, 4 opening, 5 activation */
export type FiscalEditStep = 2 | 3 | 4 | 5;

export type CompletionFieldDef = {
  key: string;
  get: (w: WorkspaceClient) => unknown;
  critical?: boolean;
  /** Step in CompanyFiscalSteps where the field is edited */
  step: FiscalEditStep;
  /** DOM focus id suffix: fiscal-field-{focus} */
  focus: string;
};

export type MissingFieldDetail = {
  key: string;
  step: FiscalEditStep;
  focus: string;
  critical: boolean;
};

export type AttentionItem = {
  workspace: WorkspaceClient;
  completion: number;
  missingCount: number;
  reasons: string[];
  missing: MissingFieldDetail[];
};

export const COMPANY_COMPLETION_FIELDS: CompletionFieldDef[] = [
  { key: "name", get: (w) => w.name, critical: true, step: 2, focus: "name" },
  { key: "legal_form", get: (w) => w.legal_form, critical: true, step: 2, focus: "legal_form" },
  {
    key: "matricule_fiscal",
    get: (w) => w.matricule_fiscal,
    critical: true,
    step: 2,
    focus: "matricule_fiscal",
  },
  { key: "vat_code", get: (w) => w.vat_code, critical: true, step: 2, focus: "vat_code" },
  {
    key: "category_code",
    get: (w) => w.category_code,
    critical: true,
    step: 2,
    focus: "category_code",
  },
  {
    key: "fiscal_regime",
    get: (w) =>
      w.fiscal_regime === "reel" || w.fiscal_regime === "forfaitaire" ? w.fiscal_regime : null,
    critical: true,
    step: 2,
    focus: "fiscal_regime",
  },
  {
    key: "sector",
    get: (w) => w.activity_label || w.sector || w.legal_field,
    step: 2,
    focus: "activity_label",
  },
  {
    key: "location",
    get: (w) =>
      [w.address_street, w.postal_code, w.city].filter(Boolean).join(", ") || w.location,
    step: 2,
    focus: "address_street",
  },
  {
    key: "vat_status",
    get: (w) => (w.vat_status && w.vat_status !== "unknown" ? w.vat_status : null),
    critical: true,
    step: 3,
    focus: "vat_status",
  },
  {
    key: "accounting",
    get: (w) => w.accounting_exercise || w.accounting_year_start || w.opening_balance?.period,
    step: 4,
    focus: "opening_period",
  },
  {
    key: "fiscal_status",
    get: (w) => (w.fiscal_status === "active" ? w.fiscal_status : null),
    critical: true,
    step: 5,
    focus: "activation",
  },
  {
    key: "cnss_employer_number",
    get: (w) => w.cnss_employer_number,
    critical: true,
    step: 5,
    focus: "cnss_employer_number",
  },
  {
    key: "legal_representative_name",
    get: (w) => w.legal_representative_name,
    critical: true,
    step: 5,
    focus: "legal_representative_name",
  },
  {
    key: "employee_count",
    get: (w) => (w.employee_count != null ? w.employee_count : null),
    step: 5,
    focus: "activation",
  },
];

const fieldByKey = Object.fromEntries(
  COMPANY_COMPLETION_FIELDS.map((field) => [field.key, field]),
) as Record<string, CompletionFieldDef>;

function isFilled(value: unknown): boolean {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (typeof value === "number") return !Number.isNaN(value);
  return Boolean(value);
}

/** Completion score 0–100 for company dossiers (fiscal / CNSS / représentant). */
export function companyCompletionScore(workspace: WorkspaceClient): number {
  if (workspace.kind !== "company") {
    const fields = [
      workspace.name,
      workspace.kind,
      workspace.sector || workspace.legal_field,
      workspace.location,
      workspace.identifier,
      workspace.phone || workspace.email || workspace.contact_name,
    ];
    return Math.max(20, Math.round((fields.filter(isFilled).length / fields.length) * 100));
  }

  const filled = COMPANY_COMPLETION_FIELDS.filter((field) => isFilled(field.get(workspace))).length;
  return Math.round((filled / COMPANY_COMPLETION_FIELDS.length) * 100);
}

export function missingCompanyFields(workspace: WorkspaceClient): string[] {
  return getMissingCompanyDetails(workspace).map((item) => item.key);
}

export function getMissingCompanyDetails(workspace: WorkspaceClient): MissingFieldDetail[] {
  if (workspace.kind !== "company") return [];
  return COMPANY_COMPLETION_FIELDS.filter((field) => !isFilled(field.get(workspace))).map(
    (field) => ({
      key: field.key,
      step: field.step,
      focus: field.focus,
      critical: Boolean(field.critical),
    }),
  );
}

export function getCompletionField(key: string): CompletionFieldDef | undefined {
  return fieldByKey[key];
}

export function isIncompleteCompany(workspace: WorkspaceClient): boolean {
  if (workspace.kind !== "company") return false;
  if (workspace.status === "archived") return false;
  if (workspace.file_status === "suspended") return true;
  const score = companyCompletionScore(workspace);
  const missingCritical = COMPANY_COMPLETION_FIELDS.some(
    (field) => field.critical && !isFilled(field.get(workspace)),
  );
  return score < 70 || missingCritical;
}

export function computeDashboardMetrics(clients: WorkspaceClient[]): DashboardMetrics {
  let activeCompanies = 0;
  let archivedCompanies = 0;
  let totalEmployees = 0;
  let incompleteCompanies = 0;
  let individuals = 0;
  let cases = 0;
  let other = 0;
  let totalActive = 0;

  for (const client of clients) {
    if (client.status === "active") totalActive += 1;

    if (client.kind === "company") {
      if (client.status === "archived" || client.file_status === "closed") {
        archivedCompanies += 1;
      } else {
        activeCompanies += 1;
        totalEmployees += client.employee_count ?? 0;
        if (isIncompleteCompany(client)) incompleteCompanies += 1;
      }
    } else if (client.kind === "individual") {
      individuals += 1;
    } else if (client.kind === "case") {
      cases += 1;
    } else {
      other += 1;
    }
  }

  return {
    activeCompanies,
    archivedCompanies,
    totalEmployees,
    incompleteCompanies,
    individuals,
    cases,
    other,
    totalActive,
  };
}

export function getAttentionItems(clients: WorkspaceClient[], limit = 5): AttentionItem[] {
  return clients
    .filter((client) => isIncompleteCompany(client))
    .map((workspace) => {
      const missing = getMissingCompanyDetails(workspace);
      return {
        workspace,
        completion: companyCompletionScore(workspace),
        missingCount: missing.length,
        reasons: missing.map((item) => item.key),
        missing,
      };
    })
    .sort((a, b) => a.completion - b.completion || b.missingCount - a.missingCount)
    .slice(0, limit);
}

export function companyCompletionPath(
  workspaceId: string,
  field?: Pick<MissingFieldDetail, "step" | "focus"> | null,
) {
  const params = new URLSearchParams({ tab: "info", edit: "1" });
  if (field) {
    params.set("step", String(field.step));
    params.set("focus", field.focus);
  }
  return `/workspaces/${workspaceId}?${params.toString()}`;
}
