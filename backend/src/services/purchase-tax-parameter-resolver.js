import {
  resolveTaxParameter,
} from "./tax-parameter-resolver.js";

function purchaseFiscalError(
  code,
  message,
  details = null,
) {
  const error =
    new Error(message);

  error.code =
    code;

  error.status =
    422;

  error.details =
    details;

  return error;
}

export async function resolvePurchaseFiscalContext({
  lines,
  documentDate,
}) {
  if (
    !Array.isArray(lines)
  ) {
    throw purchaseFiscalError(
      "INVALID_PURCHASE_LINES",
      "Les lignes d'achat sont invalides.",
    );
  }

  const cache =
    new Map();

  async function resolveCached({
    code,
    category,
  }) {
    const normalizedCode =
      String(code || "")
        .trim()
        .toUpperCase();

    const cacheKey =
      [
        category,
        normalizedCode,
        documentDate,
      ].join("|");

    if (
      cache.has(cacheKey)
    ) {
      return cache.get(
        cacheKey,
      );
    }

    const parameter =
      await resolveTaxParameter({
        code:
          normalizedCode,

        category,

        date:
          documentDate,

        calculationType:
          "percentage",
      });

    cache.set(
      cacheKey,
      parameter,
    );

    return parameter;
  }

  const resolvedFiscalLines =
    [];

  for (
    let index = 0;
    index < lines.length;
    index += 1
  ) {
    const line =
      lines[index];

    const fiscalNature =
      line.fiscalNature ??
      "normal";

    /*
     * Une ligne "normal" doit avoir
     * un code TVA fiscal.
     *
     * On ne fait PAS confiance au
     * vatRate envoyé par le frontend.
     */
    if (
      fiscalNature === "normal" &&
      !line.vatRateCode
    ) {
      throw purchaseFiscalError(
        "PURCHASE_VAT_CODE_REQUIRED",
        "Une ligne d'achat normale doit avoir un code TVA.",
        {
          lineIndex:
            index,
        },
      );
    }

    let vatParameter =
      null;

    /*
     * Pour import / exempt /
     * suspension / other :
     *
     * on n'invente aucune règle.
     *
     * Si un code TVA est fourni,
     * on le résout.
     *
     * Sinon TVA = 0 pour cette étape.
     */
    if (
      line.vatRateCode
    ) {
      vatParameter =
        await resolveCached({
          code:
            line.vatRateCode,

          category:
            "vat",
        });
    }

    let fodecParameter =
      null;

    if (
      line.fodecEligible &&
      !line.fodecCode
    ) {
      throw purchaseFiscalError(
        "PURCHASE_FODEC_CODE_REQUIRED",
        "Une ligne d'achat éligible au FODEC doit avoir un code FODEC.",
        {
          lineIndex:
            index,
        },
      );
    }

    if (
      line.fodecEligible
    ) {
      fodecParameter =
        await resolveCached({
          code:
            line.fodecCode,

          category:
            "fodec",
        });
    }

    resolvedFiscalLines.push({
      vatRate:
        vatParameter
          ?.rate_percent ??
        0,

      fodecRate:
        fodecParameter
          ?.rate_percent ??
        0,

      vatParameterCode:
        vatParameter
          ?.code ??
        null,

      fodecParameterCode:
        fodecParameter
          ?.code ??
        null,
    });
  }

  return {
    resolvedFiscalLines,
  };
}