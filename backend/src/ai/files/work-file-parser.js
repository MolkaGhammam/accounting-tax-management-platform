import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import mammoth from "mammoth";

export const WORK_FILE_PARSER_VERSION = "work-file-parser.v1";
export const WORK_FILE_MAX_BYTES = 5 * 1024 * 1024;

const MAX_PDF_PAGES = 200;
const MAX_DOCX_PARAGRAPHS = 10_000;
const MAX_XLSX_SHEETS = 30;
const MAX_XLSX_ROWS = 5_000;
const MAX_XLSX_CELLS = 50_000;
const MAX_ZIP_EXPANDED_BYTES = 40 * 1024 * 1024;
const MAX_TEXT_CHARS = 500_000;
const MAX_CHUNKS = 1_000;
const MAX_CHUNK_CHARS = 4_000;

export const WORK_FILE_TYPES = Object.freeze({
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "text/plain": [".txt"],
});

export class WorkFileParseError extends Error {
  constructor(code, message, { status = 400 } = {}) {
    super(message);
    this.name = "WorkFileParseError";
    this.code = code;
    this.status = status;
  }
}

function extensionOf(fileName) {
  const match = String(fileName || "")
    .toLowerCase()
    .match(/\.[a-z0-9]+$/);
  return match?.[0] || "";
}

function cleanText(value) {
  return String(value || "")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeHtml(value) {
  const named = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
  };
  return String(value || "")
    .replace(/&#(\d+);/g, (_match, number) => String.fromCodePoint(Number(number)))
    .replace(/&#x([\da-f]+);/gi, (_match, number) =>
      String.fromCodePoint(Number.parseInt(number, 16)),
    )
    .replace(/&([a-z]+);/gi, (match, name) => named[name.toLowerCase()] ?? match);
}

function splitLocatedText(text, locator) {
  const clean = cleanText(text);
  if (!clean) return [];
  const output = [];
  for (let offset = 0, part = 1; offset < clean.length; offset += MAX_CHUNK_CHARS, part += 1) {
    output.push({
      text: clean.slice(offset, offset + MAX_CHUNK_CHARS),
      locator: clean.length > MAX_CHUNK_CHARS ? { ...locator, part } : locator,
    });
  }
  return output;
}

function finalize(chunks, metrics = {}, warnings = []) {
  const accepted = [];
  let textLength = 0;
  for (const chunk of chunks) {
    if (accepted.length >= MAX_CHUNKS || textLength >= MAX_TEXT_CHARS) break;
    const available = MAX_TEXT_CHARS - textLength;
    const text = chunk.text.slice(0, Math.min(available, MAX_CHUNK_CHARS));
    if (!text) break;
    accepted.push({ index: accepted.length, text, locator: chunk.locator });
    textLength += text.length;
  }
  if (accepted.length < chunks.length) warnings.push("file_content_truncated");
  const extractedText = accepted.map((chunk) => chunk.text).join("\n\n");
  return {
    status: extractedText.trim() ? "completed" : "needs_ocr",
    extractedText,
    chunks: accepted,
    metrics,
    warnings: [...new Set(warnings)],
  };
}

async function validateZip(buffer, expectedEntry) {
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: false });
  if (!zip.file(expectedEntry)) {
    throw new WorkFileParseError("FILE_SIGNATURE_MISMATCH", "The uploaded Office file is invalid.");
  }
  let expandedBytes = 0;
  for (const entry of Object.values(zip.files)) {
    expandedBytes += Number(entry?._data?.uncompressedSize || 0);
    if (expandedBytes > MAX_ZIP_EXPANDED_BYTES) {
      throw new WorkFileParseError(
        "FILE_EXPANSION_LIMIT",
        "The expanded Office file exceeds the safety limit.",
        { status: 413 },
      );
    }
  }
  return zip;
}

async function parsePdf(buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableWorker: true,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const pdf = await task.promise;
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new WorkFileParseError(
        "PDF_PAGE_LIMIT",
        `PDF files are limited to ${MAX_PDF_PAGES} pages.`,
        { status: 413 },
      );
    }
    const chunks = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += `${item.str}${item.hasEOL ? "\n" : " "}`;
      }
      chunks.push(...splitLocatedText(text, { kind: "page", pageNumber }));
      page.cleanup();
    }
    return finalize(chunks, { pageCount: pdf.numPages });
  } finally {
    await pdf.destroy();
  }
}

async function parseDocx(buffer) {
  await validateZip(buffer, "word/document.xml");
  const result = await mammoth.convertToHtml({ buffer });
  const blocks = [];
  const blockPattern = /<(p|h[1-6]|li|td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (const match of result.value.matchAll(blockPattern)) {
    const text = cleanText(
      decodeHtml(match[2].replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]+>/g, " ")),
    );
    if (text) blocks.push(text);
    if (blocks.length > MAX_DOCX_PARAGRAPHS) {
      throw new WorkFileParseError(
        "DOCX_PARAGRAPH_LIMIT",
        `DOCX files are limited to ${MAX_DOCX_PARAGRAPHS} text blocks.`,
        { status: 413 },
      );
    }
  }
  const chunks = blocks.flatMap((text, index) =>
    splitLocatedText(text, { kind: "paragraph", paragraphNumber: index + 1 }),
  );
  return finalize(
    chunks,
    { paragraphCount: blocks.length },
    result.messages.map(() => "docx_parse_warning"),
  );
}

function xlsxCellText(cell) {
  const text = cleanText(cell.text);
  if (text) return text;
  if (cell.value && typeof cell.value === "object" && "formula" in cell.value) {
    return cleanText(cell.value.result ?? cell.value.formula);
  }
  return cleanText(cell.value);
}

async function parseXlsx(buffer) {
  await validateZip(buffer, "xl/workbook.xml");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  if (workbook.worksheets.length > MAX_XLSX_SHEETS) {
    throw new WorkFileParseError(
      "XLSX_SHEET_LIMIT",
      `XLSX files are limited to ${MAX_XLSX_SHEETS} sheets.`,
      { status: 413 },
    );
  }
  const chunks = [];
  let rowCount = 0;
  let cellCount = 0;
  for (const sheet of workbook.worksheets) {
    const rows = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      rowCount += 1;
      if (rowCount > MAX_XLSX_ROWS) return;
      const cells = [];
      row.eachCell({ includeEmpty: false }, (cell) => {
        cellCount += 1;
        if (cellCount > MAX_XLSX_CELLS) return;
        const text = xlsxCellText(cell);
        if (text) cells.push(`${cell.address}: ${text}`);
      });
      if (cells.length) rows.push({ rowNumber, text: cells.join(" | ") });
    });
    if (rowCount > MAX_XLSX_ROWS || cellCount > MAX_XLSX_CELLS) break;

    let batch = [];
    let batchLength = 0;
    const flush = () => {
      if (!batch.length) return;
      const start = batch[0].rowNumber;
      const end = batch.at(-1).rowNumber;
      chunks.push(
        ...splitLocatedText(batch.map((row) => row.text).join("\n"), {
          kind: "sheet_range",
          sheetName: sheet.name,
          range: `${start}:${end}`,
        }),
      );
      batch = [];
      batchLength = 0;
    };
    for (const row of rows) {
      if (batchLength + row.text.length > MAX_CHUNK_CHARS) flush();
      batch.push(row);
      batchLength += row.text.length + 1;
    }
    flush();
  }
  if (rowCount > MAX_XLSX_ROWS) {
    throw new WorkFileParseError(
      "XLSX_ROW_LIMIT",
      `XLSX files are limited to ${MAX_XLSX_ROWS} rows.`,
      {
        status: 413,
      },
    );
  }
  if (cellCount > MAX_XLSX_CELLS) {
    throw new WorkFileParseError(
      "XLSX_CELL_LIMIT",
      `XLSX files are limited to ${MAX_XLSX_CELLS} non-empty cells.`,
      { status: 413 },
    );
  }
  return finalize(chunks, {
    sheetCount: workbook.worksheets.length,
    rowCount,
    cellCount,
  });
}

async function parseTxt(buffer) {
  if (buffer.includes(0)) {
    throw new WorkFileParseError("INVALID_TEXT_FILE", "TXT files must contain UTF-8 text.");
  }
  let decoded;
  try {
    decoded = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new WorkFileParseError("INVALID_TEXT_FILE", "TXT files must contain valid UTF-8 text.");
  }
  const lines = decoded.split(/\r?\n/);
  const chunks = [];
  for (let start = 0; start < lines.length; start += 40) {
    const batch = lines.slice(start, start + 40);
    chunks.push(
      ...splitLocatedText(batch.join("\n"), {
        kind: "line_range",
        startLine: start + 1,
        endLine: start + batch.length,
      }),
    );
  }
  return finalize(chunks, { lineCount: lines.length });
}

export function validateWorkFile({ fileName, mimeType, buffer }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new WorkFileParseError("EMPTY_FILE", "The uploaded file is empty.");
  }
  if (buffer.length > WORK_FILE_MAX_BYTES) {
    throw new WorkFileParseError("FILE_TOO_LARGE", "The file exceeds the 5 MB limit.", {
      status: 413,
    });
  }
  const extensions = WORK_FILE_TYPES[mimeType];
  if (!extensions || !extensions.includes(extensionOf(fileName))) {
    throw new WorkFileParseError(
      "UNSUPPORTED_FILE_TYPE",
      "Only PDF, DOCX, XLSX, and TXT files are supported.",
      { status: 415 },
    );
  }
  const isPdf = buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  const isZip = buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (
    (mimeType === "application/pdf" && !isPdf) ||
    (mimeType.includes("openxmlformats") && !isZip)
  ) {
    throw new WorkFileParseError(
      "FILE_SIGNATURE_MISMATCH",
      "File content does not match its type.",
    );
  }
  return {
    checksumSha256: createHash("sha256").update(buffer).digest("hex"),
    fileSize: buffer.length,
  };
}

export async function parseWorkFile({ fileName, mimeType, buffer }) {
  const metadata = validateWorkFile({ fileName, mimeType, buffer });
  try {
    let parsed;
    if (mimeType === "application/pdf") parsed = await parsePdf(buffer);
    else if (
      mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      parsed = await parseDocx(buffer);
    } else if (mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
      parsed = await parseXlsx(buffer);
    } else parsed = await parseTxt(buffer);
    return { ...metadata, ...parsed, parserVersion: WORK_FILE_PARSER_VERSION };
  } catch (error) {
    if (error instanceof WorkFileParseError) throw error;
    const passwordProtected = /password|encrypted/i.test(String(error?.message || ""));
    throw new WorkFileParseError(
      passwordProtected ? "FILE_PASSWORD_PROTECTED" : "FILE_PARSE_FAILED",
      passwordProtected
        ? "Password-protected files cannot be parsed."
        : "The uploaded file is malformed or could not be parsed.",
      { status: passwordProtected ? 422 : 400 },
    );
  }
}
