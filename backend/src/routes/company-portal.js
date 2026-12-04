import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  AbsenceRecord,
  CompanyHoliday,
  HolidayWorkedRecord,
  PayrollVariable,
  SalaryAdvance,
  WorkspaceClient,
  WorkspaceDocument,
  WorkspaceEmployee,
  WorkspaceCustomer,
  WorkspaceSale,
  AuditEvent,
  MonthlyDeclaration,
  WorkspaceSupplier,
  WorkspacePurchase,
  SupplierPayment,
  TaxParameter,
} from "../models/index.js";
import { authenticate } from "../middleware/auth.js";
import {
  authenticateCompanyAccess,
  requireCompanyAnyPermission,
  requireCompanyPermission,
} from "../middleware/company-access.js";
import {
  auditPortal,
  decodePortalFile,
  ensurePayrollPeriod,
  findOwnedEmployee,
  isPortalSubmissionMutable,
  listPendingSubmissions,
  reviewSubmission,
  serializeAbsence,
  serializeAdvance,
  serializeCompanyHoliday,
  serializeHolidayWorked,
  serializePayrollVariable,
  serializePortalDocument,
} from "../services/portal-submissions.js";
import {
  assertPayrollPeriodWritable,
  yearMonthFromDate,
} from "../services/payroll-period.js";
import { buildEmployeePayrollResponse } from "../services/payroll-data.js";
import {
  listAssignmentsForEmployee,
  listCatalogueForEmployee,
  loadEmployeeAndWorkspace,
  removeAssignment,
  upsertAssignment,
} from "../services/employee-convention-allowances.js";
import {
  touchPayrollFromAbsence,
  touchPayrollFromAdvance,
  touchPayrollFromEmployeeProfile,
  touchPayrollFromHolidayWorked,
  touchPayrollFromVariable,
} from "../services/payroll-staleness-hooks.js";
import { tunisianFixedHolidaysForYear } from "../services/company-holidays.js";
import { dailyRateFromEmployee } from "../services/payroll-utils.js";
import {
  calculateSale,
  roundTnd,
} from "../services/sales-calculations.js";

import {
  resolveSaleFiscalContext,
  resolveSaleStampDutyParameter,
} from "../services/tax-parameter-resolver.js";
import {
  validateFinalSaleFiscalTreatment,
} from "../services/sale-final-validation.js";
import {
  getMonthlySalesAggregation,
} from "../services/monthly-sales-service.js";
import {
  refreshMonthlyDeclarationSales,
  refreshMonthlyDeclarationPurchases,
  refreshMonthlyDeclarationPayroll,
  refreshMonthlyDeclarationSupportingSources,
  calculateMonthlyDeclaration,
  transitionMonthlyDeclaration,
  createCorrectiveMonthlyDeclaration,
  createInternalMonthlyDeclarationRevision,
} from "../services/monthly-declaration-service.js";
import {
  artifactDocumentId,
  generateMonthlyDeclarationArtifacts,
} from "../services/monthly-declaration-generation-service.js";
import {
  resolvePurchaseFiscalContext,
} from "../services/purchase-tax-parameter-resolver.js";
import {
  calculatePurchase,
} from "../services/purchase-calculations.js";
import {
  validateFinalPurchaseFiscalTreatment,
} from "../services/purchase-final-validation.js";
import {
  getMonthlyPurchasesAggregation,
} from "../services/monthly-purchases-service.js";

import {
  getPurchasePayableState,
} from "../services/supplier-payment-service.js";

import {
  resolveSupplierWithholdingRule,
} from "../services/supplier-withholding-resolver.js";

import { failure, success } from "../utils.js";

const router = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), "Invalid id");

const absenceSchema = z
  .object({
    employeeId: objectId,
    startDate: dateStr,
    endDate: dateStr,
    absenceType: z.enum(["sick", "unjustified", "authorized", "other"]).optional(),
    justified: z.boolean().optional(),
    reason: z.string().max(1500).nullable().optional(),
    supportingDocumentId: objectId.nullable().optional(),
    fileName: z.string().min(1).max(220).optional(),
    fileMime: z.string().max(160).optional(),
    fileDataBase64: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasFile = Boolean(data.fileDataBase64 || data.fileName);
    if (hasFile && (!data.fileDataBase64 || !data.fileName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Fichier justificatif incomplet.",
        path: ["fileDataBase64"],
      });
    }
  });

const absencePatchSchema = z
  .object({
    startDate: dateStr.optional(),
    endDate: dateStr.optional(),
    absenceType: z.enum(["sick", "unjustified", "authorized", "other"]).optional(),
    justified: z.boolean().optional(),
    reason: z.string().max(1500).nullable().optional(),
    supportingDocumentId: objectId.nullable().optional(),
    fileName: z.string().min(1).max(220).optional(),
    fileMime: z.string().max(160).optional(),
    fileDataBase64: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasFile = Boolean(data.fileDataBase64 || data.fileName);
    if (hasFile && (!data.fileDataBase64 || !data.fileName)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Fichier justificatif incomplet.",
        path: ["fileDataBase64"],
      });
    }
  });

const companyHolidaySchema = z
  .object({
    date: dateStr,
    label: z.string().min(1).max(200),
  })
  .strict();

const companyHolidayPatchSchema = z
  .object({
    date: dateStr.optional(),
    label: z.string().min(1).max(200).optional(),
  })
  .strict();

const holidaySeedSchema = z
  .object({
    year: z.number().int().min(2000).max(2100),
  })
  .strict();

const holidayWorkedSchema = z
  .object({
    employeeId: objectId,
    date: dateStr,
    note: z.string().max(1500).nullable().optional(),
  })
  .strict();

const advanceSchema = z
  .object({
    employeeId: objectId,
    kind: z.enum(["advance", "loan"]).optional(),
    amount: z.number().positive().max(1_000_000),
    date: dateStr,
    reason: z.string().max(1500).nullable().optional(),
    installments: z.number().int().min(1).max(60).optional(),
    monthlyInstallment: z.number().positive().max(1_000_000).nullable().optional(),
  })
  .strict();

const advancePatchSchema = z
  .object({
    kind: z.enum(["advance", "loan"]).optional(),
    amount: z.number().positive().max(1_000_000).optional(),
    date: dateStr.optional(),
    remainingAmount: z.number().min(0).max(1_000_000).optional(),
    paidInstallments: z.number().int().min(0).max(60).optional(),
    repaymentStatus: z.enum(["repaying", "paid", "cancelled"]).optional(),
    reason: z.string().max(1500).nullable().optional(),
    installments: z.number().int().min(1).max(60).optional(),
    monthlyInstallment: z.number().positive().max(1_000_000).nullable().optional(),
  })
  .strict();

const payrollVariableTypes = [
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
];

const periodYm = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const payrollVariablePatchSchema = z
  .object({
    type: z.enum(payrollVariableTypes).optional(),
    amount: z.number().min(-1_000_000).max(1_000_000).optional(),
    quantity: z.number().min(0).max(1000).nullable().optional(),
    date: dateStr.nullable().optional(),
    description: z.string().max(1500).nullable().optional(),
    referencePeriod: periodYm.nullable().optional(),
  })
  .strict();

const payrollVariableSchema = z
  .object({
    employeeId: objectId,
    type: z.enum(payrollVariableTypes),
    amount: z.number().min(-1_000_000).max(1_000_000),
    quantity: z.number().min(0).max(1000).nullable().optional(),
    date: dateStr.nullable().optional(),
    description: z.string().max(1500).nullable().optional(),
    referencePeriod: periodYm.nullable().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
    month: z.number().int().min(1).max(12).optional(),
  })
  .strict();

const documentSchema = z
  .object({
    title: z.string().min(1).max(220),
    documentType: z.string().max(120).optional(),
    documentCategory: z.enum(["general", "invoice", "receipt", "contract", "justification", "other"]).optional(),
    employeeId: objectId.nullable().optional(),
    periodYear: z.number().int().min(2000).max(2100).nullable().optional(),
    periodMonth: z.number().int().min(1).max(12).nullable().optional(),
    notes: z.string().max(1500).nullable().optional(),
    fileName: z.string().min(1).max(220),
    fileMime: z.string().max(160).optional(),
    fileDataBase64: z.string().min(1),
  })
  .strict();

const documentPatchSchema = z
  .object({
    title: z.string().min(1).max(220).optional(),
    documentCategory: z.enum(["general", "invoice", "receipt", "contract", "justification", "other"]).optional(),
    periodYear: z.number().int().min(2000).max(2100).nullable().optional(),
    periodMonth: z.number().int().min(1).max(12).nullable().optional(),
    notes: z.string().max(1500).nullable().optional(),
  })
  .strict();

const reviewSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reviewNotes: z.string().max(1500).nullable().optional(),
  })
  .strict();

function parseBody(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    res.status(400).json(failure("VALIDATION_ERROR", "Paramètres invalides.", parsed.error.flatten()));
    return null;
  }
  return parsed.data;
}

function portalCtx(req) {
  return {
    workspaceId: req.companyWorkspace._id,
    ownerUserId: req.companyAccess.owner_user_id,
    accessId: req.companyAccess._id,
  };
}

function reviewLockedResponse(res) {
  return res.status(409).json(
    failure(
      "REVIEW_LOCKED",
      "Cette saisie a déjà été traitée par le comptable et ne peut plus être modifiée.",
    ),
  );
}

/** Avance approuvée : seuls les champs de remboursement restent modifiables. */
function advancePatchIsRepaymentOnly(data) {
  const keys = Object.keys(data || {}).filter((key) => data[key] !== undefined);
  if (!keys.length) return false;
  const allowed = new Set(["remainingAmount", "paidInstallments", "repaymentStatus"]);
  return keys.every((key) => allowed.has(key));
}

async function guardPayrollPeriodWritable(res, workspaceId, ownerUserId, dateValue, year, month) {
  let y = year;
  let m = month;
  if (y == null || m == null) {
    const ym = yearMonthFromDate(dateValue);
    if (!ym) return true;
    y = ym.year;
    m = ym.month;
  }
  try {
    await assertPayrollPeriodWritable(workspaceId, ownerUserId, y, m);
    return true;
  } catch (err) {
    res.status(err.status || 423).json(failure(err.code || "PAYROLL_PERIOD_CLOSED", err.message));
    return false;
  }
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

const dig8 = z
  .string()
  .trim()
  .regex(/^\d{1,8}$/, "Doit contenir uniquement des chiffres (8 max)");

const optionalDig8 = z
  .union([dig8, z.null(), z.literal("")])
  .optional()
  .transform((v) => (!v ? null : v));

const optionalTrimmed = (max) =>
  z
    .union([z.string().max(max), z.null(), z.literal("")])
    .optional()
    .transform((v) => (!v || !String(v).trim() ? null : String(v).trim()));

const optionalNumber = z.number().nullable().optional();
const optionalNonNeg = z.number().min(0).max(10_000_000).nullable().optional();

const maritalStatusEnum = z
  .enum(["single", "married", "divorced", "widowed", "family_head"])
  .nullable()
  .optional();
const optionalDate = z
  .union([
    dateStr,
    z.null(),
    z.literal(""),
  ])
  .optional()
  .transform((v) => (!v ? null : v));
const emailField = z
  .string()
  .max(180)
  .optional()
  .nullable()
  .transform((v) => {
    if (!v || !String(v).trim()) return null;
    return String(v).trim().toLowerCase();
  })
  .refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "E-mail invalide");
   


   const patchTrimmed = (max) =>
  z
    .union([
      z.string().max(max),
      z.null(),
      z.literal(""),
    ])
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;

      if (
        v === null ||
        !String(v).trim()
      ) {
        return null;
      }

      return String(v).trim();
    });

const patchEmailField = z
  .union([
    z.string().max(180),
    z.null(),
    z.literal(""),
  ])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;

    if (
      v === null ||
      !String(v).trim()
    ) {
      return null;
    }

    return String(v)
      .trim()
      .toLowerCase();
  })
  .refine(
    (v) =>
      v === undefined ||
      v === null ||
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    "E-mail invalide",
  );

  const fiscalDocumentSchema = z
  .object({
    type: z.enum([
      "vat_suspension",
      "exemption",
      "other",
    ]),

    reference: optionalTrimmed(160),

    validFrom: optionalDate,

    validTo: optionalDate,

    notes: optionalTrimmed(1000),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.validFrom &&
      data.validTo &&
      data.validFrom > data.validTo
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "La date de fin doit être postérieure à la date de début.",
        path: ["validTo"],
      });
    }
  });
  const createCustomerSchema = z
  .object({
    customerCode: optionalTrimmed(80),

    name: z
      .string()
      .trim()
      .min(1, "Le nom du client est obligatoire.")
      .max(220),

    taxIdentifier: optionalTrimmed(120),

    entityType: z
      .enum(["company", "individual"])
      .optional(),

    residency: z
      .enum(["resident", "non_resident"])
      .optional(),

    country: optionalTrimmed(120),

    vatStatus: z
      .enum([
        "subject",
        "not_subject",
        "partial",
        "unknown",
      ])
      .optional(),

    fiscalRegime: optionalTrimmed(160),

    fiscalDocuments: z
      .array(fiscalDocumentSchema)
      .max(50)
      .optional(),

    address: optionalTrimmed(500),

    phone: optionalTrimmed(80),

    email: emailField,

    notes: optionalTrimmed(2000),
  })
  .strict();
  const updateCustomerSchema = z
  .object({
    customerCode: patchTrimmed(80),

    name: z
      .string()
      .trim()
      .min(1)
      .max(220)
      .optional(),

    taxIdentifier: patchTrimmed(120),

    entityType: z
      .enum(["company", "individual"])
      .optional(),

    residency: z
      .enum(["resident", "non_resident"])
      .optional(),

    country: patchTrimmed(120),

    vatStatus: z
      .enum([
        "subject",
        "not_subject",
        "partial",
        "unknown",
      ])
      .optional(),

    fiscalRegime: patchTrimmed(160),

    fiscalDocuments: z
      .array(fiscalDocumentSchema)
      .max(50)
      .optional(),

    address: patchTrimmed(500),

    phone: patchTrimmed(80),

    email: patchEmailField,

    notes: patchTrimmed(2000),

    status: z
      .enum(["active", "inactive"])
      .optional(),
  })
  .strict();
  const saleLineInputSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(1, "La description est obligatoire.")
      .max(500),

    quantity: z
      .number()
      .positive("La quantité doit être supérieure à zéro.")
      .max(1_000_000),

    unitPriceHT: z
      .number()
      .min(0, "Le prix unitaire HT ne peut pas être négatif.")
      .max(1_000_000_000),

    discountRate: z
      .number()
      .min(0)
      .max(100)
      .optional(),

    fiscalNature: z
      .enum([
        "normal",
        "exempt",
        "suspension",
        "export",
      ])
      .optional(),

    vatRate: z
      .number()
      .min(0)
      .max(100)
      .optional(),

    vatRateCode: optionalTrimmed(80),

    fodecEligible: z
      .boolean()
      .optional(),

    fodecCode: optionalTrimmed(80),
  })
  .strict();

  const createSaleSchema = z
  .object({
    customerId: objectId,

    documentType: z
      .enum([
        "invoice",
        "credit_note",
      ])
      .optional(),

    originalSaleId: z
      .union([
        objectId,
        z.null(),
      ])
      .optional(),

    documentNumber: z
      .string()
      .trim()
      .min(
        1,
        "Le numéro du document est obligatoire.",
      )
      .max(120),

    documentDate: dateStr,

    lines: z
      .array(saleLineInputSchema)
      .min(
        1,
        "La vente doit contenir au moins une ligne.",
      )
      .max(200),

    notes: optionalTrimmed(2000),
  })
  .strict()
  .superRefine((data, ctx) => {
    const documentType =
      data.documentType ?? "invoice";

    if (
      documentType === "credit_note" &&
      !data.originalSaleId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Un avoir doit référencer la vente d'origine.",
        path: ["originalSaleId"],
      });
    }

    if (
      documentType === "invoice" &&
      data.originalSaleId
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Une facture ne doit pas référencer une vente d'origine.",
        path: ["originalSaleId"],
      });
    }
  });
   const purchasesListQuerySchema = z
  .object({
    status: z
      .enum([
        "draft",
        "validated",
        "cancelled",
      ])
      .optional(),

    documentType: z
      .enum([
        "invoice",
        "credit_note",
      ])
      .optional(),

    supplierId:
      objectId.optional(),

    dateFrom:
      dateStr.optional(),

    dateTo:
      dateStr.optional(),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(100),
  })
  .strict()
  .superRefine(
    (data, ctx) => {
      if (
        data.dateFrom &&
        data.dateTo &&
        data.dateFrom >
          data.dateTo
      ) {
        ctx.addIssue({
          code:
            z.ZodIssueCode.custom,

          message:
            "La date de début doit être antérieure à la date de fin.",

          path: [
            "dateFrom",
          ],
        });
      }
    },
  );


 

  const salesListQuerySchema = z
  .object({
    status: z
      .enum([
        "draft",
        "validated",
        "cancelled",
      ])
      .optional(),

    documentType: z
      .enum([
        "invoice",
        "credit_note",
      ])
      .optional(),

    customerId:
      objectId.optional(),

    dateFrom:
      dateStr.optional(),

    dateTo:
      dateStr.optional(),

    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(100),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.dateFrom &&
      data.dateTo &&
      data.dateFrom > data.dateTo
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "La date de début doit être antérieure à la date de fin.",
        path: ["dateTo"],
      });
    }
  });
   

  const createSupplierSchema = z
  .object({
    supplierCode:
      optionalTrimmed(80),

    name: z
      .string()
      .trim()
      .min(
        1,
        "Le nom du fournisseur est obligatoire.",
      )
      .max(220),

    taxIdentifier:
      optionalTrimmed(120),

    entityType: z
      .enum([
        "company",
        "individual",
      ])
      .optional(),

    residency: z
      .enum([
        "resident",
        "non_resident",
      ])
      .optional(),

    country:
      optionalTrimmed(120),

    vatStatus: z
      .enum([
        "subject",
        "not_subject",
        "partial",
        "unknown",
      ])
      .optional(),

    fiscalRegime:
      optionalTrimmed(160),

    fiscalDocuments: z
      .array(
        fiscalDocumentSchema,
      )
      .max(50)
      .optional(),

    address:
      optionalTrimmed(500),

    phone:
      optionalTrimmed(80),

    email:
      emailField,

    notes:
      optionalTrimmed(2000),
  })
  .strict();


   const purchaseLineInputSchema = z
  .object({
    description: z
      .string()
      .trim()
      .min(
        1,
        "La description est obligatoire.",
      )
      .max(500),

    quantity: z
      .number()
      .positive(
        "La quantité doit être supérieure à zéro.",
      )
      .max(1_000_000),

    unitPriceHT: z
      .number()
      .min(0)
      .max(1_000_000_000),

    discountRate: z
      .number()
      .min(0)
      .max(100)
      .optional(),

    fiscalNature: z
      .enum([
        "normal",
        "exempt",
        "suspension",
        "import",
        "other",
      ])
      .optional(),

    vatRate: z
      .number()
      .min(0)
      .max(100)
      .optional(),

    vatRateCode:
      optionalTrimmed(80),

    fodecEligible: z
      .boolean()
      .optional(),

    fodecCode:
      optionalTrimmed(80),

    vatDeductibility: z
      .enum([
        "unknown",
        "deductible",
        "non_deductible",
      ])
      .optional(),

    vatDeductionCategory: z
      .enum([
        "unknown",
        "immovable",
        "equipment_local",
        "equipment_import",
        "other_local",
        "other_import",
      ])
      .optional(),

    vatDeductibilityReference:
      optionalTrimmed(500),
  })
  .strict();

const createPurchaseCreditNoteSchema = z
  .object({
    documentNumber: z
      .string()
      .trim()
      .min(
        1,
        "Le numéro de l'avoir fournisseur est obligatoire.",
      )
      .max(120),

    documentDate:
      dateStr,

    lines: z
      .array(
        purchaseLineInputSchema,
      )
      .min(
        1,
        "L'avoir fournisseur doit contenir au moins une ligne.",
      )
      .max(200),

    notes:
      optionalTrimmed(2000),
  })
  .strict();

const createPurchaseSchema = z
  .object({
    supplierId:
      objectId,

    documentType: z
      .enum([
        "invoice",
        "credit_note",
      ])
      .optional(),

    originalPurchaseId: z
      .union([
        objectId,
        z.null(),
      ])
      .optional(),

    documentNumber: z
      .string()
      .trim()
      .min(
        1,
        "Le numéro de facture fournisseur est obligatoire.",
      )
      .max(120),

    documentDate:
      dateStr,

    stampDuty: z
      .number()
      .min(0)
      .max(1_000_000)
      .optional(),

    lines: z
      .array(
        purchaseLineInputSchema,
      )
      .min(
        1,
        "L'achat doit contenir au moins une ligne.",
      )
      .max(200),

    notes:
      optionalTrimmed(2000),
  })
  .strict()
  .superRefine(
    (data, ctx) => {
      const documentType =
        data.documentType ??
        "invoice";

      if (
        documentType ===
          "credit_note" &&
        !data.originalPurchaseId
      ) {
        ctx.addIssue({
          code:
            z.ZodIssueCode.custom,

          message:
            "Un avoir fournisseur doit référencer l'achat d'origine.",

          path: [
            "originalPurchaseId",
          ],
        });
      }

      if (
        documentType ===
          "invoice" &&
        data.originalPurchaseId
      ) {
        ctx.addIssue({
          code:
            z.ZodIssueCode.custom,

          message:
            "Une facture fournisseur ne doit pas référencer un achat d'origine.",

          path: [
            "originalPurchaseId",
          ],
        });
      }
    },
  );

const updateDraftPurchaseSchema = z
  .object({
    supplierId:
      objectId.optional(),

    documentNumber: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional(),

    documentDate:
      dateStr.optional(),

    stampDuty: z
      .number()
      .min(0)
      .max(1_000_000)
      .optional(),

    lines: z
      .array(
        purchaseLineInputSchema,
      )
      .min(1)
      .max(200)
      .optional(),

    notes:
      patchTrimmed(2000),
  })
  .strict();




const updateSupplierSchema = z
  .object({
    supplierCode:
      patchTrimmed(80),

    name: z
      .string()
      .trim()
      .min(1)
      .max(220)
      .optional(),

    taxIdentifier:
      patchTrimmed(120),

    entityType: z
      .enum([
        "company",
        "individual",
      ])
      .optional(),

    residency: z
      .enum([
        "resident",
        "non_resident",
      ])
      .optional(),

    country:
      patchTrimmed(120),

    vatStatus: z
      .enum([
        "subject",
        "not_subject",
        "partial",
        "unknown",
      ])
      .optional(),

    fiscalRegime:
      patchTrimmed(160),

    fiscalDocuments: z
      .array(
        fiscalDocumentSchema,
      )
      .max(50)
      .optional(),

    address:
      patchTrimmed(500),

    phone:
      patchTrimmed(80),

    email:
      patchEmailField,

    notes:
      patchTrimmed(2000),

    status: z
      .enum([
        "active",
        "inactive",
      ])
      .optional(),
  })
  .strict();

  const monthlyDeclarationPeriodSchema =
  z
    .object({
      year: z.coerce
        .number()
        .int()
        .min(2000)
        .max(2100),

      month: z.coerce
        .number()
        .int()
        .min(1)
        .max(12),
    })
    .strict();

  const taxParameterListQuerySchema = z
    .object({
      date: dateStr,
    })
    .strict();

   const monthlySalesQuerySchema = z
  .object({
    year: z.coerce
      .number()
      .int()
      .min(2000)
      .max(2100),

    month: z.coerce
      .number()
      .int()
      .min(1)
      .max(12),
  })
  .strict();

const updateDraftSaleSchema = z
  .object({
    customerId: objectId.optional(),

    documentNumber: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional(),

    documentDate: dateStr.optional(),

    lines: z
      .array(saleLineInputSchema)
      .min(1)
      .max(200)
      .optional(),

    notes: patchTrimmed(2000),
  })
  .strict();
const employeeExtraFields = {
  birthPlace: optionalTrimmed(160),
  nationality: optionalTrimmed(120),
  category: optionalTrimmed(120),
  workLocation: optionalTrimmed(160),
  managerName: optionalTrimmed(160),
  endDate: optionalTrimmed(40),
  leaveReason: optionalTrimmed(300),
  payUnit: z.enum(["monthly", "hourly", "daily"]).optional(),
  allowancesTotal: optionalNonNeg,
  advances: optionalNonNeg,
  workDaysPerMonth: optionalNumber,
  hoursPerMonth: optionalNumber,
  weeklyHours: optionalNumber,
  paymentMethod: optionalTrimmed(80),
  bankName: optionalTrimmed(160),
  rib: optionalTrimmed(80),
  iban: optionalTrimmed(80),
  cnssNumber: optionalTrimmed(80),
  taxIdentifier: optionalTrimmed(80),
  isHeadOfFamily: z.boolean().optional(),
  dependentChildrenCount: z.number().int().min(0).max(20).nullable().optional(),
  disabledPerson: z.boolean().optional(),
  sectorRegime: optionalTrimmed(80),
  collectiveAgreementTitle: optionalTrimmed(220),
  wageTableId: optionalTrimmed(120),
  classLabel: optionalTrimmed(80),
  degree: optionalTrimmed(80),
  seniorityYears: optionalNumber,
  accidentRate: optionalNumber,
  notes: optionalTrimmed(2000),
};

const createCreditNoteSchema = z
  .object({
    documentNumber: z
      .string()
      .trim()
      .min(
        1,
        "Le numéro de l'avoir est obligatoire.",
      )
      .max(120),

    documentDate:
      dateStr,

    lines: z
      .array(
        saleLineInputSchema,
      )
      .min(
        1,
        "L'avoir doit contenir au moins une ligne.",
      )
      .max(200),

    notes:
      optionalTrimmed(2000),
  })
  .strict();

  router.post(
  "/workspace-clients/:id/sales/:saleId/credit-notes",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.saleId,
      )
    ) {
      return res.status(404).json(
        failure(
          "ORIGINAL_SALE_NOT_FOUND",
          "Facture d'origine introuvable.",
        ),
      );
    }

    const data = parseBody(
      createCreditNoteSchema,
      req.body,
      res,
    );

    if (!data) return;

    /*
     * ----------------------------
     * FACTURE D'ORIGINE
     * ----------------------------
     */
    const original =
      await WorkspaceSale.findOne({
        _id:
          req.params.saleId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        document_type:
          "invoice",

        status:
          "validated",
      }).lean();

    if (!original) {
      return res.status(404).json(
        failure(
          "ORIGINAL_SALE_NOT_FOUND",
          "L'avoir doit référencer une facture validée existante.",
        ),
      );
    }

    /*
     * ----------------------------
     * NUMERO AVOIR UNIQUE
     * ----------------------------
     */
    const duplicate =
      await WorkspaceSale.findOne({
        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        document_type:
          "credit_note",

        document_number:
          data.documentNumber,
      }).lean();

    if (duplicate) {
      return res.status(409).json(
        failure(
          "DUPLICATE_CREDIT_NOTE_NUMBER",
          "Un avoir avec ce numéro existe déjà.",
        ),
      );
    }

    /*
     * Client forcément identique
     * à la facture d'origine.
     */
    const customer =
      await WorkspaceCustomer.findOne({
        _id:
          original.customer_id,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,
      }).lean();

    if (!customer) {
      return res.status(422).json(
        failure(
          "CUSTOMER_NOT_FOUND",
          "Le client de la facture d'origine est introuvable.",
        ),
      );
    }

    try {
      /*
       * Pour le moment, aucune règle
       * fiscale spéciale d'avoir n'est
       * inventée ici.
       *
       * On utilise toujours notre
       * resolver daté.
       */
      const fiscalContext =
        await resolveSaleFiscalContext({
          lines:
            data.lines,

          documentDate:
            data.documentDate,
        });

      const calculated =
        calculateSale({
          lines:
            data.lines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          /*
           * Comme pour une facture draft,
           * le timbre final est déterminé
           * à la validation.
           */
          stampDuty:
            0,
        });

      const created =
        await WorkspaceSale.create({
          user_id:
            req.user._id,

          workspace_id:
            workspace._id,

          customer_id:
            original.customer_id,

          document_type:
            "credit_note",

          original_sale_id:
            original._id,

          document_number:
            data.documentNumber,

          document_date:
            data.documentDate,

          status:
            "draft",

          customer_snapshot:
            buildSaleCustomerSnapshot(
              customer,
            ),

          lines:
            calculated.lines,

          total_ht:
            calculated.total_ht,

          total_fodec:
            calculated.total_fodec,

          total_vat:
            calculated.total_vat,

          stamp_duty:
            0,

          total_ttc:
            calculated.total_ttc,

          vat_summary:
            calculated.vat_summary,

          notes:
            data.notes ?? null,

          metadata: {
            source:
              "accountant_portal",

            original_sale_id:
              String(
                original._id,
              ),
          },
        });

      const serialized =
        serializeSale(created);

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "credit_note.created",

        entity_type:
          "WorkspaceSale",

        entity_id:
          created._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(201)
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "FISCAL_ERROR",

            err.message ||
              "Erreur fiscale.",

            err.details || null,
          ),
        );
      }

      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_CREDIT_NOTE_NUMBER",
            "Un avoir avec ce numéro existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/sales/:saleId/credit-notes/:creditNoteId/validate",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.saleId,
      ) ||
      !mongoose.isValidObjectId(
        req.params.creditNoteId,
      )
    ) {
      return res.status(404).json(
        failure(
          "CREDIT_NOTE_NOT_FOUND",
          "Avoir ou facture d'origine introuvable.",
        ),
      );
    }

    /*
     * -----------------------------
     * 1. FACTURE D'ORIGINE
     * -----------------------------
     */
    const original =
      await WorkspaceSale.findOne({
        _id:
          req.params.saleId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        document_type:
          "invoice",

        status:
          "validated",
      }).lean();

    if (!original) {
      return res.status(404).json(
        failure(
          "ORIGINAL_SALE_NOT_FOUND",
          "La facture d'origine validée est introuvable.",
        ),
      );
    }

    /*
     * -----------------------------
     * 2. AVOIR
     * -----------------------------
     */
    const existing =
      await WorkspaceSale.findOne({
        _id:
          req.params.creditNoteId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        document_type:
          "credit_note",

        original_sale_id:
          original._id,
      }).lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "CREDIT_NOTE_NOT_FOUND",
          "Avoir introuvable pour cette facture.",
        ),
      );
    }

    if (
      existing.status !== "draft"
    ) {
      return res.status(409).json(
        failure(
          "CREDIT_NOTE_NOT_DRAFT",
          "Seul un avoir en brouillon peut être validé.",
        ),
      );
    }
   


    /*
     * Protection d'intégrité :
     * l'avoir doit rester lié au même client.
     */
    if (
      String(existing.customer_id) !==
      String(original.customer_id)
    ) {
      return res.status(422).json(
        failure(
          "CREDIT_NOTE_CUSTOMER_MISMATCH",
          "Le client de l'avoir ne correspond pas à celui de la facture d'origine.",
        ),
      );
    }

    /*
     * -----------------------------
     * 3. CLIENT ACTUEL
     * -----------------------------
     */
    const customer =
      await WorkspaceCustomer.findOne({
        _id:
          original.customer_id,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        status: {
          $ne: "inactive",
        },
      }).lean();

    if (!customer) {
      return res.status(422).json(
        failure(
          "CUSTOMER_NOT_AVAILABLE",
          "Le client associé à l'avoir est introuvable ou inactif.",
        ),
      );
    }

    /*
     * Mongo -> format attendu
     * par notre moteur.
     */
    const inputLines =
      saleLinesToInput(
        existing.lines,
      );

    const previous =
      serializeSale(existing);

    try {
      /*
       * -----------------------------
       * 4. CONTROLES FISCAUX FINAUX
       * -----------------------------
       */
      const fiscalValidation =
        await validateFinalSaleFiscalTreatment({
          lines:
            inputLines,

          customer,

          documentDate:
            existing.document_date,
        });

      /*
       * -----------------------------
       * 5. TVA / FODEC
       * -----------------------------
       */
      const fiscalContext =
        await resolveSaleFiscalContext({
          lines:
            inputLines,

          documentDate:
            existing.document_date,
        });

      const beforeStamp = calculateSale({
        lines: inputLines,
        resolvedFiscalLines: fiscalContext.resolvedFiscalLines,
        stampDuty: 0,
      });

      /*
       * -----------------------------
       * 6. TIMBRE CONFIGURE
       * -----------------------------
       *
       * Pas de montant inventé.
       */
      const stampParameter =
        await resolveSaleStampDutyParameter({
          documentDate:
            existing.document_date,

          documentType:
            "credit_note",

          totalTTCBeforeStamp:
            beforeStamp.total_ttc_before_stamp,

          decision:
            workspace.metadata?.stamp_duty_decision,
        });

      /*
       * -----------------------------
       * 7. RECALCUL FINAL
       * -----------------------------
       */
      const calculated =
        calculateSale({
          lines:
            inputLines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            stampParameter
              .amount_tnd,
        });

      const validatedAt =
        new Date();

      /*
       * -----------------------------
       * 8. SNAPSHOT + VERROUILLAGE
       * -----------------------------
       */
      const updated =
        await WorkspaceSale.findOneAndUpdate(
          {
            _id:
              existing._id,

            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            document_type:
              "credit_note",

            original_sale_id:
              original._id,

            status:
              "draft",
          },
          {
            $set: {
              customer_snapshot:
                buildSaleCustomerSnapshot(
                  customer,
                ),

              lines:
                calculated.lines,

              total_ht:
                calculated.total_ht,

              total_fodec:
                calculated.total_fodec,

              total_vat:
                calculated.total_vat,

              stamp_duty:
                calculated.stamp_duty,

              total_ttc:
                calculated.total_ttc,

              vat_summary:
                calculated.vat_summary,

              status:
                "validated",

              validated_at:
                validatedAt,

              validated_by:
                req.user._id,

              metadata: {
                ...(
                  existing.metadata &&
                  typeof existing.metadata ===
                    "object"
                    ? existing.metadata
                    : {}
                ),

                fiscal_validation: {
                  validated_at:
                    validatedAt.toISOString(),

                  original_sale_id:
                    String(
                      original._id,
                    ),

                  stamp_parameter_code:
                    stampParameter.code,

                  stamp_source_reference:
                    stampParameter.source_reference ?? null,

                  stamp_treatment:
                    stampParameter.metadata?.treatment ?? "applicable",

                  stamp_seller_profile:
                    stampParameter.metadata?.seller_profile ??
                    workspace.metadata?.stamp_duty_decision?.seller_profile ??
                    null,

                  total_ttc_before_stamp:
                    calculated.total_ttc_before_stamp,

                  checked_policies:
                    fiscalValidation
                      .checkedPolicies,
                },
              },
            },
          },
          {
            new: true,
            runValidators: true,
          },
        );

      if (!updated) {
        return res.status(409).json(
          failure(
            "CREDIT_NOTE_NOT_DRAFT",
            "L'avoir n'est plus modifiable.",
          ),
        );
      }
       
       const serialized =
  serializeSale(updated);

/*
 * -----------------------------
 * 9. AUDIT
 * -----------------------------
 */
await AuditEvent.create({
  workspace_id:
    workspace._id,

  actor_type:
    "user",

  actor_id:
    req.user._id,

  action:
    "credit_note.validated",

  entity_type:
    "WorkspaceSale",

  entity_id:
    updated._id,

  previous_value:
    previous,

  new_value:
    serialized,

  ip:
    req.ip || null,

  user_agent:
    req.get("user-agent") ||
    null,
});

return res.json(
  success(serialized),
);

} catch (err) {
  if (
    err?.status === 422
  ) {
    return res.status(422).json(
      failure(
        err.code ||
          "FISCAL_VALIDATION_ERROR",

        err.message ||
          "Erreur de validation fiscale.",

        err.details || null,
      ),
    );
  }

  throw err;
}
},
);

     
const createEmployeeSchema = z
  .object({
    firstName: z.string().min(1).max(120),
    lastName: z.string().min(1).max(120),
    position: optionalTrimmed(160),
    phone: optionalDig8,
    email: emailField,
    department: optionalTrimmed(120),
    contractType: optionalTrimmed(120),
    startDate: optionalTrimmed(40),
    baseSalary: optionalNonNeg,
    status: z.enum(["active", "suspended", "left"]).optional(),
    cin: dig8,
    birthDate: optionalTrimmed(40),
    address: optionalTrimmed(300),
    maritalStatus: maritalStatusEnum,
    childrenCount: z.number().int().min(0).max(20).nullable().optional(),
    ...employeeExtraFields,
  })
  .strict();

const updateEmployeeSchema = z
  .object({
    firstName: z.string().min(1).max(120).optional(),
    lastName: z.string().min(1).max(120).optional(),
    position: optionalTrimmed(160),
    phone: optionalDig8,
    email: emailField,
    department: optionalTrimmed(120),
    contractType: optionalTrimmed(120),
    startDate: optionalTrimmed(40),
    baseSalary: optionalNonNeg,
    status: z.enum(["active", "suspended", "left"]).optional(),
    cin: optionalDig8,
    birthDate: optionalTrimmed(40),
    address: optionalTrimmed(300),
    maritalStatus: maritalStatusEnum,
    childrenCount: z.number().int().min(0).max(20).nullable().optional(),
    ...employeeExtraFields,
  })
  .strict();

function normalizePortalDate(value) {
  if (!value || !String(value).trim()) return null;
  const raw = String(value).trim();
  if (raw.includes("/")) return raw.replace(/\//g, "-");
  return raw;
}

function workspaceFileBuffer(fileData) {
  if (!fileData) return null;
  if (Buffer.isBuffer(fileData)) return fileData;
  if (fileData.buffer) return Buffer.from(fileData.buffer);
  if (fileData.value) return Buffer.from(fileData.value);
  if (Array.isArray(fileData.data)) return Buffer.from(fileData.data);
  return null;
}

function safeDownloadName(name) {
  return String(name || "document")
    .replace(/[^\w\s.-]/g, "_")
    .trim()
    .slice(0, 200);
}

function serializeListEmployee(employee) {
  return {
    id: String(employee._id),
    firstName: employee.first_name,
    lastName: employee.last_name,
    employeeNumber: employee.employee_number ?? null,
    position: employee.job_title ?? null,
    status: employee.status,
    phone: employee.phone ?? null,
    email: employee.email ?? null,
    contractType: employee.contract_type ?? null,
    baseSalary: employee.base_salary ?? null,
    startDate: employee.start_date ?? null,
    department: employee.department ?? null,
  };
}

function serializeDetailEmployee(employee) {
  return {
    id: String(employee._id),
    firstName: employee.first_name,
    lastName: employee.last_name,
    employeeNumber: employee.employee_number ?? null,
    position: employee.job_title ?? null,
    department: employee.department ?? null,
    contractType: employee.contract_type ?? null,
    phone: employee.phone ?? null,
    email: employee.email ?? null,
    startDate: employee.start_date ?? null,
    endDate: employee.end_date ?? null,
    birthDate: employee.birth_date ?? null,
    birthPlace: employee.birth_place ?? null,
    nationality: employee.nationality ?? null,
    baseSalary: employee.base_salary ?? null,
    status: employee.status,
    cin: employee.cin != null ? String(employee.cin) : null,
    address: employee.address ?? null,
    maritalStatus: employee.marital_status ?? null,
    childrenCount: employee.children_count ?? 0,
    category: employee.category ?? null,
    workLocation: employee.work_location ?? null,
    managerName: employee.manager_name ?? null,
    leaveReason: employee.leave_reason ?? null,
    payUnit: employee.pay_unit ?? "monthly",
    allowancesTotal: employee.allowances_total ?? null,
    advances: employee.advances ?? null,
    workDaysPerMonth: employee.work_days_per_month ?? null,
    hoursPerMonth: employee.hours_per_month ?? null,
    weeklyHours: employee.weekly_hours ?? null,
    paymentMethod: employee.payment_method ?? null,
    bankName: employee.bank_name ?? null,
    rib: employee.rib ?? null,
    iban: employee.iban ?? null,
    cnssNumber: employee.cnss_number ?? null,
    taxIdentifier: employee.tax_identifier ?? null,
    isHeadOfFamily: Boolean(employee.is_head_of_family),
    dependentChildrenCount: employee.dependent_children_count ?? 0,
    studentChildrenCount: employee.student_children_count ?? 0,
    disabledChildrenCount: employee.disabled_children_count ?? 0,
    dependentParentsCount: employee.dependent_parents_count ?? 0,
    disabledPerson: Boolean(employee.disabled_person),
    sectorRegime: employee.sector_regime ?? null,
    collectiveAgreementTitle: employee.collective_agreement_title ?? null,
    wageTableId: employee.wage_table_id ?? null,
    classLabel: employee.class_label ?? null,
    degree: employee.degree ?? null,
    seniorityYears: employee.seniority_years ?? null,
    accidentRate: employee.accident_rate ?? null,
    notes: employee.notes ?? null,
  };
}
function serializeCustomer(customer) {
  return {
    id: String(customer._id),

    workspaceId: String(customer.workspace_id),

    customerCode: customer.customer_code ?? null,

    name: customer.name,

    taxIdentifier: customer.tax_identifier ?? null,

    entityType: customer.entity_type ?? "company",

    residency: customer.residency ?? "resident",

    country: customer.country ?? "Tunisie",

    vatStatus: customer.vat_status ?? "unknown",

    fiscalRegime: customer.fiscal_regime ?? null,

    fiscalDocuments: (customer.fiscal_documents || []).map((doc) => ({
      id: doc._id ? String(doc._id) : null,
      type: doc.type,
      reference: doc.reference ?? null,
      validFrom: doc.valid_from ?? null,
      validTo: doc.valid_to ?? null,
      notes: doc.notes ?? null,
    })),

    address: customer.address ?? null,

    phone: customer.phone ?? null,

    email: customer.email ?? null,

    notes: customer.notes ?? null,

    status: customer.status ?? "active",

    createdAt: customer.created_at ?? null,

    updatedAt: customer.updated_at ?? null,
  };
}

function serializeSupplier(
  supplier,
) {
  return {
    id:
      String(supplier._id),

    workspaceId:
      String(
        supplier.workspace_id,
      ),

    supplierCode:
      supplier.supplier_code ??
      null,

    name:
      supplier.name,

    taxIdentifier:
      supplier.tax_identifier ??
      null,

    entityType:
      supplier.entity_type ??
      "company",

    residency:
      supplier.residency ??
      "resident",

    country:
      supplier.country ??
      "Tunisie",

    vatStatus:
      supplier.vat_status ??
      "unknown",

    fiscalRegime:
      supplier.fiscal_regime ??
      null,

    fiscalDocuments:
      (
        supplier.fiscal_documents ||
        []
      ).map((doc) => ({
        id:
          doc._id
            ? String(doc._id)
            : null,

        type:
          doc.type,

        reference:
          doc.reference ?? null,

        validFrom:
          doc.valid_from ?? null,

        validTo:
          doc.valid_to ?? null,

        notes:
          doc.notes ?? null,
      })),

    address:
      supplier.address ?? null,

    phone:
      supplier.phone ?? null,

    email:
      supplier.email ?? null,

    notes:
      supplier.notes ?? null,

    status:
      supplier.status ??
      "active",

    createdAt:
      supplier.created_at ??
      null,

    updatedAt:
      supplier.updated_at ??
      null,
  };
}

function buildPurchaseSupplierSnapshot(
  supplier,
) {
  return {
    name:
      supplier.name,

    supplier_code:
      supplier.supplier_code ??
      null,

    tax_identifier:
      supplier.tax_identifier ??
      null,

    entity_type:
      supplier.entity_type ??
      "company",

    residency:
      supplier.residency ??
      "resident",

    country:
      supplier.country ??
      "Tunisie",

    vat_status:
      supplier.vat_status ??
      "unknown",

    fiscal_regime:
      supplier.fiscal_regime ??
      null,

    fiscal_documents:
      (
        supplier.fiscal_documents ||
        []
      ).map((doc) => ({
        type:
          doc.type,

        reference:
          doc.reference ?? null,

        valid_from:
          doc.valid_from ?? null,

        valid_to:
          doc.valid_to ?? null,

        notes:
          doc.notes ?? null,
      })),
  };
}

function buildSaleCustomerSnapshot(customer) {
  return {
    name: customer.name,

    customer_code:
      customer.customer_code ?? null,

    tax_identifier:
      customer.tax_identifier ?? null,

    entity_type:
      customer.entity_type ?? "company",

    residency:
      customer.residency ?? "resident",

    country:
      customer.country ?? "Tunisie",

    vat_status:
      customer.vat_status ?? "unknown",

    fiscal_regime:
      customer.fiscal_regime ?? null,

    fiscal_documents:
      (customer.fiscal_documents || []).map(
        (doc) => ({
          type: doc.type,
          reference: doc.reference ?? null,
          valid_from: doc.valid_from ?? null,
          valid_to: doc.valid_to ?? null,
          notes: doc.notes ?? null,
        }),
      ),
  };
}

function serializeSale(sale) {
  const totalTTCBeforeStamp = roundTnd(
    Number(sale.total_ht || 0) +
      Number(sale.total_fodec || 0) +
      Number(sale.total_vat || 0),
  );
  const stampDutyDue = roundTnd(sale.stamp_duty || 0);
  const netToPay = roundTnd(
    totalTTCBeforeStamp + stampDutyDue,
  );

  return {
    id: String(sale._id),
    workspaceId: String(sale.workspace_id),
    customerId: String(sale.customer_id),

    documentType: sale.document_type,

    originalSaleId:
      sale.original_sale_id
        ? String(sale.original_sale_id)
        : null,

    documentNumber:
      sale.document_number,

    documentDate:
      sale.document_date,

    status:
      sale.status,

    customerSnapshot:
      sale.customer_snapshot ?? null,

    lines:
      (sale.lines || []).map((line) => ({
        description: line.description,
        quantity: line.quantity,
        unitPriceHT: line.unit_price_ht,
        discountRate: line.discount_rate,
        fiscalNature: line.fiscal_nature,
        vatRateCode: line.vat_rate_code ?? null,
        vatRate: line.vat_rate,
        fodecEligible: Boolean(line.fodec_eligible),
        fodecCode: line.fodec_code ?? null,
        fodecRate: line.fodec_rate,
        totalHT: line.total_ht,
        vatAmount: line.vat_amount,
        fodecAmount: line.fodec_amount,
        totalTTC: line.total_ttc,
      })),

    totalHT:
      sale.total_ht,

    totalFodec:
      sale.total_fodec,

    totalVAT:
      sale.total_vat,

    stampDuty:
      sale.stamp_duty,

    totalTTCBeforeStamp,

    stampDutyDue,

    netToPay,

    totalTTC:
      netToPay,

    vatSummary:
      (sale.vat_summary || []).map((row) => ({
        vatRate: row.vat_rate,
        baseHT: row.base_ht,
        vatAmount: row.vat_amount,
      })),

    notes:
      sale.notes ?? null,

    validatedAt:
      sale.validated_at ?? null,

      validatedBy:
  sale.validated_by
    ? String(sale.validated_by)
    : null,

    createdAt:
      sale.created_at ?? null,

    updatedAt:
      sale.updated_at ?? null,
  };
}

function serializePurchase(purchase) {
  const totalTTCBeforeStamp = roundTnd(
    Number(purchase.total_ht || 0) +
      Number(purchase.total_fodec || 0) +
      Number(purchase.total_vat || 0),
  );
  const stampDutySupported = roundTnd(
    purchase.stamp_duty_supported ?? purchase.stamp_duty ?? 0,
  );
  const netToPay = roundTnd(
    totalTTCBeforeStamp + stampDutySupported,
  );

  return {
    id: String(purchase._id),
    workspaceId: String(purchase.workspace_id),
    supplierId: String(purchase.supplier_id),

    documentType:
      purchase.document_type,

    originalPurchaseId:
      purchase.original_purchase_id
        ? String(purchase.original_purchase_id)
        : null,

    documentNumber:
      purchase.document_number,

    documentDate:
      purchase.document_date,

    status:
      purchase.status,

    supplierSnapshot:
      purchase.supplier_snapshot ?? null,

    lines:
      (purchase.lines || []).map((line) => ({
        description:
          line.description,

        quantity:
          line.quantity,

        unitPriceHT:
          line.unit_price_ht,

        discountRate:
          line.discount_rate,

        fiscalNature:
          line.fiscal_nature,

        vatRateCode:
          line.vat_rate_code ?? null,

        vatRate:
          line.vat_rate,

        fodecEligible:
          Boolean(line.fodec_eligible),

        fodecCode:
          line.fodec_code ?? null,

        fodecRate:
          line.fodec_rate,

        vatDeductibility:
          line.vat_deductibility ??
          "unknown",

        vatDeductionCategory:
          line.vat_deduction_category ??
          "unknown",

        vatDeductibilityReference:
          line.vat_deductibility_reference ??
          null,

        totalHT:
          line.total_ht,

        fodecAmount:
          line.fodec_amount,

        vatAmount:
          line.vat_amount,

        totalTTC:
          line.total_ttc,
      })),

    totalHT:
      purchase.total_ht,

    totalFodec:
      purchase.total_fodec,

    totalVAT:
      purchase.total_vat,

    stampDuty:
      stampDutySupported,

    totalTTCBeforeStamp,

    stampDutySupported,

    netToPay,

    totalTTC:
      netToPay,

    vatSummary:
      (purchase.vat_summary || []).map(
        (row) => ({
          vatRate:
            row.vat_rate,

          baseHT:
            row.base_ht,

          vatAmount:
            row.vat_amount,
        }),
      ),

    notes:
      purchase.notes ?? null,

    validatedAt:
      purchase.validated_at ?? null,

    validatedBy:
      purchase.validated_by
        ? String(purchase.validated_by)
        : null,

    createdAt:
      purchase.created_at ?? null,

    updatedAt:
      purchase.updated_at ?? null,
  };
}  

function serializeSupplierPayment(payment) {
  return {
    id:
      String(payment._id),

    workspaceId:
      String(payment.workspace_id),

    supplierId:
      String(payment.supplier_id),

    purchaseId:
      String(payment.purchase_id),

    paymentDate:
      payment.payment_date,

    amountTTC:
      payment.amount_ttc,

    paymentMethod:
      payment.payment_method,

    paymentReference:
      payment.payment_reference ?? null,

    fiscalNatureCode:
      payment.fiscal_nature_code ?? null,

    withholdingParameterCode:
      payment.withholding_parameter_code ?? null,

    withholdingRate:
      payment.withholding_rate ?? 0,

    withholdingBase:
      payment.withholding_base ?? 0,

    withholdingAmount:
      payment.withholding_amount ?? 0,

    netPaidAmount:
      payment.net_paid_amount ?? 0,

    status:
      payment.status,

    notes:
      payment.notes ?? null,

    validatedAt:
      payment.validated_at ?? null,

    validatedBy:
      payment.validated_by
        ? String(payment.validated_by)
        : null,

    createdAt:
      payment.created_at ?? null,

    updatedAt:
      payment.updated_at ?? null,
  };
}
const DECLARATION_ISSUE_ACTIONS = Object.freeze({
  company: { label: "Compléter le profil", tab: "info" },
  sales: { label: "Voir les ventes", tab: "sales" },
  purchases: { label: "Voir les achats", tab: "purchases" },
  payments: { label: "Voir les achats", tab: "purchases" },
  withholding: { label: "Voir les paiements", tab: "purchases" },
  payroll: { label: "Ouvrir la paie", tab: "employees" },
  tfp: { label: "Ouvrir la TFP", tab: "tfp" },
  foprolos: { label: "Ouvrir la paie", tab: "employees" },
  tcl: { label: "Compléter le profil", tab: "info" },
  vat: { label: "Ouvrir la TVA", tab: "vat" },
  opening_vat_credit: { label: "Ouvrir la TVA", tab: "vat" },
  field_map: { label: "Recalculer", tab: "declaration" },
});

function serializeDeclarationAnomalies(anomalies = []) {
  const seen = new Set();
  const result = [];
  for (const raw of anomalies) {
    const item = typeof raw?.toObject === "function" ? raw.toObject() : raw;
    if (!item) continue;
    const section = item.section || "declaration";
    const details = item.details || {};
    const deduplicationKey = item.deduplication_key || `${item.code || "DECLARATION_CONTROL_REQUIRED"}:${section}`;
    if (seen.has(deduplicationKey)) continue;
    seen.add(deduplicationKey);
    result.push({
      code: item.code || "DECLARATION_CONTROL_REQUIRED",
      severity: item.severity || "blocking",
      section,
      source: item.source || section,
      title: item.title || null,
      message: item.message || "Une donnée source doit être contrôlée.",
      correctiveAction: item.corrective_action || DECLARATION_ISSUE_ACTIONS[section] || { label: "Voir la déclaration", tab: "declaration" },
      deduplicationKey,
      details,
    });
  }
  return result;
}

function serializeMonthlyDeclaration(
  declaration,
) {
  return {
    id:
      String(declaration._id),

    year:
      declaration.year,

    month:
      declaration.month,

    declarationType:
      declaration.declaration_type,

    revisionNumber:
      declaration.revision_number,

    basedOnDeclarationId:
      declaration.based_on_declaration_id
        ? String(
            declaration.based_on_declaration_id,
          )
        : null,

    status:
      declaration.status,

    companySnapshot:
      declaration.company_snapshot ?? null,

    mandateSnapshot:
      declaration.mandate_snapshot ?? null,

    salesSnapshot:
      declaration.sales_snapshot ?? null,

    payrollSnapshot:
      declaration.payroll_snapshot ?? null,

    purchasesSnapshot:
      declaration.purchases_snapshot ?? null,

    paymentsSnapshot:
      declaration.payments_snapshot ?? null,

    openingVatCreditSnapshot:
      declaration
        .opening_vat_credit_snapshot ?? null,

    taxCalculationSnapshot:
      declaration
        .tax_calculation_snapshot ?? null,

    recapSnapshot:
      declaration.recap_snapshot ?? null,

    fieldMapSnapshot:
      declaration.field_map_snapshot ?? null,

    anomalies:
      serializeDeclarationAnomalies(declaration.anomalies || []),

    calculatedAt:
      declaration.calculated_at ?? null,

    calculatedBy:
      declaration.calculated_by
        ? String(declaration.calculated_by)
        : null,

    reviewedAt:
      declaration.reviewed_at ?? null,

    reviewedBy:
      declaration.reviewed_by
        ? String(declaration.reviewed_by)
        : null,

    validatedAt:
      declaration.validated_at ?? null,

    validatedBy:
      declaration.validated_by
        ? String(declaration.validated_by)
        : null,

    approvedAt:
      declaration.approved_at ?? null,

    approvedBy:
      declaration.approved_by
        ? String(declaration.approved_by)
        : null,

    generatedAt:
      declaration.generated_at ?? null,

    generatedBy:
      declaration.generated_by
        ? String(declaration.generated_by)
        : null,

    filingStatus: declaration.filing_status || "not_filed",
    filingSnapshot: declaration.filing_snapshot ?? null,
    filedAt: declaration.filed_at ?? null,
    paymentStatus: declaration.payment_status || "unknown",
    paymentSnapshot: declaration.payment_snapshot ?? null,
    paidAt: declaration.paid_at ?? null,

    generationSnapshot:
      declaration.generation_snapshot ?? null,

    artifacts:
      declaration.generation_snapshot?.artifacts
        ? {
            xlsx: declaration.generation_snapshot.artifacts.xlsx
              ? {
                  documentId: declaration.generation_snapshot.artifacts.xlsx.document_id,
                  downloadPath: `/workspace-clients/${String(declaration.workspace_id)}/monthly-declarations/${String(declaration._id)}/artifacts/xlsx`,
                }
              : null,
            xml: declaration.generation_snapshot.artifacts.xml
              ? {
                  documentId: declaration.generation_snapshot.artifacts.xml.document_id,
                  downloadPath: `/workspace-clients/${String(declaration.workspace_id)}/monthly-declarations/${String(declaration._id)}/artifacts/xml`,
                }
              : null,
            pdf: declaration.generation_snapshot.artifacts.pdf
              ? {
                  documentId: declaration.generation_snapshot.artifacts.pdf.document_id,
                  downloadPath: `/workspace-clients/${String(declaration.workspace_id)}/monthly-declarations/${String(declaration._id)}/artifacts/pdf`,
                }
              : null,
          }
        : null,

    metadata:
      declaration.metadata || {},

    createdAt:
      declaration.created_at ?? null,

    updatedAt:
      declaration.updated_at ?? null,
  };
}

function purchaseLinesToInput(
  lines,
) {
  return (lines || []).map(
    (line) => ({
      description:
        line.description,

      quantity:
        line.quantity,

      unitPriceHT:
        line.unit_price_ht,

      discountRate:
        line.discount_rate,

      fiscalNature:
        line.fiscal_nature,

      vatRateCode:
        line.vat_rate_code ??
        null,

      vatRate:
        line.vat_rate,

      fodecEligible:
        Boolean(
          line.fodec_eligible,
        ),

      fodecCode:
        line.fodec_code ??
        null,

      vatDeductibility:
        line.vat_deductibility ??
        "unknown",

      vatDeductionCategory:
        line.vat_deduction_category ??
        "unknown",

      vatDeductibilityReference:
        line.vat_deductibility_reference ??
        null,
    }),
  );
}

function saleLinesToInput(lines = []) {
  return lines.map((line) => ({
    description:
      line.description,

    quantity:
      line.quantity,

    unitPriceHT:
      line.unit_price_ht,

    discountRate:
      line.discount_rate,

    fiscalNature:
      line.fiscal_nature,

    vatRateCode:
      line.vat_rate_code ?? null,

    vatRate:
      line.vat_rate,

    fodecEligible:
      Boolean(line.fodec_eligible),

    fodecCode:
      line.fodec_code ?? null,
  }));
}

function employeeFieldsFromBody(data) {
  const fields = {
    first_name: data.firstName != null ? String(data.firstName).trim() : undefined,
    last_name: data.lastName != null ? String(data.lastName).trim() : undefined,
    employee_number: data.employeeNumber !== undefined ? data.employeeNumber : undefined,
    job_title: data.position !== undefined ? data.position : undefined,
    phone: data.phone !== undefined ? data.phone : undefined,
    email: data.email !== undefined ? data.email : undefined,
    department: data.department !== undefined ? data.department : undefined,
    contract_type: data.contractType !== undefined ? data.contractType : undefined,
    start_date: data.startDate !== undefined ? normalizePortalDate(data.startDate) : undefined,
    end_date: data.endDate !== undefined ? normalizePortalDate(data.endDate) : undefined,
    base_salary: data.baseSalary !== undefined ? data.baseSalary : undefined,
    status: data.status || undefined,
    cin: data.cin !== undefined ? data.cin : undefined,
    birth_date: data.birthDate !== undefined ? normalizePortalDate(data.birthDate) : undefined,
    birth_place: data.birthPlace !== undefined ? data.birthPlace : undefined,
    nationality: data.nationality !== undefined ? data.nationality : undefined,
    address: data.address !== undefined ? data.address : undefined,
    marital_status: data.maritalStatus !== undefined ? data.maritalStatus : undefined,
    children_count: data.childrenCount !== undefined ? data.childrenCount ?? 0 : undefined,
    category: data.category !== undefined ? data.category : undefined,
    work_location: data.workLocation !== undefined ? data.workLocation : undefined,
    manager_name: data.managerName !== undefined ? data.managerName : undefined,
    leave_reason: data.leaveReason !== undefined ? data.leaveReason : undefined,
    pay_unit: data.payUnit !== undefined ? data.payUnit : undefined,
    allowances_total: data.allowancesTotal !== undefined ? data.allowancesTotal : undefined,
    advances: data.advances !== undefined ? data.advances : undefined,
    work_days_per_month: data.workDaysPerMonth !== undefined ? data.workDaysPerMonth : undefined,
    hours_per_month: data.hoursPerMonth !== undefined ? data.hoursPerMonth : undefined,
    weekly_hours: data.weeklyHours !== undefined ? data.weeklyHours : undefined,
    payment_method: data.paymentMethod !== undefined ? data.paymentMethod : undefined,
    bank_name: data.bankName !== undefined ? data.bankName : undefined,
    rib: data.rib !== undefined ? data.rib : undefined,
    iban: data.iban !== undefined ? data.iban : undefined,
    cnss_number: data.cnssNumber !== undefined ? data.cnssNumber : undefined,
    tax_identifier: data.taxIdentifier !== undefined ? data.taxIdentifier : undefined,
    is_head_of_family: data.isHeadOfFamily !== undefined ? Boolean(data.isHeadOfFamily) : undefined,
    dependent_children_count:
      data.dependentChildrenCount !== undefined ? data.dependentChildrenCount ?? 0 : undefined,
    student_children_count:
      data.studentChildrenCount !== undefined ? data.studentChildrenCount ?? 0 : undefined,
    disabled_children_count:
      data.disabledChildrenCount !== undefined ? data.disabledChildrenCount ?? 0 : undefined,
    dependent_parents_count:
      data.dependentParentsCount !== undefined ? data.dependentParentsCount ?? 0 : undefined,
    disabled_person: data.disabledPerson !== undefined ? Boolean(data.disabledPerson) : undefined,
    sector_regime: data.sectorRegime !== undefined ? data.sectorRegime : undefined,
    collective_agreement_title:
      data.collectiveAgreementTitle !== undefined ? data.collectiveAgreementTitle : undefined,
    wage_table_id: data.wageTableId !== undefined ? data.wageTableId : undefined,
    class_label: data.classLabel !== undefined ? data.classLabel : undefined,
    degree: data.degree !== undefined ? data.degree : undefined,
    seniority_years: data.seniorityYears !== undefined ? data.seniorityYears : undefined,
    accident_rate: data.accidentRate !== undefined ? data.accidentRate : undefined,
    notes: data.notes !== undefined ? data.notes : undefined,
  };
  return omitUndefined(fields);
}

function customerFieldsFromBody(data) {
  const fields = {
    customer_code:
      data.customerCode !== undefined
        ? data.customerCode
        : undefined,

    name:
      data.name !== undefined
        ? data.name.trim()
        : undefined,

    tax_identifier:
      data.taxIdentifier !== undefined
        ? data.taxIdentifier
        : undefined,

    entity_type:
      data.entityType !== undefined
        ? data.entityType
        : undefined,

    residency:
      data.residency !== undefined
        ? data.residency
        : undefined,

    country:
      data.country !== undefined
        ? data.country
        : undefined,

    vat_status:
      data.vatStatus !== undefined
        ? data.vatStatus
        : undefined,

    fiscal_regime:
      data.fiscalRegime !== undefined
        ? data.fiscalRegime
        : undefined,

    fiscal_documents:
      data.fiscalDocuments !== undefined
        ? data.fiscalDocuments.map((doc) => ({
            type: doc.type,

            reference:
              doc.reference ?? null,

            valid_from:
              doc.validFrom ?? null,

            valid_to:
              doc.validTo ?? null,

            notes:
              doc.notes ?? null,
          }))
        : undefined,

    address:
      data.address !== undefined
        ? data.address
        : undefined,

    phone:
      data.phone !== undefined
        ? data.phone
        : undefined,

    email:
      data.email !== undefined
        ? data.email
        : undefined,

    notes:
      data.notes !== undefined
        ? data.notes
        : undefined,

    status:
      data.status !== undefined
        ? data.status
        : undefined,
  };

  return omitUndefined(fields);
}

function supplierFieldsFromBody(
  data,
) {
  const fields = {
    supplier_code:
      data.supplierCode !==
      undefined
        ? data.supplierCode
        : undefined,

    name:
      data.name !== undefined
        ? data.name.trim()
        : undefined,

    tax_identifier:
      data.taxIdentifier !==
      undefined
        ? data.taxIdentifier
        : undefined,

    entity_type:
      data.entityType !==
      undefined
        ? data.entityType
        : undefined,

    residency:
      data.residency !==
      undefined
        ? data.residency
        : undefined,

    country:
      data.country !== undefined
        ? data.country
        : undefined,

    vat_status:
      data.vatStatus !==
      undefined
        ? data.vatStatus
        : undefined,

    fiscal_regime:
      data.fiscalRegime !==
      undefined
        ? data.fiscalRegime
        : undefined,

    fiscal_documents:
      data.fiscalDocuments !==
      undefined
        ? data.fiscalDocuments.map(
            (doc) => ({
              type:
                doc.type,

              reference:
                doc.reference ??
                null,

              valid_from:
                doc.validFrom ??
                null,

              valid_to:
                doc.validTo ??
                null,

              notes:
                doc.notes ??
                null,
            }),
          )
        : undefined,

    address:
      data.address !== undefined
        ? data.address
        : undefined,

    phone:
      data.phone !== undefined
        ? data.phone
        : undefined,

    email:
      data.email !== undefined
        ? data.email
        : undefined,

    notes:
      data.notes !== undefined
        ? data.notes
        : undefined,

    status:
      data.status !== undefined
        ? data.status
        : undefined,
  };

  return omitUndefined(
    fields,
  );
}


function omitUndefined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

async function syncPortalEmployeeCount(ownerUserId, workspaceId) {
  const employee_count = await WorkspaceEmployee.countDocuments({
    user_id: ownerUserId,
    workspace_id: workspaceId,
    status: { $ne: "left" },
  });
  await WorkspaceClient.updateOne(
    { _id: workspaceId, user_id: ownerUserId },
    { $set: { employee_count } },
  );
}

function hasPortalPerm(req, ...keys) {
  const perms = req.companyAccess?.permissions || [];
  return keys.some((k) => perms.includes(k));
}

async function createJustificationDocument(req, { employeeId, fileName, fileMime, fileDataBase64, title }) {
  const { workspaceId, ownerUserId, accessId } = portalCtx(req);
  let fileBuffer;
  try {
    fileBuffer = decodePortalFile(fileDataBase64);
  } catch (err) {
    const error = new Error(err.message || "Fichier invalide");
    error.status = err.status || 400;
    error.code = err.code || "FILE_ERROR";
    throw error;
  }
  return WorkspaceDocument.create({
    user_id: ownerUserId,
    workspace_id: workspaceId,
    employee_id: employeeId || null,
    title: title || fileName || "Justificatif d'absence",
    document_type: "justification",
    document_category: "justification",
    status: "review",
    processing_status: "pending_review",
    uploaded_by_type: "external_portal",
    external_access_id: accessId,
    notes: null,
    file_name: fileName,
    file_mime: fileMime || "application/octet-stream",
    file_size: fileBuffer.length,
    file_data: fileBuffer,
  });
}

function monthKeys(count = 6) {
  const keys = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    keys.push(`${y}-${m}`);
  }
  return keys;
}

function bucketByMonth(items, dateField) {
  const map = {};
  for (const item of items) {
    const raw = item[dateField] || item.created_at;
    if (!raw) continue;
    const s = typeof raw === "string" ? raw : new Date(raw).toISOString();
    const key = s.slice(0, 7);
    map[key] = (map[key] || 0) + 1;
  }
  return map;
}

function countMapEntries(map, { limit = 10, excludeEmpty = false } = {}) {
  return Object.entries(map)
    .filter(([key]) => !excludeEmpty || (key && key !== "—"))
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function seniorityBucket(startDate) {
  if (!startDate) return "unknown";
  const raw = String(startDate).slice(0, 10).replace(/\//g, "-");
  const start = new Date(raw);
  if (Number.isNaN(start.getTime())) return "unknown";
  const years = (Date.now() - start.getTime()) / (365.25 * 24 * 3600 * 1000);
  if (years < 1) return "lt_1";
  if (years < 3) return "y_1_3";
  if (years < 5) return "y_3_5";
  if (years < 10) return "y_5_10";
  return "gt_10";
}

// ——— Portal overview (dashboard) ———
router.get("/company-portal/overview", authenticateCompanyAccess, async (req, res) => {
  const { workspaceId, ownerUserId } = portalCtx(req);
  const base = { workspace_id: workspaceId, owner_user_id: ownerUserId };
  const months = monthKeys(6);

  const canEmployees = hasPortalPerm(req, "view_employees");
  const canAbsences = hasPortalPerm(req, "manage_absences");
  const canAdvances = hasPortalPerm(req, "submit_salary_advances");
  const canPayroll = hasPortalPerm(req, "submit_payroll_variables");
  const canDocs = hasPortalPerm(req, "upload_documents", "upload_invoices", "view_uploaded_documents");

  const [
    employees,
    absences,
    advances,
    payrollVariables,
    documents,
  ] = await Promise.all([
    canEmployees
      ? WorkspaceEmployee.find({ workspace_id: workspaceId, user_id: ownerUserId })
          .select(
            "status department job_title contract_type base_salary start_date marital_status children_count",
          )
          .lean()
      : Promise.resolve([]),
    canAbsences ? AbsenceRecord.find(base).select("start_date review_status created_at").lean() : Promise.resolve([]),
    canAdvances ? SalaryAdvance.find(base).select("date review_status created_at").lean() : Promise.resolve([]),
    canPayroll
      ? PayrollVariable.find(base).select("date type review_status created_at").lean()
      : Promise.resolve([]),
    canDocs
      ? WorkspaceDocument.find({
          workspace_id: workspaceId,
          user_id: ownerUserId,
          uploaded_by_type: "external_portal",
        })
          .select("processing_status created_at")
          .lean()
      : Promise.resolve([]),
  ]);

  const byStatusMap = {};
  const byDeptMap = {};
  const byContractMap = {};
  const byPositionMap = {};
  const byMaritalMap = {};
  const bySeniorityMap = { lt_1: 0, y_1_3: 0, y_3_5: 0, y_5_10: 0, gt_10: 0, unknown: 0 };
  let salarySum = 0;
  let salaryCount = 0;
  let salaryMin = null;
  let salaryMax = null;
  let childrenSum = 0;

  for (const e of employees) {
    const st = e.status || "active";
    byStatusMap[st] = (byStatusMap[st] || 0) + 1;

    const dept = (e.department || "").trim() || "—";
    byDeptMap[dept] = (byDeptMap[dept] || 0) + 1;

    const contract = (e.contract_type || "").trim() || "—";
    byContractMap[contract] = (byContractMap[contract] || 0) + 1;

    const position = (e.job_title || "").trim() || "—";
    byPositionMap[position] = (byPositionMap[position] || 0) + 1;

    const marital = (e.marital_status || "").trim() || "—";
    byMaritalMap[marital] = (byMaritalMap[marital] || 0) + 1;

    const senior = seniorityBucket(e.start_date);
    bySeniorityMap[senior] = (bySeniorityMap[senior] || 0) + 1;

    childrenSum += Number(e.children_count) || 0;

    if (e.base_salary != null && !Number.isNaN(Number(e.base_salary)) && st === "active") {
      const sal = Number(e.base_salary);
      salarySum += sal;
      salaryCount += 1;
      salaryMin = salaryMin == null ? sal : Math.min(salaryMin, sal);
      salaryMax = salaryMax == null ? sal : Math.max(salaryMax, sal);
    }
  }

  const reviewBuckets = { pending_review: 0, approved: 0, rejected: 0 };
  function addReview(list, field = "review_status") {
    for (const row of list) {
      const st = row[field] || "pending_review";
      if (st in reviewBuckets) reviewBuckets[st] += 1;
      else if (st === "applied_to_payroll") reviewBuckets.approved += 1;
    }
  }
  addReview(absences);
  addReview(advances);
  addReview(payrollVariables);
  for (const d of documents) {
    const st = d.processing_status || "pending_review";
    if (st === "pending_review") reviewBuckets.pending_review += 1;
    else if (st === "approved") reviewBuckets.approved += 1;
    else if (st === "rejected") reviewBuckets.rejected += 1;
  }

  const absM = bucketByMonth(absences, "start_date");
  const advM = bucketByMonth(advances, "date");
  const payM = bucketByMonth(payrollVariables, "date");
  const docM = bucketByMonth(documents, "created_at");

  const monthlyActivity = months.map((month) => ({
    month,
    absences: absM[month] || 0,
    advances: advM[month] || 0,
    payroll: payM[month] || 0,
    documents: docM[month] || 0,
  }));

  const byType = [];
  if (canAbsences) byType.push({ key: "absences", count: absences.length });
  if (canAdvances) byType.push({ key: "advances", count: advances.length });
  if (canPayroll) byType.push({ key: "payroll", count: payrollVariables.length });
  if (canDocs) byType.push({ key: "documents", count: documents.length });

  const seniorityOrder = ["lt_1", "y_1_3", "y_3_5", "y_5_10", "gt_10", "unknown"];

  res.json(
    success({
      kpis: {
        employeesTotal: employees.length,
        employeesActive: byStatusMap.active || 0,
        employeesSuspended: byStatusMap.suspended || 0,
        employeesLeft: byStatusMap.left || 0,
        contractTypes: Object.keys(byContractMap).filter((k) => k !== "—").length,
        departments: Object.keys(byDeptMap).filter((k) => k !== "—").length,
        avgSalary: salaryCount ? Math.round((salarySum / salaryCount) * 1000) / 1000 : null,
        salaryMass: salaryCount ? Math.round(salarySum * 1000) / 1000 : null,
        salaryMassAnnual: salaryCount
          ? Math.round(salarySum * 12 * 1000) / 1000
          : null,
        minSalary: salaryMin,
        maxSalary: salaryMax,
        avgChildren: employees.length
          ? Math.round((childrenSum / employees.length) * 10) / 10
          : 0,
        pendingReview: reviewBuckets.pending_review,
        documentsTotal: documents.length,
        documentsPending: documents.filter((d) => d.processing_status === "pending_review").length,
      },
      employees: {
        byStatus: countMapEntries(byStatusMap, { limit: 10 }),
        byDepartment: countMapEntries(byDeptMap, { limit: 10 }),
        byContractType: countMapEntries(byContractMap, { limit: 10 }),
        byPosition: countMapEntries(byPositionMap, { limit: 10 }),
        byMaritalStatus: countMapEntries(byMaritalMap, { limit: 10 }),
        bySeniority: seniorityOrder
          .filter((key) => (bySeniorityMap[key] || 0) > 0)
          .map((key) => ({ key, count: bySeniorityMap[key] || 0 })),
      },
      submissions: {
        byType,
        byReviewStatus: Object.entries(reviewBuckets).map(([key, count]) => ({ key, count })),
      },
      monthlyActivity,
      modules: {
        employees: canEmployees,
        absences: canAbsences,
        advances: canAdvances,
        payroll: canPayroll,
        documents: canDocs,
      },
    }),
  );
});

// ——— Portal create employee ———
router.post(
  "/company-portal/employees",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const data = parseBody(createEmployeeSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);

    const created = await WorkspaceEmployee.create({
      user_id: ownerUserId,
      workspace_id: workspaceId,
      ...employeeFieldsFromBody(data),
      metadata: {
        source: "external_portal",
        created_by_access_id: String(accessId),
      },
    });

    await syncPortalEmployeeCount(ownerUserId, workspaceId);
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "employee.created",
      entityType: "WorkspaceEmployee",
      entityId: created._id,
      newValue: serializeListEmployee(created),
    });

    res.status(201).json(success(serializeListEmployee(created)));
  },
);

// ——— Portal employee detail ———
router.get(
  "/company-portal/employees/:employeeId",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const employee = await findOwnedEmployee(
      req.companyWorkspace._id,
      req.companyAccess.owner_user_id,
      req.params.employeeId,
    );
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));

    const workspaceId = req.companyWorkspace._id;
    const ownerUserId = req.companyAccess.owner_user_id;
    const accessId = req.companyAccess._id;

    const canAbsences = hasPortalPerm(req, "manage_absences");
    const canAdvances = hasPortalPerm(req, "submit_salary_advances");
    const canPayroll = hasPortalPerm(req, "submit_payroll_variables");
    const canDocs = hasPortalPerm(req, "upload_documents", "upload_invoices", "view_uploaded_documents");

    const [absences, advances, variables, documents, siblings, holidayWorked] =
      await Promise.all([
        canAbsences
          ? AbsenceRecord.find({ workspace_id: workspaceId, employee_id: employee._id })
              .sort({ start_date: -1 })
              .limit(100)
              .lean()
          : Promise.resolve([]),
        canAdvances
          ? SalaryAdvance.find({ workspace_id: workspaceId, employee_id: employee._id })
              .sort({ created_at: -1 })
              .limit(100)
              .lean()
          : Promise.resolve([]),
        canPayroll
          ? PayrollVariable.find({ workspace_id: workspaceId, employee_id: employee._id })
              .sort({ created_at: -1 })
              .limit(100)
              .lean()
          : Promise.resolve([]),
        canDocs
          ? WorkspaceDocument.find({
              workspace_id: workspaceId,
              employee_id: employee._id,
              $or: [
                { uploaded_by_type: "external_portal" },
                { external_access_id: accessId },
              ],
            })
              .select("-file_data")
              .sort({ created_at: -1 })
              .limit(100)
              .lean()
          : Promise.resolve([]),
        WorkspaceEmployee.find({
          workspace_id: workspaceId,
          user_id: ownerUserId,
        })
          .select("_id")
          .sort({ last_name: 1, first_name: 1, _id: 1 })
          .lean(),
        canAbsences
          ? HolidayWorkedRecord.find({ workspace_id: workspaceId, employee_id: employee._id })
              .sort({ date: -1 })
              .limit(100)
              .lean()
          : Promise.resolve([]),
      ]);

    // Always include justificatifs linked to absences (even without Documents permission).
    const supportIds = absences
      .map((row) => row.supporting_document_id)
      .filter(Boolean)
      .map(String);
    if (supportIds.length) {
      const missing = supportIds.filter((id) => !documents.some((d) => String(d._id) === id));
      if (missing.length) {
        const extras = await WorkspaceDocument.find({
          _id: { $in: missing },
          workspace_id: workspaceId,
        })
          .select("-file_data")
          .lean();
        documents.push(...extras);
      }
    }
    const siblingIds = siblings.map((s) => String(s._id));
    const index = siblingIds.indexOf(String(employee._id));

    res.json(
      success({
        employee: serializeDetailEmployee(employee),
        absences: absences.map(serializeAbsence),
        advances: advances.map(serializeAdvance),
        payrollVariables: variables.map(serializePayrollVariable),
        holidayWorked: holidayWorked.map(serializeHolidayWorked),
        holidayDailyRate: dailyRateFromEmployee(employee),
        documents: documents.map(serializePortalDocument),
        modules: {
          employees: true,
          absences: canAbsences,
          advances: canAdvances,
          payroll: canPayroll,
          documents: canDocs,
        },
        navigation: {
          index: index >= 0 ? index + 1 : 1,
          total: siblingIds.length,
          prevId: index > 0 ? siblingIds[index - 1] : null,
          nextId: index >= 0 && index < siblingIds.length - 1 ? siblingIds[index + 1] : null,
        },
      }),
    );
  },
);

function parsePayrollYear(value) {
  const year = Number(value);
  if (!Number.isFinite(year)) return new Date().getFullYear();
  return Math.min(2100, Math.max(2000, Math.round(year)));
}

function parsePayrollMonth(value) {
  const month = Number(value);
  if (!Number.isFinite(month)) return null;
  return Math.min(12, Math.max(1, Math.round(month)));
}

function requireSalaryModuleAccess(req, res, next) {
  if (!hasPortalPerm(req, "submit_salary_advances", "submit_payroll_variables")) {
    return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
  }
  next();
}

async function portalEmployeePayroll(req, res, { month = null } = {}) {
  if (!mongoose.isValidObjectId(req.params.employeeId)) {
    return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
  }
  const employee = await findOwnedEmployee(
    req.companyWorkspace._id,
    req.companyAccess.owner_user_id,
    req.params.employeeId,
  );
  if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));

  const year = parsePayrollYear(req.params.year);
  const payload = await buildEmployeePayrollResponse(employee, year, month);
  return res.json(success({ year, ...(month != null ? { month, payroll: payload } : payload) }));
}

router.get(
  "/company-portal/employees/:employeeId/payroll/:year",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  requireSalaryModuleAccess,
  async (req, res) => portalEmployeePayroll(req, res),
);

router.get(
  "/company-portal/employees/:employeeId/payroll/:year/:month",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  requireSalaryModuleAccess,
  async (req, res) => {
    const month = parsePayrollMonth(req.params.month);
    if (!month) {
      return res.status(400).json(failure("VALIDATION_ERROR", "Mois invalide."));
    }
    return portalEmployeePayroll(req, res, { month });
  },
);

// ——— Portal update employee ———
router.patch(
  "/company-portal/employees/:employeeId",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const data = parseBody(updateEmployeeSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);

    if (!mongoose.isValidObjectId(req.params.employeeId)) {
      return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    }

    const existing = await WorkspaceEmployee.findOne({
      _id: req.params.employeeId,
      workspace_id: workspaceId,
      user_id: ownerUserId,
    }).lean();
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));

    const previous = serializeDetailEmployee(existing);
    const fields = omitUndefined(employeeFieldsFromBody(data));
    const updatedDoc = await WorkspaceEmployee.findOneAndUpdate(
      { _id: existing._id, workspace_id: workspaceId, user_id: ownerUserId },
      {
        $set: {
          ...fields,
          metadata: {
            ...(existing.metadata && typeof existing.metadata === "object" ? existing.metadata : {}),
            updated_by_access_id: String(accessId),
            updated_at_portal: new Date().toISOString(),
          },
        },
      },
      { new: true },
    ).lean();

    if (!updatedDoc) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));

    await syncPortalEmployeeCount(ownerUserId, workspaceId);
    const updated = serializeDetailEmployee(updatedDoc);
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "employee.updated",
      entityType: "WorkspaceEmployee",
      entityId: updatedDoc._id,
      previousValue: previous,
      newValue: updated,
    });

    const payrollProfileTouched = [
      "baseSalary",
      "contractType",
      "maritalStatus",
      "childrenCount",
    ].some((key) => data[key] !== undefined);
    if (payrollProfileTouched) {
      await touchPayrollFromEmployeeProfile(workspaceId, existing._id);
    }

    res.json(success(updated));
  },
);

// ——— Absences ———
router.get(
  "/company-portal/absences",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const filter = { workspace_id: workspaceId, owner_user_id: ownerUserId };
    if (req.query.employeeId && mongoose.isValidObjectId(req.query.employeeId)) {
      filter.employee_id = req.query.employeeId;
    }
    const items = await AbsenceRecord.find(filter).sort({ start_date: -1 }).limit(200).lean();
    res.json(success({ items: items.map(serializeAbsence) }));
  },
);

router.post(
  "/company-portal/absences",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    const data = parseBody(absenceSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, data.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, data.startDate))) return;

    const duplicateAbsence = await AbsenceRecord.findOne({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      start_date: data.startDate,
    }).lean();
    if (duplicateAbsence) {
      return res
        .status(409)
        .json(
          failure(
            "DUPLICATE_ABSENCE_DATE",
            "Une absence existe déjà pour cette date.",
          ),
        );
    }

    let supportingDocumentId = data.supportingDocumentId || null;
    if (data.fileDataBase64 && data.fileName) {
      try {
        const doc = await createJustificationDocument(req, {
          employeeId: employee._id,
          fileName: data.fileName,
          fileMime: data.fileMime,
          fileDataBase64: data.fileDataBase64,
          title: `Justificatif — ${employee.first_name} ${employee.last_name}`,
        });
        supportingDocumentId = doc._id;
      } catch (err) {
        return res.status(err.status || 400).json(failure(err.code || "FILE_ERROR", err.message));
      }
    }

    const created = await AbsenceRecord.create({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      external_access_id: accessId,
      start_date: data.startDate,
      end_date: data.endDate,
      absence_type: data.absenceType || "other",
      justified: data.justified != null ? Boolean(data.justified) : Boolean(supportingDocumentId),
      reason: data.reason ?? null,
      supporting_document_id: supportingDocumentId,
      source: "external_portal",
      review_status: "pending_review",
    });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "absence.created",
      entityType: "AbsenceRecord",
      entityId: created._id,
      newValue: serializeAbsence(created),
    });
    await touchPayrollFromAbsence(workspaceId, employee._id, created);
    res.status(201).json(success(serializeAbsence(created)));
  },
);

router.patch(
  "/company-portal/absences/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    const data = parseBody(absencePatchSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Absence introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await AbsenceRecord.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Absence introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (
      !(await guardPayrollPeriodWritable(
        res,
        workspaceId,
        ownerUserId,
        data.startDate ?? existing.start_date,
      ))
    ) {
      return;
    }

    const nextStartDate = data.startDate ?? existing.start_date;
    const duplicateAbsence = await AbsenceRecord.findOne({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: existing.employee_id,
      start_date: nextStartDate,
      _id: { $ne: existing._id },
    }).lean();
    if (duplicateAbsence) {
      return res
        .status(409)
        .json(
          failure(
            "DUPLICATE_ABSENCE_DATE",
            "Une absence existe déjà pour cette date.",
          ),
        );
    }

    const updates = {};
    if (data.startDate != null) updates.start_date = data.startDate;
    if (data.endDate != null) updates.end_date = data.endDate;
    if (data.absenceType != null) updates.absence_type = data.absenceType;
    if (data.justified != null) updates.justified = Boolean(data.justified);
    if (data.reason !== undefined) updates.reason = data.reason;
    if (data.supportingDocumentId !== undefined) {
      updates.supporting_document_id = data.supportingDocumentId;
    }
    if (data.fileDataBase64 && data.fileName) {
      try {
        const doc = await createJustificationDocument(req, {
          employeeId: existing.employee_id,
          fileName: data.fileName,
          fileMime: data.fileMime,
          fileDataBase64: data.fileDataBase64,
          title: "Justificatif d'absence",
        });
        updates.supporting_document_id = doc._id;
        if (data.justified == null) updates.justified = true;
      } catch (err) {
        return res.status(err.status || 400).json(failure(err.code || "FILE_ERROR", err.message));
      }
    }

    const updated = await AbsenceRecord.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true },
    ).lean();
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "absence.updated",
      entityType: "AbsenceRecord",
      entityId: existing._id,
      oldValue: serializeAbsence(existing),
      newValue: serializeAbsence(updated),
    });
    await touchPayrollFromAbsence(workspaceId, existing.employee_id, updated, existing.toObject());
    res.json(success(serializeAbsence(updated)));
  },
);

router.delete(
  "/company-portal/absences/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Absence introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await AbsenceRecord.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Absence introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, existing.start_date))) {
      return;
    }
    await AbsenceRecord.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "absence.deleted",
      entityType: "AbsenceRecord",
      entityId: existing._id,
      oldValue: serializeAbsence(existing),
    });
    await touchPayrollFromAbsence(workspaceId, existing.employee_id, existing.toObject());
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Salary advances ———
router.get(
  "/company-portal/advances",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_salary_advances"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const filter = { workspace_id: workspaceId, owner_user_id: ownerUserId };
    if (req.query.employeeId && mongoose.isValidObjectId(req.query.employeeId)) {
      filter.employee_id = req.query.employeeId;
    }
    const items = await SalaryAdvance.find(filter).sort({ created_at: -1 }).limit(200).lean();
    res.json(success({ items: items.map(serializeAdvance) }));
  },
);

router.post(
  "/company-portal/advances",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_salary_advances"),
  async (req, res) => {
    const data = parseBody(advanceSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, data.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, data.date))) return;

    const kind = data.kind === "loan" ? "loan" : "advance";
    const installments = data.installments || 1;
    const monthly =
      data.monthlyInstallment != null && data.monthlyInstallment > 0
        ? data.monthlyInstallment
        : Math.round((data.amount / installments) * 1000) / 1000;
    const priorCount = await SalaryAdvance.countDocuments({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      kind,
    });
    const created = await SalaryAdvance.create({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      external_access_id: accessId,
      kind,
      operation_number: priorCount + 1,
      amount: data.amount,
      date: data.date,
      reason: data.reason ?? null,
      installments,
      monthly_installment: monthly,
      remaining_amount: data.amount,
      paid_installments: 0,
      repayment_status: "repaying",
      source: "external_portal",
      review_status: "pending_review",
    });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "advance.created",
      entityType: "SalaryAdvance",
      entityId: created._id,
      newValue: serializeAdvance(created),
    });
    await touchPayrollFromAdvance(workspaceId, employee._id, created);
    res.status(201).json(success(serializeAdvance(created)));
  },
);

router.patch(
  "/company-portal/advances/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_salary_advances"),
  async (req, res) => {
    const data = parseBody(advancePatchSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Avance introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await SalaryAdvance.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Avance introuvable."));
    if (!isPortalSubmissionMutable(existing) && !advancePatchIsRepaymentOnly(data)) {
      return reviewLockedResponse(res);
    }
    // Remboursement autorisé même période clôturée ; le reste exige une période ouverte.
    if (
      !advancePatchIsRepaymentOnly(data) &&
      !(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, data.date ?? existing.date))
    ) {
      return;
    }

    const updates = {};
    if (data.remainingAmount != null) {
      updates.remaining_amount = data.remainingAmount;
      if (data.repaymentStatus == null) {
        updates.repayment_status = data.remainingAmount <= 0 ? "paid" : "repaying";
      }
    }
    if (data.paidInstallments != null) {
      updates.paid_installments = data.paidInstallments;
      const totalInst = data.installments ?? existing.installments ?? 1;
      if (data.repaymentStatus == null && data.paidInstallments >= totalInst) {
        updates.repayment_status = "paid";
        if (data.remainingAmount == null) updates.remaining_amount = 0;
      }
    }
    if (data.repaymentStatus != null) {
      updates.repayment_status = data.repaymentStatus;
      if (data.repaymentStatus === "paid") {
        if (data.remainingAmount == null) updates.remaining_amount = 0;
        if (data.paidInstallments == null) {
          updates.paid_installments = existing.installments ?? 1;
        }
      }
    }
    if (data.reason !== undefined) updates.reason = data.reason;
    if (data.kind != null) updates.kind = data.kind;
    if (data.date != null) updates.date = data.date;
    if (data.amount != null) {
      updates.amount = data.amount;
      const paid = data.paidInstallments ?? existing.paid_installments ?? 0;
      const inst = data.installments ?? existing.installments ?? 1;
      const monthly =
        data.monthlyInstallment != null
          ? data.monthlyInstallment
          : Math.round((data.amount / inst) * 1000) / 1000;
      updates.monthly_installment = monthly;
      if (data.remainingAmount == null) {
        const paidAmount = Math.min(data.amount, monthly * paid);
        updates.remaining_amount = Math.max(0, Math.round((data.amount - paidAmount) * 1000) / 1000);
      }
    }
    if (data.installments != null) {
      updates.installments = data.installments;
      const amount = data.amount ?? existing.amount;
      if (data.monthlyInstallment == null && amount) {
        updates.monthly_installment = Math.round((amount / data.installments) * 1000) / 1000;
      }
    }
    if (data.monthlyInstallment !== undefined) updates.monthly_installment = data.monthlyInstallment;

    const updated = await SalaryAdvance.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true },
    ).lean();

    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "advance.updated",
      entityType: "SalaryAdvance",
      entityId: existing._id,
      oldValue: serializeAdvance(existing),
      newValue: serializeAdvance(updated),
    });
    await touchPayrollFromAdvance(workspaceId, existing.employee_id, updated, existing.toObject());
    res.json(success(serializeAdvance(updated)));
  },
);

router.delete(
  "/company-portal/advances/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_salary_advances"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Avance introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await SalaryAdvance.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Avance introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, existing.date))) return;
    await SalaryAdvance.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "advance.deleted",
      entityType: "SalaryAdvance",
      entityId: existing._id,
      oldValue: serializeAdvance(existing),
    });
    await touchPayrollFromAdvance(workspaceId, existing.employee_id, existing.toObject());
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Payroll variables ———
router.get(
  "/company-portal/payroll-variables",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const filter = { workspace_id: workspaceId, owner_user_id: ownerUserId };
    if (req.query.employeeId && mongoose.isValidObjectId(req.query.employeeId)) {
      filter.employee_id = req.query.employeeId;
    }
    const items = await PayrollVariable.find(filter).sort({ created_at: -1 }).limit(200).lean();
    res.json(success({ items: items.map(serializePayrollVariable) }));
  },
);

router.post(
  "/company-portal/payroll-variables",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    const data = parseBody(payrollVariableSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, data.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));

    const now = new Date();
    const fromDate = yearMonthFromDate(data.date);
    const year = data.year || fromDate?.year || now.getFullYear();
    const month = data.month || fromDate?.month || now.getMonth() + 1;
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, data.date, year, month))) {
      return;
    }
    const period = await ensurePayrollPeriod(workspaceId, ownerUserId, year, month);

    const created = await PayrollVariable.create({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      payroll_period_id: period._id,
      external_access_id: accessId,
      type: data.type,
      amount: data.amount,
      quantity: data.quantity ?? null,
      date: data.date ?? null,
      description: data.description ?? null,
      reference_period: data.referencePeriod ?? null,
      source: "external_portal",
      review_status: "pending_review",
    });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "payroll_variable.created",
      entityType: "PayrollVariable",
      entityId: created._id,
      newValue: serializePayrollVariable(created),
    });
    await touchPayrollFromVariable(workspaceId, employee._id, created);
    res.status(201).json(success(serializePayrollVariable(created)));
  },
);

router.patch(
  "/company-portal/payroll-variables/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    const data = parseBody(payrollVariablePatchSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Variable introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await PayrollVariable.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Variable introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (
      !(await guardPayrollPeriodWritable(
        res,
        workspaceId,
        ownerUserId,
        data.date ?? existing.date,
      ))
    ) {
      return;
    }

    const updates = {};
    if (data.type != null) updates.type = data.type;
    if (data.amount != null) updates.amount = data.amount;
    if (data.quantity !== undefined) updates.quantity = data.quantity;
    if (data.date !== undefined) updates.date = data.date;
    if (data.description !== undefined) updates.description = data.description;
    if (data.referencePeriod !== undefined) updates.reference_period = data.referencePeriod;

    const updated = await PayrollVariable.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true },
    ).lean();

    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "payroll_variable.updated",
      entityType: "PayrollVariable",
      entityId: existing._id,
      oldValue: serializePayrollVariable(existing),
      newValue: serializePayrollVariable(updated),
    });
    await touchPayrollFromVariable(workspaceId, existing.employee_id, updated, existing.toObject());
    res.json(success(serializePayrollVariable(updated)));
  },
);

const conventionAssignSchema = z
  .object({
    allowanceKey: z.string().min(1).max(220),
    enabled: z.boolean().optional(),
    amountOverride: z.number().min(0).max(1_000_000).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
  })
  .strict();

router.get(
  "/company-portal/employees/:employeeId/convention-allowances",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, req.params.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    const payload = await listAssignmentsForEmployee(ownerUserId, String(employee._id));
    res.json(success(payload));
  },
);

router.get(
  "/company-portal/employees/:employeeId/convention-allowances/catalogue",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, req.params.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    const { workspace } = await loadEmployeeAndWorkspace(ownerUserId, String(employee._id));
    const readyOnly = String(req.query.ready || "true") !== "false";
    const payload = await listCatalogueForEmployee(employee, workspace, { readyOnly });
    res.json(success(payload));
  },
);

router.post(
  "/company-portal/employees/:employeeId/convention-allowances",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    const data = parseBody(conventionAssignSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, req.params.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    try {
      const assignment = await upsertAssignment({
        ownerUserId,
        employeeId: String(employee._id),
        allowanceKey: data.allowanceKey,
        enabled: data.enabled,
        amountOverride: data.amountOverride,
        notes: data.notes,
        source: "external_portal",
      });
      await auditPortal(req, {
        workspaceId,
        actorType: "external_access",
        actorId: accessId,
        action: "convention_allowance.assigned",
        entityType: "EmployeeAgreementAllowance",
        entityId: assignment.id,
        newValue: assignment,
      });
      res.status(201).json(success(assignment));
    } catch (err) {
      return res.status(err.status || 400).json(failure(err.code || "ERROR", err.message));
    }
  },
);

router.delete(
  "/company-portal/employees/:employeeId/convention-allowances/:assignmentId",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, req.params.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    const ok = await removeAssignment(ownerUserId, String(employee._id), req.params.assignmentId);
    if (!ok) return res.status(404).json(failure("NOT_FOUND", "Affectation introuvable."));
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "convention_allowance.removed",
      entityType: "EmployeeAgreementAllowance",
      entityId: req.params.assignmentId,
    });
    res.json(success({ id: req.params.assignmentId }));
  },
);

router.delete(
  "/company-portal/payroll-variables/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("submit_payroll_variables"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Variable introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await PayrollVariable.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Variable introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, existing.date))) return;
    await PayrollVariable.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "payroll_variable.deleted",
      entityType: "PayrollVariable",
      entityId: existing._id,
      oldValue: serializePayrollVariable(existing),
    });
    await touchPayrollFromVariable(workspaceId, existing.employee_id, existing.toObject());
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Company holidays (calendar) ———
router.get(
  "/company-portal/holidays",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const filter = { workspace_id: workspaceId, owner_user_id: ownerUserId };
    const year = Number(req.query.year);
    if (Number.isFinite(year) && year >= 2000 && year <= 2100) {
      filter.date = { $gte: `${year}-01-01`, $lte: `${year}-12-31` };
    }
    const items = await CompanyHoliday.find(filter).sort({ date: 1 }).limit(400).lean();
    res.json(success({ items: items.map(serializeCompanyHoliday) }));
  },
);

router.post(
  "/company-portal/holidays",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const data = parseBody(companyHolidaySchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await CompanyHoliday.findOne({
      workspace_id: workspaceId,
      date: data.date,
    }).lean();
    if (existing) {
      return res
        .status(409)
        .json(failure("DUPLICATE_HOLIDAY", "Ce jour férié existe déjà dans le calendrier."));
    }
    const created = await CompanyHoliday.create({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      date: data.date,
      label: data.label.trim(),
      source: "manual",
    });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday.created",
      entityType: "CompanyHoliday",
      entityId: created._id,
      newValue: serializeCompanyHoliday(created),
    });
    res.status(201).json(success(serializeCompanyHoliday(created)));
  },
);

router.post(
  "/company-portal/holidays/seed",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const data = parseBody(holidaySeedSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const seeds = tunisianFixedHolidaysForYear(data.year);
    let createdCount = 0;
    const items = [];
    for (const seed of seeds) {
      const existing = await CompanyHoliday.findOne({
        workspace_id: workspaceId,
        date: seed.date,
      }).lean();
      if (existing) {
        items.push(serializeCompanyHoliday(existing));
        continue;
      }
      const created = await CompanyHoliday.create({
        workspace_id: workspaceId,
        owner_user_id: ownerUserId,
        date: seed.date,
        label: seed.label,
        code: seed.code || null,
        source: "seed",
      });
      createdCount += 1;
      items.push(serializeCompanyHoliday(created));
    }
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday.seeded",
      entityType: "CompanyHoliday",
      entityId: workspaceId,
      newValue: { year: data.year, createdCount },
    });
    res.status(201).json(success({ year: data.year, createdCount, items }));
  },
);

router.patch(
  "/company-portal/holidays/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    const data = parseBody(companyHolidayPatchSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Jour férié introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await CompanyHoliday.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Jour férié introuvable."));

    if (data.date && data.date !== existing.date) {
      const duplicate = await CompanyHoliday.findOne({
        workspace_id: workspaceId,
        date: data.date,
        _id: { $ne: existing._id },
      }).lean();
      if (duplicate) {
        return res
          .status(409)
          .json(failure("DUPLICATE_HOLIDAY", "Ce jour férié existe déjà dans le calendrier."));
      }
    }

    const updates = {};
    if (data.date != null) updates.date = data.date;
    if (data.label != null) updates.label = data.label.trim();

    const updated = await CompanyHoliday.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true },
    ).lean();
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday.updated",
      entityType: "CompanyHoliday",
      entityId: existing._id,
      oldValue: serializeCompanyHoliday(existing),
      newValue: serializeCompanyHoliday(updated),
    });
    res.json(success(serializeCompanyHoliday(updated)));
  },
);

router.delete(
  "/company-portal/holidays/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("view_employees"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Jour férié introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await CompanyHoliday.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Jour férié introuvable."));
    await CompanyHoliday.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday.deleted",
      entityType: "CompanyHoliday",
      entityId: existing._id,
      oldValue: serializeCompanyHoliday(existing),
    });
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Holiday worked (employee) ———
router.get(
  "/company-portal/holiday-worked",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    const { workspaceId, ownerUserId } = portalCtx(req);
    const filter = { workspace_id: workspaceId, owner_user_id: ownerUserId };
    if (req.query.employeeId && mongoose.isValidObjectId(req.query.employeeId)) {
      filter.employee_id = req.query.employeeId;
    }
    const items = await HolidayWorkedRecord.find(filter).sort({ date: -1 }).limit(200).lean();
    res.json(success({ items: items.map(serializeHolidayWorked) }));
  },
);

router.post(
  "/company-portal/holiday-worked",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    const data = parseBody(holidayWorkedSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const employee = await findOwnedEmployee(workspaceId, ownerUserId, data.employeeId);
    if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, data.date))) return;

    const holiday = await CompanyHoliday.findOne({
      workspace_id: workspaceId,
      date: data.date,
    }).lean();
    if (!holiday) {
      return res
        .status(400)
        .json(
          failure(
            "NOT_A_COMPANY_HOLIDAY",
            "Cette date n'est pas un jour férié du calendrier entreprise. Ajoutez-la d'abord dans Paramètres.",
          ),
        );
    }

    const duplicate = await HolidayWorkedRecord.findOne({
      workspace_id: workspaceId,
      employee_id: employee._id,
      date: data.date,
    }).lean();
    if (duplicate) {
      return res
        .status(409)
        .json(
          failure(
            "DUPLICATE_HOLIDAY_WORKED",
            "Ce jour férié travaillé est déjà déclaré pour cet employé.",
          ),
        );
    }

    const created = await HolidayWorkedRecord.create({
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
      employee_id: employee._id,
      external_access_id: accessId,
      date: data.date,
      note: data.note ?? null,
      source: "external_portal",
      review_status: "pending_review",
    });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday_worked.created",
      entityType: "HolidayWorkedRecord",
      entityId: created._id,
      newValue: serializeHolidayWorked(created),
    });
    await touchPayrollFromHolidayWorked(workspaceId, employee._id, created);
    res.status(201).json(
      success({
        ...serializeHolidayWorked(created),
        holidayLabel: holiday.label,
        dailyRate: dailyRateFromEmployee(employee),
      }),
    );
  },
);

router.delete(
  "/company-portal/holiday-worked/:id",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_absences"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Déclaration introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await HolidayWorkedRecord.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      owner_user_id: ownerUserId,
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Déclaration introuvable."));
    if (!isPortalSubmissionMutable(existing)) return reviewLockedResponse(res);
    if (!(await guardPayrollPeriodWritable(res, workspaceId, ownerUserId, existing.date))) return;
    await HolidayWorkedRecord.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "holiday_worked.deleted",
      entityType: "HolidayWorkedRecord",
      entityId: existing._id,
      oldValue: serializeHolidayWorked(existing),
    });
    await touchPayrollFromHolidayWorked(workspaceId, existing.employee_id, existing.toObject());
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Documents ———
router.get(
  "/company-portal/documents",
  authenticateCompanyAccess,
  async (req, res) => {
    const perms = req.companyAccess.permissions || [];
    const canView = perms.includes("view_uploaded_documents");
    const canUpload = perms.includes("upload_documents") || perms.includes("upload_invoices");
    if (!canView && !canUpload) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    const { workspaceId, accessId } = portalCtx(req);
    const filter = {
      workspace_id: workspaceId,
      $or: [{ external_access_id: accessId }, { uploaded_by_type: "external_portal" }],
    };
    if (req.query.employeeId && mongoose.isValidObjectId(req.query.employeeId)) {
      filter.employee_id = req.query.employeeId;
    }
    const items = await WorkspaceDocument.find(filter)
      .select("-file_data")
      .sort({ created_at: -1 })
      .limit(200)
      .lean();
    res.json(success({ items: items.map(serializePortalDocument) }));
  },
);

router.get(
  "/company-portal/documents/:id/download",
  authenticateCompanyAccess,
  async (req, res) => {
    const perms = req.companyAccess.permissions || [];
    const canView = perms.includes("view_uploaded_documents");
    const canUpload = perms.includes("upload_documents") || perms.includes("upload_invoices");
    if (!canView && !canUpload) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    }
    const { workspaceId, accessId } = portalCtx(req);
    const document = await WorkspaceDocument.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      $or: [{ external_access_id: accessId }, { uploaded_by_type: "external_portal" }],
    }).lean();
    if (!document) {
      return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    }
    const fileBuffer = workspaceFileBuffer(document.file_data);
    if (!fileBuffer) {
      return res.status(404).json(failure("NOT_FOUND", "Fichier introuvable."));
    }
    const fileName = safeDownloadName(document.file_name || document.title || "document");
    const disposition = req.query.inline === "1" ? "inline" : "attachment";
    res.setHeader("content-type", document.file_mime || "application/octet-stream");
    res.setHeader("content-length", String(fileBuffer.length));
    res.setHeader("content-disposition", `${disposition}; filename="${fileName}"`);
    res.end(fileBuffer);
  },
);

router.post(
  "/company-portal/documents",
  authenticateCompanyAccess,
  async (req, res) => {
    const perms = req.companyAccess.permissions || [];
    const data = parseBody(documentSchema, req.body, res);
    if (!data) return;

    const category = data.documentCategory || "general";
    if (category === "invoice" && !perms.includes("upload_invoices") && !perms.includes("upload_documents")) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    if (category !== "invoice" && !perms.includes("upload_documents") && !perms.includes("upload_invoices")) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }

    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    if (data.employeeId) {
      const employee = await findOwnedEmployee(workspaceId, ownerUserId, data.employeeId);
      if (!employee) return res.status(404).json(failure("NOT_FOUND", "Employé introuvable."));
    }

    let fileBuffer;
    try {
      fileBuffer = decodePortalFile(data.fileDataBase64);
    } catch (err) {
      return res.status(err.status || 400).json(failure(err.code || "FILE_ERROR", err.message));
    }

    const created = await WorkspaceDocument.create({
      user_id: ownerUserId,
      workspace_id: workspaceId,
      employee_id: data.employeeId || null,
      title: data.title,
      document_type: data.documentType || "professional-document",
      document_category: category,
      status: "review",
      processing_status: "pending_review",
      period_year: data.periodYear ?? null,
      period_month: data.periodMonth ?? null,
      uploaded_by_type: "external_portal",
      external_access_id: accessId,
      notes: data.notes ?? null,
      file_name: data.fileName,
      file_mime: data.fileMime || "application/octet-stream",
      file_size: fileBuffer.length,
      file_data: fileBuffer,
    });

    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "document.uploaded",
      entityType: "WorkspaceDocument",
      entityId: created._id,
      newValue: serializePortalDocument(created),
    });

    res.status(201).json(success(serializePortalDocument(created)));
  },
);

router.patch(
  "/company-portal/documents/:id",
  authenticateCompanyAccess,
  async (req, res) => {
    const perms = req.companyAccess.permissions || [];
    const canUpload = perms.includes("upload_documents") || perms.includes("upload_invoices");
    if (!canUpload) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    const data = parseBody(documentPatchSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await WorkspaceDocument.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      user_id: ownerUserId,
      uploaded_by_type: "external_portal",
    });
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));

    if (data.documentCategory === "invoice" && !perms.includes("upload_invoices") && !perms.includes("upload_documents")) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }

    const updates = {};
    if (data.title != null) updates.title = data.title;
    if (data.documentCategory != null) updates.document_category = data.documentCategory;
    if (data.periodYear !== undefined) updates.period_year = data.periodYear;
    if (data.periodMonth !== undefined) updates.period_month = data.periodMonth;
    if (data.notes !== undefined) updates.notes = data.notes;

    const updated = await WorkspaceDocument.findOneAndUpdate(
      { _id: existing._id },
      { $set: updates },
      { new: true },
    )
      .select("-file_data")
      .lean();

    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "document.updated",
      entityType: "WorkspaceDocument",
      entityId: existing._id,
      oldValue: serializePortalDocument(existing),
      newValue: serializePortalDocument(updated),
    });
    res.json(success(serializePortalDocument(updated)));
  },
);

router.delete(
  "/company-portal/documents/:id",
  authenticateCompanyAccess,
  async (req, res) => {
    const perms = req.companyAccess.permissions || [];
    const canUpload = perms.includes("upload_documents") || perms.includes("upload_invoices");
    if (!canUpload) {
      return res.status(403).json(failure("COMPANY_PERMISSION_DENIED", "Accès non autorisé."));
    }
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    }
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    const existing = await WorkspaceDocument.findOne({
      _id: req.params.id,
      workspace_id: workspaceId,
      user_id: ownerUserId,
      uploaded_by_type: "external_portal",
    }).select("-file_data");
    if (!existing) return res.status(404).json(failure("NOT_FOUND", "Document introuvable."));
    await WorkspaceDocument.deleteOne({ _id: existing._id });
    await auditPortal(req, {
      workspaceId,
      actorType: "external_access",
      actorId: accessId,
      action: "document.deleted",
      entityType: "WorkspaceDocument",
      entityId: existing._id,
      oldValue: serializePortalDocument(existing),
    });
    res.json(success({ id: String(existing._id) }));
  },
);

// ——— Accountant: customers ———

// ——— Company portal: fiscal source documents ———
// These routes use the company-access session to derive the workspace and owner.
// A portal client can create drafts only; reviewing and validation stay accountant-only.
router.get(
  "/company-portal/tax-parameters",
  authenticateCompanyAccess,
  requireCompanyAnyPermission("manage_sales", "manage_purchases"),
  async (req, res) => {
    const parsed = taxParameterListQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json(failure("VALIDATION_ERROR", "Date des paramètres fiscaux invalide.", parsed.error.flatten()));
    const parameters = await TaxParameter.find({
      active: true,
      effective_from: { $lte: parsed.data.date },
      $or: [{ effective_to: null }, { effective_to: { $gte: parsed.data.date } }],
    }).sort({ category: 1, rate_percent: 1, code: 1 }).lean();
    return res.json(success({
      effectiveDate: parsed.data.date,
      items: parameters.map((parameter) => ({
        code: parameter.code,
        category: parameter.category,
        label: parameter.label,
        ratePercent: parameter.rate_percent,
        sourceReference: parameter.source_reference ?? null,
        testOnly: Boolean(parameter.metadata?.test || parameter.metadata?.test_only || String(parameter.source_reference || "").toUpperCase().includes("TEST")),
      })),
    }));
  },
);

function portalPartyFilter(workspaceId, search) {
  const filter = { workspace_id: workspaceId, status: "active" };
  if (search) filter.$or = [
    { name: { $regex: search, $options: "i" } },
    { tax_identifier: { $regex: search, $options: "i" } },
  ];
  return filter;
}

router.get(
  "/company-portal/customers",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_sales"),
  async (req, res) => {
    const search = String(req.query.search || "").trim().slice(0, 120);
    const customers = await WorkspaceCustomer.find(portalPartyFilter(req.companyWorkspace._id, search)).sort({ name: 1 }).lean();
    return res.json(success({ items: customers.map(serializeCustomer) }));
  },
);

router.post(
  "/company-portal/customers",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_sales"),
  async (req, res) => {
    const data = parseBody(createCustomerSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    if (data.taxIdentifier && await WorkspaceCustomer.exists({ workspace_id: workspaceId, tax_identifier: data.taxIdentifier })) {
      return res.status(409).json(failure("DUPLICATE_CUSTOMER", "Un client avec ce matricule fiscal existe déjà."));
    }
    const created = await WorkspaceCustomer.create({ user_id: ownerUserId, workspace_id: workspaceId, ...customerFieldsFromBody(data) });
    const serialized = serializeCustomer(created);
    await auditPortal(req, { workspaceId, actorType: "external_access", actorId: accessId, action: "customer.created", entityType: "WorkspaceCustomer", entityId: created._id, newValue: serialized });
    return res.status(201).json(success(serialized));
  },
);

router.get(
  "/company-portal/suppliers",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_purchases"),
  async (req, res) => {
    const search = String(req.query.search || "").trim().slice(0, 120);
    const suppliers = await WorkspaceSupplier.find(portalPartyFilter(req.companyWorkspace._id, search)).sort({ name: 1 }).lean();
    return res.json(success({ items: suppliers.map(serializeSupplier) }));
  },
);

router.post(
  "/company-portal/suppliers",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_purchases"),
  async (req, res) => {
    const data = parseBody(createSupplierSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    if (data.taxIdentifier && await WorkspaceSupplier.exists({ workspace_id: workspaceId, tax_identifier: data.taxIdentifier })) {
      return res.status(409).json(failure("DUPLICATE_SUPPLIER", "Un fournisseur avec ce matricule fiscal existe déjà."));
    }
    const created = await WorkspaceSupplier.create({ user_id: ownerUserId, workspace_id: workspaceId, ...supplierFieldsFromBody(data) });
    const serialized = serializeSupplier(created);
    await auditPortal(req, { workspaceId, actorType: "external_access", actorId: accessId, action: "supplier.created", entityType: "WorkspaceSupplier", entityId: created._id, newValue: serialized });
    return res.status(201).json(success(serialized));
  },
);

// Company users may read only the source documents in the workspace carried by
// their signed CompanyAccess session.  No workspace id is accepted from the UI.
router.get(
  "/company-portal/sales",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_sales"),
  async (req, res) => {
    const parsed = salesListQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json(failure("VALIDATION_ERROR", "Paramètres invalides.", parsed.error.flatten()));
    const { workspaceId, ownerUserId } = portalCtx(req);
    const data = parsed.data;
    const filter = { workspace_id: workspaceId, user_id: ownerUserId };
    if (data.status) filter.status = data.status;
    if (data.documentType) filter.document_type = data.documentType;
    if (data.customerId) filter.customer_id = data.customerId;
    if (data.dateFrom || data.dateTo) {
      filter.document_date = {};
      if (data.dateFrom) filter.document_date.$gte = data.dateFrom;
      if (data.dateTo) filter.document_date.$lte = data.dateTo;
    }
    const [sales, total] = await Promise.all([
      WorkspaceSale.find(filter).sort({ document_date: -1, created_at: -1 }).limit(data.limit).lean(),
      WorkspaceSale.countDocuments(filter),
    ]);
    return res.json(success({ items: sales.map(serializeSale), total, limit: data.limit }));
  },
);

router.get(
  "/company-portal/sales/:saleId",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_sales"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.saleId)) return res.status(404).json(failure("NOT_FOUND", "Vente introuvable."));
    const { workspaceId, ownerUserId } = portalCtx(req);
    const sale = await WorkspaceSale.findOne({ _id: req.params.saleId, workspace_id: workspaceId, user_id: ownerUserId }).lean();
    if (!sale) return res.status(404).json(failure("NOT_FOUND", "Vente introuvable."));
    return res.json(success(serializeSale(sale)));
  },
);

router.get(
  "/company-portal/purchases",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_purchases"),
  async (req, res) => {
    const parsed = purchasesListQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json(failure("VALIDATION_ERROR", "Paramètres invalides.", parsed.error.flatten()));
    const { workspaceId, ownerUserId } = portalCtx(req);
    const data = parsed.data;
    const filter = { workspace_id: workspaceId, user_id: ownerUserId };
    if (data.status) filter.status = data.status;
    if (data.documentType) filter.document_type = data.documentType;
    if (data.supplierId) filter.supplier_id = data.supplierId;
    if (data.dateFrom || data.dateTo) {
      filter.document_date = {};
      if (data.dateFrom) filter.document_date.$gte = data.dateFrom;
      if (data.dateTo) filter.document_date.$lte = data.dateTo;
    }
    const [purchases, total] = await Promise.all([
      WorkspacePurchase.find(filter).sort({ document_date: -1, created_at: -1 }).limit(data.limit).lean(),
      WorkspacePurchase.countDocuments(filter),
    ]);
    return res.json(success({ items: purchases.map(serializePurchase), total, limit: data.limit }));
  },
);

router.get(
  "/company-portal/purchases/:purchaseId",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_purchases"),
  async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.purchaseId)) return res.status(404).json(failure("NOT_FOUND", "Achat introuvable."));
    const { workspaceId, ownerUserId } = portalCtx(req);
    const purchase = await WorkspacePurchase.findOne({ _id: req.params.purchaseId, workspace_id: workspaceId, user_id: ownerUserId }).lean();
    if (!purchase) return res.status(404).json(failure("NOT_FOUND", "Achat introuvable."));
    return res.json(success(serializePurchase(purchase)));
  },
);

router.post(
  "/company-portal/sales",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_sales"),
  async (req, res) => {
    const data = parseBody(createSaleSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    if ((data.documentType ?? "invoice") !== "invoice") return res.status(400).json(failure("CREDIT_NOTE_NOT_SUPPORTED_HERE", "Les avoirs doivent être créés depuis le workflow d'avoir."));
    const customer = await WorkspaceCustomer.findOne({ _id: data.customerId, workspace_id: workspaceId, user_id: ownerUserId, status: { $ne: "inactive" } }).lean();
    if (!customer) return res.status(404).json(failure("CUSTOMER_NOT_FOUND", "Client introuvable ou inactif."));
    if (await WorkspaceSale.exists({ workspace_id: workspaceId, user_id: ownerUserId, document_type: "invoice", document_number: data.documentNumber })) {
      return res.status(409).json(failure("DUPLICATE_SALE_NUMBER", "Une facture avec ce numéro existe déjà."));
    }
    try {
      const fiscalContext = await resolveSaleFiscalContext({ lines: data.lines, documentDate: data.documentDate });
      const calculated = calculateSale({ lines: data.lines, resolvedFiscalLines: fiscalContext.resolvedFiscalLines, stampDuty: fiscalContext.stampDuty });
      const created = await WorkspaceSale.create({
        user_id: ownerUserId, workspace_id: workspaceId, customer_id: customer._id, document_type: "invoice", original_sale_id: null,
        document_number: data.documentNumber, document_date: data.documentDate, status: "draft", customer_snapshot: buildSaleCustomerSnapshot(customer),
        lines: calculated.lines, total_ht: calculated.total_ht, total_fodec: calculated.total_fodec, total_vat: calculated.total_vat,
        stamp_duty: calculated.stamp_duty, total_ttc: calculated.total_ttc, vat_summary: calculated.vat_summary, notes: data.notes ?? null,
        metadata: { source: "company_portal" },
      });
      const serialized = serializeSale(created);
      await auditPortal(req, { workspaceId, actorType: "external_access", actorId: accessId, action: "sale.created", entityType: "WorkspaceSale", entityId: created._id, newValue: serialized });
      return res.status(201).json(success(serialized));
    } catch (err) {
      if (err?.status === 422) return res.status(422).json(failure(err.code || "FISCAL_ERROR", err.message || "Erreur fiscale.", err.details || null));
      if (err?.code === 11000) return res.status(409).json(failure("DUPLICATE_SALE_NUMBER", "Une facture avec ce numéro existe déjà."));
      throw err;
    }
  },
);

router.post(
  "/company-portal/purchases",
  authenticateCompanyAccess,
  requireCompanyPermission("manage_purchases"),
  async (req, res) => {
    const data = parseBody(createPurchaseSchema, req.body, res);
    if (!data) return;
    const { workspaceId, ownerUserId, accessId } = portalCtx(req);
    if ((data.documentType ?? "invoice") !== "invoice") return res.status(400).json(failure("INVALID_DOCUMENT_TYPE", "Cette route crée uniquement les factures fournisseur."));
    const supplier = await WorkspaceSupplier.findOne({ _id: data.supplierId, workspace_id: workspaceId, user_id: ownerUserId, status: { $ne: "inactive" } }).lean();
    if (!supplier) return res.status(404).json(failure("SUPPLIER_NOT_FOUND", "Fournisseur introuvable ou inactif."));
    if (await WorkspacePurchase.exists({ workspace_id: workspaceId, user_id: ownerUserId, supplier_id: supplier._id, document_type: "invoice", document_number: data.documentNumber })) {
      return res.status(409).json(failure("DUPLICATE_PURCHASE_NUMBER", "Cette facture fournisseur existe déjà."));
    }
    try {
      const fiscalContext = await resolvePurchaseFiscalContext({ lines: data.lines, documentDate: data.documentDate });
      const calculated = calculatePurchase({ lines: data.lines, resolvedFiscalLines: fiscalContext.resolvedFiscalLines, stampDuty: data.stampDuty ?? 0 });
      const created = await WorkspacePurchase.create({
        user_id: ownerUserId, workspace_id: workspaceId, supplier_id: supplier._id, document_type: "invoice", original_purchase_id: null,
        document_number: data.documentNumber, document_date: data.documentDate, status: "draft", supplier_snapshot: buildPurchaseSupplierSnapshot(supplier),
        lines: calculated.lines, total_ht: calculated.total_ht, total_fodec: calculated.total_fodec, total_vat: calculated.total_vat,
        // Supplier stamp is recorded separately. The generic declaration field
        // remains zero so it cannot be counted again as stamp due on sales.
        stamp_duty: 0, stamp_duty_supported: calculated.stamp_duty_supported, total_ttc: calculated.total_ttc, vat_summary: calculated.vat_summary, notes: data.notes ?? null,
        metadata: { source: "company_portal" },
      });
      const serialized = serializePurchase(created);
      await auditPortal(req, { workspaceId, actorType: "external_access", actorId: accessId, action: "purchase.created", entityType: "WorkspacePurchase", entityId: created._id, newValue: serialized });
      return res.status(201).json(success(serialized));
    } catch (err) {
      if (err?.status === 422) return res.status(422).json(failure(err.code || "PURCHASE_FISCAL_ERROR", err.message || "Erreur fiscale sur l'achat.", err.details || null));
      if (err?.code === 11000) return res.status(409).json(failure("DUPLICATE_PURCHASE_NUMBER", "Cette facture fournisseur existe déjà."));
      throw err;
    }
  },
);

// Source-document forms may only display rules already configured by accounting.
// This stays read-only: invoice entry must never create or change fiscal rates.
router.get(
  "/workspace-clients/:id/tax-parameters",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;

    const parsed = taxParameterListQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json(
        failure("VALIDATION_ERROR", "Date des paramètres fiscaux invalide.", parsed.error.flatten()),
      );
    }

    const fiscalDate = parsed.data.date;
    const parameters = await TaxParameter.find({
      active: true,
      effective_from: { $lte: fiscalDate },
      $or: [{ effective_to: null }, { effective_to: { $gte: fiscalDate } }],
    })
      .sort({ category: 1, rate_percent: 1, code: 1 })
      .lean();

    return res.json(
      success({
        effectiveDate: fiscalDate,
        items: parameters.map((parameter) => ({
          code: parameter.code,
          category: parameter.category,
          label: parameter.label,
          ratePercent: parameter.rate_percent,
          sourceReference: parameter.source_reference ?? null,
          testOnly: Boolean(
            parameter.metadata?.test ||
            parameter.metadata?.test_only ||
            String(parameter.source_reference || "").toUpperCase().includes("TEST"),
          ),
        })),
      }),
    );
  },
);

router.get(
  "/workspace-clients/:id/customers",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;

    const search = String(req.query.search || "").trim().slice(0, 120);
    const filter = { workspace_id: workspace._id, status: "active" };
    if (search) filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { tax_identifier: { $regex: search, $options: "i" } },
    ];
    const customers = await WorkspaceCustomer.find(filter)
      .sort({
        status: 1,
        name: 1,
      })
      .lean();

    res.json(
      success({
        items: customers.map(serializeCustomer),
      }),
    );
  },
);
router.post(
  "/workspace-clients/:id/customers",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;

    const data = parseBody(
      createCustomerSchema,
      req.body,
      res,
    );

    if (!data) return;

    // Avoid creating the same fiscal customer twice
    if (data.taxIdentifier) {
      const duplicate = await WorkspaceCustomer.findOne({
        workspace_id: workspace._id,
        tax_identifier: data.taxIdentifier,
      }).lean();

      if (duplicate) {
        return res.status(409).json(
          failure(
            "DUPLICATE_CUSTOMER",
            "Un client avec ce matricule fiscal existe déjà.",
          ),
        );
      }
    }

    const created = await WorkspaceCustomer.create({
      user_id: req.user._id,
      workspace_id: workspace._id,

      ...customerFieldsFromBody(data),
    });

    const serialized = serializeCustomer(created);

    await AuditEvent.create({
      workspace_id: workspace._id,

      actor_type: "user",
      actor_id: req.user._id,

      action: "customer.created",

      entity_type: "WorkspaceCustomer",
      entity_id: created._id,

      previous_value: null,
      new_value: serialized,

      ip: req.ip || null,
      user_agent: req.get("user-agent") || null,
    });

    res.status(201).json(
      success(serialized),
    );
  },
);
router.patch(
  "/workspace-clients/:id/customers/:customerId",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;

    if (!mongoose.isValidObjectId(req.params.customerId)) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Client introuvable.",
          ),
        );
    }

    const data = parseBody(
      updateCustomerSchema,
      req.body,
      res,
    );

    if (!data) return;

    const existing = await WorkspaceCustomer.findOne({
      _id: req.params.customerId,
      workspace_id: workspace._id,
      user_id: req.user._id,
    }).lean();

    if (!existing) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Client introuvable.",
          ),
        );
    }

    // Vérifier qu'un autre client n'utilise pas
    // déjà ce matricule fiscal.
    if (
      data.taxIdentifier &&
      data.taxIdentifier !== existing.tax_identifier
    ) {
      const duplicate =
        await WorkspaceCustomer.findOne({
          workspace_id: workspace._id,
          user_id: req.user._id,
          tax_identifier: data.taxIdentifier,
          _id: { $ne: existing._id },
        }).lean();

      if (duplicate) {
        return res.status(409).json(
          failure(
            "DUPLICATE_CUSTOMER",
            "Un client avec ce matricule fiscal existe déjà.",
          ),
        );
      }
    }

    const previous = serializeCustomer(existing);

    const updated =
      await WorkspaceCustomer.findOneAndUpdate(
        {
          _id: existing._id,
          workspace_id: workspace._id,
          user_id: req.user._id,
        },
        {
          $set: customerFieldsFromBody(data),
        },
        {
          new: true,
          runValidators: true,
        },
      ).lean();

    if (!updated) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Client introuvable.",
          ),
        );
    }

    const serialized = serializeCustomer(updated);

    await AuditEvent.create({
      workspace_id: workspace._id,

      actor_type: "user",
      actor_id: req.user._id,

      action: "customer.updated",

      entity_type: "WorkspaceCustomer",
      entity_id: updated._id,

      previous_value: previous,
      new_value: serialized,

      ip: req.ip || null,
      user_agent: req.get("user-agent") || null,
    });

    res.json(
      success(serialized),
    );
  },
);
// ——— Accountant: submissions review ———
router.get(
  "/workspace-clients/:id/portal-submissions",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const data = await listPendingSubmissions(workspace._id, req.user._id);
    res.json(success(data));
  },
);

router.post(
  "/workspace-clients/:id/portal-submissions/:kind/:submissionId/review",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const data = parseBody(reviewSchema, req.body, res);
    if (!data) return;
    if (!mongoose.isValidObjectId(req.params.submissionId)) {
      return res.status(404).json(failure("NOT_FOUND", "Soumission introuvable."));
    }

    try {
      const result = await reviewSubmission({
        kind: req.params.kind,
        id: req.params.submissionId,
        workspaceId: workspace._id,
        ownerUserId: req.user._id,
        decision: data.decision,
        reviewNotes: data.reviewNotes,
        reviewerUserId: req.user._id,
        req,
      });
      if (!result) return res.status(404).json(failure("NOT_FOUND", "Soumission introuvable."));
      res.json(success(result));
    } catch (err) {
      if (err.code === "NOT_PENDING") {
        return res.status(409).json(failure("NOT_PENDING", "Cette soumission n'est plus en attente."));
      }
      if (err.code === "UNKNOWN_KIND") {
        return res.status(400).json(failure("UNKNOWN_KIND", "Type de soumission inconnu."));
      }
      throw err;
    }
  },
);
// ——— Accountant: sales ———

router.get(
  "/workspace-clients/:id/sales",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    const parsed =
      salesListQuerySchema.safeParse(
        req.query,
      );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Paramètres invalides.",
          parsed.error.flatten(),
        ),
      );
    }

    const data = parsed.data;

    const filter = {
      workspace_id:
        workspace._id,

      user_id:
        req.user._id,
    };

    if (data.status) {
      filter.status =
        data.status;
    }

    if (data.documentType) {
      filter.document_type =
        data.documentType;
    }

    if (data.customerId) {
      filter.customer_id =
        data.customerId;
    }

    if (
      data.dateFrom ||
      data.dateTo
    ) {
      filter.document_date = {};

      if (data.dateFrom) {
        filter.document_date.$gte =
          data.dateFrom;
      }

      if (data.dateTo) {
        filter.document_date.$lte =
          data.dateTo;
      }
    }

    const [sales, total] =
      await Promise.all([
        WorkspaceSale.find(filter)
          .sort({
            document_date: -1,
            created_at: -1,
          })
          .limit(data.limit)
          .lean(),

        WorkspaceSale.countDocuments(
          filter,
        ),
      ]);

    return res.json(
      success({
        items:
          sales.map(serializeSale),

        total,

        limit:
          data.limit,
      }),
    );
  },
);

router.get(
  "/workspace-clients/:id/sales/monthly-summary",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const parsed =
      monthlySalesQuerySchema.safeParse(
        req.query,
      );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Période mensuelle invalide.",
          parsed.error.flatten(),
        ),
      );
    }

    try {
      const result =
        await getMonthlySalesAggregation({
          workspaceId:
            workspace._id,

          userId:
            req.user._id,

          year:
            parsed.data.year,

          month:
            parsed.data.month,
        });

      return res.json(
        success(result),
      );
    } catch (err) {
      if (
        err?.status === 400
      ) {
        return res.status(400).json(
          failure(
            err.code ||
              "INVALID_MONTHLY_PERIOD",

            err.message ||
              "Période invalide.",
          ),
        );
      }

      throw err;
    }
  },
);

router.get(
  "/workspace-clients/:id/sales/:saleId",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.saleId,
      )
    ) {
      return res.status(400).json(
        failure(
          "INVALID_SALE_ID",
          "Identifiant de vente invalide.",
        ),
      );
    }

    const sale =
      await WorkspaceSale.findOne({
        _id: req.params.saleId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,
      }).lean();

    if (!sale) {
      return res.status(404).json(
        failure(
          "SALE_NOT_FOUND",
          "Vente introuvable.",
        ),
      );
    }

    return res.json(
      success(
        serializeSale(sale),
      ),
    );
  },
);

router.post(
  "/workspace-clients/:id/sales",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    const data = parseBody(
      createSaleSchema,
      req.body,
      res,
    );

    if (!data) return;

    /*
     * Pour l'instant 4D crée uniquement
     * des factures.
     *
     * Les avoirs auront leur propre
     * workflow sécurisé en 4H.
     */
    const documentType =
      data.documentType ?? "invoice";

    if (
      documentType !== "invoice"
    ) {
      return res.status(400).json(
        failure(
          "CREDIT_NOTE_NOT_SUPPORTED_HERE",
          "Les avoirs doivent être créés depuis le workflow d'avoir.",
        ),
      );
    }

    /*
     * Vérifier que le client appartient
     * bien à cette entreprise.
     */
    const customer =
      await WorkspaceCustomer.findOne({
        _id: data.customerId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        status: {
  $ne: "inactive",
},
      }).lean();

    if (!customer) {
      return res.status(404).json(
        failure(
          "CUSTOMER_NOT_FOUND",
          "Client introuvable ou inactif.",
        ),
      );
    }

    /*
     * Eviter un numéro de facture
     * dupliqué dans la même entreprise.
     */
    const duplicate =
      await WorkspaceSale.findOne({
        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        document_type:
          "invoice",

        document_number:
          data.documentNumber,
      }).lean();

    if (duplicate) {
      return res.status(409).json(
        failure(
          "DUPLICATE_SALE_NUMBER",
          "Une facture avec ce numéro existe déjà.",
        ),
      );
    }

    try {
      /*
       * 1. Résoudre les taux fiscaux
       * applicables à la date.
       */
      const fiscalContext =
        await resolveSaleFiscalContext({
          lines: data.lines,

          documentDate:
            data.documentDate,
        });

      /*
       * 2. Faire les calculs backend.
       */
      const calculated =
        calculateSale({
          lines: data.lines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            fiscalContext.stampDuty,
        });

      /*
       * 3. Enregistrer le brouillon.
       */
      const created =
        await WorkspaceSale.create({
          user_id:
            req.user._id,

          workspace_id:
            workspace._id,

          customer_id:
            customer._id,

          document_type:
            "invoice",

          original_sale_id:
            null,

          document_number:
            data.documentNumber,

          document_date:
            data.documentDate,

          status:
            "draft",

          customer_snapshot:
            buildSaleCustomerSnapshot(
              customer,
            ),

          lines:
            calculated.lines,

          total_ht:
            calculated.total_ht,

          total_fodec:
            calculated.total_fodec,

          total_vat:
            calculated.total_vat,

          stamp_duty:
            calculated.stamp_duty,

          total_ttc:
            calculated.total_ttc,

          vat_summary:
            calculated.vat_summary,

          notes:
            data.notes ?? null,

          metadata: {
            source:
              "accountant_portal",
          },
        });

      const serialized =
        serializeSale(created);

      /*
       * 4. Audit
       */
      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "sale.created",

        entity_type:
          "WorkspaceSale",

        entity_id:
          created._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(201)
        .json(
          success(serialized),
        );
    } catch (err) {
      /*
       * Erreurs du resolver fiscal.
       */
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "FISCAL_ERROR",

            err.message ||
              "Erreur fiscale.",

            err.details || null,
          ),
        );
      }

      /*
       * Sécurité supplémentaire pour
       * l'index Mongo unique.
       */
      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_SALE_NUMBER",
            "Une facture avec ce numéro existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);
router.patch(
  "/workspace-clients/:id/sales/:saleId",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.saleId,
      )
    ) {
      return res.status(404).json(
        failure(
          "SALE_NOT_FOUND",
          "Vente introuvable.",
        ),
      );
    }

    const data = parseBody(
      updateDraftSaleSchema,
      req.body,
      res,
    );

    if (!data) return;

    if (
      Object.keys(data).length === 0
    ) {
      return res.status(400).json(
        failure(
          "NO_CHANGES",
          "Aucune modification fournie.",
        ),
      );
    }

    const existing =
      await WorkspaceSale.findOne({
        _id: req.params.saleId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,
      }).lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "SALE_NOT_FOUND",
          "Vente introuvable.",
        ),
      );
    }

    /*
     * Une vente validée ou annulée
     * ne doit plus être modifiable.
     */
    if (
      existing.status !== "draft"
    ) {
      return res.status(409).json(
        failure(
          "SALE_NOT_DRAFT",
          "Seule une vente en brouillon peut être modifiée.",
        ),
      );
    }

    const previous =
      serializeSale(existing);

    /*
     * -------------------------
     * CLIENT
     * -------------------------
     */

    let customer = null;

    if (data.customerId) {
      customer =
        await WorkspaceCustomer.findOne({
          _id: data.customerId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          status: {
            $ne: "inactive",
          },
        }).lean();

      if (!customer) {
        return res.status(404).json(
          failure(
            "CUSTOMER_NOT_FOUND",
            "Client introuvable ou inactif.",
          ),
        );
      }
    }

    /*
     * -------------------------
     * NUMERO DOCUMENT
     * -------------------------
     */

    if (
      data.documentNumber &&
      data.documentNumber !==
        existing.document_number
    ) {
      const duplicate =
        await WorkspaceSale.findOne({
          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          document_type:
            existing.document_type,

          document_number:
            data.documentNumber,

          _id: {
            $ne: existing._id,
          },
        }).lean();

      if (duplicate) {
        return res.status(409).json(
          failure(
            "DUPLICATE_SALE_NUMBER",
            "Une facture avec ce numéro existe déjà.",
          ),
        );
      }
    }

    /*
     * -------------------------
     * VALEURS FINALES DU DRAFT
     * -------------------------
     */

    const nextDocumentDate =
      data.documentDate ??
      existing.document_date;

    const shouldRecalculate =
      data.lines !== undefined ||
      data.documentDate !== undefined;

    const updates = {};

    if (
      data.documentNumber !== undefined
    ) {
      updates.document_number =
        data.documentNumber;
    }

    if (
      data.documentDate !== undefined
    ) {
      updates.document_date =
        data.documentDate;
    }

    if (data.notes !== undefined) {
      updates.notes =
        data.notes;
    }

    if (customer) {
      updates.customer_id =
        customer._id;

      updates.customer_snapshot =
        buildSaleCustomerSnapshot(
          customer,
        );
    }

    try {
      /*
       * Recalcul obligatoire si
       * lignes ou date changent.
       */
      if (shouldRecalculate) {
        const nextLines =
          data.lines !== undefined
            ? data.lines
            : saleLinesToInput(
                existing.lines,
              );

        const fiscalContext =
          await resolveSaleFiscalContext({
            lines:
              nextLines,

            documentDate:
              nextDocumentDate,
          });

        const calculated =
          calculateSale({
            lines:
              nextLines,

            resolvedFiscalLines:
              fiscalContext
                .resolvedFiscalLines,

            stampDuty:
              fiscalContext.stampDuty,
          });

        updates.lines =
          calculated.lines;

        updates.total_ht =
          calculated.total_ht;

        updates.total_fodec =
          calculated.total_fodec;

        updates.total_vat =
          calculated.total_vat;

        updates.stamp_duty =
          calculated.stamp_duty;

        updates.total_ttc =
          calculated.total_ttc;

        updates.vat_summary =
          calculated.vat_summary;
      }

      const updated =
        await WorkspaceSale.findOneAndUpdate(
          {
            _id:
              existing._id,

            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            /*
             * Protection supplémentaire
             * contre une validation
             * concurrente.
             */
            status:
              "draft",
          },
          {
            $set:
              updates,
          },
          {
            new: true,
            runValidators: true,
          },
        );

      if (!updated) {
        return res.status(409).json(
          failure(
            "SALE_NOT_DRAFT",
            "La vente n'est plus modifiable.",
          ),
        );
      }

      const serialized =
        serializeSale(updated);

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "sale.updated",

        entity_type:
          "WorkspaceSale",

        entity_id:
          updated._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res.json(
        success(serialized),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "FISCAL_ERROR",

            err.message ||
              "Erreur fiscale.",

            err.details || null,
          ),
        );
      }

      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_SALE_NUMBER",
            "Une facture avec ce numéro existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/purchases/refresh",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        monthlyDeclarationPeriodSchema,
        req.body,
        res,
      );

    if (!data) return;

    try {
      const result =
        await refreshMonthlyDeclarationPurchases({
          workspace,

          userId:
            req.user._id,

          year:
            data.year,

          month:
            data.month,
        });

      const declaration =
        result.declaration;

      const serialized =
        serializeMonthlyDeclaration(
          declaration,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          result.created
            ? "monthly_declaration.created"
            : "monthly_declaration.purchases_refreshed",

        entity_type:
          "MonthlyDeclaration",

        entity_id:
          declaration._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(
          result.created
            ? 201
            : 200,
        )
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 409
      ) {
        return res.status(409).json(
          failure(
            err.code,
            err.message,
          ),
        );
      }

      throw err;
    }
  },
);
router.post(
  "/workspace-clients/:id/monthly-declarations/sales/refresh",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        monthlyDeclarationPeriodSchema,
        req.body,
        res,
      );

    if (!data) return;

    try {
      const result =
        await refreshMonthlyDeclarationSales({
          workspace,

          userId:
            req.user._id,

          year:
            data.year,

          month:
            data.month,
        });

      const declaration =
        result.declaration;

      const serialized =
  serializeMonthlyDeclaration(
    declaration,
  );
      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          result.created
            ? "monthly_declaration.created"
            : "monthly_declaration.sales_refreshed",

        entity_type:
          "MonthlyDeclaration",

        entity_id:
          declaration._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(
          result.created
            ? 201
            : 200,
        )
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 409
      ) {
        return res.status(409).json(
          failure(
            err.code,
            err.message,
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/payroll/refresh",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        monthlyDeclarationPeriodSchema,
        req.body,
        res,
      );

    if (!data) return;

    try {
      const result =
        await refreshMonthlyDeclarationPayroll({
          workspace,

          userId:
            req.user._id,

          year:
            data.year,

          month:
            data.month,
        });

      const declaration =
        result.declaration;

      const serialized =
        serializeMonthlyDeclaration(
          declaration,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          result.created
            ? "monthly_declaration.created"
            : "monthly_declaration.payroll_refreshed",

        entity_type:
          "MonthlyDeclaration",

        entity_id:
          declaration._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(
          result.created
            ? 201
            : 200,
        )
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 409
      ) {
        return res.status(409).json(
          failure(
            err.code,
            err.message,
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/supporting-sources/refresh",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;

    const data = parseBody(monthlyDeclarationPeriodSchema, req.body, res);
    if (!data) return;

    try {
      const result = await refreshMonthlyDeclarationSupportingSources({
        workspace,
        userId: req.user._id,
        year: data.year,
        month: data.month,
      });
      const declaration = result.declaration;
      const serialized = serializeMonthlyDeclaration(declaration);
      await AuditEvent.create({
        workspace_id: workspace._id,
        actor_type: "user",
        actor_id: req.user._id,
        action: result.created
          ? "monthly_declaration.created"
          : "monthly_declaration.supporting_sources_refreshed",
        entity_type: "MonthlyDeclaration",
        entity_id: declaration._id,
        previous_value: null,
        new_value: serialized,
        ip: req.ip || null,
        user_agent: req.get("user-agent") || null,
      });
      return res.status(result.created ? 201 : 200).json(success(serialized));
    } catch (err) {
      if (err?.status === 409) {
        return res.status(409).json(failure(err.code, err.message));
      }
      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/calculate",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const data = parseBody(monthlyDeclarationPeriodSchema, req.body, res);
    if (!data) return;
    try {
      const result = await calculateMonthlyDeclaration({
        workspace,
        userId: req.user._id,
        year: data.year,
        month: data.month,
      });
      const serialized = serializeMonthlyDeclaration(result.declaration);
      await AuditEvent.create({
        workspace_id: workspace._id,
        actor_type: "user",
        actor_id: req.user._id,
        action: "monthly_declaration.calculated",
        entity_type: "MonthlyDeclaration",
        entity_id: result.declaration._id,
        previous_value: null,
        new_value: serialized,
        ip: req.ip || null,
        user_agent: req.get("user-agent") || null,
      });
      // A calculation attempt can legitimately surface persisted blocking
      // anomalies.  Return the declaration itself so the UI can display and
      // resolve them instead of turning a business result into a transport
      // failure.
      return res.json(success(serialized));
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json(failure(err.code || "MONTHLY_DECLARATION_CALCULATION_FAILED", err.message, err.details || null));
      }
      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/:declarationId/workflow/:action",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    if (!mongoose.isValidObjectId(req.params.declarationId)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    const declaration = await MonthlyDeclaration.findOne({
      _id: req.params.declarationId,
      workspace_id: workspace._id,
      user_id: req.user._id,
    });
    if (!declaration) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    try {
      const action = req.params.action;
      if (!["review", "validate", "approve"].includes(action)) {
        return res.status(400).json(failure("MONTHLY_DECLARATION_INVALID_ACTION", "Transition de déclaration invalide."));
      }
      const transitioned = await transitionMonthlyDeclaration({ declaration, action, userId: req.user._id });
      const serialized = serializeMonthlyDeclaration(transitioned);
      await AuditEvent.create({
        workspace_id: workspace._id,
        actor_type: "user",
        actor_id: req.user._id,
        action: `monthly_declaration.${action}d`,
        entity_type: "MonthlyDeclaration",
        entity_id: transitioned._id,
        previous_value: null,
        new_value: serialized,
        ip: req.ip || null,
        user_agent: req.get("user-agent") || null,
      });
      return res.json(success(serialized));
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json(failure(err.code || "MONTHLY_DECLARATION_WORKFLOW_FAILED", err.message, err.details || null));
      }
      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/:declarationId/internal-revision",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const declaration = mongoose.isValidObjectId(req.params.declarationId)
      ? await MonthlyDeclaration.findOne({ _id: req.params.declarationId, workspace_id: workspace._id, user_id: req.user._id })
      : null;
    if (!declaration) return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    try {
      const revision = await createInternalMonthlyDeclarationRevision({ declaration, workspace, userId: req.user._id });
      const serialized = serializeMonthlyDeclaration(revision);
      await AuditEvent.create({
        workspace_id: workspace._id, actor_type: "user", actor_id: req.user._id,
        action: "monthly_declaration.internal_revision_created", entity_type: "MonthlyDeclaration",
        entity_id: revision._id, previous_value: { based_on_declaration_id: String(declaration._id) },
        new_value: serialized, ip: req.ip || null, user_agent: req.get("user-agent") || null,
      });
      return res.status(201).json(success(serialized));
    } catch (err) {
      if (err?.status) return res.status(err.status).json(failure(err.code, err.message));
      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/:declarationId/cancel-revision",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const declaration = mongoose.isValidObjectId(req.params.declarationId)
      ? await MonthlyDeclaration.findOne({ _id: req.params.declarationId, workspace_id: workspace._id, user_id: req.user._id })
      : null;
    if (!declaration) return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    if (declaration.status !== "corrective" || declaration.filing_status === "filed" || declaration.generated_at) {
      return res.status(409).json(failure("MONTHLY_DECLARATION_CANCELLATION_NOT_ALLOWED", "Seule une révision non déposée et non générée peut être annulée."));
    }
    const previous = serializeMonthlyDeclaration(declaration);
    declaration.status = "cancelled";
    declaration.metadata = { ...(declaration.metadata || {}), cancellation_reason: "cancelled_by_user_before_filing", cancelled_at: new Date().toISOString() };
    await declaration.save();
    if (declaration.based_on_declaration_id) {
      await MonthlyDeclaration.updateOne(
        {
          _id: declaration.based_on_declaration_id,
          workspace_id: workspace._id,
          user_id: req.user._id,
          status: "superseded",
          "metadata.superseded_by_declaration_id": String(declaration._id),
        },
        { $set: { status: "generated" }, $unset: { "metadata.superseded_by_declaration_id": "" } },
      );
    }
    const serialized = serializeMonthlyDeclaration(declaration);
    await AuditEvent.create({
      workspace_id: workspace._id, actor_type: "user", actor_id: req.user._id,
      action: "monthly_declaration.revision_cancelled", entity_type: "MonthlyDeclaration",
      entity_id: declaration._id, previous_value: previous, new_value: serialized,
      ip: req.ip || null, user_agent: req.get("user-agent") || null,
    });
    return res.json(success(serialized));
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/:declarationId/corrective",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    if (!mongoose.isValidObjectId(req.params.declarationId)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    const declaration = await MonthlyDeclaration.findOne({
      _id: req.params.declarationId,
      workspace_id: workspace._id,
      user_id: req.user._id,
    });
    if (!declaration) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    try {
      const corrective = await createCorrectiveMonthlyDeclaration({ declaration, workspace, userId: req.user._id });
      const serialized = serializeMonthlyDeclaration(corrective);
      await AuditEvent.create({
        workspace_id: workspace._id,
        actor_type: "user",
        actor_id: req.user._id,
        action: "monthly_declaration.corrective_created",
        entity_type: "MonthlyDeclaration",
        entity_id: corrective._id,
        previous_value: { based_on_declaration_id: String(declaration._id) },
        new_value: serialized,
        ip: req.ip || null,
        user_agent: req.get("user-agent") || null,
      });
      return res.status(201).json(success(serialized));
    } catch (err) {
      if (err?.status) return res.status(err.status).json(failure(err.code, err.message));
      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/monthly-declarations/:declarationId/generate",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    if (!mongoose.isValidObjectId(req.params.declarationId)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    const declaration = await MonthlyDeclaration.findOne({
      _id: req.params.declarationId,
      workspace_id: workspace._id,
      user_id: req.user._id,
    });
    if (!declaration) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    try {
      const result = await generateMonthlyDeclarationArtifacts({ declaration, workspace, userId: req.user._id });
      const serialized = serializeMonthlyDeclaration(result.declaration);
      await AuditEvent.create({
        workspace_id: workspace._id,
        actor_type: "user",
        actor_id: req.user._id,
        action: "monthly_declaration.generated",
        entity_type: "MonthlyDeclaration",
        entity_id: result.declaration._id,
        previous_value: null,
        new_value: serialized,
        ip: req.ip || null,
        user_agent: req.get("user-agent") || null,
      });
      return res.status(201).json(success(serialized));
    } catch (err) {
      if (err?.status) {
        return res.status(err.status).json(failure(err.code || "MONTHLY_DECLARATION_GENERATION_FAILED", err.message, err.details || null));
      }
      throw err;
    }
  },
);

router.get(
  "/workspace-clients/:id/monthly-declarations/:declarationId/artifacts/:kind",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    if (!["xlsx", "xml", "pdf"].includes(req.params.kind)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_ARTIFACT_NOT_FOUND", "Artefact de déclaration introuvable."));
    }
    if (!mongoose.isValidObjectId(req.params.declarationId)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_NOT_FOUND", "Déclaration mensuelle introuvable."));
    }
    const declaration = await MonthlyDeclaration.findOne({
      _id: req.params.declarationId,
      workspace_id: workspace._id,
      user_id: req.user._id,
      status: { $in: ["generated", "superseded"] },
    }).lean();
    const documentId = artifactDocumentId(declaration, req.params.kind);
    if (!declaration || !documentId || !mongoose.isValidObjectId(documentId)) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_ARTIFACT_NOT_FOUND", "Artefact de déclaration introuvable."));
    }
    const document = await WorkspaceDocument.findOne({
      _id: documentId,
      workspace_id: workspace._id,
      user_id: req.user._id,
      monthly_declaration_id: declaration._id,
      artifact_type: req.params.kind,
    }).lean();
    const fileBuffer = workspaceFileBuffer(document?.file_data);
    if (!document || !fileBuffer) {
      return res.status(404).json(failure("MONTHLY_DECLARATION_ARTIFACT_NOT_FOUND", "Artefact de déclaration introuvable."));
    }
    res.setHeader("content-type", document.file_mime || "application/octet-stream");
    res.setHeader("content-length", String(fileBuffer.length));
    res.setHeader("content-disposition", `attachment; filename="${safeDownloadName(document.file_name || `declaration.${req.params.kind}`)}"`);
    res.setHeader("access-control-expose-headers", "content-disposition");
    return res.end(fileBuffer);
  },
);

router.get(
  "/workspace-clients/:id/monthly-declarations/history",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    const parsed = monthlyDeclarationPeriodSchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json(failure("VALIDATION_ERROR", "Période mensuelle invalide.", parsed.error.flatten()));
    const declarations = await MonthlyDeclaration.find({
      workspace_id: workspace._id, user_id: req.user._id,
      year: parsed.data.year, month: parsed.data.month,
    }).sort({ revision_number: 1 }).lean();
    return res.json(success(declarations.map(serializeMonthlyDeclaration)));
  },
);

router.get(
  "/workspace-clients/:id/monthly-declarations",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const parsed =
      monthlyDeclarationPeriodSchema.safeParse(
        req.query,
      );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Période mensuelle invalide.",
          parsed.error.flatten(),
        ),
      );
    }

    const declaration =
      await MonthlyDeclaration.findOne({
        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        year:
          parsed.data.year,

        month:
          parsed.data.month,

        status: { $ne: "cancelled" },

      })
        .sort({ revision_number: -1 })
        .lean();

    if (!declaration) {
      return res.status(404).json(
        failure(
          "MONTHLY_DECLARATION_NOT_FOUND",
          "Déclaration mensuelle introuvable.",
        ),
      );
    }

    return res.json(
      success(
        serializeMonthlyDeclaration(
          declaration,
        ),
      ),
    );
  },
);

// ——— Accountant: suppliers ———

router.get(
  "/workspace-clients/:id/suppliers",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const search = String(req.query.search || "").trim().slice(0, 120);
    const filter = { workspace_id: workspace._id, status: "active" };
    if (search) filter.$or = [
      { name: { $regex: search, $options: "i" } },
      { tax_identifier: { $regex: search, $options: "i" } },
    ];
    const suppliers =
      await WorkspaceSupplier.find(filter)
        .sort({
          status: 1,
          name: 1,
        })
        .lean();

    return res.json(
      success({
        items:
          suppliers.map(
            serializeSupplier,
          ),
      }),
    );
  },
);


router.post(
  "/workspace-clients/:id/suppliers",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        createSupplierSchema,
        req.body,
        res,
      );

    if (!data) return;

    /*
     * Même fournisseur fiscal :
     * on évite les doublons de
     * matricule dans le workspace.
     */
    if (data.taxIdentifier) {
      const duplicate =
        await WorkspaceSupplier
          .findOne({
            workspace_id:
              workspace._id,

            tax_identifier:
              data.taxIdentifier,
          })
          .lean();

      if (duplicate) {
        return res
          .status(409)
          .json(
            failure(
              "DUPLICATE_SUPPLIER",
              "Un fournisseur avec ce matricule fiscal existe déjà.",
            ),
          );
      }
    }

    const created =
      await WorkspaceSupplier.create({
        user_id:
          req.user._id,

        workspace_id:
          workspace._id,

        ...supplierFieldsFromBody(
          data,
        ),
      });

    const serialized =
      serializeSupplier(
        created,
      );

    await AuditEvent.create({
      workspace_id:
        workspace._id,

      actor_type:
        "user",

      actor_id:
        req.user._id,

      action:
        "supplier.created",

      entity_type:
        "WorkspaceSupplier",

      entity_id:
        created._id,

      previous_value:
        null,

      new_value:
        serialized,

      ip:
        req.ip || null,

      user_agent:
        req.get("user-agent") ||
        null,
    });

    return res
      .status(201)
      .json(
        success(serialized),
      );
  },
);


router.patch(
  "/workspace-clients/:id/suppliers/:supplierId",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.supplierId,
      )
    ) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Fournisseur introuvable.",
          ),
        );
    }

    const data =
      parseBody(
        updateSupplierSchema,
        req.body,
        res,
      );

    if (!data) return;

    const existing =
      await WorkspaceSupplier
        .findOne({
          _id:
            req.params.supplierId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,
        })
        .lean();

    if (!existing) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Fournisseur introuvable.",
          ),
        );
    }

    /*
     * Si le matricule change,
     * vérifier qu'un autre
     * fournisseur ne l'utilise pas.
     */
    if (
      data.taxIdentifier &&
      data.taxIdentifier !==
        existing.tax_identifier
    ) {
      const duplicate =
        await WorkspaceSupplier
          .findOne({
            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            tax_identifier:
              data.taxIdentifier,

            _id: {
              $ne:
                existing._id,
            },
          })
          .lean();

      if (duplicate) {
        return res
          .status(409)
          .json(
            failure(
              "DUPLICATE_SUPPLIER",
              "Un fournisseur avec ce matricule fiscal existe déjà.",
            ),
          );
      }
    }

    const previous =
      serializeSupplier(
        existing,
      );

    const updated =
      await WorkspaceSupplier
        .findOneAndUpdate(
          {
            _id:
              existing._id,

            workspace_id:
              workspace._id,

            user_id:
              req.user._id,
          },
          {
            $set:
              supplierFieldsFromBody(
                data,
              ),
          },
          {
            new: true,
            runValidators: true,
          },
        )
        .lean();

    if (!updated) {
      return res
        .status(404)
        .json(
          failure(
            "NOT_FOUND",
            "Fournisseur introuvable.",
          ),
        );
    }

    const serialized =
      serializeSupplier(
        updated,
      );

    await AuditEvent.create({
      workspace_id:
        workspace._id,

      actor_type:
        "user",

      actor_id:
        req.user._id,

      action:
        "supplier.updated",

      entity_type:
        "WorkspaceSupplier",

      entity_id:
        updated._id,

      previous_value:
        previous,

      new_value:
        serialized,

      ip:
        req.ip || null,

      user_agent:
        req.get("user-agent") ||
        null,
    });

    return res.json(
      success(serialized),
    );
  },
);

router.post(
  "/workspace-clients/:id/sales/:saleId/validate",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(req, res);

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.saleId,
      )
    ) {
      return res.status(404).json(
        failure(
          "SALE_NOT_FOUND",
          "Vente introuvable.",
        ),
      );
    }

    const existing =
      await WorkspaceSale.findOne({
        _id:
          req.params.saleId,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,
      }).lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "SALE_NOT_FOUND",
          "Vente introuvable.",
        ),
      );
    }

    /*
     * Les avoirs auront leur workflow
     * spécifique en 4H.
     */
    if (
      existing.document_type !==
      "invoice"
    ) {
      return res.status(400).json(
        failure(
          "INVALID_DOCUMENT_TYPE",
          "Ce workflow valide uniquement les factures.",
        ),
      );
    }

    /*
     * Pas de double validation.
     */
    if (
      existing.status !== "draft"
    ) {
      return res.status(409).json(
        failure(
          "SALE_NOT_DRAFT",
          "Seule une vente en brouillon peut être validée.",
        ),
      );
    }

    /*
     * Recharger le client ACTUEL.
     *
     * Le snapshot final sera pris
     * maintenant, pas depuis les anciennes
     * données du brouillon.
     */
    const customer =
      await WorkspaceCustomer.findOne({
        _id:
          existing.customer_id,

        workspace_id:
          workspace._id,

        user_id:
          req.user._id,

        status: {
          $ne: "inactive",
        },
      }).lean();

    if (!customer) {
      return res.status(422).json(
        failure(
          "CUSTOMER_NOT_AVAILABLE",
          "Le client associé à cette vente est introuvable ou inactif.",
        ),
      );
    }

    const inputLines =
      saleLinesToInput(
        existing.lines,
      );

    const previous =
      serializeSale(existing);

    try {
      /*
       * --------------------------------
       * 1. CONTROLES FISCAUX FINAUX
       * --------------------------------
       */
      const fiscalValidation =
        await validateFinalSaleFiscalTreatment({
          lines:
            inputLines,

          customer,

          documentDate:
            existing.document_date,
        });

      /*
       * --------------------------------
       * 2. RESOLUTION TVA / FODEC
       * --------------------------------
       */
      const fiscalContext =
        await resolveSaleFiscalContext({
          lines:
            inputLines,

          documentDate:
            existing.document_date,
        });

      const beforeStamp = calculateSale({
        lines: inputLines,
        resolvedFiscalLines: fiscalContext.resolvedFiscalLines,
        stampDuty: 0,
      });

      /*
       * --------------------------------
       * 3. TIMBRE
       * --------------------------------
       *
       * Le frontend ne choisit PAS
       * le montant.
       */
      const stampParameter =
        await resolveSaleStampDutyParameter({
          documentDate:
            existing.document_date,

          documentType:
            existing.document_type,

          totalTTCBeforeStamp:
            beforeStamp.total_ttc_before_stamp,

          decision:
            workspace.metadata?.stamp_duty_decision,
        });

      /*
       * --------------------------------
       * 4. RECALCUL FINAL
       * --------------------------------
       */
      const calculated =
        calculateSale({
          lines:
            inputLines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            stampParameter
              .amount_tnd,
        });

      /*
       * --------------------------------
       * 5. SNAPSHOT FINAL CLIENT
       * --------------------------------
       */
      const finalCustomerSnapshot =
        buildSaleCustomerSnapshot(
          customer,
        );

      const validatedAt =
        new Date();

      /*
       * --------------------------------
       * 6. VERROUILLAGE
       * --------------------------------
       *
       * status: draft dans le filtre
       * protège aussi contre deux validations
       * concurrentes.
       */
      const updated =
        await WorkspaceSale.findOneAndUpdate(
          {
            _id:
              existing._id,

            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            status:
              "draft",
          },
          {
            $set: {
              customer_snapshot:
                finalCustomerSnapshot,

              lines:
                calculated.lines,

              total_ht:
                calculated.total_ht,

              total_fodec:
                calculated.total_fodec,

              total_vat:
                calculated.total_vat,

              stamp_duty:
                calculated.stamp_duty,

              total_ttc:
                calculated.total_ttc,

              vat_summary:
                calculated.vat_summary,

              status:
                "validated",

              validated_at:
                validatedAt,

              validated_by:
                req.user._id,

              metadata: {
                ...(
                  existing.metadata &&
                  typeof existing.metadata ===
                    "object"
                    ? existing.metadata
                    : {}
                ),

                fiscal_validation: {
                  validated_at:
                    validatedAt.toISOString(),

                  stamp_parameter_code:
                    stampParameter.code,

                  stamp_source_reference:
                    stampParameter.source_reference ?? null,

                  stamp_treatment:
                    stampParameter.metadata?.treatment ?? "applicable",

                  stamp_seller_profile:
                    stampParameter.metadata?.seller_profile ??
                    workspace.metadata?.stamp_duty_decision?.seller_profile ??
                    null,

                  total_ttc_before_stamp:
                    calculated.total_ttc_before_stamp,

                  checked_policies:
                    fiscalValidation
                      .checkedPolicies,
                },
              },
            },
          },
          {
            new: true,
            runValidators: true,
          },
        );

      if (!updated) {
        return res.status(409).json(
          failure(
            "SALE_NOT_DRAFT",
            "La vente n'est plus en brouillon.",
          ),
        );
      }

      const serialized =
        serializeSale(updated);

      /*
       * --------------------------------
       * 7. AUDIT / TRACE
       * --------------------------------
       */
      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "sale.validated",

        entity_type:
          "WorkspaceSale",

        entity_id:
          updated._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res.json(
        success(serialized),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "FISCAL_VALIDATION_ERROR",

            err.message ||
              "Erreur de validation fiscale.",

            err.details || null,
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/purchases",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        createPurchaseSchema,
        req.body,
        res,
      );

    if (!data) return;

    const documentType =
      data.documentType ??
      "invoice";

    /*
     * Comme les ventes :
     * les avoirs fournisseurs auront
     * leur workflow séparé.
     */
    if (
      documentType !==
      "invoice"
    ) {
      return res.status(400).json(
        failure(
          "INVALID_DOCUMENT_TYPE",
          "Cette route crée uniquement les factures fournisseur.",
        ),
      );
    }

    /*
     * Le fournisseur doit appartenir
     * à la même entreprise et être actif.
     */
    const supplier =
      await WorkspaceSupplier
        .findOne({
          _id:
            data.supplierId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          status: {
            $ne:
              "inactive",
          },
        })
        .lean();

    if (!supplier) {
      return res.status(404).json(
        failure(
          "SUPPLIER_NOT_FOUND",
          "Fournisseur introuvable ou inactif.",
        ),
      );
    }

    /*
     * Eviter une même facture
     * fournisseur enregistrée deux fois.
     */
    const duplicate =
      await WorkspacePurchase
        .findOne({
          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          supplier_id:
            supplier._id,

          document_type:
            "invoice",

          document_number:
            data.documentNumber,
        })
        .lean();

    if (duplicate) {
      return res.status(409).json(
        failure(
          "DUPLICATE_PURCHASE_NUMBER",
          "Cette facture fournisseur existe déjà.",
        ),
      );
    }

    try {
      /*
       * TVA / FODEC viennent exclusivement
       * des TaxParameter datés.
       */
      const fiscalContext =
        await resolvePurchaseFiscalContext({
          lines:
            data.lines,

          documentDate:
            data.documentDate,
        });

      /* Le montant est recopié de la facture fournisseur, jamais inventé. */
      const calculated =
        calculatePurchase({
          lines:
            data.lines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            data.stampDuty ?? 0,
        });

      const created =
        await WorkspacePurchase.create({
          user_id:
            req.user._id,

          workspace_id:
            workspace._id,

          supplier_id:
            supplier._id,

          document_type:
            "invoice",

          original_purchase_id:
            null,

          document_number:
            data.documentNumber,

          document_date:
            data.documentDate,

          status:
            "draft",

          supplier_snapshot:
            buildPurchaseSupplierSnapshot(
              supplier,
            ),

          lines:
            calculated.lines,

          total_ht:
            calculated.total_ht,

          total_fodec:
            calculated.total_fodec,

          total_vat:
            calculated.total_vat,

          stamp_duty:
            0,

          stamp_duty_supported:
            calculated.stamp_duty_supported,

          total_ttc:
            calculated.total_ttc,

          vat_summary:
            calculated.vat_summary,

          notes:
            data.notes ??
            null,

          metadata: {
            source:
              "accountant_portal",
          },
        });

      const serialized =
        serializePurchase(
          created,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "purchase.created",

        entity_type:
          "WorkspacePurchase",

        entity_id:
          created._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get(
            "user-agent",
          ) || null,
      });

      return res
        .status(201)
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "PURCHASE_FISCAL_ERROR",

            err.message ||
              "Erreur fiscale sur l'achat.",

            err.details ||
              null,
          ),
        );
      }

      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_PURCHASE_NUMBER",
            "Cette facture fournisseur existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);

router.get(
  "/workspace-clients/:id/purchases",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const parsed =
      purchasesListQuerySchema.safeParse(
        req.query,
      );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Filtres achats invalides.",
          parsed.error.flatten(),
        ),
      );
    }

    const {
      status,
      documentType,
      supplierId,
      dateFrom,
      dateTo,
      limit,
    } = parsed.data;

    const filter = {
      workspace_id:
        workspace._id,

      user_id:
        req.user._id,
    };

    if (status) {
      filter.status =
        status;
    }

    if (documentType) {
      filter.document_type =
        documentType;
    }

    if (supplierId) {
      filter.supplier_id =
        supplierId;
    }

    if (
      dateFrom ||
      dateTo
    ) {
      filter.document_date = {};

      if (dateFrom) {
        filter.document_date.$gte =
          dateFrom;
      }

      if (dateTo) {
        filter.document_date.$lte =
          dateTo;
      }
    }

    const [
      purchases,
      total,
    ] =
      await Promise.all([
        WorkspacePurchase
          .find(filter)
          .sort({
            document_date: -1,
            created_at: -1,
          })
          .limit(limit)
          .lean(),

        WorkspacePurchase
          .countDocuments(
            filter,
          ),
      ]);

    return res.json(
      success({
        items:
          purchases.map(
            serializePurchase,
          ),

        total,

        limit,
      }),
    );
  },
);

router.get(
  "/workspace-clients/:id/purchases/monthly-summary",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const parsed =
      monthlyDeclarationPeriodSchema
        .safeParse(
          req.query,
        );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Période mensuelle invalide.",
          parsed.error.flatten(),
        ),
      );
    }

    const result =
      await getMonthlyPurchasesAggregation({
        workspaceId:
          workspace._id,

        userId:
          req.user._id,

        year:
          parsed.data.year,

        month:
          parsed.data.month,
      });

    return res.json(
      success(result),
    );
  },
);

router.get(
  "/workspace-clients/:id/purchases/:purchaseId",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.purchaseId,
      )
    ) {
      return res.status(400).json(
        failure(
          "INVALID_PURCHASE_ID",
          "Identifiant d’achat invalide.",
        ),
      );
    }

    const purchase =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.purchaseId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,
        })
        .lean();

    if (!purchase) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Achat introuvable.",
        ),
      );
    }

    return res.json(
      success(
        serializePurchase(
          purchase,
        ),
      ),
    );
  },
);

router.patch(
  "/workspace-clients/:id/purchases/:purchaseId",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.purchaseId,
      )
    ) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Achat introuvable.",
        ),
      );
    }

    const data =
      parseBody(
        updateDraftPurchaseSchema,
        req.body,
        res,
      );

    if (!data) return;

    if (
      Object.keys(data).length === 0
    ) {
      return res.status(400).json(
        failure(
          "EMPTY_UPDATE",
          "Aucune modification fournie.",
        ),
      );
    }

    const existing =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.purchaseId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,
        })
        .lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Achat introuvable.",
        ),
      );
    }

    /*
     * Pour l'instant ce PATCH concerne
     * uniquement les factures fournisseur.
     */
    if (
      existing.document_type !==
      "invoice"
    ) {
      return res.status(400).json(
        failure(
          "INVALID_DOCUMENT_TYPE",
          "Ce workflow modifie uniquement les factures fournisseur.",
        ),
      );
    }

    /*
     * Aucun changement silencieux
     * après validation.
     */
    if (
      existing.status !==
      "draft"
    ) {
      return res.status(409).json(
        failure(
          "PURCHASE_NOT_DRAFT",
          "Seul un achat en brouillon peut être modifié.",
        ),
      );
    }

    const supplierId =
      data.supplierId ??
      String(
        existing.supplier_id,
      );

    /*
     * Si le fournisseur change,
     * vérifier le nouveau fournisseur.
     */
    let supplier = null;

    if (data.supplierId) {
      supplier =
        await WorkspaceSupplier
          .findOne({
            _id:
              supplierId,

            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            status: {
              $ne:
                "inactive",
            },
          })
          .lean();

      if (!supplier) {
        return res.status(404).json(
          failure(
            "SUPPLIER_NOT_FOUND",
            "Fournisseur introuvable ou inactif.",
          ),
        );
      }
    }

    const documentNumber =
      data.documentNumber ??
      existing.document_number;

    /*
     * Unicité :
     * même fournisseur +
     * même type +
     * même numéro.
     */
    if (
      data.documentNumber ||
      data.supplierId
    ) {
      const duplicate =
        await WorkspacePurchase
          .findOne({
            workspace_id:
              workspace._id,

            user_id:
              req.user._id,

            supplier_id:
              supplierId,

            document_type:
              "invoice",

            document_number:
              documentNumber,

            _id: {
              $ne:
                existing._id,
            },
          })
          .lean();

      if (duplicate) {
        return res.status(409).json(
          failure(
            "DUPLICATE_PURCHASE_NUMBER",
            "Cette facture fournisseur existe déjà.",
          ),
        );
      }
    }

    const previous =
      serializePurchase(
        existing,
      );

    const updates = {};

    if (
      data.supplierId !== undefined
    ) {
      updates.supplier_id =
        supplier._id;

      updates.supplier_snapshot =
        buildPurchaseSupplierSnapshot(
          supplier,
        );
    }

    if (
      data.documentNumber !==
      undefined
    ) {
      updates.document_number =
        data.documentNumber;
    }

    if (
      data.documentDate !==
      undefined
    ) {
      updates.document_date =
        data.documentDate;
    }

    if (
      data.notes !== undefined
    ) {
      updates.notes =
        data.notes;
    }

    /*
     * Recalcul uniquement si les
     * lignes ou la date fiscale changent.
     */
    const mustRecalculate =
      data.lines !== undefined ||
      data.documentDate !== undefined ||
      data.stampDuty !== undefined;

    try {
      if (mustRecalculate) {
        const inputLines =
          data.lines !== undefined
            ? data.lines
            : purchaseLinesToInput(
                existing.lines,
              );

        const documentDate =
          data.documentDate ??
          existing.document_date;

        const fiscalContext =
          await resolvePurchaseFiscalContext({
            lines:
              inputLines,

            documentDate,
          });

        const calculated =
          calculatePurchase({
            lines:
              inputLines,

            resolvedFiscalLines:
              fiscalContext
                .resolvedFiscalLines,

            stampDuty:
              data.stampDuty ??
              existing.stamp_duty_supported ??
              existing.stamp_duty ??
              0,
          });

        updates.lines =
          calculated.lines;

        updates.total_ht =
          calculated.total_ht;

        updates.total_fodec =
          calculated.total_fodec;

        updates.total_vat =
          calculated.total_vat;

        updates.stamp_duty =
          0;

        updates.stamp_duty_supported =
          calculated.stamp_duty_supported;

        updates.total_ttc =
          calculated.total_ttc;

        updates.vat_summary =
          calculated.vat_summary;
      }

      /*
       * status:draft dans le filtre
       * protège aussi contre une
       * validation concurrente.
       */
      const updated =
        await WorkspacePurchase
          .findOneAndUpdate(
            {
              _id:
                existing._id,

              workspace_id:
                workspace._id,

              user_id:
                req.user._id,

              status:
                "draft",
            },
            {
              $set:
                updates,
            },
            {
              new: true,
              runValidators: true,
            },
          )
          .lean();

      if (!updated) {
        return res.status(409).json(
          failure(
            "PURCHASE_NOT_DRAFT",
            "L'achat n'est plus modifiable.",
          ),
        );
      }

      const serialized =
        serializePurchase(
          updated,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "purchase.updated",

        entity_type:
          "WorkspacePurchase",

        entity_id:
          updated._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res.json(
        success(serialized),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "PURCHASE_FISCAL_ERROR",

            err.message ||
              "Erreur fiscale sur l'achat.",

            err.details ||
              null,
          ),
        );
      }

      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_PURCHASE_NUMBER",
            "Cette facture fournisseur existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/purchases/:purchaseId/validate",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.purchaseId,
      )
    ) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Achat introuvable.",
        ),
      );
    }

    const existing =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.purchaseId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,
        })
        .lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Achat introuvable.",
        ),
      );
    }

    /*
     * Les avoirs fournisseurs auront
     * leur propre workflow.
     */
    if (
      existing.document_type !==
      "invoice"
    ) {
      return res.status(400).json(
        failure(
          "INVALID_DOCUMENT_TYPE",
          "Ce workflow valide uniquement les factures fournisseur.",
        ),
      );
    }

    if (
      existing.status !==
      "draft"
    ) {
      return res.status(409).json(
        failure(
          "PURCHASE_NOT_DRAFT",
          "Seul un achat en brouillon peut être validé.",
        ),
      );
    }

    /*
     * On reprend le fournisseur ACTUEL
     * avant de figer le snapshot final.
     */
    const supplier =
      await WorkspaceSupplier
        .findOne({
          _id:
            existing.supplier_id,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          status: {
            $ne:
              "inactive",
          },
        })
        .lean();

    if (!supplier) {
      return res.status(422).json(
        failure(
          "SUPPLIER_NOT_AVAILABLE",
          "Le fournisseur associé à cet achat est introuvable ou inactif.",
        ),
      );
    }

    const inputLines =
      purchaseLinesToInput(
        existing.lines,
      );

    const previous =
      serializePurchase(
        existing,
      );

    try {
      /*
       * 1. Contrôles fiscaux finaux.
       */
      const fiscalValidation =
        await validateFinalPurchaseFiscalTreatment({
          lines:
            inputLines,

          supplier,

          documentDate:
            existing.document_date,
        });

      /*
       * 2. Re-résolution officielle
       * TVA / FODEC.
       */
      const fiscalContext =
        await resolvePurchaseFiscalContext({
          lines:
            inputLines,

          documentDate:
            existing.document_date,
        });

      /*
       * 3. Recalcul final.
       *
       * On conserve le timbre actuellement
       * enregistré sur le document.
       * Aucune nouvelle règle n'est inventée.
       */
      const calculated =
        calculatePurchase({
          lines:
            inputLines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            existing.stamp_duty_supported ??
            existing.stamp_duty ??
            0,
        });

      /*
       * 4. Snapshot final du fournisseur.
       */
      const finalSupplierSnapshot =
        buildPurchaseSupplierSnapshot(
          supplier,
        );

      const validatedAt =
        new Date();

      /*
       * 5. Passage atomique
       * draft -> validated.
       */
      const updated =
        await WorkspacePurchase
          .findOneAndUpdate(
            {
              _id:
                existing._id,

              workspace_id:
                workspace._id,

              user_id:
                req.user._id,

              document_type:
                "invoice",

              status:
                "draft",
            },
            {
              $set: {
                supplier_snapshot:
                  finalSupplierSnapshot,

                lines:
                  calculated.lines,

                total_ht:
                  calculated.total_ht,

                total_fodec:
                  calculated.total_fodec,

                total_vat:
                  calculated.total_vat,

                stamp_duty:
                  0,

                stamp_duty_supported:
                  calculated.stamp_duty_supported,

                total_ttc:
                  calculated.total_ttc,

                vat_summary:
                  calculated.vat_summary,

                status:
                  "validated",

                validated_at:
                  validatedAt,

                validated_by:
                  req.user._id,

                metadata: {
                  ...(
                    existing.metadata &&
                    typeof existing.metadata ===
                      "object"
                      ? existing.metadata
                      : {}
                  ),

                  fiscal_validation: {
                    validated_at:
                      validatedAt
                        .toISOString(),

                    checked_policies:
                      fiscalValidation
                        .checkedPolicies,
                  },
                },
              },
            },
            {
              new:
                true,

              runValidators:
                true,
            },
          )
          .lean();

      if (!updated) {
        return res.status(409).json(
          failure(
            "PURCHASE_NOT_DRAFT",
            "L'achat n'est plus modifiable.",
          ),
        );
      }

      const serialized =
        serializePurchase(
          updated,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "purchase.validated",

        entity_type:
          "WorkspacePurchase",

        entity_id:
          updated._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get(
            "user-agent",
          ) || null,
      });

      return res.json(
        success(serialized),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "PURCHASE_FISCAL_ERROR",

            err.message ||
              "Erreur fiscale sur l'achat.",

            err.details ||
              null,
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/purchases/:purchaseId/credit-notes",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.purchaseId,
      )
    ) {
      return res.status(404).json(
        failure(
          "PURCHASE_NOT_FOUND",
          "Facture fournisseur introuvable.",
        ),
      );
    }

    const data =
      parseBody(
        createPurchaseCreditNoteSchema,
        req.body,
        res,
      );

    if (!data) return;

    /*
     * Facture fournisseur originale.
     */
    const original =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.purchaseId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          document_type:
            "invoice",

          status:
            "validated",
        })
        .lean();

    if (!original) {
      return res.status(404).json(
        failure(
          "VALIDATED_PURCHASE_NOT_FOUND",
          "La facture fournisseur d'origine est introuvable ou non validée.",
        ),
      );
    }

    /*
     * Fournisseur lié à la facture originale.
     */
    const supplier =
      await WorkspaceSupplier
        .findOne({
          _id:
            original.supplier_id,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          status: {
            $ne:
              "inactive",
          },
        })
        .lean();

    if (!supplier) {
      return res.status(422).json(
        failure(
          "SUPPLIER_NOT_AVAILABLE",
          "Le fournisseur associé est introuvable ou inactif.",
        ),
      );
    }

    /*
     * Même fournisseur + avoir +
     * même numéro = interdit.
     */
    const duplicate =
      await WorkspacePurchase
        .findOne({
          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          supplier_id:
            original.supplier_id,

          document_type:
            "credit_note",

          document_number:
            data.documentNumber,
        })
        .lean();

    if (duplicate) {
      return res.status(409).json(
        failure(
          "DUPLICATE_PURCHASE_CREDIT_NOTE",
          "Cet avoir fournisseur existe déjà.",
        ),
      );
    }

    try {
      const fiscalContext =
        await resolvePurchaseFiscalContext({
          lines:
            data.lines,

          documentDate:
            data.documentDate,
        });

      const calculated =
        calculatePurchase({
          lines:
            data.lines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          /*
           * Pas de règle de timbre
           * d'avoir fournisseur inventée.
           */
          stampDuty:
            0,
        });

      const created =
        await WorkspacePurchase.create({
          user_id:
            req.user._id,

          workspace_id:
            workspace._id,

          supplier_id:
            original.supplier_id,

          document_type:
            "credit_note",

          original_purchase_id:
            original._id,

          document_number:
            data.documentNumber,

          document_date:
            data.documentDate,

          status:
            "draft",

          supplier_snapshot:
            buildPurchaseSupplierSnapshot(
              supplier,
            ),

          lines:
            calculated.lines,

          total_ht:
            calculated.total_ht,

          total_fodec:
            calculated.total_fodec,

          total_vat:
            calculated.total_vat,

          stamp_duty:
            0,

          total_ttc:
            calculated.total_ttc,

          vat_summary:
            calculated.vat_summary,

          notes:
            data.notes ??
            null,

          metadata: {
            original_purchase_id:
              String(original._id),
          },
        });

      const serialized =
        serializePurchase(
          created,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "purchase_credit_note.created",

        entity_type:
          "WorkspacePurchase",

        entity_id:
          created._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get("user-agent") ||
          null,
      });

      return res
        .status(201)
        .json(
          success(serialized),
        );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "PURCHASE_FISCAL_ERROR",

            err.message,

            err.details ||
              null,
          ),
        );
      }

      if (
        err?.code === 11000
      ) {
        return res.status(409).json(
          failure(
            "DUPLICATE_PURCHASE_CREDIT_NOTE",
            "Cet avoir fournisseur existe déjà.",
          ),
        );
      }

      throw err;
    }
  },
);

router.post(
  "/workspace-clients/:id/purchases/:purchaseId/credit-notes/:creditNoteId/validate",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.purchaseId,
      ) ||
      !mongoose.isValidObjectId(
        req.params.creditNoteId,
      )
    ) {
      return res.status(404).json(
        failure(
          "PURCHASE_CREDIT_NOTE_NOT_FOUND",
          "Avoir fournisseur introuvable.",
        ),
      );
    }

    /*
     * 1. Facture fournisseur originale.
     */
    const original =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.purchaseId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          document_type:
            "invoice",

          status:
            "validated",
        })
        .lean();

    if (!original) {
      return res.status(404).json(
        failure(
          "VALIDATED_PURCHASE_NOT_FOUND",
          "La facture fournisseur d'origine est introuvable ou non validée.",
        ),
      );
    }

    /*
     * 2. Avoir fournisseur.
     */
    const existing =
      await WorkspacePurchase
        .findOne({
          _id:
            req.params.creditNoteId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          document_type:
            "credit_note",

          original_purchase_id:
            original._id,
        })
        .lean();

    if (!existing) {
      return res.status(404).json(
        failure(
          "PURCHASE_CREDIT_NOTE_NOT_FOUND",
          "Avoir fournisseur introuvable pour cette facture.",
        ),
      );
    }

    if (
      existing.status !==
      "draft"
    ) {
      return res.status(409).json(
        failure(
          "PURCHASE_CREDIT_NOTE_NOT_DRAFT",
          "Seul un avoir fournisseur en brouillon peut être validé.",
        ),
      );
    }

    /*
     * 3. Protection d'intégrité :
     * même fournisseur que
     * la facture d'origine.
     */
    if (
      String(
        existing.supplier_id,
      ) !==
      String(
        original.supplier_id,
      )
    ) {
      return res.status(422).json(
        failure(
          "PURCHASE_CREDIT_NOTE_SUPPLIER_MISMATCH",
          "Le fournisseur de l'avoir ne correspond pas à celui de la facture d'origine.",
        ),
      );
    }

    /*
     * 4. Fournisseur actuel.
     */
    const supplier =
      await WorkspaceSupplier
        .findOne({
          _id:
            original.supplier_id,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,

          status: {
            $ne:
              "inactive",
          },
        })
        .lean();

    if (!supplier) {
      return res.status(422).json(
        failure(
          "SUPPLIER_NOT_AVAILABLE",
          "Le fournisseur associé est introuvable ou inactif.",
        ),
      );
    }

    const inputLines =
      purchaseLinesToInput(
        existing.lines,
      );

    const previous =
      serializePurchase(
        existing,
      );

    try {
      /*
       * 5. Contrôles fiscaux finaux.
       */
      const fiscalValidation =
        await validateFinalPurchaseFiscalTreatment({
          lines:
            inputLines,

          supplier,

          documentDate:
            existing.document_date,
        });

      /*
       * 6. Re-résolution TVA / FODEC.
       */
      const fiscalContext =
        await resolvePurchaseFiscalContext({
          lines:
            inputLines,

          documentDate:
            existing.document_date,
        });

      /*
       * 7. Recalcul final.
       *
       * Pas de règle de timbre
       * fournisseur inventée.
       */
      const calculated =
        calculatePurchase({
          lines:
            inputLines,

          resolvedFiscalLines:
            fiscalContext
              .resolvedFiscalLines,

          stampDuty:
            existing.stamp_duty ??
            0,
        });

      const validatedAt =
        new Date();

      /*
       * 8. Validation atomique.
       */
      const updated =
        await WorkspacePurchase
          .findOneAndUpdate(
            {
              _id:
                existing._id,

              workspace_id:
                workspace._id,

              user_id:
                req.user._id,

              document_type:
                "credit_note",

              original_purchase_id:
                original._id,

              status:
                "draft",
            },
            {
              $set: {
                supplier_snapshot:
                  buildPurchaseSupplierSnapshot(
                    supplier,
                  ),

                lines:
                  calculated.lines,

                total_ht:
                  calculated.total_ht,

                total_fodec:
                  calculated.total_fodec,

                total_vat:
                  calculated.total_vat,

                stamp_duty:
                  calculated.stamp_duty,

                total_ttc:
                  calculated.total_ttc,

                vat_summary:
                  calculated.vat_summary,

                status:
                  "validated",

                validated_at:
                  validatedAt,

                validated_by:
                  req.user._id,

                metadata: {
                  ...(
                    existing.metadata &&
                    typeof existing.metadata ===
                      "object"
                      ? existing.metadata
                      : {}
                  ),

                  original_purchase_id:
                    String(
                      original._id,
                    ),

                  fiscal_validation: {
                    validated_at:
                      validatedAt
                        .toISOString(),

                    checked_policies:
                      fiscalValidation
                        .checkedPolicies,
                  },
                },
              },
            },
            {
              new:
                true,

              runValidators:
                true,
            },
          )
          .lean();

      if (!updated) {
        return res.status(409).json(
          failure(
            "PURCHASE_CREDIT_NOTE_NOT_DRAFT",
            "L'avoir fournisseur n'est plus modifiable.",
          ),
        );
      }

      const serialized =
        serializePurchase(
          updated,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "purchase_credit_note.validated",

        entity_type:
          "WorkspacePurchase",

        entity_id:
          updated._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get(
            "user-agent",
          ) || null,
      });

      return res.json(
        success(serialized),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res.status(422).json(
          failure(
            err.code ||
              "PURCHASE_FISCAL_ERROR",

            err.message,

            err.details ||
              null,
          ),
        );
      }

      throw err;
    }
  },
);

const createSupplierPaymentSchema =
  z
    .object({
      purchaseId:
        objectId,

      paymentDate:
        dateStr,

      amountTTC: z
        .number()
        .positive(
          "Le montant du paiement doit être supérieur à zéro.",
        ),

      paymentMethod: z.enum([
        "cash",
        "bank_transfer",
        "cheque",
        "card",
        "bill_of_exchange",
        "other",
      ]),

      paymentReference:
        optionalTrimmed(160),

      /*
       * Facultatif au draft.
       *
       * On demandera les informations
       * nécessaires avant validation
       * fiscale si besoin.
       */
      fiscalNatureCode:
        optionalTrimmed(120),

      notes:
        optionalTrimmed(2000),
    })
    .strict();
const supplierWithholdingBasisSchema =
  z
    .object({
      withholdingBase: z.number().min(0),
      withholdingAmount: z.number().min(0),
      netPaidAmount: z.number().min(0),
      basisReference: z.string().trim().min(1).max(500),
    })
    .strict();
const supplierPaymentsListQuerySchema =
  z
    .object({
      purchaseId:
        objectId.optional(),

      supplierId:
        objectId.optional(),

      status: z
        .enum([
          "draft",
          "validated",
          "cancelled",
        ])
        .optional(),

      dateFrom:
        dateStr.optional(),

      dateTo:
        dateStr.optional(),

      limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(200)
        .default(100),
    })
    .strict();

    router.post(
  "/workspace-clients/:id/supplier-payments",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const data =
      parseBody(
        createSupplierPaymentSchema,
        req.body,
        res,
      );

    if (!data) return;

    try {
      /*
       * Vérifie :
       *
       * - facture validée
       * - avoirs validés
       * - paiements déjà alloués
       * - solde restant
       */
      const payableState =
        await getPurchasePayableState({
          workspaceId:
            workspace._id,

          userId:
            req.user._id,

          purchaseId:
            data.purchaseId,
        });

      if (
        payableState
          .remainingAmount <= 0
      ) {
        return res.status(409).json(
          failure(
            "PURCHASE_ALREADY_SETTLED",
            "Cette facture fournisseur ne présente plus de solde à payer.",
          ),
        );
      }

      if (
        data.amountTTC >
        payableState
          .remainingAmount
      ) {
        return res.status(409).json(
          failure(
            "PAYMENT_EXCEEDS_REMAINING_AMOUNT",
            "Le paiement dépasse le solde restant de la facture.",
            {
              requestedAmount:
                data.amountTTC,

              remainingAmount:
                payableState
                  .remainingAmount,
            },
          ),
        );
      }
      

      const purchase =
        payableState.purchase;

      const created =
        await SupplierPayment.create({
          user_id:
            req.user._id,

          workspace_id:
            workspace._id,

          supplier_id:
            purchase.supplier_id,

          purchase_id:
            purchase._id,

          payment_date:
            data.paymentDate,

          amount_ttc:
            data.amountTTC,

          payment_method:
            data.paymentMethod,

          payment_reference:
            data.paymentReference ??
            null,

          fiscal_nature_code:
            data.fiscalNatureCode ??
            null,

          /*
           * Aucun calcul de retenue
           * à ce stade.
           */
          withholding_parameter_code:
            null,

          withholding_rate:
            0,

          withholding_base:
            0,

          withholding_amount:
            0,

          /*
           * Sera déterminé au moment
           * du calcul/validation de la
           * retenue.
           */
          net_paid_amount:
            0,

          status:
            "draft",

          notes:
            data.notes ??
            null,

          metadata: {
            payable_snapshot: {
              purchase_total_ttc:
                payableState
                  .purchaseTotalTTC,

              credit_notes_total:
                payableState
                  .creditNotesTotal,

              payable_after_credit_notes:
                payableState
                  .payableAfterCreditNotes,

              allocated_before:
                payableState
                  .allocatedPaymentsTotal,

              remaining_before:
                payableState
                  .remainingAmount,
            },
          },
        });

      const serialized =
        serializeSupplierPayment(
          created,
        );

      /*
       * Calcul du solde restant après
       * création de ce draft.
       */
      const remainingAfter =
        Math.max(
          0,
          payableState
            .remainingAmount -
            data.amountTTC,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "supplier_payment.created",

        entity_type:
          "SupplierPayment",

        entity_id:
          created._id,

        previous_value:
          null,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get(
            "user-agent",
          ) || null,
      });

      return res
        .status(201)
        .json(
          success({
            payment:
              serialized,

            payable: {
              purchaseTotalTTC:
                payableState
                  .purchaseTotalTTC,

              creditNotesTotal:
                payableState
                  .creditNotesTotal,

              payableAfterCreditNotes:
                payableState
                  .payableAfterCreditNotes,

              allocatedBefore:
                payableState
                  .allocatedPaymentsTotal,

              remainingBefore:
                payableState
                  .remainingAmount,

              remainingAfter:
                remainingAfter,
            },
          }),
        );
    } catch (err) {
      if (
        err?.status === 404
      ) {
        return res
          .status(404)
          .json(
            failure(
              err.code,
              err.message,
              err.details ||
                null,
            ),
          );
      }

      if (
        err?.status === 409
      ) {
        return res
          .status(409)
          .json(
            failure(
              err.code,
              err.message,
              err.details ||
                null,
            ),
          );
      }

      throw err;
    }
  },
);
router.get(
  "/workspace-clients/:id/supplier-payments",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    const parsed =
      supplierPaymentsListQuerySchema.safeParse(
        req.query,
      );

    if (!parsed.success) {
      return res.status(400).json(
        failure(
          "VALIDATION_ERROR",
          "Paramètres invalides.",
          parsed.error.flatten(),
        ),
      );
    }

    const data =
      parsed.data;

    const filter = {
      workspace_id:
        workspace._id,

      user_id:
        req.user._id,
    };

    if (data.purchaseId) {
      filter.purchase_id =
        data.purchaseId;
    }

    if (data.supplierId) {
      filter.supplier_id =
        data.supplierId;
    }

    if (data.status) {
      filter.status =
        data.status;
    }

    if (
      data.dateFrom ||
      data.dateTo
    ) {
      filter.payment_date = {};

      if (data.dateFrom) {
        filter.payment_date.$gte =
          data.dateFrom;
      }

      if (data.dateTo) {
        filter.payment_date.$lte =
          data.dateTo;
      }
    }

    const payments =
      await SupplierPayment
        .find(filter)
        .sort({
          payment_date: -1,
          created_at: -1,
        })
        .limit(data.limit);

    return res.json(
      success({
        items:
          payments.map(
            serializeSupplierPayment,
          ),

        count:
          payments.length,
      }),
    );
  },
);

router.post(
  "/workspace-clients/:id/supplier-payments/:paymentId/withholding/resolve",
  authenticate,
  async (req, res) => {
    const workspace =
      await ownedCompany(
        req,
        res,
      );

    if (!workspace) return;

    if (
      !mongoose.isValidObjectId(
        req.params.paymentId,
      )
    ) {
      return res.status(404).json(
        failure(
          "SUPPLIER_PAYMENT_NOT_FOUND",
          "Paiement fournisseur introuvable.",
        ),
      );
    }

    const payment =
      await SupplierPayment
        .findOne({
          _id:
            req.params.paymentId,

          workspace_id:
            workspace._id,

          user_id:
            req.user._id,
        });

    if (!payment) {
      return res.status(404).json(
        failure(
          "SUPPLIER_PAYMENT_NOT_FOUND",
          "Paiement fournisseur introuvable.",
        ),
      );
    }

    if (
      payment.status !==
      "draft"
    ) {
      return res.status(409).json(
        failure(
          "SUPPLIER_PAYMENT_NOT_DRAFT",
          "La retenue ne peut être préparée que sur un paiement en brouillon.",
        ),
      );
    }

    try {
      const resolved =
        await resolveSupplierWithholdingRule({
          fiscalNatureCode:
            payment
              .fiscal_nature_code,

          paymentDate:
            payment
              .payment_date,
        });

      const previous =
        serializeSupplierPayment(
          payment,
        );

      payment.withholding_parameter_code =
        resolved.parameterCode;

      payment.withholding_rate =
        resolved.ratePercent;

      /*
       * PAS encore de calcul.
       *
       * La base fiscale exacte
       * doit être validée avant.
       */
      payment.withholding_base =
        0;

      payment.withholding_amount =
        0;

      payment.net_paid_amount =
        0;

      payment.metadata = {
        ...(
          payment.metadata ||
          {}
        ),

        withholding_rule: {
          parameter_code:
            resolved.parameterCode,

          rate_percent:
            resolved.ratePercent,

          effective_from:
            resolved.effectiveFrom,

          effective_to:
            resolved.effectiveTo,

          source_reference:
            resolved.sourceReference,

          source_url:
            resolved.metadata?.source_url ??
            resolved.metadata?.sourceUrl ??
            null,

          verified:
            resolved.metadata?.verified === true,

          declaration_field:
            resolved.metadata?.declaration_field ??
            null,

          basis_validated_at:
            null,

          basis_reference:
            null,

          fiscal_nature_code:
            payment
              .fiscal_nature_code,

          resolved_at:
            new Date(),
        },
      };

      await payment.save();

      const serialized =
        serializeSupplierPayment(
          payment,
        );

      await AuditEvent.create({
        workspace_id:
          workspace._id,

        actor_type:
          "user",

        actor_id:
          req.user._id,

        action:
          "supplier_payment.withholding_rule_resolved",

        entity_type:
          "SupplierPayment",

        entity_id:
          payment._id,

        previous_value:
          previous,

        new_value:
          serialized,

        ip:
          req.ip || null,

        user_agent:
          req.get(
            "user-agent",
          ) || null,
      });

      return res.json(
        success({
          payment:
            serialized,

          withholdingRule: {
            parameterCode:
              resolved.parameterCode,

            ratePercent:
              resolved.ratePercent,

            effectiveFrom:
              resolved.effectiveFrom,

            effectiveTo:
              resolved.effectiveTo,

            sourceReference:
              resolved.sourceReference,
          },

          calculationStatus:
            "rule_resolved_base_pending",
        }),
      );
    } catch (err) {
      if (
        err?.status === 422
      ) {
        return res
          .status(422)
          .json(
            failure(
              err.code ||
                "WITHHOLDING_RESOLUTION_ERROR",

              err.message,

              err.details ||
                null,
            ),
          );
      }

      throw err;
    }
  },
);

router.patch(
  "/workspace-clients/:id/supplier-payments/:paymentId/withholding-basis",
  authenticate,
  async (req, res) => {
    const workspace = await ownedCompany(req, res);
    if (!workspace) return;
    if (!mongoose.isValidObjectId(req.params.paymentId)) {
      return res.status(404).json(failure("SUPPLIER_PAYMENT_NOT_FOUND", "Paiement fournisseur introuvable."));
    }
    const data = parseBody(supplierWithholdingBasisSchema, req.body, res);
    if (!data) return;
    const payment = await SupplierPayment.findOne({
      _id: req.params.paymentId,
      workspace_id: workspace._id,
      user_id: req.user._id,
    });
    if (!payment) {
      return res.status(404).json(failure("SUPPLIER_PAYMENT_NOT_FOUND", "Paiement fournisseur introuvable."));
    }
    if (payment.status !== "draft") {
      return res.status(409).json(failure("SUPPLIER_PAYMENT_NOT_DRAFT", "La base de retenue ne peut être validée que sur un paiement en brouillon."));
    }
    if (!payment.withholding_parameter_code || !payment.metadata?.withholding_rule) {
      return res.status(422).json(failure("WITHHOLDING_RULE_REQUIRED", "Résolvez d'abord la règle de retenue datée."));
    }
    const previous = serializeSupplierPayment(payment);
    payment.withholding_base = data.withholdingBase;
    payment.withholding_amount = data.withholdingAmount;
    payment.net_paid_amount = data.netPaidAmount;
    payment.metadata = {
      ...(payment.metadata || {}),
      withholding_rule: {
        ...(payment.metadata?.withholding_rule || {}),
        basis_validated_at: new Date(),
        basis_reference: data.basisReference,
      },
    };
    await payment.save();
    const serialized = serializeSupplierPayment(payment);
    await AuditEvent.create({
      workspace_id: workspace._id,
      actor_type: "user",
      actor_id: req.user._id,
      action: "supplier_payment.withholding_basis_validated",
      entity_type: "SupplierPayment",
      entity_id: payment._id,
      previous_value: previous,
      new_value: serialized,
      ip: req.ip || null,
      user_agent: req.get("user-agent") || null,
    });
    return res.json(success(serialized));
  },
);

export default router;
