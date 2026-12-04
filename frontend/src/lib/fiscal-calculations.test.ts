import { describe, expect, it } from "vitest";

import { calculateFiscalPreview, calculateNetToPay, formatTndAmount } from "./fiscal-calculations";

describe("calculateFiscalPreview", () => {
  it("reprend l'ordre HT, FODEC, base TVA et TVA sans taux implicite", () => {
    const result = calculateFiscalPreview([
      {
        quantity: "1",
        unitPriceHT: "100",
        discountRate: "0",
        fodecEligible: true,
        fodecRate: "2",
        applyVat: true,
        vatRate: "10",
      },
    ]);

    expect(result).toEqual({ ht: 100, fodec: 2, vat: 10.2, total: 112.2 });
  });

  it("applique les mêmes arrondis intermédiaires que le backend", () => {
    const result = calculateFiscalPreview([
      {
        quantity: "3",
        unitPriceHT: "0.3335",
        discountRate: "10",
        fodecEligible: false,
        fodecRate: "0",
        applyVat: true,
        vatRate: "10",
      },
    ]);

    expect(result).toEqual({ ht: 0.901, fodec: 0, vat: 0.09, total: 0.991 });
  });

  it("ne calcule aucune taxe quand aucune règle n'est fournie", () => {
    const result = calculateFiscalPreview([
      {
        quantity: "1",
        unitPriceHT: "12.345",
        discountRate: "0",
        fodecEligible: false,
        fodecRate: "0",
        applyVat: false,
        vatRate: "0",
      },
    ]);

    expect(result).toEqual({ ht: 12.345, fodec: 0, vat: 0, total: 12.345 });
  });

  it("affiche exactement trois décimales sans modifier le montant calculé", () => {
    const result = calculateFiscalPreview([
      {
        quantity: "1",
        unitPriceHT: "100",
        discountRate: "0",
        fodecEligible: true,
        fodecRate: "2",
        applyVat: true,
        vatRate: "10",
      },
    ]);

    expect(result.total).toBe(112.2);
    expect(formatTndAmount(result.total).replace(/\s/g, " ")).toBe("112,200");
  });

  it("ajoute le timbre fournisseur une seule fois au net à payer", () => {
    const totalBeforeStamp = 112.2;
    const stampDutySupported = 1;

    expect(calculateNetToPay(totalBeforeStamp, stampDutySupported)).toBe(113.2);
    expect(totalBeforeStamp).toBe(112.2);
  });
});
