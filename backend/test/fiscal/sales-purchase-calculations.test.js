import test from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";

import {
  calculateSale,
  calculateSaleLine,
  roundTnd as roundSaleTnd,
} from "../../src/services/sales-calculations.js";
import {
  calculatePurchase,
  calculatePurchaseLine,
  roundTnd as roundPurchaseTnd,
} from "../../src/services/purchase-calculations.js";
import {
  WorkspacePurchase,
  WorkspaceSale,
} from "../../src/models/index.js";
import {
  resolveSaleStampDutyParameter,
  selectApprovedSaleStampParameter,
} from "../../src/services/tax-parameter-resolver.js";
import { aggregateMonthlyPurchases } from "../../src/services/purchase-monthly-aggregation.js";

test("les montants TND sont arrondis exactement au millime", () => {
  assert.equal(roundSaleTnd("1.2345"), 1.235);
  assert.equal(roundPurchaseTnd("9.8765"), 9.877);
  assert.equal(roundSaleTnd(0.1 + 0.2), 0.3);
});

test("achat : le timbre supporte ne remonte pas comme timbre du dans la declaration", () => {
  const summary = aggregateMonthlyPurchases([{
    status: "validated",
    document_type: "invoice",
    total_ht: 100,
    total_fodec: 2,
    total_vat: 10.2,
    total_ttc: 113.2,
    stamp_duty: 0,
    stamp_duty_supported: 1,
    vat_summary: [],
    lines: [],
  }]);

  assert.equal(summary.net_total_before_stamp, 112.2);
  assert.equal(summary.stamp_summary.invoice_stamp_duty, 0);
  assert.equal(summary.supported_stamp_summary.invoice_stamp_duty, 1);
  assert.equal(summary.legacy_generic_stamp_summary.invoice_stamp_duty, 0);
});

test("achat : un ancien timbre generique est audite mais jamais declare comme du", () => {
  const summary = aggregateMonthlyPurchases([{
    status: "validated",
    document_type: "invoice",
    total_ht: 100,
    total_fodec: 0,
    total_vat: 19,
    stamp_duty: 1,
    stamp_duty_supported: 0,
    vat_summary: [],
    lines: [],
  }]);

  assert.equal(summary.stamp_summary.invoice_stamp_duty, 0);
  assert.equal(summary.supported_stamp_summary.invoice_stamp_duty, 0);
  assert.equal(summary.legacy_generic_stamp_summary.invoice_stamp_duty, 1);
});

test("vente : le moteur suit les taux résolus sans taux fiscal codé en dur", () => {
  const line = calculateSaleLine({
    description: "Cas arithmétique",
    quantity: "1",
    unitPriceHT: "100.000",
    discountRate: "0",
    fiscalNature: "normal",
    vatRateCode: "TEST_RATE",
    vatRate: "10",
    fodecEligible: true,
    fodecCode: "TEST_FODEC",
    fodecRate: "2",
  });

  assert.equal(line.total_ht, 100);
  assert.equal(line.fodec_amount, 2);
  assert.equal(line.vat_amount, 10.2);
  assert.equal(line.total_ttc, 112.2);
});

test("vente : la remise est arrondie avant les taxes", () => {
  const line = calculateSaleLine({
    quantity: "3",
    unitPriceHT: "0.3335",
    discountRate: "10",
    fiscalNature: "normal",
    vatRate: "10",
  });

  assert.equal(line.total_ht, 0.901);
  assert.equal(line.vat_amount, 0.09);
  assert.equal(line.total_ttc, 0.991);
});

test("achat : FODEC est inclus dans la base TVA", () => {
  const result = calculatePurchase({
    lines: [
      {
        description: "Cas arithmétique",
        quantity: "1",
        unitPriceHT: "100",
        discountRate: "0",
        fiscalNature: "normal",
        fodecEligible: true,
        fodecCode: "TEST_FODEC",
      },
    ],
    resolvedFiscalLines: [
      { vatRate: "10", fodecRate: "2" },
    ],
  });

  assert.equal(result.total_ht, 100);
  assert.equal(result.total_fodec, 2);
  assert.equal(result.total_vat, 10.2);
  assert.equal(result.lines[0].total_ttc, 112.2);
  assert.equal(result.total_ttc, 112.2);
  assert.deepEqual(result.vat_summary, [
    { vat_rate: 10, base_ht: 102, vat_amount: 10.2 },
  ]);
});

test("vente : TTC avant timbre, timbre dû et net à payer sont séparés", () => {
  const result = calculateSale({
    lines: [{
      description: "Vente",
      quantity: "1",
      unitPriceHT: "100",
      fiscalNature: "normal",
    }],
    resolvedFiscalLines: [{ vatRate: "10", fodecEligible: false }],
    stampDuty: "1",
  });

  assert.equal(result.total_ttc_before_stamp, 110);
  assert.equal(result.stamp_duty_due, 1);
  assert.equal(result.net_to_pay, 111);
  assert.equal(result.total_ttc, 111);
  assert.equal(result.lines[0].total_ttc, 110);
});

test("achat : le timbre fournisseur est ajouté une seule fois", () => {
  const result = calculatePurchase({
    lines: [{
      description: "Achat",
      quantity: "1",
      unitPriceHT: "100",
      fiscalNature: "normal",
      fodecEligible: true,
    }],
    resolvedFiscalLines: [{ vatRate: "10", fodecRate: "2" }],
    stampDuty: "1",
  });

  assert.equal(result.total_ttc_before_stamp, 112.2);
  assert.equal(result.stamp_duty_supported, 1);
  assert.equal(result.net_to_pay, 113.2);
  assert.equal(result.total_ttc, 113.2);
  assert.equal(result.lines[0].total_ttc, 112.2);
});

test("vente : aucune règle de timbre n'est activée sans confirmation comptable", async () => {
  await assert.rejects(
    () => resolveSaleStampDutyParameter({
      documentDate: "2026-10-09",
      documentType: "invoice",
      totalTTCBeforeStamp: 100,
      decision: null,
    }),
    (error) => error?.code === "SALE_STAMP_ACCOUNTING_DECISION_REQUIRED",
  );
});

test("les numeros de facture sont proteges par des index uniques", () => {
  const saleIndex = WorkspaceSale.schema.indexes().find(([fields, options]) =>
    options.unique === true
      && fields.workspace_id === 1
      && fields.document_type === 1
      && fields.document_number === 1);
  const purchaseIndex = WorkspacePurchase.schema.indexes().find(([fields, options]) =>
    options.unique === true
      && fields.workspace_id === 1
      && fields.supplier_id === 1
      && fields.document_type === 1
      && fields.document_number === 1);

  assert.ok(saleIndex);
  assert.ok(purchaseIndex);
});

test("vente : une exonération confirmée exige une référence", async () => {
  await assert.rejects(
    () => resolveSaleStampDutyParameter({
      documentDate: "2026-10-09",
      documentType: "invoice",
      totalTTCBeforeStamp: 100,
      decision: {
        accountant_confirmed: true,
        treatment: "exempt",
      },
    }),
    (error) => error?.code === "SALE_STAMP_EXEMPTION_REFERENCE_REQUIRED",
  );

  const result = await resolveSaleStampDutyParameter({
    documentDate: "2026-10-09",
    documentType: "invoice",
    totalTTCBeforeStamp: 100,
    decision: {
      accountant_confirmed: true,
      treatment: "exempt",
      reference: "Décision comptable documentée",
    },
  });

  assert.equal(result.amount_tnd, 0);
});

test("vente : une règle TEST_ONLY ou non approuvée reste bloquée", () => {
  assert.throws(
    () => selectApprovedSaleStampParameter({
      parameters: [{
        code: "TEST_STAMP",
        amount_tnd: 1,
        source_reference: "TEST_ONLY",
        metadata: {
          accountant_confirmed: true,
          production_enabled: true,
          legal_basis: "TEST",
          seller_profile: "general",
        },
      }],
      documentType: "invoice",
      fiscalDate: "2026-10-09",
      sellerProfile: "general",
      totalTTCBeforeStamp: 100,
    }),
    (error) => error?.code === "SALE_STAMP_PARAMETER_NOT_APPROVED",
  );
});

test("vente : la tranche configurée est choisie sans taux ou montant codé en dur", () => {
  const baseMetadata = {
    accountant_confirmed: true,
    production_enabled: true,
    legal_basis: "Référence validée",
    seller_profile: "profil_confirmé",
  };
  const selected = selectApprovedSaleStampParameter({
    parameters: [
      {
        code: "STAMP_LOW",
        amount_tnd: 1.111,
        source_reference: "Source officielle",
        metadata: { ...baseMetadata, max_total_ttc_before_stamp: 100 },
      },
      {
        code: "STAMP_HIGH",
        amount_tnd: 2.222,
        source_reference: "Source officielle",
        metadata: { ...baseMetadata, min_total_ttc_before_stamp: 100.001 },
      },
    ],
    documentType: "invoice",
    fiscalDate: "2026-10-09",
    sellerProfile: "profil_confirmé",
    totalTTCBeforeStamp: 150,
  });

  assert.equal(selected.code, "STAMP_HIGH");
  assert.equal(selected.amount_tnd, 2.222);
});

test("achat : les petits montants sont additionnés sans dérive binaire", () => {
  const result = calculatePurchase({
    lines: [
      { quantity: "1", unitPriceHT: "0.1" },
      { quantity: "1", unitPriceHT: "0.2" },
    ],
    resolvedFiscalLines: [{ vatRate: "0" }, { vatRate: "0" }],
  });

  assert.equal(result.total_ht, 0.3);
  assert.equal(result.total_ttc, 0.3);
});

test("achat : les champs de déductibilité existants sont conservés", () => {
  const line = calculatePurchaseLine({
    line: {
      quantity: "1",
      unitPriceHT: "10",
      vatDeductibility: "deductible",
      vatDeductionCategory: "local_purchase",
      vatDeductibilityReference: "PIECE-1",
    },
    fiscal: { vatRate: "0" },
  });

  assert.equal(line.vat_deductibility, "deductible");
  assert.equal(line.vat_deduction_category, "local_purchase");
  assert.equal(line.vat_deductibility_reference, "PIECE-1");
});

test("vente : les montants calculés sont conservés par le schéma de stockage", () => {
  const calculated = calculateSale({
    lines: [{
      description: "Prestation",
      quantity: "3",
      unitPriceHT: "0.3335",
      discountRate: "10",
      fiscalNature: "normal",
    }],
    resolvedFiscalLines: [{ vatRate: "10", fodecEligible: false }],
  });
  const id = () => new Types.ObjectId();
  const stored = new WorkspaceSale({
    user_id: id(),
    workspace_id: id(),
    customer_id: id(),
    document_number: "TEST-SALE-AMOUNTS",
    document_date: "2026-10-09",
    lines: calculated.lines,
    total_ht: calculated.total_ht,
    total_fodec: calculated.total_fodec,
    total_vat: calculated.total_vat,
    total_ttc: calculated.total_ttc,
    vat_summary: calculated.vat_summary,
  });

  assert.equal(stored.validateSync(), undefined);
  assert.deepEqual(
    {
      total_ht: stored.total_ht,
      total_fodec: stored.total_fodec,
      total_vat: stored.total_vat,
      total_ttc: stored.total_ttc,
      line_total_ttc: stored.lines[0].total_ttc,
    },
    {
      total_ht: calculated.total_ht,
      total_fodec: calculated.total_fodec,
      total_vat: calculated.total_vat,
      total_ttc: calculated.total_ttc,
      line_total_ttc: calculated.lines[0].total_ttc,
    },
  );
});

test("achat : les montants calculés sont conservés par le schéma de stockage", () => {
  const calculated = calculatePurchase({
    lines: [{
      description: "Achat",
      quantity: "1",
      unitPriceHT: "100",
      discountRate: "0",
      fiscalNature: "normal",
      fodecEligible: true,
    }],
    resolvedFiscalLines: [{ vatRate: "10", fodecRate: "2" }],
    stampDuty: "1",
  });
  const id = () => new Types.ObjectId();
  const stored = new WorkspacePurchase({
    user_id: id(),
    workspace_id: id(),
    supplier_id: id(),
    document_number: "TEST-PURCHASE-AMOUNTS",
    document_date: "2026-10-09",
    lines: calculated.lines,
    total_ht: calculated.total_ht,
    total_fodec: calculated.total_fodec,
    total_vat: calculated.total_vat,
    stamp_duty: 0,
    stamp_duty_supported: calculated.stamp_duty_supported,
    total_ttc: calculated.total_ttc,
    vat_summary: calculated.vat_summary,
  });

  assert.equal(stored.validateSync(), undefined);
  assert.deepEqual(
    {
      total_ht: stored.total_ht,
      total_fodec: stored.total_fodec,
      total_vat: stored.total_vat,
      stamp_duty: stored.stamp_duty,
      stamp_duty_supported: stored.stamp_duty_supported,
      total_ttc: stored.total_ttc,
      line_total_ttc: stored.lines[0].total_ttc,
    },
    {
      total_ht: calculated.total_ht,
      total_fodec: calculated.total_fodec,
      total_vat: calculated.total_vat,
      stamp_duty: 0,
      stamp_duty_supported: calculated.stamp_duty_supported,
      total_ttc: calculated.total_ttc,
      line_total_ttc: calculated.lines[0].total_ttc,
    },
  );
});
