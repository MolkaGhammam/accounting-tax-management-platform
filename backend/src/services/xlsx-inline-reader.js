import JSZip from "jszip";
import { readFile } from "node:fs/promises";

function colLettersToIndex(letters) {
  let n = 0;
  for (const ch of String(letters || "").toUpperCase()) {
    if (ch < "A" || ch > "Z") break;
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

function decodeXmlEntities(text) {
  return String(text || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_match, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#([0-9]+);/g, (_match, code) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&amp;/g, "&");
}

/**
 * Read sheet rows from OOXML workbooks that ExcelJS cannot open
 * (namespaced tags + t="str" inline values, empty sharedStrings).
 */
export async function readInlineXlsxSheet(filePath, sheetPath) {
  const buffer = await readFile(filePath);
  const zip = await JSZip.loadAsync(buffer);
  const entry = zip.file(sheetPath);
  if (!entry) throw new Error(`Sheet missing in xlsx: ${sheetPath}`);
  const xml = await entry.async("string");

  const rows = [];
  // Supports <c> and <x:c>, with value in <v>/<x:v> or <is>/<t>
  const cellRe =
    /<(?:[\w-]+:)?c\b([^>]*)>([\s\S]*?)<\/(?:[\w-]+:)?c>|<(?:[\w-]+:)?c\b([^>]*)\/>/gi;
  let match;
  while ((match = cellRe.exec(xml))) {
    const attrs = match[1] || match[3] || "";
    const inner = match[2] || "";
    const refMatch = attrs.match(/\br="([A-Z]+)(\d+)"/i);
    if (!refMatch) continue;

    const col = colLettersToIndex(refMatch[1]);
    const rowNum = Number(refMatch[2]);
    if (col < 0 || rowNum < 1) continue;

    let value = "";
    const inline = inner.match(/<(?:[\w-]+:)?is\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?is>/i);
    if (inline) {
      const texts = [...inline[1].matchAll(/<(?:[\w-]+:)?t\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?t>/gi)].map(
        (m) => decodeXmlEntities(m[1]),
      );
      value = texts.join("");
    } else {
      const v = inner.match(/<(?:[\w-]+:)?v\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?v>/i);
      if (v) value = decodeXmlEntities(v[1]);
    }

    const rowIndex = rowNum - 1;
    if (!rows[rowIndex]) rows[rowIndex] = [];
    rows[rowIndex][col] = value;
  }

  const densified = [];
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) {
      densified.push([]);
      continue;
    }
    densified.push(
      Array.from({ length: row.length }, (_, col) =>
        row[col] == null || row[col] === undefined ? "" : String(row[col]),
      ),
    );
  }
  return densified;
}
