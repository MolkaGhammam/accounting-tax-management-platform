import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import {
  parseWorkFile,
  validateWorkFile,
  WorkFileParseError,
} from "../../src/ai/files/work-file-parser.js";

function minimalPdf(text = "Hello PDF contract") {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
  ];
  let output = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(output));
    output += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(output);
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  output += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output, "ascii");
}

async function minimalDocx() {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "_rels/.rels",
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  zip.file(
    "word/document.xml",
    '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>First employment paragraph</w:t></w:r></w:p><w:p><w:r><w:t>Second notice paragraph</w:t></w:r></w:p></w:body></w:document>',
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

async function minimalXlsx() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Payroll");
  sheet.addRow(["Employee", "Net"]);
  sheet.addRow(["Amine", 1750]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

test("parses PDF text page by page with a page locator", async () => {
  const result = await parseWorkFile({
    fileName: "contract.pdf",
    mimeType: "application/pdf",
    buffer: minimalPdf(),
  });
  assert.equal(result.status, "completed");
  assert.equal(result.metrics.pageCount, 1);
  assert.match(result.extractedText, /Hello PDF contract/);
  assert.deepEqual(result.chunks[0].locator, { kind: "page", pageNumber: 1 });
});

test("parses DOCX blocks with paragraph locators", async () => {
  const result = await parseWorkFile({
    fileName: "contract.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await minimalDocx(),
  });
  assert.equal(result.metrics.paragraphCount, 2);
  assert.match(result.extractedText, /Second notice paragraph/);
  assert.equal(result.chunks[1].locator.paragraphNumber, 2);
});

test("parses XLSX cells with sheet and row-range locators", async () => {
  const result = await parseWorkFile({
    fileName: "payroll.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await minimalXlsx(),
  });
  assert.equal(result.metrics.sheetCount, 1);
  assert.equal(result.metrics.cellCount, 4);
  assert.match(result.extractedText, /B2: 1750/);
  assert.equal(result.chunks[0].locator.sheetName, "Payroll");
});

test("parses UTF-8 TXT with line locators", async () => {
  const result = await parseWorkFile({
    fileName: "facts.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("line one\nline two", "utf8"),
  });
  assert.equal(result.metrics.lineCount, 2);
  assert.deepEqual(result.chunks[0].locator, {
    kind: "line_range",
    startLine: 1,
    endLine: 2,
  });
});

test("rejects extension, MIME and signature mismatches", () => {
  assert.throws(
    () =>
      validateWorkFile({
        fileName: "fake.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("not a pdf"),
      }),
    (error) => error instanceof WorkFileParseError && error.code === "FILE_SIGNATURE_MISMATCH",
  );
});

test("rejects empty, oversized and unsupported files with stable codes", () => {
  assert.throws(
    () => validateWorkFile({ fileName: "empty.txt", mimeType: "text/plain", buffer: Buffer.alloc(0) }),
    (error) => error instanceof WorkFileParseError && error.code === "EMPTY_FILE",
  );
  assert.throws(
    () => validateWorkFile({ fileName: "large.txt", mimeType: "text/plain", buffer: Buffer.alloc(5 * 1024 * 1024 + 1, 65) }),
    (error) => error instanceof WorkFileParseError && error.code === "FILE_TOO_LARGE" && error.status === 413,
  );
  assert.throws(
    () => validateWorkFile({ fileName: "payload.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") }),
    (error) => error instanceof WorkFileParseError && error.code === "UNSUPPORTED_FILE_TYPE",
  );
});

test("returns needs_ocr for a scanned PDF with no text layer", async () => {
  const result = await parseWorkFile({
    fileName: "scan.pdf",
    mimeType: "application/pdf",
    buffer: minimalPdf(""),
  });
  assert.equal(result.status, "needs_ocr");
  assert.equal(result.extractedText, "");
});

test("rejects invalid UTF-8 TXT content with a user-safe parser code", async () => {
  await assert.rejects(
    () => parseWorkFile({ fileName: "invalid.txt", mimeType: "text/plain", buffer: Buffer.from([0xc3, 0x28]) }),
    (error) => error instanceof WorkFileParseError && error.code === "INVALID_TEXT_FILE",
  );
});

test("rejects malformed Office archives without exposing parser internals", async () => {
  const zip = new JSZip();
  zip.file("unrelated.xml", "<root />");
  const buffer = await zip.generateAsync({ type: "nodebuffer" });
  await assert.rejects(
    () => parseWorkFile({
      fileName: "malformed.docx",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer,
    }),
    (error) => error instanceof WorkFileParseError && error.code === "FILE_SIGNATURE_MISMATCH",
  );
});
