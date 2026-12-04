import {
  decimalOrZero,
  decimalToNumber,
  roundTnd,
  roundTndDecimal,
  sumTnd,
} from "./tnd-money.js";

export { roundTnd } from "./tnd-money.js";

export function calculateSaleLine({
  description,

  quantity,
  unitPriceHT,
  discountRate = 0,

  fiscalNature = "normal",

  vatRateCode = null,
  vatRate = 0,

  fodecEligible = false,
  fodecCode = null,
  fodecRate = 0,

  
}) {
  const qtyDecimal = decimalOrZero(quantity);
  const unitPriceDecimal = decimalOrZero(unitPriceHT);
  const discountDecimal = decimalOrZero(discountRate);
  const vatRateDecimal = decimalOrZero(vatRate);

  const fodecRateDecimal = fodecEligible
    ? decimalOrZero(fodecRate)
    : decimalOrZero(0);

  const grossHTDecimal = roundTndDecimal(
    qtyDecimal.times(unitPriceDecimal),
  );

  const discountAmountDecimal = roundTndDecimal(
    grossHTDecimal.times(discountDecimal.div(100)),
  );

  const totalHTDecimal = roundTndDecimal(
    grossHTDecimal.minus(discountAmountDecimal),
  );

  const fodecAmountDecimal = fodecEligible
    ? roundTndDecimal(
        totalHTDecimal.times(fodecRateDecimal.div(100)),
      )
    : decimalOrZero(0);
    
  const vatBaseDecimal = roundTndDecimal(
    totalHTDecimal.plus(fodecAmountDecimal),
  );
  

  const vatApplicable =
    fiscalNature === "normal";

  const vatAmountDecimal = vatApplicable
    ? roundTndDecimal(
        vatBaseDecimal.times(vatRateDecimal.div(100)),
      )
    : decimalOrZero(0);

  const totalTTCDecimal = roundTndDecimal(
    totalHTDecimal
      .plus(fodecAmountDecimal)
      .plus(vatAmountDecimal),
  );

  const qty = decimalToNumber(qtyDecimal);
  const unitPrice = decimalToNumber(unitPriceDecimal);
  const discount = decimalToNumber(discountDecimal);
  const resolvedVatRate = decimalToNumber(vatRateDecimal);
  const resolvedFodecRate = decimalToNumber(fodecRateDecimal);
  const totalHT = decimalToNumber(totalHTDecimal);
  const fodecAmount = decimalToNumber(fodecAmountDecimal);
  const vatAmount = decimalToNumber(vatAmountDecimal);
  const totalTTC = decimalToNumber(totalTTCDecimal);

  return {
    description: String(
      description || "",
    ).trim(),

    quantity: qty,

    unit_price_ht: unitPrice,

    discount_rate: discount,

    fiscal_nature: fiscalNature,

    vat_rate_code:
      vatRateCode || null,

    vat_rate: resolvedVatRate,

    fodec_eligible:
      Boolean(fodecEligible),

    fodec_code:
      fodecEligible
        ? fodecCode || null
        : null,

    fodec_rate:
      resolvedFodecRate,

    total_ht: totalHT,

    vat_amount: vatAmount,

    fodec_amount: fodecAmount,

    total_ttc: totalTTC,
  };
}
export function buildVatSummary(lines) {
  const grouped = new Map();

  for (const line of lines) {
    /*
     * Le résumé TVA standard concerne les
     * lignes normalement taxables.
     *
     * Exonération / suspension / export
     * restent identifiables grâce à
     * fiscal_nature sur les lignes.
     */
    if (
      line.fiscal_nature !== "normal"
    ) {
      continue;
    }

    const rate =
      decimalToNumber(decimalOrZero(line.vat_rate));

    const key =
      String(rate);

    const current =
      grouped.get(key) || {
        vat_rate: rate,
        base_ht: 0,
        vat_amount: 0,
      };

    const taxableBase = roundTndDecimal(
      decimalOrZero(line.total_ht).plus(
        decimalOrZero(line.fodec_amount),
      ),
    );

    current.base_ht = roundTnd(
      decimalOrZero(current.base_ht).plus(taxableBase),
    );

    current.vat_amount = roundTnd(
      decimalOrZero(current.vat_amount).plus(
        decimalOrZero(line.vat_amount),
      ),
    );

    grouped.set(key, current);
  }

  return Array.from(
    grouped.values(),
  ).sort(
    (a, b) =>
      a.vat_rate - b.vat_rate,
  );
}
export function calculateSaleTotals(
  lines,
  {
    stampDuty = 0,
  } = {},
) {
  const totalHT = sumTnd(
    lines.map((line) => line.total_ht),
  );

  const totalFodec = sumTnd(
    lines.map((line) => line.fodec_amount),
  );

  const totalVat = sumTnd(
    lines.map((line) => line.vat_amount),
  );

  const resolvedStampDuty =
    roundTnd(stampDuty);

  const totalTTCBeforeStamp = roundTnd(
    decimalOrZero(totalHT)
      .plus(totalFodec)
      .plus(totalVat),
  );

  const netToPay = roundTnd(
    decimalOrZero(totalTTCBeforeStamp)
      .plus(resolvedStampDuty),
  );

  return {
    total_ht: totalHT,

    total_fodec: totalFodec,

    total_vat: totalVat,

    stamp_duty:
      resolvedStampDuty,

    total_ttc_before_stamp:
      totalTTCBeforeStamp,

    stamp_duty_due:
      resolvedStampDuty,

    net_to_pay:
      netToPay,

    // Compatibilité avec les documents et clients API existants.
    total_ttc: netToPay,

    vat_summary:
      buildVatSummary(lines),
  };
}
export function calculateSale({
  lines,
  resolvedFiscalLines,
  stampDuty = 0,
}) {
  if (
    !Array.isArray(lines) ||
    !Array.isArray(
      resolvedFiscalLines,
    )
  ) {
    throw new Error(
      "INVALID_SALE_LINES",
    );
  }

  if (
    lines.length !==
    resolvedFiscalLines.length
  ) {
    throw new Error(
      "SALE_FISCAL_LINES_MISMATCH",
    );
  }

  const calculatedLines =
  lines.map((line, index) => {
    const fiscal =
      resolvedFiscalLines[index];

    return calculateSaleLine({
      ...line,

      vatRateCode:
        fiscal.vatRateCode ?? null,

      vatRate:
        fiscal.vatRate ?? 0,

      fodecEligible:
        fiscal.fodecEligible ??
        line.fodecEligible ??
        false,

      fodecCode:
        fiscal.fodecCode ?? null,

      fodecRate:
        fiscal.fodecRate ?? 0,
    });
  });

  const totals =
    calculateSaleTotals(
      calculatedLines,
      {
        stampDuty,
      },
    );

  return {
    lines: calculatedLines,
    ...totals,
  };
}
