import {
  WorkspacePurchase,
} from "../models/index.js";

import {
  aggregateMonthlyPurchases,
} from "./purchase-monthly-aggregation.js";

function buildMonthPeriod(
  year,
  month,
) {
  const start =
    new Date(
      Date.UTC(
        year,
        month - 1,
        1,
      ),
    );

  const end =
    new Date(
      Date.UTC(
        year,
        month,
        1,
      ),
    );

  return {
    startDate:
      start
        .toISOString()
        .slice(0, 10),

    endDateExclusive:
      end
        .toISOString()
        .slice(0, 10),
  };
}

export async function getMonthlyPurchasesAggregation({
  workspaceId,
  userId,
  year,
  month,
}) {
  const {
    startDate,
    endDateExclusive,
  } =
    buildMonthPeriod(
      year,
      month,
    );

  /*
   * Seulement les pièces validées.
   */
  const purchases =
    await WorkspacePurchase
      .find({
        workspace_id:
          workspaceId,

        user_id:
          userId,

        status:
          "validated",

        document_date: {
          $gte:
            startDate,

          $lt:
            endDateExclusive,
        },
      })
      .sort({
        document_date: 1,
        created_at: 1,
      })
      .lean();

  const summary =
    aggregateMonthlyPurchases(
      purchases,
    );

  const sourceDocuments =
    purchases.map(
      (purchase) => ({
        id:
          String(
            purchase._id,
          ),

        supplierId:
          String(
            purchase.supplier_id,
          ),

        documentType:
          purchase.document_type,

        originalPurchaseId:
          purchase.original_purchase_id
            ? String(
                purchase.original_purchase_id,
              )
            : null,

        documentNumber:
          purchase.document_number,

        documentDate:
          purchase.document_date,

        sourceVersion:
          purchase.__v ?? 0,

        sourceUpdatedAt:
          purchase.updated_at ?? null,

        sourceValidatedAt:
          purchase.validated_at ?? null,

        totalHT:
          purchase.total_ht,

        totalVAT:
          purchase.total_vat,

        totalFodec:
          purchase.total_fodec,

        stampDuty:
          purchase.stamp_duty,

        stampDutySupported:
          purchase.stamp_duty_supported ?? 0,

        totalTTC:
          purchase.total_ttc,

        /* Purchase VAT is carried separately from the explicit
         * deductibility decision recorded on each validated source line. */
        fiscalLines: (purchase.lines || []).map((line) => ({
          fiscal_nature: line.fiscal_nature ?? "normal",
          vat_rate_code: line.vat_rate_code ?? null,
          vat_rate: line.vat_rate ?? 0,
          fodec_eligible: Boolean(line.fodec_eligible),
          fodec_code: line.fodec_code ?? null,
          fodec_rate: line.fodec_rate ?? 0,
          vat_deductibility: line.vat_deductibility ?? "unknown",
          vat_deduction_category: line.vat_deduction_category ?? "unknown",
          vat_deductibility_reference: line.vat_deductibility_reference ?? null,
          total_ht: line.total_ht ?? 0,
          total_fodec: line.fodec_amount ?? 0,
          total_vat: line.vat_amount ?? 0,
        })),

        fiscalMetadata: purchase.metadata?.fiscal_parameters ?? null,
      }),
    );

  return {
    period: {
      year,
      month,
      startDate,
      endDateExclusive,
    },

    sourceDocuments,

    summary,
  };
}
