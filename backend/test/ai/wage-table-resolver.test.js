import assert from "node:assert/strict";
import test from "node:test";
import {
  degreeFromSeniority,
  extractEmploymentStartDate,
  extractWageFacts,
  resolveWageTablePayroll,
} from "../../src/ai/tools/wage-table-resolver.js";

const agreement = "الاتفاقية المشتركة القطاعية لصناعة مواد التنظيف ومبيدات الحشرات";
const monthly = {
  _id: "monthly-12",
  agreement_title: agreement,
  agreement_slug: "cleaning-products",
  table_number: "12",
  worker_group: "مؤسسات مساحيق التنظيف المخففة (الخالصون بالشهر)",
  pay_unit: "monthly",
  effective_from: "2026-01-01",
};
const hourly = {
  _id: "hourly-11",
  agreement_title: agreement,
  agreement_slug: "cleaning-products",
  table_number: "11",
  worker_group: "مؤسسات مساحيق التنظيف المخففة (الخالصون بالساعة)",
  pay_unit: "hourly",
  effective_from: "2026-01-01",
};
const entries = [
  { wage_table_id: "monthly-12", class_label: "1", degree: "1", tenure_years: 1, value: 720, source_col: 1, effective_from: "2026-01-01" },
  { wage_table_id: "monthly-12", class_label: "1", degree: "2", tenure_years: 1, value: 750, source_col: 2, effective_from: "2026-01-01" },
  { wage_table_id: "hourly-11", class_label: "الشغال", degree: "1", tenure_years: 1, value: 4, source_col: 1, effective_from: "2026-01-01" },
  { wage_table_id: "hourly-11", class_label: "الشغال", degree: "2", tenure_years: 1, value: 4.2, source_col: 2, effective_from: "2026-01-01" },
];

const repository = {
  listTables: async () => [monthly, hourly],
  listEntries: async (ids) => entries.filter((entry) => ids.includes(entry.wage_table_id)),
};

test("extracts seniority without requiring a wage table number or weekly hours", () => {
  const facts = extractWageFacts("الصنف الشغال، أقدمية سنة، الأجر الأساسي 700 دينار");
  assert.equal(facts.tenureYears, 1);
  assert.equal(facts.weeklyHours, undefined);
});

test("extracts an explicitly numbered professional class", () => {
  const facts = extractWageFacts("عامل في قطاع مواد التنظيف، صنف 3 وله أقدمية 6 سنوات");
  assert.equal(facts.classLabel, "3");
  assert.equal(facts.tenureYears, 6);
});

test("extracts the possessive class and Tunisian Arabic employment start date", () => {
  const source = "صنفي المهني 3 وبدأت العمل بتاريخ 1 جانفي 2020";
  const facts = extractWageFacts(source);
  assert.equal(facts.classLabel, "3");
  assert.equal(facts.employmentStartDate, "2020-01-01");
  assert.equal(extractEmploymentStartDate(source), "2020-01-01");
});

test("does not require a wage agreement when an explicit payroll base is supplied", async () => {
  let tableReads = 0;
  const result = await resolveWageTablePayroll({
    request: {
      locale: "ar",
      message: "أنا أعمل بعقد CDI وأجري الخام 1800 دينار. احسب الأجر الصافي.",
      facts: "",
      sources: [],
    },
    context: { history: [], employees: [], workspace: null },
    payrollInput: { contractType: "CDI", baseSalary: 1800 },
    repository: {
      listTables: async () => {
        tableReads += 1;
        return [];
      },
      listEntries: async () => [],
    },
  });
  assert.equal(result, null);
  assert.equal(tableReads, 0);
});

test("resolves the explicit numeric class instead of returning all class options", async () => {
  const numericEntries = [
    { wage_table_id: "monthly-12", class_label: "1", degree: "1", tenure_years: 1, value: 720, source_col: 1, effective_from: "2026-01-01" },
    { wage_table_id: "monthly-12", class_label: "3", degree: "1", tenure_years: 1, value: 900, source_col: 1, effective_from: "2026-01-01" },
    { wage_table_id: "monthly-12", class_label: "3", degree: "2", tenure_years: 5, value: 980, source_col: 2, effective_from: "2026-01-01" },
  ];
  const result = await resolveWageTablePayroll({
    request: {
      locale: "ar",
      message: "احسب الأجر الأساسي الأدنى لعامل في قطاع مواد التنظيف، صنف 3 وله أقدمية 6 سنوات.",
      facts: "",
      sources: [],
    },
    context: { history: [], employees: [], workspace: null },
    payrollInput: {},
    repository: {
      listTables: async () => [monthly],
      listEntries: async () => numericEntries,
    },
  });
  assert.equal(result.success, true);
  assert.equal(result.data.wageSource.classLabel, "3");
  assert.equal(result.data.wageSource.degree, "2");
  assert.equal(result.data.wageSource.tenureYears, 6);
  assert.equal(result.data.wageBreakdown.tableMinimumBase, 980);
});

test("resolves class and seniority from the exact saved conversation wording", async () => {
  const result = await resolveWageTablePayroll({
    request: {
      locale: "ar",
      message: "اعتماداً على القطاع والصنف وتاريخ بداية العمل الذين ذكرتهم، احسب الأجر الأساسي الأدنى المنطبق علي حالياً.",
      facts: "",
      sources: [],
    },
    context: {
      history: [{
        role: "user",
        body: "أنا أعمل في شركة خاصة لصناعة مواد التنظيف ومبيدات الحشرات. عقدي CDI وبدأت العمل بتاريخ 1 جانفي 2020. صنفي المهني 3.",
      }],
      employees: [],
      workspace: null,
    },
    payrollInput: { contractType: "CDI" },
    repository: {
      listTables: async () => [monthly],
      listEntries: async () => [
        { wage_table_id: "monthly-12", class_label: "3", degree: "1", tenure_years: 1, value: 900, source_col: 1, effective_from: "2026-01-01" },
        { wage_table_id: "monthly-12", class_label: "3", degree: "2", tenure_years: 5, value: 980, source_col: 2, effective_from: "2026-01-01" },
      ],
    },
  });
  assert.equal(result.success, true);
  assert.equal(result.data.wageSource.classLabel, "3");
  assert.ok(result.data.wageSource.tenureYears >= 6);
});

test("infers the degree from cumulative seniority steps", () => {
  assert.equal(degreeFromSeniority(entries.slice(0, 2), 1), "2");
});

test("automatically resolves the exact Arabic cleaning-products calculation", async () => {
  const request = {
    locale: "ar",
    message: "احسب الأجر الصافي لعامل في مؤسسات مساحيق التنظيف المخففة ضمن قطاع مواد التنظيف ومبيدات الحشرات، الصنف الشغال، أقدمية سنة، الأجر الأساسي 700 دينار، المنح 50 دينار، عقد CDI.",
    facts: "",
    sources: [],
  };
  const result = await resolveWageTablePayroll({
    request,
    context: { history: [], employees: [], workspace: null },
    payrollInput: { contractType: "CDI", baseSalary: 700, allowances: 50 },
    repository,
  });
  assert.equal(result.success, true);
  assert.equal(result.data.wageSource.wageTableId, "monthly-12");
  assert.equal(result.data.wageSource.classLabel, "الشغال");
  assert.equal(result.data.wageSource.tableClassKey, "1");
  assert.equal(result.data.wageSource.degree, "2");
  assert.equal(result.data.wageBreakdown.weeklyHours, null);
  assert.equal(result.data.wageBreakdown.tableMinimumBase, 750);
  assert.equal(result.data.wageBreakdown.calculationBase, 750);
  assert.equal(result.data.gross, 800);
  assert.ok(result.data.netPayable > 0);
});
