import {
  WorkspacePurchase,
  SupplierPayment,
} from "../models/index.js";

import {
  roundTnd,
} from "./purchase-calculations.js";

function paymentError(
  status,
  code,
  message,
  details = {},
) {
  const error = new Error(message);

  error.status = status;
  error.code = code;
  error.details = details;

  return error;
}

function numberOrZero(value) {
  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : 0;
}

export async function getPurchasePayableState({
  workspaceId,
  userId,
  purchaseId,
}) {
  const purchase =
    await WorkspacePurchase
      .findOne({
        _id:
          purchaseId,

        workspace_id:
          workspaceId,

        user_id:
          userId,

        document_type:
          "invoice",

        status:
          "validated",
      })
      .lean();

  if (!purchase) {
    throw paymentError(
      404,
      "VALIDATED_PURCHASE_NOT_FOUND",
      "La facture fournisseur est introuvable ou non validée.",
    );
  }

  /*
   * Tous les avoirs fournisseur
   * VALIDATED rattachés à la facture.
   */
  const creditNotes =
    await WorkspacePurchase
      .find({
        workspace_id:
          workspaceId,

        user_id:
          userId,

        document_type:
          "credit_note",

        original_purchase_id:
          purchase._id,

        status:
          "validated",
      })
      .select(
        "total_ttc",
      )
      .lean();

  const creditNotesTotal =
    roundTnd(
      creditNotes.reduce(
        (sum, creditNote) =>
          sum +
          numberOrZero(
            creditNote.total_ttc,
          ),
        0,
      ),
    );

  /*
   * On compte les paiements draft +
   * validated afin d'éviter que plusieurs
   * brouillons dépassent le solde disponible.
   *
   * Les cancelled ne comptent pas.
   */
  const payments =
    await SupplierPayment
      .find({
        workspace_id:
          workspaceId,

        user_id:
          userId,

        purchase_id:
          purchase._id,

        status: {
          $in: [
            "draft",
            "validated",
          ],
        },
      })
      .select(
        "amount_ttc status",
      )
      .lean();

  const allocatedPaymentsTotal =
    roundTnd(
      payments.reduce(
        (sum, payment) =>
          sum +
          numberOrZero(
            payment.amount_ttc,
          ),
        0,
      ),
    );

  /*
   * Solde facture après avoirs.
   */
  const payableAfterCreditNotes =
    roundTnd(
      Math.max(
        0,
        numberOrZero(
          purchase.total_ttc,
        ) -
          creditNotesTotal,
      ),
    );

  const remainingAmount =
    roundTnd(
      Math.max(
        0,
        payableAfterCreditNotes -
          allocatedPaymentsTotal,
      ),
    );

  return {
    purchase,

    purchaseTotalTTC:
      roundTnd(
        purchase.total_ttc,
      ),

    creditNotesTotal,

    payableAfterCreditNotes,

    allocatedPaymentsTotal,

    remainingAmount,
  };
}