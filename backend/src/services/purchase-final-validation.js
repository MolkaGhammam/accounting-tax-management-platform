import {
  TaxParameter,
} from "../models/index.js";

function validationError(
  code,
  message,
  details = {},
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

function documentIsValidAt(
  document,
  date,
) {
  if (
    document.valid_from &&
    date < document.valid_from
  ) {
    return false;
  }

  if (
    document.valid_to &&
    date > document.valid_to
  ) {
    return false;
  }

  return true;
}

async function resolvePurchaseFiscalNaturePolicy({
  fiscalNature,
  documentDate,
}) {
  const nature =
    String(
      fiscalNature || "",
    )
      .trim()
      .toLowerCase();

  /*
   * Une ligne normale est déjà
   * contrôlée par le resolver TVA.
   */
  if (nature === "normal") {
    return null;
  }

  const matches =
    await TaxParameter.find({
      category:
        "other",

      active:
        true,

      effective_from: {
        $lte:
          documentDate,
      },

      $or: [
        {
          effective_to:
            null,
        },
        {
          effective_to: {
            $gte:
              documentDate,
          },
        },
      ],

      "metadata.kind":
        "purchase_fiscal_nature_policy",

      "metadata.fiscal_nature":
        nature,
    })
      .sort({
        effective_from: -1,
      })
      .limit(2)
      .lean();

  if (
    matches.length === 0
  ) {
    throw validationError(
      "PURCHASE_FISCAL_POLICY_NOT_FOUND",
      `Aucune règle fiscale d'achat configurée pour ${nature}.`,
      {
        fiscalNature:
          nature,

        documentDate,
      },
    );
  }

  if (
    matches.length > 1
  ) {
    throw validationError(
      "PURCHASE_FISCAL_POLICY_CONFLICT",
      `Plusieurs règles fiscales d'achat sont configurées pour ${nature}.`,
      {
        fiscalNature:
          nature,

        documentDate,
      },
    );
  }

  return matches[0];
}

export async function validateFinalPurchaseFiscalTreatment({
  lines,
  supplier,
  documentDate,
}) {
  if (!Array.isArray(lines)) {
    throw validationError(
      "INVALID_PURCHASE_LINES",
      "Les lignes d'achat sont invalides.",
    );
  }

  if (!supplier) {
    throw validationError(
      "INVALID_PURCHASE_SUPPLIER",
      "Le fournisseur est invalide.",
    );
  }

  const checkedPolicies =
    [];

  for (const line of lines) {
    const fiscalNature =
      line.fiscalNature ??
      "normal";

    if (
      fiscalNature === "normal"
    ) {
      continue;
    }

    const policy =
      await resolvePurchaseFiscalNaturePolicy({
        fiscalNature,

        documentDate,
      });

    const metadata =
      policy.metadata || {};

    /*
     * Toutes ces règles viennent
     * de la configuration.
     *
     * Rien n'est hardcodé ici.
     */

    if (
      Array.isArray(
        metadata
          .allowed_supplier_vat_statuses,
      ) &&
      metadata
        .allowed_supplier_vat_statuses
        .length > 0 &&
      !metadata
        .allowed_supplier_vat_statuses
        .includes(
          supplier.vat_status,
        )
    ) {
      throw validationError(
        "PURCHASE_SUPPLIER_VAT_STATUS_NOT_ALLOWED",
        "Le statut TVA du fournisseur n'est pas compatible avec cette opération.",
        {
          fiscalNature,

          vatStatus:
            supplier.vat_status,
        },
      );
    }

    if (
      Array.isArray(
        metadata
          .allowed_supplier_residencies,
      ) &&
      metadata
        .allowed_supplier_residencies
        .length > 0 &&
      !metadata
        .allowed_supplier_residencies
        .includes(
          supplier.residency,
        )
    ) {
      throw validationError(
        "PURCHASE_SUPPLIER_RESIDENCY_NOT_ALLOWED",
        "La résidence fiscale du fournisseur n'est pas compatible avec cette opération.",
        {
          fiscalNature,

          residency:
            supplier.residency,
        },
      );
    }

    const requiredDocumentType =
      metadata
        .required_supplier_document_type ??
      null;

    if (requiredDocumentType) {
      const documents =
        supplier
          .fiscal_documents ||
        [];

      const matchingDocument =
        documents.find(
          (document) =>
            document.type ===
              requiredDocumentType &&
            documentIsValidAt(
              document,
              documentDate,
            ),
        );

      if (!matchingDocument) {
        throw validationError(
          "PURCHASE_SUPPLIER_FISCAL_DOCUMENT_REQUIRED",
          "Le document fiscal fournisseur requis est absent ou non valide.",
          {
            fiscalNature,

            requiredDocumentType,
          },
        );
      }
    }

    checkedPolicies.push({
      code:
        policy.code,

      fiscalNature,
    });
  }

  return {
    valid:
      true,

    checkedPolicies,
  };
}