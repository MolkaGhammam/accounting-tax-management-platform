import {
  TaxParameter,
} from "../models/index.js";

function fiscalError(
  code,
  message,
  details = {},
) {
  const error = new Error(message);

  error.code = code;
  error.status = 422;
  error.details = details;

  return error;
}

function normalizeCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase();
}

function ensureDate(date) {
  const value = String(date || "").trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw fiscalError(
      "INVALID_FISCAL_DATE",
      "Date fiscale invalide.",
      { date },
    );
  }

  const [year, month, day] = value
    .split("-")
    .map(Number);

  const parsed = new Date(
    Date.UTC(year, month - 1, day),
  );

  const isValid =
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day;

  if (!isValid) {
    throw fiscalError(
      "INVALID_FISCAL_DATE",
      "Date fiscale invalide.",
      { date },
    );
  }

  return value;
}

export async function resolveTaxParameter({
  code,
  category,
  date,
  calculationType,
}) {
  const normalizedCode =
    normalizeCode(code);

  const fiscalDate =
    ensureDate(date);

  if (!normalizedCode) {
    throw fiscalError(
      "TAX_PARAMETER_CODE_REQUIRED",
      "Code du paramètre fiscal obligatoire.",
    );
  }

  const matches =
    await TaxParameter.find({
      code: normalizedCode,

      category,

      active: true,

      effective_from: {
        $lte: fiscalDate,
      },

      $or: [
        {
          effective_to: null,
        },
        {
          effective_to: {
            $gte: fiscalDate,
          },
        },
      ],
    })
      .sort({
        effective_from: -1,
      })
      .limit(2)
      .lean();

  if (matches.length === 0) {
    throw fiscalError(
      "TAX_PARAMETER_NOT_FOUND",
      `Aucun paramètre fiscal ${normalizedCode} applicable au ${fiscalDate}.`,
      {
        code: normalizedCode,
        category,
        date: fiscalDate,
      },
    );
  }

  if (matches.length > 1) {
    throw fiscalError(
      "TAX_PARAMETER_CONFLICT",
      `Plusieurs paramètres fiscaux ${normalizedCode} sont applicables au ${fiscalDate}.`,
      {
        code: normalizedCode,
        category,
        date: fiscalDate,
      },
    );
  }

  const parameter = matches[0];

  if (
    calculationType &&
    parameter.calculation_type !==
      calculationType
  ) {
    throw fiscalError(
      "TAX_PARAMETER_TYPE_MISMATCH",
      `Type de calcul invalide pour ${normalizedCode}.`,
      {
        expected:
          calculationType,

        actual:
          parameter.calculation_type,
      },
    );
  }

  return parameter;
}

export async function resolveSaleFiscalContext({
  lines,
  documentDate,
  stampDutyCode = null,
}) {
  if (!Array.isArray(lines)) {
    throw fiscalError(
      "INVALID_SALE_LINES",
      "Les lignes de vente sont invalides.",
    );
  }

  const fiscalDate =
    ensureDate(documentDate);

  /*
   * Petit cache local :
   * si 10 lignes utilisent le même taux,
   * on ne fait pas 10 requêtes MongoDB.
   */
  const cache = new Map();

  async function resolveCached({
    code,
    category,
    calculationType,
  }) {
    const normalizedCode =
      normalizeCode(code);

    const key = [
      category,
      normalizedCode,
      fiscalDate,
      calculationType,
    ].join(":");

    if (!cache.has(key)) {
      cache.set(
        key,
        resolveTaxParameter({
          code: normalizedCode,
          category,
          date: fiscalDate,
          calculationType,
        }),
      );
    }

    return cache.get(key);
  }

  const resolvedFiscalLines = [];

  for (const line of lines) {
    const fiscalNature =
      line.fiscalNature ?? "normal";

    /*
     * ------------------------
     * TVA
     * ------------------------
     */
    const vatRateCode =
      normalizeCode(
        line.vatRateCode,
      ) || null;

    let vatRate = 0;

    if (vatRateCode) {
      const vatParameter =
        await resolveCached({
          code: vatRateCode,

          category: "vat",

          calculationType:
            "percentage",
        });

      vatRate =
        vatParameter.rate_percent;
    } else if (
      fiscalNature === "normal"
    ) {
      /*
       * Une vente normalement taxable
       * ne peut pas être validée sans
       * paramètre TVA officiel.
       */
      throw fiscalError(
        "VAT_PARAMETER_CODE_REQUIRED",
        "Un code TVA est obligatoire pour une ligne normalement taxable.",
        {
          description:
            line.description ??
            null,
        },
      );
    }

    /*
     * ------------------------
     * FODEC
     * ------------------------
     */
    const fodecEligible =
      Boolean(
        line.fodecEligible,
      );

    let fodecCode = null;
    let fodecRate = 0;

    if (fodecEligible) {
      fodecCode =
        normalizeCode(
          line.fodecCode,
        ) || null;

      if (!fodecCode) {
        throw fiscalError(
          "FODEC_PARAMETER_CODE_REQUIRED",
          "Un code FODEC est obligatoire pour une ligne soumise à la FODEC.",
          {
            description:
              line.description ??
              null,
          },
        );
      }

      const fodecParameter =
        await resolveCached({
          code: fodecCode,

          category: "fodec",

          calculationType:
            "percentage",
        });

      fodecRate =
        fodecParameter.rate_percent;
    }

    resolvedFiscalLines.push({
      vatRateCode,
      vatRate,

      fodecEligible,
      fodecCode,
      fodecRate,
    });
  }

  /*
   * ------------------------
   * TIMBRE
   * ------------------------
   */

  let stampDuty = 0;

  if (stampDutyCode) {
    const stampParameter =
      await resolveCached({
        code: stampDutyCode,

        category:
          "stamp_duty",

        calculationType:
          "fixed_amount",
      });

    stampDuty =
      stampParameter.amount_tnd;
  }

  return {
    resolvedFiscalLines,
    stampDuty,
  };
}

export async function resolveSaleFiscalNaturePolicy({
  fiscalNature,
  documentDate,
}) {
  const fiscalDate =
    ensureDate(documentDate);

  const nature = String(
    fiscalNature || "",
  )
    .trim()
    .toLowerCase();

  /*
   * "normal" utilise déjà le resolver TVA.
   * Aucune policy spéciale nécessaire.
   */
  if (nature === "normal") {
    return null;
  }

  const matches =
    await TaxParameter.find({
      category: "other",

      active: true,

      effective_from: {
        $lte: fiscalDate,
      },

      $or: [
        {
          effective_to: null,
        },
        {
          effective_to: {
            $gte: fiscalDate,
          },
        },
      ],

      "metadata.kind":
        "sale_fiscal_nature_policy",

      "metadata.fiscal_nature":
        nature,
    })
      .sort({
        effective_from: -1,
      })
      .limit(2)
      .lean();

  if (matches.length === 0) {
    throw fiscalError(
      "SALE_FISCAL_POLICY_NOT_FOUND",
      `Aucune règle fiscale configurée pour ${nature} au ${fiscalDate}.`,
      {
        fiscalNature:
          nature,

        date:
          fiscalDate,
      },
    );
  }

  if (matches.length > 1) {
    throw fiscalError(
      "SALE_FISCAL_POLICY_CONFLICT",
      `Plusieurs règles fiscales sont applicables pour ${nature} au ${fiscalDate}.`,
      {
        fiscalNature:
          nature,

        date:
          fiscalDate,
      },
    );
  }

  return matches[0];
}
export function selectApprovedSaleStampParameter({
  parameters,
  documentType,
  fiscalDate,
  sellerProfile,
  totalTTCBeforeStamp,
}) {
  const invoiceTotal = Number(totalTTCBeforeStamp);
  const matches = Array.isArray(parameters) ? parameters : [];
  const approvedMatches = matches.filter((parameter) => {
    const metadata =
      parameter.metadata && typeof parameter.metadata === "object"
        ? parameter.metadata
        : {};
    const sourceReference = String(
      parameter.source_reference || "",
    ).trim();
    const minTotal = metadata.min_total_ttc_before_stamp;
    const maxTotal = metadata.max_total_ttc_before_stamp;

    return (
      metadata.accountant_confirmed === true &&
      metadata.production_enabled === true &&
      Boolean(String(metadata.legal_basis || "").trim()) &&
      String(metadata.seller_profile || "").trim().toLowerCase() === sellerProfile &&
      Boolean(sourceReference) &&
      !sourceReference.toUpperCase().includes("TEST_ONLY") &&
      metadata.test_only !== true &&
      (minTotal === null || minTotal === undefined || invoiceTotal >= Number(minTotal)) &&
      (maxTotal === null || maxTotal === undefined || invoiceTotal <= Number(maxTotal))
    );
  });

  if (matches.length > 0 && approvedMatches.length === 0) {
    throw fiscalError(
      "SALE_STAMP_PARAMETER_NOT_APPROVED",
      "Aucun paramètre de timbre correspondant n'est approuvé pour la production et pour ce montant de facture.",
      {
        documentType,
        date: fiscalDate,
        sellerProfile,
        totalTTCBeforeStamp: invoiceTotal,
      },
    );
  }

  if (approvedMatches.length === 0) {
    throw fiscalError(
      "SALE_STAMP_PARAMETER_NOT_FOUND",
      `Aucun paramètre de timbre configuré pour ${documentType} au ${fiscalDate}.`,
      {
        documentType,
        date: fiscalDate,
      },
    );
  }

  if (approvedMatches.length > 1) {
    throw fiscalError(
      "SALE_STAMP_PARAMETER_CONFLICT",
      `Plusieurs paramètres de timbre sont applicables au ${fiscalDate}.`,
      {
        documentType,
        date: fiscalDate,
      },
    );
  }

  return approvedMatches[0];
}

export async function resolveSaleStampDutyParameter({
  documentDate,
  documentType = "invoice",
  totalTTCBeforeStamp,
  decision,
}) {
  const fiscalDate =
    ensureDate(documentDate);

  const accountingDecision =
    decision && typeof decision === "object"
      ? decision
      : {};

  if (accountingDecision.accountant_confirmed !== true) {
    throw fiscalError(
      "SALE_STAMP_ACCOUNTING_DECISION_REQUIRED",
      "Le traitement du droit de timbre doit être confirmé par le comptable avant la validation de la facture.",
      {
        documentType,
        date: fiscalDate,
      },
    );
  }

  const treatment = String(
    accountingDecision.treatment || "",
  ).trim().toLowerCase();

  if (treatment === "exempt") {
    const exemptionReference = String(
      accountingDecision.reference || "",
    ).trim();

    if (!exemptionReference) {
      throw fiscalError(
        "SALE_STAMP_EXEMPTION_REFERENCE_REQUIRED",
        "La référence juridique ou comptable de l'exonération du timbre est obligatoire.",
        { documentType, date: fiscalDate },
      );
    }

    return {
      code: "ACCOUNTANT_CONFIRMED_STAMP_EXEMPTION",
      amount_tnd: 0,
      source_reference: exemptionReference,
      metadata: {
        kind: "sale_stamp_duty",
        document_type: documentType,
        treatment: "exempt",
        accountant_confirmed: true,
        production_enabled: true,
      },
    };
  }

  if (treatment !== "applicable") {
    throw fiscalError(
      "SALE_STAMP_TREATMENT_REQUIRED",
      "Indiquez si le droit de timbre est applicable ou exonéré, après validation comptable.",
      { documentType, date: fiscalDate },
    );
  }

  const sellerProfile = String(
    accountingDecision.seller_profile || "",
  ).trim().toLowerCase();
  const allowedCodes = Array.isArray(
    accountingDecision.parameter_codes,
  )
    ? accountingDecision.parameter_codes
        .map((code) => normalizeCode(code))
        .filter(Boolean)
    : [];
  const invoiceTotal = Number(totalTTCBeforeStamp);

  if (!sellerProfile || allowedCodes.length === 0) {
    throw fiscalError(
      "SALE_STAMP_CONFIGURATION_INCOMPLETE",
      "Le profil de l'émetteur et les paramètres de timbre autorisés doivent être confirmés par le comptable.",
      { documentType, date: fiscalDate },
    );
  }

  if (!Number.isFinite(invoiceTotal) || invoiceTotal < 0) {
    throw fiscalError(
      "SALE_STAMP_INVOICE_TOTAL_INVALID",
      "Le TTC avant timbre est invalide pour la sélection de la règle de timbre.",
      { totalTTCBeforeStamp },
    );
  }

  const matches =
    await TaxParameter.find({
      code: {
        $in: allowedCodes,
      },

      category:
        "stamp_duty",

      calculation_type:
        "fixed_amount",

      active:
        true,

      effective_from: {
        $lte:
          fiscalDate,
      },

      $or: [
        {
          effective_to:
            null,
        },
        {
          effective_to: {
            $gte:
              fiscalDate,
          },
        },
      ],

      "metadata.kind":
        "sale_stamp_duty",

      "metadata.document_type":
        documentType,
    })
      .sort({
        effective_from: -1,
      })
      .lean();

  const parameter = selectApprovedSaleStampParameter({
    parameters: matches,
    documentType,
    fiscalDate,
    sellerProfile,
    totalTTCBeforeStamp: invoiceTotal,
  });

  if (
    !Number.isFinite(
      parameter.amount_tnd,
    )
  ) {
    throw fiscalError(
      "SALE_STAMP_PARAMETER_INVALID",
      "Le montant du timbre configuré est invalide.",
      {
        code:
          parameter.code,

        amount:
          parameter.amount_tnd,
      },
    );
  }

  return parameter;
}
