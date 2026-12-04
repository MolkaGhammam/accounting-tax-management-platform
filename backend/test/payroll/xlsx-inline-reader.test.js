import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readInlineXlsxSheet } from "../../src/services/xlsx-inline-reader.js";

const dataFile = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../data/primes-by-collective-agreement.xlsx",
);

test("reads collective-agreement primes workbook (inline strings)", async () => {
  const detail = await readInlineXlsxSheet(dataFile, "xl/worksheets/sheet2.xml");
  assert.ok(detail.length > 100);
  assert.equal(detail[0][0], "معرف المنحة والسعر");
  assert.equal(detail[0][4], "slug الاتفاقية");
  assert.ok(detail[1][4].includes("convention-"));
  assert.ok(detail[1][5].length > 0);
});

test("reads agreement summary sheet", async () => {
  const summary = await readInlineXlsxSheet(dataFile, "xl/worksheets/sheet1.xml");
  const headerIdx = summary.findIndex((row) => row?.[0] === "الاتفاقية المشتركة");
  assert.ok(headerIdx >= 0);
  assert.equal(summary[headerIdx][3], "slug الاتفاقية");
  assert.ok(summary[headerIdx + 1]?.[3]?.length > 0);
});
