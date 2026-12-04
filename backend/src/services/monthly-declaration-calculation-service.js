import { Decimal } from "decimal.js";
import { resolveTaxParameter } from "./tax-parameter-resolver.js";
import { loadMonthlyDeclarationFieldMap } from "./monthly-declaration-field-map.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

const ZERO = new Decimal(0);

function asText(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function money(value) {
  const text = asText(value).replace(",", ".");
  if (!text) return ZERO;
  try {
    const parsed = new Decimal(text);
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

function hasMoney(value) {
  return Boolean(asText(value)) && money(value) !== null;
}

function milli(value) {
  const parsed = value instanceof Decimal ? value : money(value);
  return parsed === null ? null : parsed.toDecimalPlaces(3, Decimal.ROUND_HALF_UP);
}

function amount(value) {
  const parsed = milli(value);
  return parsed === null ? null : parsed.toFixed(3);
}

function fractionFromPercent(value) {
  const parsed = money(value);
  return parsed === null ? null : parsed.div(100).toDecimalPlaces(6, Decimal.ROUND_HALF_UP).toFixed(6);
}

function equalsMoney(left, right) {
  const a = milli(left);
  const b = milli(right);
  return a !== null && b !== null && a.equals(b);
}

function declarationAnomaly(code, section, message, details = {}) {
  return {
    code,
    severity: "blocking",
    section,
    message,
    details: {
      ...details,
      source: "monthly_declaration_calculation",
    },
  };
}

function normaliseSourceAnomaly(item) {
  if (!item) return null;
  if (typeof item === "string") {
    return declarationAnomaly("DECLARATION_SOURCE_NOT_VALIDATED", "sources", item);
  }
  return {
    code: item.code || "DECLARATION_SOURCE_NOT_VALIDATED",
    severity: item.severity || "blocking",
    section: item.section || "sources",
    message: item.message || "Une source de déclaration est invalide.",
    details: item.details || {},
  };
}

function deduplicateAnomalies(items) {
  const seen = new Set();
  return items.filter((item) => {
    const details = { ...(item.details || {}) };
    delete details.source;
    const key = [item.code, item.section, item.message, JSON.stringify(details)].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isBlocking(anomaly) {
  return !anomaly?.severity || anomaly.severity === "blocking";
}

function addMissingSnapshot(anomalies, key, section) {
  anomalies.push(
    declarationAnomaly(
      "DECLARATION_REQUIRED_DATA_MISSING",
      section,
      `La source ${key} doit être rafraîchie avant le calcul de la déclaration.`,
      { source_snapshot: key },
    ),
  );
}

function verifiedTaxParameter(parameter) {
  const metadata = parameter?.metadata || {};
  const sourceReference = asText(parameter?.source_reference);
  const sourceUrl = asText(metadata.source_url || metadata.sourceUrl);
  const testOnly =
    metadata.test_only === true ||
    metadata.testOnly === true ||
    sourceReference.toUpperCase() === "TEST_ONLY" ||
    /^TEST(?:_|$)/i.test(asText(parameter?.code));

  return {
    verified: !testOnly && metadata.verified === true && Boolean(sourceReference) && Boolean(sourceUrl),
    testOnly,
    sourceReference: sourceReference || null,
    sourceUrl: sourceUrl || null,
    article: asText(metadata.article) || null,
  };
}

/**
 * Resolves a dated TaxParameter and turns it into the small immutable
 * evidence record that is persisted in the declaration calculation.  The
 * amount already recorded on a validated document remains the fiscal amount;
 * this resolver verifies the parameter, date and stored rate only.
 */
export async function resolveVerifiedDeclarationParameter({
  code,
  category,
  date,
  storedRatePercent = null,
  resolve = resolveTaxParameter,
  allowTestOnly = false,
}) {
  const parameter = await resolve({
    code,
    category,
    date,
    calculationType: "percentage",
  });
  const verification = verifiedTaxParameter(parameter);
  if (!verification.verified && !(allowTestOnly && verification.testOnly)) {
    const error = new Error("Le paramètre fiscal n'a pas de source officielle vérifiée.");
    error.code = "FISCAL_RULE_NOT_VERIFIED";
    error.details = {
      code: parameter.code,
      category,
      date,
      test_only: verification.testOnly,
      source_reference: verification.sourceReference,
      source_url: verification.sourceUrl,
    };
    throw error;
  }

  if (
    storedRatePercent !== null &&
    storedRatePercent !== undefined &&
    !equalsMoney(parameter.rate_percent, storedRatePercent)
  ) {
    const error = new Error("Le taux enregistré sur la pièce ne correspond plus au paramètre fiscal daté.");
    error.code = "FISCAL_PARAMETER_RATE_MISMATCH";
    error.details = {
      code: parameter.code,
      category,
      date,
      parameter_rate_percent: parameter.rate_percent,
      stored_rate_percent: storedRatePercent,
    };
    throw error;
  }

  return {
    code: parameter.code,
    category: parameter.category,
    calculation_type: parameter.calculation_type,
    rate_percent: parameter.rate_percent,
    effective_from: parameter.effective_from,
    effective_to: parameter.effective_to ?? null,
    source_reference: verification.sourceReference,
    source_url: verification.sourceUrl,
    article: verification.article,
    metadata: parameter.metadata || {},
  };
}

function signedValue(documentType, value) {
  const parsed = money(value);
  if (parsed === null) return null;
  return documentType === "credit_note" ? parsed.neg() : parsed;
}

function addToMap(map, key, value) {
  const prior = map.get(key) || ZERO;
  map.set(key, prior.plus(value));
}

function sourceDocumentLines(snapshot, section, anomalies) {
  const documents = snapshot?.source_documents;
  if (!Array.isArray(documents)) {
    addMissingSnapshot(anomalies, `${section}.source_documents`, section);
    return [];
  }
  return documents;
}

async function verifyDocumentTaxParameters({ documents, category, anomalies, parameterCache, resolveParameter, allowTestOnly }) {
  const evidence = [];
  for (const document of documents) {
    const documentDate = document.document_date;
    const lines = document.fiscal_lines;
    if (!Array.isArray(lines)) {
      if (money(document.total_vat || document.total_fodec)?.gt(0)) {
        anomalies.push(
          declarationAnomaly(
            "DECLARATION_SOURCE_DETAIL_MISSING",
            category === "vat" ? "vat" : "fodec",
            "La pièce validée ne contient pas les détails fiscaux requis pour l'audit de la déclaration.",
            { document_id: document.sale_id || document.purchase_id || null, category },
          ),
        );
      }
      continue;
    }
    for (const line of lines) {
      const code = category === "vat" ? line.vat_rate_code : line.fodec_code;
      const applicable = category === "vat"
        ? line.fiscal_nature === "normal" && money(line.total_vat)?.gt(0)
        : Boolean(line.fodec_eligible) && money(line.total_fodec)?.gt(0);
      if (!applicable) continue;
      if (!code) {
        anomalies.push(
          declarationAnomaly(
            "FISCAL_PARAMETER_NOT_FOUND",
            category === "vat" ? "vat" : "fodec",
            "Un code de paramètre fiscal est absent d'une ligne taxable validée.",
            { document_id: document.sale_id || document.purchase_id || null, category },
          ),
        );
        continue;
      }
      const storedRate = category === "vat" ? line.vat_rate : line.fodec_rate;
      const cacheKey = `${category}|${code}|${documentDate}|${storedRate}`;
      try {
        if (!parameterCache.has(cacheKey)) {
          parameterCache.set(
            cacheKey,
            resolveVerifiedDeclarationParameter({
              code,
              category,
              date: documentDate,
              storedRatePercent: storedRate,
              resolve: resolveParameter,
              allowTestOnly,
            }),
          );
        }
        const parameter = await parameterCache.get(cacheKey);
        evidence.push({
          document_id: document.sale_id || document.purchase_id || null,
          document_date: documentDate,
          line_code: code,
          ...parameter,
        });
      } catch (error) {
        anomalies.push(
          declarationAnomaly(
            error?.code || "FISCAL_PARAMETER_NOT_FOUND",
            category === "vat" ? "vat" : "fodec",
            error?.message || "Le paramètre fiscal requis est introuvable.",
            error?.details || { code, category, date: documentDate },
          ),
        );
      }
    }
  }
  return evidence;
}

function buildOutputVat({ salesSnapshot, anomalies }) {
  const documents = sourceDocumentLines(salesSnapshot, "sales", anomalies);
  const byRate = new Map();
  let total = ZERO;
  for (const document of documents) {
    const sign = document.document_type === "credit_note" ? -1 : 1;
    for (const line of document.fiscal_lines || []) {
      if (line.fiscal_nature !== "normal") continue;
      const rate = money(line.vat_rate);
      const tax = signedValue(document.document_type, line.total_vat);
      const base = signedValue(document.document_type, money(line.total_ht)?.plus(money(line.total_fodec) || ZERO));
      if (rate === null || tax === null || base === null) {
        anomalies.push(
          declarationAnomaly(
            "DECLARATION_REQUIRED_DATA_MISSING",
            "vat",
            "Une ligne de vente validée contient un montant ou un taux TVA invalide.",
            { document_id: document.sale_id || null },
          ),
        );
        continue;
      }
      const key = rate.toString();
      const current = byRate.get(key) || { rate_percent: rate, base: ZERO, amount: ZERO };
      current.base = current.base.plus(base);
      current.amount = current.amount.plus(tax);
      byRate.set(key, current);
      total = total.plus(tax);
    }
  }

  const expected = money(salesSnapshot?.net_vat);
  if (hasMoney(salesSnapshot?.net_vat) && !milli(total).equals(milli(expected))) {
    anomalies.push(
      declarationAnomaly(
        "DECLARATION_SOURCE_TOTAL_MISMATCH",
        "vat",
        "La somme des lignes TVA de vente ne concorde pas avec le total mensuel validé.",
        { source_total: amount(expected), lines_total: amount(total) },
      ),
    );
  }

  return {
    by_rate: [...byRate.values()]
      .sort((a, b) => a.rate_percent.comparedTo(b.rate_percent))
      .map((row) => ({
        rate_percent: row.rate_percent.toString(),
        base: amount(row.base),
        amount: amount(row.amount),
      })),
    amount: amount(total),
  };
}

const VAT_DEDUCTION_FIELDS = Object.freeze({
  immovable: ["tva.ach_immeubles.base", "tva.ach_immeubles.deductible"],
  equipment_local: ["tva.ach_equip_local.base", "tva.ach_equip_local.deductible"],
  equipment_import: ["tva.ach_equip_import.base", "tva.ach_equip_import.deductible"],
  other_local: ["tva.ach_autres_local.base", "tva.ach_autres_local.deductible"],
  other_import: ["tva.ach_autres_import.base", "tva.ach_autres_import.deductible"],
});

function buildDeductibleVat({ purchasesSnapshot, anomalies }) {
  const documents = sourceDocumentLines(purchasesSnapshot, "purchases", anomalies);
  const categories = new Map(
    Object.keys(VAT_DEDUCTION_FIELDS).map((key) => [key, { base: ZERO, amount: ZERO }]),
  );
  let recorded = ZERO;
  let deductible = ZERO;
  for (const document of documents) {
    for (const line of document.fiscal_lines || []) {
      const vat = signedValue(document.document_type, line.total_vat);
      const base = signedValue(document.document_type, money(line.total_ht)?.plus(money(line.total_fodec) || ZERO));
      if (vat === null || base === null) {
        anomalies.push(
          declarationAnomaly(
            "DECLARATION_REQUIRED_DATA_MISSING",
            "vat",
            "Une ligne d'achat validée contient une TVA ou une base invalide.",
            { document_id: document.purchase_id || null },
          ),
        );
        continue;
      }
      recorded = recorded.plus(vat);
      if (vat.isZero()) continue;
      if (line.vat_deductibility === "unknown" || !line.vat_deductibility) {
        anomalies.push(
          declarationAnomaly(
            "VAT_DEDUCTIBILITY_UNKNOWN",
            "vat",
            "La déductibilité TVA d'un achat doit être explicitement déterminée avant le calcul.",
            { document_id: document.purchase_id || null },
          ),
        );
        continue;
      }
      if (line.vat_deductibility === "non_deductible") continue;
      const category = line.vat_deduction_category;
      if (!VAT_DEDUCTION_FIELDS[category]) {
        anomalies.push(
          declarationAnomaly(
            "VAT_DEDUCTION_CATEGORY_REQUIRED",
            "vat",
            "La catégorie de présentation TVA déductible est requise pour une ligne déductible.",
            { document_id: document.purchase_id || null, category: category || null },
          ),
        );
        continue;
      }
      const current = categories.get(category);
      current.base = current.base.plus(base);
      current.amount = current.amount.plus(vat);
      deductible = deductible.plus(vat);
    }
  }

  const expected = money(purchasesSnapshot?.net_vat);
  if (hasMoney(purchasesSnapshot?.net_vat) && !milli(recorded).equals(milli(expected))) {
    anomalies.push(
      declarationAnomaly(
        "DECLARATION_SOURCE_TOTAL_MISMATCH",
        "vat",
        "La somme des lignes TVA d'achat ne concorde pas avec le total mensuel validé.",
        { source_total: amount(expected), lines_total: amount(recorded) },
      ),
    );
  }

  return {
    recorded_amount: amount(recorded),
    deductible_amount: amount(deductible),
    by_category: Object.fromEntries(
      [...categories.entries()].map(([category, row]) => [category, {
        base: amount(row.base),
        amount: amount(row.amount),
      }]),
    ),
  };
}

function buildPayrollValues(payrollSnapshot, anomalies) {
  if (!payrollSnapshot) {
    addMissingSnapshot(anomalies, "payroll", "payroll");
    return null;
  }
  if (payrollSnapshot.payroll_validation_status !== "locked" || !payrollSnapshot.is_confirmed) {
    anomalies.push(
      declarationAnomaly(
        "PAYROLL_NOT_VALIDATED",
        "payroll",
        "La période de paie verrouillée et confirmée est requise avant le calcul.",
        { status: payrollSnapshot.payroll_validation_status, confirmed: payrollSnapshot.is_confirmed },
      ),
    );
  }
  if (payrollSnapshot.payroll_validation_status === "locked") {
    for (const field of ["gross_payroll", "irpp", "css"]) {
      if (!hasMoney(payrollSnapshot[field])) {
      anomalies.push(
        declarationAnomaly(
          "PAYROLL_REQUIRED_FIELD_MISSING",
          "payroll",
          "La paie validée ne fournit pas tous les montants nécessaires à la déclaration.",
          { field },
        ),
        );
      }
    }
  }
  return {
    employee_count: payrollSnapshot.employee_count ?? null,
    gross_payroll: amount(payrollSnapshot.gross_payroll),
    irpp: amount(payrollSnapshot.irpp),
    css: amount(payrollSnapshot.css),
    period_id: payrollSnapshot.payroll_period?.id ?? null,
    validation_date: payrollSnapshot.payroll_period?.locked_at ?? null,
  };
}

function buildPayrollTaxSource(payrollSnapshot, key, label, anomalies) {
  const source = payrollSnapshot?.[key];
  if (!source?.applicable) return { applicable: false, status: "not_applicable" };
  if (source.status !== "approved") {
    anomalies.push(
      declarationAnomaly(
        "PAYROLL_REQUIRED_FIELD_MISSING",
        key,
        `${label} doit provenir d'une période approuvée.`,
        { status: source.status || "missing" },
      ),
    );
  }
  const requiredFields = key === "tcl" ? ["tax", "debt"] : ["wage_base", "tax", "debt"];
  for (const field of requiredFields) {
    if (!hasMoney(source[field])) {
      anomalies.push(
        declarationAnomaly(
          "PAYROLL_REQUIRED_FIELD_MISSING",
          key,
          `${label} approuvée ne fournit pas le champ requis.`,
          { field },
        ),
      );
    }
  }
  return {
    applicable: true,
    status: source.status,
    wage_base: amount(source.wage_base),
    tax: amount(source.tax),
    debt: amount(source.debt),
    credit: amount(source.credit),
    result: source.result ?? null,
    source_document_id: source.source_document_id ?? null,
    locked_at: source.locked_at ?? null,
  };
}

const OFFICIAL_WITHHOLDING_LINE_RULES = Object.freeze({
  "ras.l04_res_pp": {
    entityType: "individual",
    residency: "resident",
    printedRatePercent: "10.000",
    label: "personnes physiques r\u00e9sidentes",
  },
  "ras.l04_res_pm": {
    entityType: "company",
    residency: "resident",
    printedRatePercent: "10.000",
    label: "personnes morales r\u00e9sidentes",
  },
  "ras.l04_nres_pp": {
    entityType: "individual",
    residency: "non_resident",
    printedRatePercent: "15.000",
    label: "personnes physiques non r\u00e9sidentes",
  },
  "ras.l04_nres_pm": {
    entityType: "company",
    residency: "non_resident",
    printedRatePercent: "15.000",
    label: "personnes morales non r\u00e9sidentes",
  },
});

function validateWithholdingOfficialLine({ payment, parameter, declarationLine, rate, tax, anomalies }) {
  const official = OFFICIAL_WITHHOLDING_LINE_RULES[declarationLine];
  if (!official) return null;
  const supplier = payment.supplier_profile || null;
  const conflicts = [];
  if (!supplier) conflicts.push("profil fiscal du b\u00e9n\u00e9ficiaire absent");
  if (supplier && supplier.entity_type !== official.entityType) {
    conflicts.push(`nature ${supplier.entity_type || "inconnue"} incompatible avec ${official.entityType}`);
  }
  if (supplier && supplier.residency !== official.residency) {
    conflicts.push(`r\u00e9sidence ${supplier.residency || "inconnue"} incompatible avec ${official.residency}`);
  }
  if (!milli(rate)?.equals(milli(official.printedRatePercent))) {
    conflicts.push(`taux moteur ${amount(rate)} % diff\u00e9rent du taux imprim\u00e9 ${official.printedRatePercent} %`);
  }
  if (!conflicts.length) return official;
  anomalies.push(
    declarationAnomaly(
      "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT",
      "withholding",
      `La retenue de ${amount(tax)} TND utilise un taux de ${amount(rate)} %, mais la ligne officielle s\u00e9lectionn\u00e9e affiche ${official.printedRatePercent} %. Veuillez v\u00e9rifier la cat\u00e9gorie fiscale du b\u00e9n\u00e9ficiaire.`,
      {
        payment_id: payment.payment_id,
        supplier_id: payment.supplier_id ?? null,
        supplier_name: supplier?.name ?? null,
        supplier_entity_type: supplier?.entity_type ?? null,
        supplier_residency: supplier?.residency ?? null,
        fiscal_nature_code: payment.fiscal_nature_code ?? null,
        declaration_field: declarationLine,
        official_category: official.label,
        engine_rate_percent: amount(rate),
        official_printed_rate_percent: official.printedRatePercent,
        parameter_code: payment.withholding_parameter_code,
        parameter_effective_from: parameter.effective_from ?? null,
        parameter_effective_to: parameter.effective_to ?? null,
        source_reference: parameter.source_reference ?? null,
        conflicts,
      },
    ),
  );
  return official;
}

async function buildSupplierWithholding({ paymentsSnapshot, anomalies, parameterCache, resolveParameter, allowTestOnly }) {
  if (!paymentsSnapshot) {
    addMissingSnapshot(anomalies, "payments", "withholding");
    return { amount: "0.000", lines: [] };
  }
  const lines = [];
  let total = ZERO;
  for (const payment of paymentsSnapshot.source_payments || []) {
    const code = payment.withholding_parameter_code;
    if (!code) continue;
    const base = money(payment.withholding_base);
    const tax = money(payment.withholding_amount);
    const net = money(payment.net_paid_amount);
    if (
      !hasMoney(payment.withholding_base)
      || !hasMoney(payment.withholding_amount)
      || !hasMoney(payment.net_paid_amount)
      || !payment.withholding_rule?.basis_validated_at
    ) {
      anomalies.push(
        declarationAnomaly(
          "SUPPLIER_WITHHOLDING_BASE_PENDING",
          "withholding",
          "La retenue fournisseur nécessite une base, un montant net et une règle fiscale validés.",
          { payment_id: payment.payment_id, parameter_code: code },
        ),
      );
      continue;
    }
    const rate = money(payment.withholding_rate);
    if (rate === null || !equalsMoney(tax, base.mul(rate).div(100))) {
      anomalies.push(
        declarationAnomaly(
          "SUPPLIER_WITHHOLDING_AMOUNT_MISMATCH",
          "withholding",
          "Le montant de retenue fournisseur ne concorde pas avec sa base et son taux enregistrés.",
          { payment_id: payment.payment_id, parameter_code: code },
        ),
      );
      continue;
    }
    let parameter;
    const cacheKey = `withholding|${code}|${payment.payment_date}|${payment.withholding_rate}`;
    try {
      if (!parameterCache.has(cacheKey)) {
        parameterCache.set(
          cacheKey,
          resolveVerifiedDeclarationParameter({
            code,
            category: "withholding",
            date: payment.payment_date,
            storedRatePercent: payment.withholding_rate,
            resolve: resolveParameter,
            allowTestOnly,
          }),
        );
      }
      parameter = await parameterCache.get(cacheKey);
    } catch (error) {
      anomalies.push(
        declarationAnomaly(
          error?.code || "FISCAL_PARAMETER_NOT_FOUND",
          "withholding",
          error?.message || "Le paramètre de retenue fournisseur est introuvable.",
          error?.details || { payment_id: payment.payment_id, parameter_code: code },
        ),
      );
      continue;
    }
    const declarationLine = asText(parameter.metadata?.declaration_field);
    if (!declarationLine) {
      anomalies.push(
        declarationAnomaly(
          "FISCAL_RULE_NOT_VERIFIED",
          "withholding",
          "La règle de retenue fournisseur ne précise pas la ligne officielle de déclaration.",
          { payment_id: payment.payment_id, parameter_code: code },
        ),
      );
      continue;
    }
    const officialLine = validateWithholdingOfficialLine({
      payment,
      parameter,
      declarationLine,
      rate,
      tax,
      anomalies,
    });
    total = total.plus(tax);
    lines.push({
      payment_id: payment.payment_id,
      declaration_line: declarationLine,
      base: amount(base),
      rate_percent: amount(rate),
      amount: amount(tax),
      net_paid_amount: amount(net),
      parameter_code: code,
      effective_date: payment.payment_date,
      source_reference: parameter.source_reference,
      source_url: parameter.source_url,
      fiscal_nature_code: payment.fiscal_nature_code ?? null,
      supplier_profile: payment.supplier_profile ?? null,
      official_category: officialLine?.label ?? null,
      official_printed_rate_percent: officialLine?.printedRatePercent ?? null,
    });
  }
  return { amount: amount(total), lines };
}

function buildFodec({ salesSnapshot, anomalies }) {
  const documents = sourceDocumentLines(salesSnapshot, "sales", anomalies);
  const byParameter = new Map();
  for (const document of documents) {
    for (const line of document.fiscal_lines || []) {
      if (!line.fodec_eligible) continue;
      const code = line.fodec_code;
      const base = signedValue(document.document_type, line.total_ht);
      const tax = signedValue(document.document_type, line.total_fodec);
      if (!code || base === null || tax === null) {
        anomalies.push(
          declarationAnomaly(
            "FISCAL_PARAMETER_NOT_FOUND",
            "fodec",
            "Une ligne FODEC validée ne contient pas les informations requises.",
            { document_id: document.sale_id || null },
          ),
        );
        continue;
      }
      const key = `${code}|${document.document_date}`;
      const current = byParameter.get(key) || {
        code,
        document_date: document.document_date,
        rate_percent: line.fodec_rate,
        base: ZERO,
        amount: ZERO,
      };
      current.base = current.base.plus(base);
      current.amount = current.amount.plus(tax);
      byParameter.set(key, current);
    }
  }
  return [...byParameter.values()].map((row) => ({
    code: row.code,
    document_date: row.document_date,
    rate_percent: amount(row.rate_percent),
    base: amount(row.base),
    amount: amount(row.amount),
  }));
}

function sourceSummary(snapshot) {
  if (!snapshot) return null;
  return {
    calculated_at: snapshot.calculated_at ?? null,
    document_count: snapshot.document_count ?? snapshot.payment_count ?? null,
    period_start: snapshot.period_start ?? null,
    period_end_exclusive: snapshot.period_end_exclusive ?? null,
  };
}

function validateRequiredHeader(companySnapshot, anomalies) {
  const required = {
    matricule_fiscal: companySnapshot?.matricule_fiscal ?? companySnapshot?.identifier,
    vat_code: companySnapshot?.vat_code,
    category_code: companySnapshot?.category_code,
    reason: companySnapshot?.commercial_name ?? companySnapshot?.name,
    address: companySnapshot?.address_street ?? companySnapshot?.location,
    postal_code: companySnapshot?.postal_code,
    activity: companySnapshot?.activity_label ?? companySnapshot?.sector,
  };
  for (const [field, value] of Object.entries(required)) {
    if (!asText(value)) {
      anomalies.push(
        declarationAnomaly(
          "DECLARATION_REQUIRED_DATA_MISSING",
          "company",
          "Une donnée obligatoire de l'en-tête de la déclaration est absente.",
          { field },
        ),
      );
    }
  }
}

function auditLegacyPurchaseStampDuty(purchasesSnapshot, anomalies) {
  const affected = (purchasesSnapshot?.source_documents || [])
    .filter((document) => (money(document?.stamp_duty) || ZERO).abs().gt(0))
    .map((document) => ({
      purchase_id: document.purchase_id ?? null,
      document_number: document.document_number ?? null,
      document_type: document.document_type ?? null,
      generic_stamp_duty: amount(document.stamp_duty),
      stamp_duty_supported: amount(document.stamp_duty_supported ?? 0),
    }));

  if (!affected.length) return;

  anomalies.push(
    declarationAnomaly(
      "LEGACY_PURCHASE_STAMP_REVIEW_REQUIRED",
      "stamp_duty",
      "Des achats validés utilisent encore l'ancien champ générique de timbre. Ils sont exclus du timbre dû et doivent être revus par le comptable avant toute migration historique.",
      {
        affected_count: affected.length,
        purchases: affected,
      },
    ),
  );
}

function declaredStampDuty(salesSnapshot) {
  const sales = money(salesSnapshot?.stamp_summary?.invoice_stamp_duty)?.minus(
    money(salesSnapshot?.stamp_summary?.credit_note_stamp_duty) || ZERO,
  ) || ZERO;

  // Supplier stamp is a purchase cost borne by the company, never stamp duty
  // collected on its own sales. Purchase values are audited separately and
  // intentionally cannot feed the official stamp-duty declaration section.
  return sales;
}

function mapFieldEntries({ catalog, values, anomalies }) {
  const fieldsById = new Map(catalog.fields.map((field) => [field.id, field]));
  const entries = {};
  for (const [id, value] of Object.entries(values)) {
    if (value === null || value === undefined || value === "") continue;
    const field = fieldsById.get(id);
    if (!field) {
      anomalies.push(
        declarationAnomaly(
          "DECLARATION_FIELD_NOT_FOUND",
          "field_map",
          "Le moteur tente d'écrire un identifiant absent de la feuille _Champs.",
          { field_id: id },
        ),
      );
      continue;
    }
    // An unchecked declaration checkbox is represented by the absence of the
    // field in the official XML, not by a populated `false` value.
    if (field.type === "bool" && value === false) continue;
    if (field.type === "decimal" || field.type === "rate" || field.type === "unit_rate") {
      if (money(value) === null) {
        anomalies.push(
          declarationAnomaly("DECLARATION_FIELD_TYPE_INVALID", "field_map", "Valeur décimale invalide.", { field_id: id, value }));
        continue;
      }
    }
    if (field.type === "integer" && !Number.isInteger(Number(value))) {
      anomalies.push(
        declarationAnomaly("DECLARATION_FIELD_TYPE_INVALID", "field_map", "Valeur entière invalide.", { field_id: id, value }));
      continue;
    }
    if (field.type === "bool" && typeof value !== "boolean") {
      anomalies.push(
        declarationAnomaly("DECLARATION_FIELD_TYPE_INVALID", "field_map", "Valeur booléenne invalide.", { field_id: id, value }));
      continue;
    }
    if (field.type === "enum" && field.valeurs) {
      const allowed = field.valeurs.split(/\s+/).filter(Boolean);
      if (!allowed.includes(String(value))) {
        anomalies.push(
          declarationAnomaly("DECLARATION_FIELD_ENUM_INVALID", "field_map", "Valeur hors liste autorisée par le modèle.", { field_id: id, value, allowed }));
        continue;
      }
    }
    entries[id] = {
      value,
      type: field.type,
      section: field.section,
      feuille: field.feuille,
      cellule: field.cellule,
      role: field.role,
    };
  }
  return entries;
}

function applyVatFields(values, vat, anomalies) {
  const hasVatActivity = !money(vat.output.amount)?.isZero()
    || !money(vat.input.deductible_amount)?.isZero()
    || !money(vat.previous_credit)?.isZero();
  if (!hasVatActivity) return;
  const availableOtherSlots = ["tva.ca_autre1", "tva.ca_autre2", "tva.ca_autre3"];
  for (const row of vat.output.by_rate) {
    const directPrefix = `tva.ca_${row.rate_percent}`;
    let prefix = ["tva.ca_7", "tva.ca_13", "tva.ca_19"].includes(directPrefix) ? directPrefix : null;
    if (!prefix) {
      prefix = availableOtherSlots.shift() || null;
      if (!prefix) {
        anomalies.push(
          declarationAnomaly("VAT_TEMPLATE_RATE_UNSUPPORTED", "vat", "Le modèle ne possède plus de ligne TVA libre pour ce taux configuré.", { rate_percent: row.rate_percent }));
        continue;
      }
    }
    values[`${prefix}.taux`] = fractionFromPercent(row.rate_percent);
    values[`${prefix}.base`] = row.base;
    values[`${prefix}.du`] = row.amount;
  }
  for (const [category, fields] of Object.entries(VAT_DEDUCTION_FIELDS)) {
    const row = vat.input.by_category[category];
    if (!row || !money(row.amount)?.isZero()) {
      values[fields[0]] = row?.base || "0.000";
      values[fields[1]] = row?.amount || "0.000";
    }
  }
  values["tva.total.du"] = vat.output.amount;
  values["tva.total.deductible"] = vat.input.deductible_amount;
  values["tva.reste.valeur"] = vat.before_opening_credit;
  values["tva.excedent_precedent.valeur"] = vat.previous_credit;
  values["tva.reste_final.valeur"] = vat.debt !== "0.000" ? vat.debt : vat.credit;
  values["tva.reste_final_sens.valeur"] = vat.debt !== "0.000" ? "B" : "F";
}

function payrollWithholdingAmount(payroll) {
  return (money(payroll?.irpp) || ZERO).plus(money(payroll?.css) || ZERO);
}

function applyPayrollFields(values, payroll, withholding) {
  const total = payrollWithholdingAmount(payroll).plus(money(withholding.amount) || ZERO);
  if (total.isZero() && !withholding.lines.length) return;
  if (payroll) {
    values["ras.l01.base"] = payroll.gross_payroll;
    values["ras.l01.montant"] = payroll.irpp;
    values["ras.l03.montant"] = payroll.css;
  }
  for (const line of withholding.lines) {
    values[`${line.declaration_line}.base`] = amount((money(values[`${line.declaration_line}.base`]) || ZERO).plus(money(line.base) || ZERO));
    values[`${line.declaration_line}.montant`] = amount((money(values[`${line.declaration_line}.montant`]) || ZERO).plus(money(line.amount) || ZERO));
    values[`${line.declaration_line}.taux`] = fractionFromPercent(line.rate_percent);
  }
  values["ras.total.montant"] = amount(total);
}

function applyPayrollContributionFields(values, tfp, foprolos, tcl) {
  if (tfp?.applicable && !money(tfp.debt)?.isZero()) {
    const category = tfp.result?.category === "industry" ? "industrie" : "autres";
    values[`tfp.${category}.base`] = tfp.wage_base;
    if (tfp.result?.rate !== null && tfp.result?.rate !== undefined) values[`tfp.${category}.taux`] = String(tfp.result.rate);
    values[`tfp.${category}.du`] = tfp.tax;
    values["tfp.total.du"] = tfp.tax;
    if (!money(tfp.result?.training_credit)?.isZero()) {
      values["tfp.total.deductible"] = amount(tfp.result.training_credit);
    }
    values["tfp.reste.valeur"] = tfp.debt !== "0.000" ? tfp.debt : tfp.credit;
    values["tfp.reste_sens.valeur"] = tfp.debt !== "0.000" ? "B" : "F";
  }
  if (foprolos?.applicable && !money(foprolos.debt)?.isZero()) {
    values["foprolos.contribution.base"] = foprolos.wage_base;
    if (foprolos.result?.rate !== null && foprolos.result?.rate !== undefined) values["foprolos.contribution.taux"] = String(foprolos.result.rate);
    values["foprolos.contribution.du"] = foprolos.debt;
  }
  if (tcl?.applicable && !money(tcl.debt)?.isZero()) {
    const result = tcl.result || {};
    const prefix = result.method === "turnover" ? "tcl.r1" : result.method === "income_tax" ? "tcl.r2" : "tcl.r3";
    const regime = result.method === "turnover" ? "1" : result.method === "income_tax" ? "2" : "3";
    values["tcl.regime.valeur"] = regime;
    if (prefix === "tcl.r2") {
      values["tcl.r2_impot.base"] = result.tax_base ?? null;
      values["tcl.r2_impot.du"] = tcl.debt;
    } else {
      values[`${prefix}_local.base`] = result.ca_local ?? null;
      values[`${prefix}_local.du`] = result.tax_local ?? null;
      values[`${prefix}_export.base`] = result.ca_export ?? null;
      values[`${prefix}_export.du`] = result.tax_export ?? null;
    }
    values["tcl.tcl_mois.valeur"] = tcl.debt;
  }
}

function applyFodecFields(values, fodecRows, evidence, anomalies) {
  const evidenceByKey = new Map(evidence.map((item) => [`${item.code}|${item.document_date}`, item]));
  for (const row of fodecRows) {
    const parameter = evidenceByKey.get(`${row.code}|${row.document_date}`);
    const fieldPrefix = asText(parameter?.metadata?.declaration_field);
    if (!fieldPrefix) {
      anomalies.push(
        declarationAnomaly(
          "FISCAL_RULE_NOT_VERIFIED",
          "fodec",
          "Le paramètre FODEC vérifié ne précise pas sa ligne officielle de déclaration.",
          { parameter_code: row.code, document_date: row.document_date },
        ),
      );
      continue;
    }
    values[`${fieldPrefix}.base`] = amount((money(values[`${fieldPrefix}.base`]) || ZERO).plus(money(row.base) || ZERO));
    values[`${fieldPrefix}.du`] = amount((money(values[`${fieldPrefix}.du`]) || ZERO).plus(money(row.amount) || ZERO));
    values[`${fieldPrefix}.taux`] = fractionFromPercent(row.rate_percent);
  }
  if (fodecRows.length) {
    values["autres.total.du"] = amount(
      fodecRows.reduce((sum, row) => sum.plus(money(row.amount) || ZERO), ZERO),
    );
  }
}

function recapFromCalculation({ payroll, withholding, tfp, foprolos, vat, fodecRows, tcl }) {
  const fodec = fodecRows.reduce((sum, row) => sum.plus(money(row.amount) || ZERO), ZERO);
  const totals = {
    ras: payrollWithholdingAmount(payroll).plus(money(withholding.amount) || ZERO),
    tfp: money(tfp?.debt) || ZERO,
    foprolos: money(foprolos?.debt) || ZERO,
    tva: money(vat.debt) || ZERO,
    autres: fodec,
    timbre: ZERO,
    tcl: money(tcl?.debt) || ZERO,
  };
  const total = Object.values(totals).reduce((sum, value) => sum.plus(value), ZERO);
  return {
    totals: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, amount(value)])),
    total_to_pay: amount(total),
    total_credit: vat.credit,
  };
}

function applyRecapFields(values, recap) {
  for (const [key, value] of Object.entries(recap.totals)) {
    if (money(value)?.isZero()) continue;
    const prefix = key === "autres" ? "recap.autres" : `recap.${key}`;
    values[`${prefix}.principal`] = value;
    values[`${prefix}.du`] = value;
    values[`${prefix}.total`] = value;
  }
  values["recap.total.principal"] = recap.total_to_pay;
  values["recap.total.du"] = recap.total_to_pay;
  values["recap.total.total"] = recap.total_to_pay;
}

/**
 * Builds the only fiscal source of truth used by the declaration generator.
 * This service consumes persisted/validated facts. It deliberately does not
 * import the payroll calculator or derive payroll bases.
 */
export async function calculateMonthlyDeclarationFromSnapshots({
  declaration,
  fieldMap = null,
  resolveParameter = resolveTaxParameter,
  allowTestOnly = false,
}) {
  const anomalies = (declaration.anomalies || [])
    .filter((item) => item?.details?.source !== "monthly_declaration_calculation")
    .map(normaliseSourceAnomaly)
    .filter(Boolean);
  const parameterCache = new Map();
  const sources = {
    company: declaration.company_snapshot ?? null,
    sales: sourceSummary(declaration.sales_snapshot),
    purchases: sourceSummary(declaration.purchases_snapshot),
    payments: sourceSummary(declaration.payments_snapshot),
    payroll: declaration.payroll_snapshot ?? null,
    openingVatCredit: declaration.opening_vat_credit_snapshot ?? null,
  };

  if (!declaration.company_snapshot) addMissingSnapshot(anomalies, "company", "company");
  if (!declaration.sales_snapshot) addMissingSnapshot(anomalies, "sales", "sales");
  if (!declaration.purchases_snapshot) addMissingSnapshot(anomalies, "purchases", "purchases");
  if (!declaration.opening_vat_credit_snapshot) addMissingSnapshot(anomalies, "opening_vat_credit", "vat");
  validateRequiredHeader(declaration.company_snapshot, anomalies);
  for (const [flag, section] of [
    ["consumption_applicable", "dc"],
    ["hotel_applicable", "hotel"],
    ["license_applicable", "licence"],
  ]) {
    if (declaration.company_snapshot?.[flag]) {
      anomalies.push(
        declarationAnomaly(
          "DECLARATION_SECTION_SOURCE_REQUIRED",
          section,
          "La section est déclarée applicable pour l'entreprise, mais aucune source validée et mappée n'est disponible.",
          { company_flag: flag },
        ),
      );
    }
  }

  const [salesVatEvidence, purchaseVatEvidence, fodecEvidence] = await Promise.all([
    verifyDocumentTaxParameters({ documents: declaration.sales_snapshot?.source_documents || [], category: "vat", anomalies, parameterCache, resolveParameter, allowTestOnly }),
    verifyDocumentTaxParameters({ documents: declaration.purchases_snapshot?.source_documents || [], category: "vat", anomalies, parameterCache, resolveParameter, allowTestOnly }),
    verifyDocumentTaxParameters({ documents: declaration.sales_snapshot?.source_documents || [], category: "fodec", anomalies, parameterCache, resolveParameter, allowTestOnly }),
  ]);

  const output = buildOutputVat({ salesSnapshot: declaration.sales_snapshot, anomalies });
  const input = buildDeductibleVat({ purchasesSnapshot: declaration.purchases_snapshot, anomalies });
  const openingCredit = money(declaration.opening_vat_credit_snapshot?.credit);
  if (!hasMoney(declaration.opening_vat_credit_snapshot?.credit)) {
    anomalies.push(declarationAnomaly("OPENING_VAT_CREDIT_INVALID", "vat", "Le crédit TVA d'ouverture est invalide ou absent."));
  }
  const balance = (money(output.amount) || ZERO).minus(money(input.deductible_amount) || ZERO).minus(openingCredit || ZERO);
  const debt = Decimal.max(balance, ZERO);
  const credit = Decimal.max(balance.neg(), ZERO);
  const vat = {
    output,
    input,
    previous_credit: amount(openingCredit || ZERO),
    before_opening_credit: amount((money(output.amount) || ZERO).minus(money(input.deductible_amount) || ZERO)),
    balance: amount(balance),
    debt: amount(debt),
    credit: amount(credit),
  };

  const payroll = buildPayrollValues(declaration.payroll_snapshot, anomalies);
  const tfp = buildPayrollTaxSource(declaration.payroll_snapshot, "tfp", "TFP", anomalies);
  const foprolos = buildPayrollTaxSource(declaration.payroll_snapshot, "foprolos", "FOPROLOS", anomalies);
  const tcl = buildPayrollTaxSource(declaration.payroll_snapshot, "tcl", "TCL", anomalies);
  const withholding = await buildSupplierWithholding({
    paymentsSnapshot: declaration.payments_snapshot,
    anomalies,
    parameterCache,
    resolveParameter,
    allowTestOnly,
  });
  const fodec = buildFodec({ salesSnapshot: declaration.sales_snapshot, anomalies });
  auditLegacyPurchaseStampDuty(declaration.purchases_snapshot, anomalies);
  const stampDuty = declaredStampDuty(declaration.sales_snapshot);
  if (!stampDuty.isZero()) {
    anomalies.push(
      declarationAnomaly(
        "STAMP_DUTY_RULE_REQUIRED",
        "stamp_duty",
        "Un montant de droit de timbre est présent dans les sources, mais aucune règle datée et aucune ligne officielle de déclaration ne sont conservées avec ce montant.",
        { amount: amount(stampDuty) },
      ),
    );
  }

  const calculation = {
    version: 1,
    calculated_at: new Date().toISOString(),
    period: { year: declaration.year, month: declaration.month },
    sources,
    calculations: {
      withholding: {
        payroll: payroll ? { gross_payroll: payroll.gross_payroll, irpp: payroll.irpp, css: payroll.css } : null,
        supplier_payments: withholding,
      },
      tfp,
      foprolos,
      tcl,
      vat,
      fodec: { lines: fodec, amount: amount(fodec.reduce((sum, row) => sum.plus(money(row.amount) || ZERO), ZERO)) },
      stampDuty: {
        status: stampDuty.isZero() ? "not_applicable" : "rule_required",
        amount: amount(stampDuty),
      },
      otherTaxes: { status: "not_calculated", amount: "0.000" },
    },
    legal_sources: [...salesVatEvidence, ...purchaseVatEvidence, ...fodecEvidence].map((item) => ({
      code: item.code,
      category: item.category,
      effective_from: item.effective_from,
      effective_to: item.effective_to,
      source_reference: item.source_reference,
      source_url: item.source_url,
      article: item.article,
    })),
  };

  const recap = recapFromCalculation({ payroll, withholding, tfp, foprolos, vat, fodecRows: fodec, tcl });
  calculation.recap = recap;

  const catalog = fieldMap || await loadMonthlyDeclarationFieldMap();
  const values = {
    "entete.code_declaration.valeur": declaration.declaration_type === "rectifying" ? "2" : "0",
    "entete.mois.valeur": declaration.month,
    "entete.annee.valeur": declaration.year,
    "entete.mf_identifiant.valeur": declaration.company_snapshot?.matricule_fiscal ?? declaration.company_snapshot?.identifier ?? null,
    "entete.mf_code_tva.valeur": declaration.company_snapshot?.vat_code ?? null,
    "entete.mf_code_categorie.valeur": declaration.company_snapshot?.category_code ?? null,
    "entete.raison_sociale.valeur": declaration.company_snapshot?.commercial_name ?? declaration.company_snapshot?.name ?? null,
    "entete.adresse.valeur": declaration.company_snapshot?.address_street ?? declaration.company_snapshot?.location ?? null,
    "entete.code_postal.valeur": declaration.company_snapshot?.postal_code ?? null,
    "entete.activite.valeur": declaration.company_snapshot?.activity_label ?? declaration.company_snapshot?.sector ?? null,
  };
  applyPayrollFields(values, payroll, withholding);
  applyPayrollContributionFields(values, tfp, foprolos, tcl);
  applyVatFields(values, vat, anomalies);
  applyFodecFields(values, fodec, fodecEvidence, anomalies);
  applyRecapFields(values, recap);

  const sectionFlags = {
    ras: !money(recap.totals.ras)?.isZero(),
    tfp: Boolean(tfp?.applicable) && !money(tfp.debt)?.isZero(),
    foprolos: Boolean(foprolos?.applicable) && !money(foprolos.debt)?.isZero(),
    tva: !money(vat.output.amount)?.isZero() || !money(vat.input.deductible_amount)?.isZero() || !money(vat.previous_credit)?.isZero(),
    autres: !money(recap.totals.autres)?.isZero(),
    tcl: Boolean(tcl?.applicable) && !money(tcl.debt)?.isZero(),
  };
  const allSectionFlags = {
    ...sectionFlags,
    dc: false,
    timbre: !stampDuty.isZero(),
    hotel: false,
    licence: false,
  };
  for (const [section, enabled] of Object.entries(allSectionFlags)) {
    values[`entete.coche_${section}.valeur`] = enabled;
  }
  const entries = mapFieldEntries({ catalog, values, anomalies });
  const alwaysIncludedSections = new Set(["entete", "recap", "paiement"]);
  const coverage = catalog.fields.map((field) => {
    if (entries[field.id]) {
      return { field_id: field.id, section: field.section, status: "mapped_and_tested", reason: null };
    }
    if (!alwaysIncludedSections.has(field.section) && allSectionFlags[field.section] === false) {
      return { field_id: field.id, section: field.section, status: "intentionally_unused", reason: "section_not_applicable" };
    }
    if (field.role === "computed" || field.role === "constant") {
      return { field_id: field.id, section: field.section, status: "presentation_only", reason: field.role };
    }
    return { field_id: field.id, section: field.section, status: "mapped_but_missing_source", reason: "applicable_field_without_value" };
  });
  const coverageSummary = coverage.reduce((summary, item) => {
    summary[item.status] = (summary[item.status] || 0) + 1;
    return summary;
  }, {});
  const fieldMapSnapshot = {
    version: 1,
    template: "declaration_mensuelle_template.xlsx",
    worksheet: catalog.worksheet,
    field_count: Object.keys(entries).length,
    values: entries,
    coverage_report: {
      total_fields: catalog.fields.length,
      summary: coverageSummary,
      fields: coverage,
    },
  };

  const uniqueAnomalies = deduplicateAnomalies(anomalies);
  return {
    calculation: { ...calculation, anomalies: uniqueAnomalies },
    recap,
    fieldMapSnapshot,
    anomalies: uniqueAnomalies,
    canCalculate: !uniqueAnomalies.some((item) => isBlocking(item)
      && !(allowTestOnly && item.code === "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT")),
  };
}
