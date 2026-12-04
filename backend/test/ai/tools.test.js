import test from "node:test";
import assert from "node:assert/strict";
import { ToolRegistry } from "../../src/ai/tools/registry.js";
import {
  createDefaultToolRegistry,
  extractPayrollInputFromText,
  mergePayrollInputs,
} from "../../src/ai/tools/payroll.tool.js";
import { calculatePayslip } from "../../src/services/payroll.js";

test("registry refuses unregistered tool execution", async () => {
  const result = await new ToolRegistry().execute("system.shell", {});
  assert.equal(result.success, false);
  assert.equal(result.error.code, "TOOL_NOT_REGISTERED");
});

test("payroll tool reports required missing inputs", async () => {
  const result = await createDefaultToolRegistry().execute(
    "payroll.calculate",
    { baseSalary: 2000 },
    { locale: "fr" },
  );
  assert.equal(result.success, false);
  assert.deepEqual(
    result.missingInputs.map((item) => item.field),
    ["contractType"],
  );
});

test("payroll defaults optional family inputs instead of blocking the calculation", async () => {
  const result = await createDefaultToolRegistry().execute("payroll.calculate", {
    contractType: "CDI",
    baseSalary: 700,
    allowances: 50,
  });
  assert.equal(result.success, true);
  assert.equal(result.data.familyDeductionAnnual, 0);
  assert.equal(result.data.gross, 750);
});

test("payroll tool exactly matches the existing CDI calculator", async () => {
  const input = {
    contractType: "CDI",
    baseSalary: 2500,
    allowances: 200,
    advances: 100,
    familyStatus: "married",
    childrenCount: 2,
  };
  const result = await createDefaultToolRegistry().execute("payroll.calculate", input);
  assert.equal(result.success, true);
  assert.deepEqual(result.data, calculatePayslip(input));
});

test("payroll tool preserves CIVP behavior", async () => {
  const result = await createDefaultToolRegistry().execute("payroll.calculate", {
    contractType: "CIVP",
    baseSalary: 800,
    familyStatus: "single",
    childrenCount: 0,
  });
  assert.equal(result.success, true);
  assert.equal(result.data.netSalary, 800);
  assert.equal(result.data.employeeCnss, 0);
});

test("extracts and merges unambiguous payroll facts", () => {
  const extracted = extractPayrollInputFromText(
    "CDI, salaire de base: 2200, marié, 2 enfants, primes 150",
  );
  const merged = mergePayrollInputs(extracted, { advances: 50 });
  assert.equal(merged.contractType, "CDI");
  assert.equal(merged.baseSalary, 2200);
  assert.equal(merged.childrenCount, 2);
  assert.equal(merged.allowances, 150);
  assert.equal(merged.advances, 50);
});

test("extracts natural Arabic CDI, salary, family status and children count", () => {
  const extracted = extractPayrollInputFromText(
    "نوع العقد: غير معين المدة، الأجر الأساسي: 1800، الحالة العائلية: متزوج، عدد الأطفال: 2",
  );
  assert.deepEqual(
    {
      contractType: extracted.contractType,
      baseSalary: extracted.baseSalary,
      familyStatus: extracted.familyStatus,
      childrenCount: extracted.childrenCount,
    },
    {
      contractType: "CDI",
      baseSalary: 1800,
      familyStatus: "married",
      childrenCount: 2,
    },
  );
});

test("extracts an Arabic gross salary phrased in the first person", () => {
  const extracted = extractPayrollInputFromText("أجري الخام 1800 دينار");
  assert.equal(extracted.baseSalary, 1800);
});

test("combines a naturally phrased monthly allowance and overtime amount", () => {
  const extracted = extractPayrollInputFromText(
    "أضف منحة شهرية قدرها 120 دينارا و50 دينارا ساعات إضافية واحسب الأجر الخام.",
  );
  assert.equal(extracted.allowances, 170);
});

test("rejects negative monetary inputs", async () => {
  const result = await createDefaultToolRegistry().execute("payroll.calculate", {
    contractType: "CDI",
    baseSalary: 2000,
    allowances: -10,
    familyStatus: "single",
    childrenCount: 0,
  });
  assert.equal(result.success, false);
  assert.equal(result.error.code, "INVALID_TOOL_INPUT");
});
