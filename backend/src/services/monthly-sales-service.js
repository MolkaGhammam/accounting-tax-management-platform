import {
  WorkspaceSale,
} from "../models/index.js";

import {
  aggregateMonthlySales,
} from "./sales-monthly-aggregation.js";

function monthlySalesError(
  code,
  message,
) {
  const error =
    new Error(message);

  error.code =
    code;

  error.status =
    400;

  return error;
}

function formatUtcDate(date) {
  return date
    .toISOString()
    .slice(0, 10);
}

function monthBounds(
  year,
  month,
) {
  const resolvedYear =
    Number(year);

  const resolvedMonth =
    Number(month);

  if (
    !Number.isInteger(
      resolvedYear,
    ) ||
    resolvedYear < 2000 ||
    resolvedYear > 2100
  ) {
    throw monthlySalesError(
      "INVALID_YEAR",
      "Année invalide.",
    );
  }

  if (
    !Number.isInteger(
      resolvedMonth,
    ) ||
    resolvedMonth < 1 ||
    resolvedMonth > 12
  ) {
    throw monthlySalesError(
      "INVALID_MONTH",
      "Mois invalide.",
    );
  }

  const startDate =
    `${resolvedYear}-${String(
      resolvedMonth,
    ).padStart(2, "0")}-01`;

  /*
   * Date du premier jour du mois suivant.
   * On utilisera $lt.
   */
  const nextMonthDate =
    new Date(
      Date.UTC(
        resolvedYear,
        resolvedMonth,
        1,
      ),
    );

  const endDateExclusive =
    formatUtcDate(
      nextMonthDate,
    );

  return {
    year:
      resolvedYear,

    month:
      resolvedMonth,

    startDate,

    endDateExclusive,
  };
}

export async function getMonthlySalesAggregation({
  workspaceId,
  userId,
  year,
  month,
}) {
  const period =
    monthBounds(
      year,
      month,
    );

  /*
   * IMPORTANT :
   *
   * On ne prend QUE les documents
   * déjà validés.
   *
   * Aucun draft ne doit participer
   * à la déclaration mensuelle.
   */
  const sales =
    await WorkspaceSale.find({
      workspace_id:
        workspaceId,

      user_id:
        userId,

      status:
        "validated",

      document_date: {
        $gte:
          period.startDate,

        $lt:
          period.endDateExclusive,
      },
    })
      .select([
        "_id",
        "document_type",
        "document_number",
        "document_date",
        "status",
        "__v",
        "updated_at",
        "validated_at",

        "total_ht",
        "total_fodec",
        "total_vat",
        "stamp_duty",
        "total_ttc",

        "vat_summary",
        "lines",
        "metadata",
      ])
      .sort({
        document_date: 1,
        created_at: 1,
      })
      .lean();

  /*
   * Le moteur pur applique ensuite :
   *
   * invoice     = +
   * credit_note = -
   */
  const summary =
    aggregateMonthlySales(
      sales,
    );

  /*
   * Traçabilité :
   * on garde la liste des documents
   * ayant produit le résultat.
   */
  const sourceDocuments =
    sales.map((sale) => ({
      id:
        String(sale._id),

      documentType:
        sale.document_type,

      documentNumber:
        sale.document_number,

      documentDate:
        sale.document_date,

      sourceVersion: sale.__v ?? 0,

      sourceUpdatedAt: sale.updated_at ?? null,

      sourceValidatedAt: sale.validated_at ?? null,

      totalHT:
        sale.total_ht,

      totalVAT:
        sale.total_vat,

      totalFodec:
        sale.total_fodec,

      stampDuty:
        sale.stamp_duty,

      totalTTC:
        sale.total_ttc,

      /* Persisted document facts used by the declaration engine for rate
       * grouping and auditable field mapping. No amount is recalculated. */
      fiscalLines: (sale.lines || []).map((line) => ({
        fiscal_nature: line.fiscal_nature ?? "normal",
        vat_rate_code: line.vat_rate_code ?? null,
        vat_rate: line.vat_rate ?? 0,
        fodec_eligible: Boolean(line.fodec_eligible),
        fodec_code: line.fodec_code ?? null,
        fodec_rate: line.fodec_rate ?? 0,
        total_ht: line.total_ht ?? 0,
        total_fodec: line.fodec_amount ?? 0,
        total_vat: line.vat_amount ?? 0,
      })),

      fiscalMetadata: sale.metadata?.fiscal_parameters ?? null,
    }));

  return {
    period: {
      year:
        period.year,

      month:
        period.month,

      startDate:
        period.startDate,

      endDateExclusive:
        period.endDateExclusive,
    },

    sourceDocuments,

    summary,
  };
}
