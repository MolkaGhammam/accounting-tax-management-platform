import {
  decimalOrZero,
  decimalToNumber,
  roundTnd,
  roundTndDecimal,
  sumTnd,
} from "./tnd-money.js";

export { roundTnd } from "./tnd-money.js";

export function calculatePurchaseLine({
  line,
  fiscal,
}) {
  const quantityDecimal =
    decimalOrZero(line.quantity);

  const unitPriceHTDecimal =
    decimalOrZero(line.unitPriceHT);

  const discountRateDecimal =
    decimalOrZero(line.discountRate);

  const fiscalNature =
    line.fiscalNature ??
    "normal";

  const grossHTDecimal =
    roundTndDecimal(
      quantityDecimal.times(
        unitPriceHTDecimal,
      ),
    );

  const discountAmountDecimal =
    roundTndDecimal(
      grossHTDecimal.times(
        discountRateDecimal.div(100),
      ),
    );

  const totalHTDecimal =
    roundTndDecimal(
      grossHTDecimal.minus(
        discountAmountDecimal,
      ),
    );

  const vatRateDecimal =
    decimalOrZero(fiscal?.vatRate);

  const fodecRateDecimal =
    decimalOrZero(fiscal?.fodecRate);

  const fodecAmountDecimal =
    line.fodecEligible
      ? roundTndDecimal(
          totalHTDecimal.times(
            fodecRateDecimal.div(100),
          ),
        )
      : decimalOrZero(0);

  /*
   * Le moteur ne décide PAS
   * lui-même si une opération
   * spéciale ouvre droit à TVA.
   *
   * Pour le moment :
   * TVA calculée uniquement
   * lorsque le resolver fiscal
   * lui fournit un taux applicable.
   */
  const vatBaseDecimal =
    roundTndDecimal(
      totalHTDecimal.plus(
        fodecAmountDecimal,
      ),
    );

  const vatAmountDecimal =
    vatRateDecimal.greaterThan(0)
      ? roundTndDecimal(
          vatBaseDecimal.times(
            vatRateDecimal.div(100),
          ),
        )
      : decimalOrZero(0);

  const totalTTCDecimal =
    roundTndDecimal(
      totalHTDecimal
        .plus(fodecAmountDecimal)
        .plus(vatAmountDecimal),
    );

  const quantity = decimalToNumber(quantityDecimal);
  const unitPriceHT = decimalToNumber(unitPriceHTDecimal);
  const discountRate = decimalToNumber(discountRateDecimal);
  const vatRate = decimalToNumber(vatRateDecimal);
  const fodecRate = decimalToNumber(fodecRateDecimal);
  const totalHT = decimalToNumber(totalHTDecimal);
  const fodecAmount = decimalToNumber(fodecAmountDecimal);
  const vatAmount = decimalToNumber(vatAmountDecimal);
  const totalTTC = decimalToNumber(totalTTCDecimal);

  return {
    description:
      line.description,

    quantity,

    unit_price_ht:
      unitPriceHT,

    discount_rate:
      discountRate,

    fiscal_nature:
      fiscalNature,

    vat_rate_code:
      line.vatRateCode ??
      null,

    vat_rate:
      vatRate,

    fodec_eligible:
      Boolean(
        line.fodecEligible,
      ),

    fodec_code:
      line.fodecCode ??
      null,

    fodec_rate:
      fodecRate,

    vat_deductibility:
      line.vatDeductibility ??
      "unknown",

    vat_deduction_category:
      line.vatDeductionCategory ??
      "unknown",

    vat_deductibility_reference:
      line.vatDeductibilityReference ??
      null,

    total_ht:
      totalHT,

    fodec_amount:
      fodecAmount,

    vat_amount:
      vatAmount,

    total_ttc:
      totalTTC,
  };
}


export function buildPurchaseVatSummary(
  lines,
) {
  const map =
    new Map();

  for (const line of lines) {
    if (
      !line.vat_rate ||
      !line.vat_amount
    ) {
      continue;
    }

    const key =
      String(
        line.vat_rate,
      );

    const existing =
      map.get(key) || {
        vat_rate:
          line.vat_rate,

        base_ht:
          0,

        vat_amount:
          0,
      };

    existing.base_ht =
      roundTnd(
        decimalOrZero(existing.base_ht)
          .plus(line.total_ht)
          .plus(line.fodec_amount),
      );

    existing.vat_amount =
      roundTnd(
        decimalOrZero(existing.vat_amount).plus(
          line.vat_amount,
        ),
      );

    map.set(
      key,
      existing,
    );
  }

  return [
    ...map.values(),
  ].sort(
    (a, b) =>
      a.vat_rate -
      b.vat_rate,
  );
}

export function calculatePurchase({
  lines,
  resolvedFiscalLines,
  stampDuty = 0,
}) {
  const calculatedLines =
    lines.map(
      (line, index) =>
        calculatePurchaseLine({
          line,

          fiscal:
            resolvedFiscalLines[
              index
            ] || {},
        }),
    );

  const totalHT =
    sumTnd(
      calculatedLines.map((line) => line.total_ht),
    );

  const totalFodec =
    sumTnd(
      calculatedLines.map((line) => line.fodec_amount),
    );

  const totalVAT =
    sumTnd(
      calculatedLines.map((line) => line.vat_amount),
    );

  const resolvedStampDuty =
    roundTnd(
      stampDuty,
    );

  const totalTTCBeforeStamp =
    roundTnd(
      decimalOrZero(totalHT)
        .plus(totalFodec)
        .plus(totalVAT),
    );

  const netToPay =
    roundTnd(
      decimalOrZero(totalTTCBeforeStamp)
        .plus(resolvedStampDuty),
    );

  return {
    lines:
      calculatedLines,

    total_ht:
      totalHT,

    total_fodec:
      totalFodec,

    total_vat:
      totalVAT,

    stamp_duty:
      resolvedStampDuty,

    total_ttc_before_stamp:
      totalTTCBeforeStamp,

    stamp_duty_supported:
      resolvedStampDuty,

    net_to_pay:
      netToPay,

    // Compatibilité avec les documents et clients API existants.
    total_ttc:
      netToPay,

    vat_summary:
      buildPurchaseVatSummary(
        calculatedLines,
      ),
  };
}
