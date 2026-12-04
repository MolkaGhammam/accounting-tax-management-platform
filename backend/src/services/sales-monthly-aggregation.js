import {
  roundTnd,
} from "./sales-calculations.js";

function numberOrZero(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return 0;
  }

  return number;
}

function documentSign(
  documentType,
) {
  if (
    documentType === "invoice"
  ) {
    return 1;
  }

  if (
    documentType === "credit_note"
  ) {
    return -1;
  }

  throw new Error(
    "INVALID_SALE_DOCUMENT_TYPE",
  );
}

export function aggregateMonthlySales(
  sales,
) {
  if (!Array.isArray(sales)) {
    throw new Error(
      "INVALID_MONTHLY_SALES",
    );
  }

  const result = {
    document_count: 0,

    invoice_count: 0,

    credit_note_count: 0,

    net_ht: 0,

    net_fodec: 0,

    net_vat: 0,

    /*
     * HT + FODEC + TVA.
     *
     * Le timbre reste séparé car nous
     * ne voulons pas inventer ici
     * une règle de compensation du
     * timbre sur les avoirs.
     */
    net_total_before_stamp: 0,

    stamp_summary: {
      invoice_stamp_duty: 0,
      credit_note_stamp_duty: 0,
    },

    vat_summary: [],

    fiscal_nature_summary: [],
  };

  const vatGrouped =
    new Map();

  const fiscalNatureGrouped =
    new Map();

  for (const sale of sales) {
    /*
     * La déclaration mensuelle ne doit
     * consommer que des documents
     * fiscalement validés.
     */
    if (
      sale.status !== "validated"
    ) {
      throw new Error(
        "UNVALIDATED_SALE_IN_MONTHLY_AGGREGATION",
      );
    }

    const sign =
      documentSign(
        sale.document_type,
      );

    result.document_count += 1;

    if (
      sale.document_type ===
      "invoice"
    ) {
      result.invoice_count += 1;

      result.stamp_summary
        .invoice_stamp_duty =
        roundTnd(
          result.stamp_summary
            .invoice_stamp_duty +
            numberOrZero(
              sale.stamp_duty,
            ),
        );
    }

    if (
      sale.document_type ===
      "credit_note"
    ) {
      result.credit_note_count += 1;

      result.stamp_summary
        .credit_note_stamp_duty =
        roundTnd(
          result.stamp_summary
            .credit_note_stamp_duty +
            numberOrZero(
              sale.stamp_duty,
            ),
        );
    }

    /*
     * ---------------------------
     * TOTALS NETS
     * ---------------------------
     */

    result.net_ht =
      roundTnd(
        result.net_ht +
          sign *
            numberOrZero(
              sale.total_ht,
            ),
      );

    result.net_fodec =
      roundTnd(
        result.net_fodec +
          sign *
            numberOrZero(
              sale.total_fodec,
            ),
      );

    result.net_vat =
      roundTnd(
        result.net_vat +
          sign *
            numberOrZero(
              sale.total_vat,
            ),
      );

    /*
     * ---------------------------
     * RESUME TVA
     * ---------------------------
     */

    for (
      const row of
        sale.vat_summary || []
    ) {
      const rate =
        numberOrZero(
          row.vat_rate,
        );

      const key =
        String(rate);

      const current =
        vatGrouped.get(key) || {
          vat_rate:
            rate,

          base_ht:
            0,

          vat_amount:
            0,
        };

      current.base_ht =
        roundTnd(
          current.base_ht +
            sign *
              numberOrZero(
                row.base_ht,
              ),
        );

      current.vat_amount =
        roundTnd(
          current.vat_amount +
            sign *
              numberOrZero(
                row.vat_amount,
              ),
        );

      vatGrouped.set(
        key,
        current,
      );
    }

    /*
     * ---------------------------
     * NATURE FISCALE
     * ---------------------------
     *
     * Important pour conserver séparément :
     * normal
     * exempt
     * suspension
     * export
     */

    for (
      const line of
        sale.lines || []
    ) {
      const fiscalNature =
        line.fiscal_nature ||
        "normal";

      const current =
        fiscalNatureGrouped.get(
          fiscalNature,
        ) || {
          fiscal_nature:
            fiscalNature,

          base_ht:
            0,

          fodec_amount:
            0,

          vat_amount:
            0,
        };

      current.base_ht =
        roundTnd(
          current.base_ht +
            sign *
              numberOrZero(
                line.total_ht,
              ),
        );

      current.fodec_amount =
        roundTnd(
          current.fodec_amount +
            sign *
              numberOrZero(
                line.fodec_amount,
              ),
        );

      current.vat_amount =
        roundTnd(
          current.vat_amount +
            sign *
              numberOrZero(
                line.vat_amount,
              ),
        );

      fiscalNatureGrouped.set(
        fiscalNature,
        current,
      );
    }
  }

  result.net_total_before_stamp =
    roundTnd(
      result.net_ht +
        result.net_fodec +
        result.net_vat,
    );

  result.vat_summary =
    Array.from(
      vatGrouped.values(),
    ).sort(
      (a, b) =>
        a.vat_rate -
        b.vat_rate,
    );

  result.fiscal_nature_summary =
    Array.from(
      fiscalNatureGrouped.values(),
    );

  return result;
}