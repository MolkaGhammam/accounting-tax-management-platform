import {
  MonthlyDeclaration,
  OpeningBalance,
  SupplierPayment,
  WorkspaceSale,
  WorkspacePurchase,
} from "../models/index.js";

import {
  getMonthlySalesAggregation,
} from "./monthly-sales-service.js";

import {
  getMonthlyPurchasesAggregation,
} from "./monthly-purchases-service.js";

import {
  buildMonthlyPayrollSourceSnapshot,
} from "./monthly-payroll-source-service.js";

import {
  calculateMonthlyDeclarationFromSnapshots,
} from "./monthly-declaration-calculation-service.js";

function declarationError(
  status,
  code,
  message,
) {
  const error = new Error(message);

  error.status = status;
  error.code = code;

  return error;
}

function buildCompanySnapshot(
  workspace,
) {
  return {
    id: String(workspace._id),

    name:
      workspace.name ?? null,

    commercial_name:
      workspace.commercial_name ?? null,

    identifier:
      workspace.identifier ?? null,

    matricule_fiscal:
      workspace.matricule_fiscal ?? null,

    vat_code:
      workspace.vat_code ?? null,

    category_code:
      workspace.category_code ?? null,

    fiscal_regime:
      workspace.fiscal_regime ?? null,

    vat_status:
      workspace.vat_status ?? null,

    legal_form:
      workspace.legal_form ?? null,

    sector:
      workspace.sector ?? null,

    country:
      workspace.country ?? null,

    location:
      workspace.location ?? null,

    address_street:
      workspace.address_street ?? null,

    postal_code:
      workspace.postal_code ?? null,

    city:
      workspace.city ?? null,

    legal_representative_name:
      workspace.legal_representative_name ?? null,

    legal_representative_role:
      workspace.legal_representative_role ?? null,

    activity_label:
      workspace.activity_label ?? null,

    activity_code:
      workspace.activity_code ?? null,

    tfp_applicable:
      Boolean(workspace.tfp_applicable),

    foprolos_applicable:
      Boolean(workspace.foprolos_applicable),

    tcl_method:
      workspace.tcl_method ?? null,

    stamp_applicable:
      Boolean(workspace.stamp_applicable),

    hotel_applicable:
      Boolean(workspace.hotel_applicable),

    license_applicable:
      Boolean(workspace.license_applicable),

    consumption_applicable:
      Boolean(workspace.consumption_applicable),
  };
}

function buildPurchasesSnapshot(
  monthlyPurchases,
) {
  const {
    period,
    sourceDocuments,
    summary,
  } = monthlyPurchases;

  return {
    calculated_at:
      new Date(),

    period_start:
      period.startDate,

    period_end_exclusive:
      period.endDateExclusive,

    document_count:
      summary.document_count,

    invoice_count:
      summary.invoice_count,

    credit_note_count:
      summary.credit_note_count,

    net_ht:
      summary.net_ht,

    net_fodec:
      summary.net_fodec,

    /*
     * TVA enregistrée sur les achats.
     *
     * Ce montant n'est PAS encore
     * nécessairement la TVA fiscalement
     * déductible.
     */
    net_vat:
      summary.net_vat,

    net_total_before_stamp:
      summary.net_total_before_stamp,

    stamp_summary: {
      invoice_stamp_duty:
        summary.stamp_summary
          .invoice_stamp_duty,

      credit_note_stamp_duty:
        summary.stamp_summary
          .credit_note_stamp_duty,
    },

    supported_stamp_summary:
      summary.supported_stamp_summary ?? {
        invoice_stamp_duty: 0,
        credit_note_stamp_duty: 0,
      },

    legacy_generic_stamp_summary:
      summary.legacy_generic_stamp_summary ?? {
        invoice_stamp_duty: 0,
        credit_note_stamp_duty: 0,
      },

    vat_summary:
      summary.vat_summary,

    fiscal_nature_summary:
      summary.fiscal_nature_summary,

    source_documents:
      sourceDocuments.map(
        (document) => ({
          purchase_id:
            document.id,

          supplier_id:
            document.supplierId,

          document_type:
            document.documentType,

          original_purchase_id:
            document.originalPurchaseId,

          document_number:
            document.documentNumber,

          document_date:
            document.documentDate,

          source_version:
            document.sourceVersion ?? 0,

          source_updated_at:
            document.sourceUpdatedAt ?? null,

          source_validated_at:
            document.sourceValidatedAt ?? null,

          total_ht:
            document.totalHT,

          total_vat:
            document.totalVAT,

          total_fodec:
            document.totalFodec,

          stamp_duty:
            document.stampDuty,

          stamp_duty_supported:
            document.stampDutySupported ?? 0,

          total_ttc:
            document.totalTTC,

          fiscal_lines:
            document.fiscalLines ?? [],

          fiscal_metadata:
            document.fiscalMetadata ?? null,
        }),
      ),
  };
}

export async function refreshMonthlyDeclarationPurchases({
  workspace,
  userId,
  year,
  month,
}) {
  let declaration =
    await MonthlyDeclaration.findOne({
      workspace_id:
        workspace._id,

      user_id:
        userId,

      year,

      month,

    }).sort({ revision_number: -1 });

  /*
   * Une déclaration ayant commencé
   * son workflow de contrôle
   * n'est plus rafraîchie silencieusement.
   */
  if (
    declaration &&
    !["draft", "corrective"].includes(declaration.status)
  ) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_NOT_DRAFT",
      "La déclaration mensuelle n'est plus modifiable.",
    );
  }

  /*
   * On charge uniquement les achats
   * et avoirs fournisseur VALIDATED.
   */
  const monthlyPurchases =
    await getMonthlyPurchasesAggregation({
      workspaceId:
        workspace._id,

      userId,

      year,

      month,
    });

  const companySnapshot =
    buildCompanySnapshot(
      workspace,
    );

  const purchasesSnapshot =
    buildPurchasesSnapshot(
      monthlyPurchases,
    );

  let created = false;

  /*
   * Important :
   * le module achats peut fonctionner
   * même si les ventes n'ont pas encore
   * initialisé la déclaration.
   */
  if (!declaration) {
    declaration =
      await MonthlyDeclaration.create({
        user_id:
          userId,

        workspace_id:
          workspace._id,

        year,

        month,

        declaration_type:
          "original",

        revision_number:
          0,

        based_on_declaration_id:
          null,

        status:
          "draft",

        company_snapshot:
          companySnapshot,

        mandate_snapshot:
          null,

        purchases_snapshot:
          purchasesSnapshot,

        metadata: {
          initialized_sections: [
            "company",
            "purchases",
          ],
        },
      });

    created = true;
  } else {
    declaration.company_snapshot =
      companySnapshot;

    declaration.purchases_snapshot =
      purchasesSnapshot;

    declaration.metadata = {
      ...(declaration.metadata || {}),

      initialized_sections: [
        ...new Set([
          ...(
            declaration.metadata
              ?.initialized_sections ||
            []
          ),

          "company",
          "purchases",
        ]),
      ],
    };

    await declaration.save();
  }

  return {
    created,
    declaration,
  };
}

function buildSalesSnapshot(
  monthlySales,
) {
  const {
    period,
    sourceDocuments,
    summary,
  } = monthlySales;

  return {
    calculated_at:
      new Date(),

    period_start:
      period.startDate,

    period_end_exclusive:
      period.endDateExclusive,

    document_count:
      summary.document_count,

    invoice_count:
      summary.invoice_count,

    credit_note_count:
      summary.credit_note_count,

    net_ht:
      summary.net_ht,

    net_fodec:
      summary.net_fodec,

    net_vat:
      summary.net_vat,

    net_total_before_stamp:
      summary.net_total_before_stamp,

    stamp_summary: {
      invoice_stamp_duty:
        summary.stamp_summary
          .invoice_stamp_duty,

      credit_note_stamp_duty:
        summary.stamp_summary
          .credit_note_stamp_duty,
    },

    vat_summary:
      summary.vat_summary,

    fiscal_nature_summary:
      summary.fiscal_nature_summary,

    source_documents:
      sourceDocuments.map(
        (document) => ({
          sale_id:
            document.id,

          document_type:
            document.documentType,

          document_number:
            document.documentNumber,

          document_date:
            document.documentDate,

          source_version:
            document.sourceVersion ?? 0,

          source_updated_at:
            document.sourceUpdatedAt ?? null,

          source_validated_at:
            document.sourceValidatedAt ?? null,

          total_ht:
            document.totalHT,

          total_vat:
            document.totalVAT,

          total_fodec:
            document.totalFodec,

          stamp_duty:
            document.stampDuty,

          total_ttc:
            document.totalTTC,

          fiscal_lines:
            document.fiscalLines ?? [],

          fiscal_metadata:
            document.fiscalMetadata ?? null,
        }),
      ),
  };
}

export async function refreshMonthlyDeclarationSales({
  workspace,
  userId,
  year,
  month,
}) {
  /*
   * Pour le moment :
   * seulement la déclaration originale.
   */
  let declaration =
    await MonthlyDeclaration.findOne({
      workspace_id:
        workspace._id,

      user_id:
        userId,

      year,

      month,

    }).sort({ revision_number: -1 });

  /*
   * IMPORTANT :
   * On ne modifie jamais silencieusement
   * une déclaration qui est déjà entrée
   * dans le workflow de contrôle.
   */
  if (
    declaration &&
    !["draft", "corrective"].includes(declaration.status)
  ) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_NOT_DRAFT",
      "La déclaration mensuelle n'est plus modifiable.",
    );
  }

  /*
   * Charge uniquement les factures /
   * avoirs VALIDATED du mois.
   */
  const monthlySales =
    await getMonthlySalesAggregation({
      workspaceId:
        workspace._id,

      userId,

      year,

      month,
    });

  const companySnapshot =
    buildCompanySnapshot(
      workspace,
    );

  const salesSnapshot =
    buildSalesSnapshot(
      monthlySales,
    );

  let created = false;

  if (!declaration) {
    declaration =
      await MonthlyDeclaration.create({
        user_id:
          userId,

        workspace_id:
          workspace._id,

        year,

        month,

        declaration_type:
          "original",

        revision_number:
          0,

        based_on_declaration_id:
          null,

        /*
         * Très important :
         *
         * La déclaration entière n'est
         * PAS encore "calculated".
         *
         * Il manque encore achats,
         * paiements, paie, etc.
         */
        status:
          "draft",

        company_snapshot:
          companySnapshot,

        /*
         * On n'a pas encore le vrai
         * mandat cabinet-entreprise.
         */
        mandate_snapshot:
          null,

        sales_snapshot:
          salesSnapshot,

        metadata: {
          initialized_sections: [
            "company",
            "sales",
          ],
        },
      });

    created = true;
  } else {
    declaration.company_snapshot =
      companySnapshot;

    declaration.sales_snapshot =
      salesSnapshot;

    declaration.metadata = {
      ...(declaration.metadata || {}),

      initialized_sections: [
        ...new Set([
          ...(
            declaration.metadata
              ?.initialized_sections ||
            []
          ),

          "company",
          "sales",
        ]),
      ],
    };

    await declaration.save();
  }

  return {
    created,
    declaration,
  };
}

function isPayrollIntegrationAnomaly(item) {
  return item?.section === "payroll" || item?.details?.source === "monthly_declaration_payroll_refresh";
}

function supportAnomaly(code, section, message, details = {}) {
  return {
    code,
    severity: "blocking",
    section,
    message,
    details: {
      ...details,
      source: "monthly_declaration_supporting_sources_refresh",
    },
  };
}

function monthRange(year, month) {
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = new Date(Date.UTC(year, month, 1));
  const endExclusive = next.toISOString().slice(0, 10);
  return { start, endExclusive };
}

async function buildPaymentsSnapshot({ workspaceId, userId, year, month }) {
  const { start, endExclusive } = monthRange(year, month);
  const payments = await SupplierPayment.find({
    workspace_id: workspaceId,
    user_id: userId,
    status: "validated",
    payment_date: { $gte: start, $lt: endExclusive },
  })
    .populate("supplier_id", "name tax_identifier entity_type residency country fiscal_regime")
    .sort({ payment_date: 1, created_at: 1 })
    .lean();

  const anomalies = [];
  const sourcePayments = payments.map((payment) => {
    const hasResolvedWithholding = Boolean(payment.withholding_parameter_code);
    if (hasResolvedWithholding && (!payment.withholding_base || !payment.withholding_amount)) {
      anomalies.push(
        supportAnomaly(
          "SUPPLIER_WITHHOLDING_BASE_PENDING",
          "payments",
          "Une règle de retenue est identifiée, mais sa base et son montant ne sont pas validés.",
          { payment_id: String(payment._id), parameter_code: payment.withholding_parameter_code },
        ),
      );
    }
    return {
      payment_id: String(payment._id),
      supplier_id: String(payment.supplier_id?._id || payment.supplier_id),
      supplier_profile: payment.supplier_id && typeof payment.supplier_id === "object" ? {
        name: payment.supplier_id.name ?? null,
        tax_identifier: payment.supplier_id.tax_identifier ?? null,
        entity_type: payment.supplier_id.entity_type ?? null,
        residency: payment.supplier_id.residency ?? null,
        country: payment.supplier_id.country ?? null,
        fiscal_regime: payment.supplier_id.fiscal_regime ?? null,
      } : null,
      purchase_id: String(payment.purchase_id),
      payment_date: payment.payment_date,
      amount_ttc: payment.amount_ttc,
      payment_method: payment.payment_method,
      payment_reference: payment.payment_reference ?? null,
      fiscal_nature_code: payment.fiscal_nature_code ?? null,
      withholding_parameter_code: payment.withholding_parameter_code ?? null,
      withholding_rate: payment.withholding_rate ?? null,
      withholding_base: payment.withholding_base ?? null,
      withholding_amount: payment.withholding_amount ?? null,
      net_paid_amount: payment.net_paid_amount ?? null,
      withholding_rule: payment.metadata?.withholding_rule ?? null,
      validated_at: payment.validated_at ?? null,
      source_version: payment.__v ?? 0,
      source_updated_at: payment.updated_at ?? null,
    };
  });

  return {
    calculated_at: new Date(),
    period_start: start,
    period_end_exclusive: endExclusive,
    payment_count: sourcePayments.length,
    source_payments: sourcePayments,
    source_note:
      "Paiements fournisseurs validés figés à leur date de paiement. Aucun montant de retenue n'est calculé par cet agrégat.",
    anomalies,
  };
}

async function buildOpeningVatCreditSnapshot({ workspaceId, userId }) {
  const opening = await OpeningBalance.findOne({
    workspace_id: workspaceId,
    user_id: userId,
  }).lean();
  const anomalies = [];
  if (!opening) {
    anomalies.push(
      supportAnomaly(
        "OPENING_VAT_CREDIT_MISSING",
        "opening_vat_credit",
        "Le crédit TVA d'ouverture doit être renseigné ou confirmé à zéro.",
      ),
    );
    return { calculated_at: new Date(), credit: null, source: null, proof_note: null, confirmed_zero: false, anomalies };
  }

  const credit = opening.vat_credit ?? null;
  const isValidMoney = credit !== null && /^\d+(\.\d{1,3})?$/.test(String(credit));
  const isZero = isValidMoney && Number(credit) === 0;
  if (!isValidMoney) {
    anomalies.push(
      supportAnomaly(
        "OPENING_VAT_CREDIT_INVALID",
        "opening_vat_credit",
        "Le crédit TVA d'ouverture n'est pas un montant valide.",
      ),
    );
  }
  if (!opening.period) {
    anomalies.push(
      supportAnomaly(
        "OPENING_VAT_CREDIT_PERIOD_MISSING",
        "opening_vat_credit",
        "La période du solde TVA d'ouverture est manquante.",
      ),
    );
  }
  if (isValidMoney && isZero && !opening.vat_credit_confirmed_zero) {
    anomalies.push(
      supportAnomaly(
        "OPENING_VAT_CREDIT_ZERO_UNCONFIRMED",
        "opening_vat_credit",
        "Le crédit TVA à zéro doit être explicitement confirmé.",
      ),
    );
  }
  if (isValidMoney && !isZero && !opening.proof_note) {
    anomalies.push(
      supportAnomaly(
        "OPENING_VAT_CREDIT_PROOF_MISSING",
        "opening_vat_credit",
        "Une référence justificative est requise pour un crédit TVA d'ouverture non nul.",
      ),
    );
  }
  return {
    calculated_at: new Date(),
    period: opening.period ?? null,
    reference: opening.reference ?? null,
    credit,
    confirmed_zero: Boolean(opening.vat_credit_confirmed_zero),
    proof_note: opening.proof_note ?? null,
    source: "opening_balance",
    anomalies,
  };
}

function isSupportingSourceAnomaly(item) {
  return item?.details?.source === "monthly_declaration_supporting_sources_refresh";
}

/** Freeze supplier-payment and opening-credit facts; no tax formula is applied here. */
export async function refreshMonthlyDeclarationSupportingSources({ workspace, userId, year, month }) {
  let declaration = await MonthlyDeclaration.findOne({
    workspace_id: workspace._id,
    user_id: userId,
    year,
    month,
  }).sort({ revision_number: -1 });
  if (declaration && !["draft", "corrective"].includes(declaration.status)) {
    throw declarationError(409, "MONTHLY_DECLARATION_NOT_DRAFT", "La déclaration mensuelle n'est plus modifiable.");
  }

  const [companySnapshot, paymentsSnapshot, openingVatCreditSnapshot] = await Promise.all([
    buildCompanySnapshot(workspace),
    buildPaymentsSnapshot({ workspaceId: workspace._id, userId, year, month }),
    buildOpeningVatCreditSnapshot({ workspaceId: workspace._id, userId }),
  ]);
  const anomalies = [...paymentsSnapshot.anomalies, ...openingVatCreditSnapshot.anomalies];
  delete paymentsSnapshot.anomalies;
  delete openingVatCreditSnapshot.anomalies;
  let created = false;

  if (!declaration) {
    declaration = await MonthlyDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      year,
      month,
      declaration_type: "original",
      revision_number: 0,
      based_on_declaration_id: null,
      status: "draft",
      company_snapshot: companySnapshot,
      mandate_snapshot: null,
      payments_snapshot: paymentsSnapshot,
      opening_vat_credit_snapshot: openingVatCreditSnapshot,
      anomalies,
      metadata: { initialized_sections: ["company", "payments", "opening_vat_credit"] },
    });
    created = true;
  } else {
    declaration.company_snapshot = companySnapshot;
    declaration.payments_snapshot = paymentsSnapshot;
    declaration.opening_vat_credit_snapshot = openingVatCreditSnapshot;
    declaration.anomalies = [
      ...(declaration.anomalies || []).filter((item) => !isSupportingSourceAnomaly(item)),
      ...anomalies,
    ];
    declaration.metadata = {
      ...(declaration.metadata || {}),
      initialized_sections: [
        ...new Set([
          ...(declaration.metadata?.initialized_sections || []),
          "company",
          "payments",
          "opening_vat_credit",
        ]),
      ],
    };
    await declaration.save();
  }
  return { created, declaration };
}

/**
 * Refresh the declaration's payroll source from payroll-owned integration
 * endpoints. This module does not implement payroll calculation and
 * deliberately preserves blocking anomalies instead of replacing absent data
 * with zeros.
 */
export async function refreshMonthlyDeclarationPayroll({
  workspace,
  userId,
  year,
  month,
}) {
  let declaration = await MonthlyDeclaration.findOne({
    workspace_id: workspace._id,
    user_id: userId,
    year,
    month,
  }).sort({ revision_number: -1 });

  if (declaration && !["draft", "corrective"].includes(declaration.status)) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_NOT_DRAFT",
      "La déclaration mensuelle n'est plus modifiable.",
    );
  }

  const [companySnapshot, payrollSnapshot] = await Promise.all([
    buildCompanySnapshot(workspace),
    buildMonthlyPayrollSourceSnapshot({ workspace, userId, year, month }),
  ]);
  const payrollAnomalies = payrollSnapshot.anomalies || [];
  let created = false;

  if (!declaration) {
    declaration = await MonthlyDeclaration.create({
      user_id: userId,
      workspace_id: workspace._id,
      year,
      month,
      declaration_type: "original",
      revision_number: 0,
      based_on_declaration_id: null,
      status: "draft",
      company_snapshot: companySnapshot,
      mandate_snapshot: null,
      payroll_snapshot: payrollSnapshot,
      anomalies: payrollAnomalies,
      metadata: { initialized_sections: ["company", "payroll"] },
    });
    created = true;
  } else {
    declaration.company_snapshot = companySnapshot;
    declaration.payroll_snapshot = payrollSnapshot;
    declaration.anomalies = [
      ...(declaration.anomalies || []).filter((item) => !isPayrollIntegrationAnomaly(item)),
      ...payrollAnomalies,
    ];
    declaration.metadata = {
      ...(declaration.metadata || {}),
      initialized_sections: [
        ...new Set([...(declaration.metadata?.initialized_sections || []), "company", "payroll"]),
      ],
    };
    await declaration.save();
  }

  return { created, declaration };
}

function isCalculationAnomaly(item) {
  return item?.details?.source === "monthly_declaration_calculation";
}

function deduplicateAnomalies(items) {
  const seen = new Set();
  return items.filter((item) => {
    const details = { ...(item?.details || {}) };
    delete details.source;
    const key = [item?.code, item?.section, item?.message, JSON.stringify(details)].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Builds and freezes the server-side declaration calculation. Source refresh
 * is intentionally unavailable after this transition: the review workflow
 * must always operate on the exact persisted calculation and field map.
 */
export async function calculateMonthlyDeclaration({ workspace, userId, year, month }) {
  const declaration = await MonthlyDeclaration.findOne({
    workspace_id: workspace._id,
    user_id: userId,
    year,
    month,
  }).sort({ revision_number: -1 });
  if (!declaration) {
    throw declarationError(
      404,
      "MONTHLY_DECLARATION_NOT_FOUND",
      "Rafraîchissez d'abord les sources de la déclaration mensuelle.",
    );
  }
  if (!["draft", "corrective"].includes(declaration.status)) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_NOT_DRAFT",
      "Seule une déclaration en brouillon peut être calculée.",
    );
  }

  const allowTestOnly =
    process.env.NODE_ENV !== "production" &&
    declaration.metadata?.demo_marker === "monthly-declaration-e2e-alpha-2026-10";
  const result = await calculateMonthlyDeclarationFromSnapshots({ declaration, allowTestOnly });
  declaration.tax_calculation_snapshot = result.calculation;
  declaration.recap_snapshot = result.recap;
  declaration.field_map_snapshot = result.fieldMapSnapshot;
  declaration.anomalies = deduplicateAnomalies([
    ...(declaration.anomalies || []).filter((item) => !isCalculationAnomaly(item)),
    ...result.anomalies,
  ]);

  if (result.canCalculate) {
    declaration.status = "calculated";
    declaration.calculated_at = new Date();
    declaration.calculated_by = userId;
  }
  await declaration.save();
  return { declaration, ...result };
}

const WORKFLOW_TRANSITIONS = Object.freeze({
  review: { from: "calculated", to: "review", at: "reviewed_at", by: "reviewed_by" },
  validate: { from: "review", to: "validated", at: "validated_at", by: "validated_by" },
  approve: { from: "validated", to: "approved", at: "approved_at", by: "approved_by" },
});

function blocksDemoWorkflow(declaration, item) {
  const blocking = !item?.severity || item.severity === "blocking";
  if (!blocking) return false;
  const isDemo = declaration.metadata?.demo_marker === "monthly-declaration-e2e-alpha-2026-10";
  return !(isDemo && item.code === "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT");
}

export function changedFrozenSourceIds(snapshotItems, currentItems, idField) {
  const currentById = new Map((currentItems || []).map((item) => [String(item._id ?? item.id), item]));
  return (snapshotItems || []).filter((item) => Number.isInteger(item?.source_version) && item?.[idField]).filter((item) => {
    const live = currentById.get(String(item[idField]));
    return !live || live.status !== "validated" || Number(live.__v ?? live.version ?? 0) !== Number(item.source_version);
  }).map((item) => String(item[idField]));
}

async function assertFrozenSourcesUnchanged(declaration) {
  const groups = [
    {
      model: WorkspaceSale,
      items: declaration.sales_snapshot?.source_documents || [],
      id: (item) => item.sale_id,
      label: "ventes",
    },
    {
      model: WorkspacePurchase,
      items: declaration.purchases_snapshot?.source_documents || [],
      id: (item) => item.purchase_id,
      label: "achats",
    },
    {
      model: SupplierPayment,
      items: declaration.payments_snapshot?.source_payments || [],
      id: (item) => item.payment_id,
      label: "paiements fournisseurs",
    },
  ];

  for (const group of groups) {
    const versioned = group.items.filter((item) => Number.isInteger(item?.source_version) && group.id(item));
    if (!versioned.length) continue;
    const current = await group.model.find({
      _id: { $in: versioned.map(group.id) },
      workspace_id: declaration.workspace_id,
      user_id: declaration.user_id,
    }).select(["_id", "__v", "status"]).lean();
    const idField = group.label === "ventes" ? "sale_id" : group.label === "achats" ? "purchase_id" : "payment_id";
    const changed = changedFrozenSourceIds(versioned, current, idField);
    if (changed.length) {
      throw declarationError(
        409,
        "MONTHLY_DECLARATION_SOURCE_CHANGED",
        `Les ${group.label} ont changé depuis le calcul. Actualisez les sources et recalculez la déclaration.`,
      );
    }
  }
}

export async function transitionMonthlyDeclaration({ declaration, action, userId }) {
  const transition = WORKFLOW_TRANSITIONS[action];
  if (!transition) {
    throw declarationError(400, "MONTHLY_DECLARATION_INVALID_ACTION", "Transition de déclaration invalide.");
  }
  if (declaration.status !== transition.from) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_INVALID_STATUS",
      `La déclaration doit être au statut ${transition.from} pour cette action.`,
    );
  }
  if (action !== "review" && (declaration.anomalies || []).some((item) => blocksDemoWorkflow(declaration, item))) {
    throw declarationError(
      422,
      "MONTHLY_DECLARATION_BLOCKING_ANOMALIES",
      "Les anomalies bloquantes doivent être résolues avant cette transition.",
    );
  }
  if (action === "validate") {
    await assertFrozenSourcesUnchanged(declaration);
  }
  declaration.status = transition.to;
  declaration[transition.at] = new Date();
  declaration[transition.by] = userId;
  await declaration.save();
  return declaration;
}

/**
 * Starts a new linked revision without mutating the approved/generated facts.
 * Sources are intentionally refreshed into the new revision before it can be
 * calculated; the previous declaration remains an immutable audit record.
 */
export async function createCorrectiveMonthlyDeclaration({ declaration, workspace, userId }) {
  const blocker = officialCorrectiveBlocker(declaration);
  if (blocker === "MONTHLY_DECLARATION_DEMO_CORRECTIVE_FORBIDDEN") {
    throw declarationError(409, blocker, "Une déclaration de démonstration ne peut pas devenir une rectificative officielle.");
  }
  if (blocker) {
    throw declarationError(
      409,
      "MONTHLY_DECLARATION_CORRECTIVE_NOT_ALLOWED",
      "Une rectificative officielle exige une déclaration générée et un dépôt confirmé par un justificatif.",
    );
  }
  const latest = await MonthlyDeclaration.findOne({
    workspace_id: workspace._id,
    user_id: userId,
    year: declaration.year,
    month: declaration.month,
  }).sort({ revision_number: -1 });
  const revision = Number(latest?.revision_number ?? declaration.revision_number ?? 0) + 1;
  const corrective = await MonthlyDeclaration.create({
    user_id: userId,
    workspace_id: workspace._id,
    year: declaration.year,
    month: declaration.month,
    declaration_type: "rectifying",
    revision_number: revision,
    based_on_declaration_id: declaration._id,
    status: "corrective",
    company_snapshot: buildCompanySnapshot(workspace),
    mandate_snapshot: declaration.mandate_snapshot ?? null,
    anomalies: [],
    metadata: {
      initialized_sections: ["company"],
      corrective_reason: "source_change_after_approval",
      created_from_status: declaration.status,
    },
  });
  declaration.status = "superseded";
  declaration.metadata = {
    ...(declaration.metadata || {}),
    superseded_by_declaration_id: String(corrective._id),
  };
  await declaration.save();
  return corrective;
}

export async function createInternalMonthlyDeclarationRevision({ declaration, workspace, userId }) {
  if (internalRevisionBlocker(declaration)) {
    throw declarationError(409, "MONTHLY_DECLARATION_INTERNAL_REVISION_NOT_ALLOWED", "Une correction interne est réservée à une déclaration générée mais non déposée.");
  }
  const latest = await MonthlyDeclaration.findOne({
    workspace_id: workspace._id,
    user_id: userId,
    year: declaration.year,
    month: declaration.month,
  }).sort({ revision_number: -1 });
  const revision = Number(latest?.revision_number ?? declaration.revision_number ?? 0) + 1;
  return MonthlyDeclaration.create({
    user_id: userId,
    workspace_id: workspace._id,
    year: declaration.year,
    month: declaration.month,
    declaration_type: "internal_revision",
    revision_number: revision,
    based_on_declaration_id: declaration._id,
    status: "corrective",
    company_snapshot: buildCompanySnapshot(workspace),
    mandate_snapshot: declaration.mandate_snapshot ?? null,
    anomalies: [],
    metadata: {
      initialized_sections: ["company"],
      correction_kind: "internal_before_filing",
      created_from_status: declaration.status,
      ...(declaration.metadata?.demo_marker ? {
        demo_marker: declaration.metadata.demo_marker,
        demo_label: declaration.metadata.demo_label,
      } : {}),
    },
  });
}

export function officialCorrectiveBlocker(declaration) {
  if (declaration?.metadata?.demo_marker) return "MONTHLY_DECLARATION_DEMO_CORRECTIVE_FORBIDDEN";
  if (declaration?.status !== "generated" || declaration?.filing_status !== "filed" || !declaration?.filing_snapshot) return "MONTHLY_DECLARATION_CORRECTIVE_NOT_ALLOWED";
  return null;
}

export function internalRevisionBlocker(declaration) {
  return declaration?.status === "generated" && declaration?.filing_status !== "filed"
    ? null
    : "MONTHLY_DECLARATION_INTERNAL_REVISION_NOT_ALLOWED";
}

export function selectCurrentDeclarationRevision(items = []) {
  return [...items]
    .filter((item) => item?.status !== "cancelled")
    .sort((a, b) => Number(b.revision_number || 0) - Number(a.revision_number || 0))[0] || null;
}
