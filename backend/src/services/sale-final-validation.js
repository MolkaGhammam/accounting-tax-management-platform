import {
  resolveSaleFiscalNaturePolicy,
} from "./tax-parameter-resolver.js";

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
  if (!document) {
    return false;
  }

  if (
    document.valid_from &&
    document.valid_from > date
  ) {
    return false;
  }

  if (
    document.valid_to &&
    document.valid_to < date
  ) {
    return false;
  }

  return true;
}

function customerDocuments(
  customer,
) {
  return Array.isArray(
    customer?.fiscal_documents,
  )
    ? customer.fiscal_documents
    : [];
}

export async function validateFinalSaleFiscalTreatment({
  lines,
  customer,
  documentDate,
}) {
  if (!Array.isArray(lines)) {
    throw validationError(
      "INVALID_SALE_LINES",
      "Les lignes de vente sont invalides.",
    );
  }

  if (!customer) {
    throw validationError(
      "CUSTOMER_REQUIRED",
      "Le client est obligatoire.",
    );
  }

  const checkedPolicies = [];

  for (
    let index = 0;
    index < lines.length;
    index += 1
  ) {
    const line =
      lines[index];

    const fiscalNature =
      line.fiscalNature ??
      line.fiscal_nature ??
      "normal";

    /*
     * Le cas normal est déjà contrôlé
     * par le resolver TVA.
     */
    if (
      fiscalNature === "normal"
    ) {
      continue;
    }

    /*
     * Pour exempt / suspension / export,
     * on ne décide PAS la règle dans
     * le code.
     *
     * On charge la policy datée.
     */
    const policy =
      await resolveSaleFiscalNaturePolicy({
        fiscalNature,
        documentDate,
      });

    const metadata =
      policy.metadata &&
      typeof policy.metadata ===
        "object"
        ? policy.metadata
        : {};

    /*
     * ---------------------------
     * DOCUMENT CLIENT REQUIS
     * ---------------------------
     *
     * Exemple de configuration :
     *
     * required_customer_document_type:
     * "vat_suspension"
     *
     * Ce n'est PAS hardcodé ici.
     */
    const requiredDocumentType =
      metadata
        .required_customer_document_type ??
      null;

    if (requiredDocumentType) {
      const validDocument =
        customerDocuments(
          customer,
        ).find(
          (document) =>
            document.type ===
              requiredDocumentType &&
            documentIsValidAt(
              document,
              documentDate,
            ),
        );

      if (!validDocument) {
        throw validationError(
          "CUSTOMER_FISCAL_DOCUMENT_REQUIRED",
          `Un document fiscal valide de type ${requiredDocumentType} est requis.`,
          {
            lineIndex:
              index,

            fiscalNature,

            requiredDocumentType,

            documentDate,
          },
        );
      }
    }

    /*
     * ---------------------------
     * STATUT TVA CLIENT
     * ---------------------------
     *
     * La policy peut dire quels statuts
     * sont autorisés.
     */
    const allowedVatStatuses =
      Array.isArray(
        metadata
          .allowed_customer_vat_statuses,
      )
        ? metadata
            .allowed_customer_vat_statuses
        : null;

    if (
      allowedVatStatuses &&
      !allowedVatStatuses.includes(
        customer.vat_status,
      )
    ) {
      throw validationError(
        "CUSTOMER_VAT_STATUS_NOT_ALLOWED",
        "Le statut TVA du client n'est pas compatible avec le traitement fiscal demandé.",
        {
          lineIndex:
            index,

          fiscalNature,

          customerVatStatus:
            customer.vat_status ??
            null,

          allowedVatStatuses,
        },
      );
    }

    /*
     * ---------------------------
     * RESIDENCE CLIENT
     * ---------------------------
     *
     * Même principe :
     * aucun comportement légal inventé
     * dans le code.
     */
    const allowedResidencies =
      Array.isArray(
        metadata
          .allowed_customer_residencies,
      )
        ? metadata
            .allowed_customer_residencies
        : null;

    if (
      allowedResidencies &&
      !allowedResidencies.includes(
        customer.residency,
      )
    ) {
      throw validationError(
        "CUSTOMER_RESIDENCY_NOT_ALLOWED",
        "La résidence fiscale du client n'est pas compatible avec le traitement fiscal demandé.",
        {
          lineIndex:
            index,

          fiscalNature,

          customerResidency:
            customer.residency ??
            null,

          allowedResidencies,
        },
      );
    }

    checkedPolicies.push({
      lineIndex:
        index,

      fiscalNature,

      policyCode:
        policy.code,
    });
  }

  return {
    valid: true,

    checkedPolicies,
  };
}

