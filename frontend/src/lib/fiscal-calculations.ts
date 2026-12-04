import { Decimal } from "decimal.js";

const Money = Decimal.clone({
  precision: 28,
  rounding: Decimal.ROUND_HALF_UP,
});

type PreviewLine = {
  quantity: string | number;
  unitPriceHT: string | number;
  discountRate: string | number;
  vatRate: string | number;
  applyVat: boolean;
  fodecEligible: boolean;
  fodecRate: string | number;
};

export type FiscalPreview = {
  ht: number;
  fodec: number;
  vat: number;
  total: number;
};

export function formatTndAmount(value: number) {
  return new Intl.NumberFormat("fr-TN", {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value || 0);
}

export function calculateNetToPay(
  totalTTCBeforeStamp: string | number,
  stampDuty: string | number,
) {
  return milli(
    decimal(totalTTCBeforeStamp).plus(decimal(stampDuty)),
  ).toNumber();
}

function decimal(value: string | number | null | undefined) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return new Money(0);
  }

  try {
    const parsed = new Money(String(value).trim().replace(",", "."));
    return parsed.isFinite() ? parsed : new Money(0);
  } catch {
    return new Money(0);
  }
}

function milli(value: Decimal.Value) {
  return new Money(value).toDecimalPlaces(3, Money.ROUND_HALF_UP);
}

export function calculateFiscalPreview(lines: PreviewLine[]): FiscalPreview {
  let totalHT = new Money(0);
  let totalFodec = new Money(0);
  let totalVat = new Money(0);

  for (const line of lines) {
    const grossHT = milli(decimal(line.quantity).times(decimal(line.unitPriceHT)));
    const discount = milli(grossHT.times(decimal(line.discountRate).div(100)));
    const netHT = milli(grossHT.minus(discount));
    const fodec = line.fodecEligible
      ? milli(netHT.times(decimal(line.fodecRate).div(100)))
      : new Money(0);
    const vatBase = milli(netHT.plus(fodec));
    const vat = line.applyVat
      ? milli(vatBase.times(decimal(line.vatRate).div(100)))
      : new Money(0);

    totalHT = totalHT.plus(netHT);
    totalFodec = totalFodec.plus(fodec);
    totalVat = totalVat.plus(vat);
  }

  const ht = milli(totalHT);
  const fodec = milli(totalFodec);
  const vat = milli(totalVat);

  return {
    ht: ht.toNumber(),
    fodec: fodec.toNumber(),
    vat: vat.toNumber(),
    total: milli(ht.plus(fodec).plus(vat)).toNumber(),
  };
}
