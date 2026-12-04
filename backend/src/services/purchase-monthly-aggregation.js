import {
  roundTnd,
} from "./purchase-calculations.js";

function numberOrZero(value) {
  const number =
    Number(value);

  return Number.isFinite(number)
    ? number
    : 0;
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
    documentType ===
    "credit_note"
  ) {
    return -1;
  }

  const error =
    new Error(
      "Type de document achat invalide.",
    );

  error.code =
    "INVALID_PURCHASE_DOCUMENT_TYPE";

  throw error;
}

export function aggregateMonthlyPurchases(
  purchases,
) {
  if (
    !Array.isArray(purchases)
  ) {
    const error =
      new Error(
        "Liste d'achats mensuels invalide.",
      );

    error.code =
      "INVALID_MONTHLY_PURCHASES";

    throw error;
  }

  const result = {
    document_count:
      0,

    invoice_count:
      0,

    credit_note_count:
      0,

    net_ht:
      0,

    net_fodec:
      0,

    /*
     * TVA portée par les achats.
     *
     * ATTENTION :
     * ce n'est PAS encore la TVA
     * fiscalement déductible.
     */
    net_vat:
      0,

    net_total_before_stamp:
      0,

    stamp_summary: {
      // Purchases never create stamp duty due by the declaring company.
      // This compatibility shape deliberately remains zero so the monthly
      // declaration cannot mix supplier-borne stamp with sales stamp due.
      invoice_stamp_duty:
        0,

      credit_note_stamp_duty:
        0,
    },

    supported_stamp_summary: {
      invoice_stamp_duty: 0,
      credit_note_stamp_duty: 0,
    },

    legacy_generic_stamp_summary: {
      invoice_stamp_duty: 0,
      credit_note_stamp_duty: 0,
    },

    vat_summary:
      [],

    fiscal_nature_summary:
      [],
  };

  const vatMap =
    new Map();

  const fiscalNatureMap =
    new Map();

  for (
    const purchase of purchases
  ) {
    /*
     * Le moteur mensuel ne consomme
     * jamais les brouillons.
     */
    if (
      purchase.status !==
      "validated"
    ) {
      const error =
        new Error(
          "Un achat non validé ne peut pas entrer dans l'agrégation mensuelle.",
        );

      error.code =
        "UNVALIDATED_PURCHASE_IN_MONTHLY_AGGREGATION";

      throw error;
    }

    const sign =
      documentSign(
        purchase.document_type,
      );

    result.document_count +=
      1;

    if (
      purchase.document_type ===
      "invoice"
    ) {
      result.invoice_count +=
        1;

      result.supported_stamp_summary
        .invoice_stamp_duty =
        roundTnd(
          result.supported_stamp_summary
            .invoice_stamp_duty +
            numberOrZero(
              purchase.stamp_duty_supported,
            ),
        );

      result.legacy_generic_stamp_summary.invoice_stamp_duty =
        roundTnd(
          result.legacy_generic_stamp_summary.invoice_stamp_duty +
            numberOrZero(purchase.stamp_duty),
        );
    }

    if (
      purchase.document_type ===
      "credit_note"
    ) {
      result.credit_note_count +=
        1;

      result.supported_stamp_summary
        .credit_note_stamp_duty =
        roundTnd(
          result.supported_stamp_summary
            .credit_note_stamp_duty +
            numberOrZero(
              purchase.stamp_duty_supported,
            ),
        );

      result.legacy_generic_stamp_summary.credit_note_stamp_duty =
        roundTnd(
          result.legacy_generic_stamp_summary.credit_note_stamp_duty +
            numberOrZero(purchase.stamp_duty),
        );
    }

    result.net_ht =
      roundTnd(
        result.net_ht +
          sign *
            numberOrZero(
              purchase.total_ht,
            ),
      );

    result.net_fodec =
      roundTnd(
        result.net_fodec +
          sign *
            numberOrZero(
              purchase.total_fodec,
            ),
      );

    result.net_vat =
      roundTnd(
        result.net_vat +
          sign *
            numberOrZero(
              purchase.total_vat,
            ),
      );

    /*
     * -------------------------
     * Résumé TVA
     * -------------------------
     */
    for (
      const row of
        purchase.vat_summary ||
        []
    ) {
      const rate =
        numberOrZero(
          row.vat_rate,
        );

      const key =
        String(rate);

      const existing =
        vatMap.get(key) || {
          vat_rate:
            rate,

          base_ht:
            0,

          vat_amount:
            0,
        };

      existing.base_ht =
        roundTnd(
          existing.base_ht +
            sign *
              numberOrZero(
                row.base_ht,
              ),
        );

      existing.vat_amount =
        roundTnd(
          existing.vat_amount +
            sign *
              numberOrZero(
                row.vat_amount,
              ),
        );

      vatMap.set(
        key,
        existing,
      );
    }

    /*
     * -------------------------
     * Nature fiscale
     * -------------------------
     */
    for (
      const line of
        purchase.lines || []
    ) {
      const nature =
        line.fiscal_nature ||
        "normal";

      const existing =
        fiscalNatureMap.get(
          nature,
        ) || {
          fiscal_nature:
            nature,

          base_ht:
            0,

          fodec_amount:
            0,

          vat_amount:
            0,
        };

      existing.base_ht =
        roundTnd(
          existing.base_ht +
            sign *
              numberOrZero(
                line.total_ht,
              ),
        );

      existing.fodec_amount =
        roundTnd(
          existing.fodec_amount +
            sign *
              numberOrZero(
                line.fodec_amount,
              ),
        );

      existing.vat_amount =
        roundTnd(
          existing.vat_amount +
            sign *
              numberOrZero(
                line.vat_amount,
              ),
        );

      fiscalNatureMap.set(
        nature,
        existing,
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
    [
      ...vatMap.values(),
    ].sort(
      (a, b) =>
        a.vat_rate -
        b.vat_rate,
    );

  result.fiscal_nature_summary =
    [
      ...fiscalNatureMap
        .values(),
    ];

  return result;
}
