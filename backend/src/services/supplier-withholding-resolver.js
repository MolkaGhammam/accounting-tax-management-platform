import {
  TaxParameter,
} from "../models/index.js";

function withholdingError(
  status,
  code,
  message,
  details = null,
) {
  const error = new Error(message);

  error.status = status;
  error.code = code;
  error.details = details;

  return error;
}

function assertValidDate(date) {
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    throw withholdingError(
      422,
      "INVALID_PAYMENT_DATE",
      "Date de paiement invalide.",
    );
  }

  const parsed =
    new Date(`${date}T00:00:00.000Z`);

  if (
    Number.isNaN(
      parsed.getTime(),
    ) ||
    parsed
      .toISOString()
      .slice(0, 10) !== date
  ) {
    throw withholdingError(
      422,
      "INVALID_PAYMENT_DATE",
      "Date de paiement invalide.",
    );
  }
}

export async function resolveSupplierWithholdingRule({
  fiscalNatureCode,
  paymentDate,
}) {
  assertValidDate(
    paymentDate,
  );

  if (!fiscalNatureCode) {
    throw withholdingError(
      422,
      "WITHHOLDING_FISCAL_NATURE_REQUIRED",
      "La nature fiscale du paiement est obligatoire avant le traitement de la retenue.",
    );
  }

  /*
   * Important:
   *
   * On ne déduit PAS le taux depuis le frontend.
   * On cherche une règle configurée dans TaxParameter.
   *
   * metadata.fiscal_nature_code permet
   * d'associer une nature à une règle.
   */
  const rules =
    await TaxParameter
      .find({
        category:
          "withholding",

        calculation_type:
          "percentage",

        active:
          true,

        effective_from: {
          $lte:
            paymentDate,
        },

        $or: [
          {
            effective_to:
              null,
          },
          {
            effective_to: {
              $gte:
                paymentDate,
            },
          },
        ],

        "metadata.fiscal_nature_code":
          fiscalNatureCode,
      })
      .sort({
        effective_from: -1,
      })
      .lean();

  if (
    rules.length === 0
  ) {
    throw withholdingError(
      422,
      "WITHHOLDING_RULE_NOT_FOUND",
      "Aucune règle de retenue configurée pour cette nature fiscale et cette date.",
      {
        fiscalNatureCode,
        paymentDate,
      },
    );
  }

  if (
    rules.length > 1
  ) {
    throw withholdingError(
      422,
      "WITHHOLDING_RULE_AMBIGUOUS",
      "Plusieurs règles de retenue correspondent à ce paiement.",
      {
        fiscalNatureCode,
        paymentDate,
        matchingRules:
          rules.map(
            (rule) =>
              rule.code,
          ),
      },
    );
  }

  const rule =
    rules[0];

  return {
    parameterCode:
      rule.code,

    ratePercent:
      rule.rate_percent,

    effectiveFrom:
      rule.effective_from,

    effectiveTo:
      rule.effective_to ??
      null,

    sourceReference:
      rule.source_reference ??
      null,

    metadata:
      rule.metadata ?? {},
  };
}