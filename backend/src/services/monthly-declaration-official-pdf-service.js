import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, degrees, grayscale, rgb } from "pdf-lib";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workspaceRoot = path.resolve(backendRoot, "..");
const sourcePdf = path.join(workspaceRoot, "knowledge", "mensuelle2026 (1).pdf");
const sourceMap = path.join(workspaceRoot, "knowledge", "declaration_mensuelle_2026", "official_pdf_field_map.json");
const bundledRoot = path.join(backendRoot, "templates", "monthly-declaration");
const DEMO_NOTICE = "DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT";
const MONTHS_FR = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

async function firstReadable(...paths) {
  for (const candidate of paths) {
    try {
      await readFile(candidate);
      return candidate;
    } catch {
      // Try the packaged server asset next.
    }
  }
  return paths.at(-1);
}

function hasValue(value) {
  return value !== null && value !== undefined && value !== "" && value !== false;
}

function formatDecimal(value) {
  const raw = String(value);
  const [integer, decimal = "000"] = raw.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${grouped}.${decimal.padEnd(3, "0").slice(0, 3)}`;
}

function displayValue(value, format) {
  if (!hasValue(value)) return "";
  if (format === "checkbox") return value === true ? "X" : "";
  if (format === "decimal") return formatDecimal(value);
  if (format === "fiscal_identifier_digits") return String(value).split("/")[0].replace(/\D/g, "");
  return String(value);
}

function fittedSize(font, text, requested, width) {
  let size = requested;
  while (size > 5 && font.widthOfTextAtSize(text, size) > width) size -= 0.25;
  return size;
}

function drawTextInBox(page, font, text, field) {
  if (!text) return;
  const size = fittedSize(font, text, Number(field.fontSize || 8), Number(field.width));
  const textWidth = font.widthOfTextAtSize(text, size);
  let x = Number(field.x);
  if (field.align === "right") x += Number(field.width) - textWidth - 1.5;
  if (field.align === "center") x += (Number(field.width) - textWidth) / 2;
  page.drawText(text, { x, y: Number(field.y), size, font, color: rgb(0.02, 0.08, 0.22) });
}

function drawDigits(page, font, text, field) {
  const digits = String(text).replace(/\D/g, "").slice(0, Number(field.boxes || 0));
  if (!digits) return;
  const boxWidth = Number(field.width) / Number(field.boxes);
  for (let index = 0; index < digits.length; index += 1) {
    drawTextInBox(page, font, digits[index], {
      ...field,
      x: Number(field.x) + index * boxWidth,
      width: boxWidth,
      align: "center",
    });
  }
}

function drawMultiline(page, font, text, field) {
  const size = Number(field.fontSize || 7);
  const maxChars = Number(field.maxCharsPerLine || 28);
  const lines = [];
  let current = "";
  for (const word of String(text).split(/\s+/)) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && (candidate.length > maxChars || font.widthOfTextAtSize(candidate, size) > Number(field.width))) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  const selected = lines.slice(0, Number(field.maxLines || 2));
  selected.forEach((line, index) => drawTextInBox(page, font, line, {
    ...field,
    y: Number(field.y) - index * Number(field.lineHeight || 8),
  }));
}

function drawMappedValue(page, font, rawValue, field) {
  const text = displayValue(rawValue, field.format);
  if (!text) return false;
  if (field.format === "digits" || field.format === "fiscal_identifier_digits") {
    drawDigits(page, font, text, field);
  } else if (field.format === "multiline") {
    drawMultiline(page, font, text, field);
  } else {
    drawTextInBox(page, font, text, field);
  }
  return true;
}

function addDemoWatermark(page, font) {
  page.drawText(DEMO_NOTICE, {
    x: 66,
    y: 350,
    size: 19,
    font,
    color: rgb(0.7, 0.08, 0.08),
    rotate: degrees(36),
    opacity: 0.06,
  });
}

export async function generateOfficialMonthlyDeclarationPdf({
  snapshot,
  demo = false,
  officialPdfPath,
  fieldMapPath,
}) {
  const resolvedPdf = officialPdfPath || await firstReadable(sourcePdf, path.join(bundledRoot, "mensuelle2026.pdf"));
  const resolvedMap = fieldMapPath || await firstReadable(sourceMap, path.join(bundledRoot, "official_pdf_field_map.json"));
  const [sourceBytes, mapBytes] = await Promise.all([readFile(resolvedPdf), readFile(resolvedMap)]);
  const map = JSON.parse(mapBytes.toString("utf8"));
  const source = await PDFDocument.load(sourceBytes);
  if (source.getPageCount() !== 12) {
    const error = new Error("Le formulaire DGI officiel doit contenir exactement 12 pages.");
    error.code = "OFFICIAL_MONTHLY_PDF_INVALID";
    error.status = 422;
    throw error;
  }

  const values = snapshot?.values || {};
  const pagesToKeep = new Set([1, 9, 10]);
  for (const [fieldId, entry] of Object.entries(values)) {
    if (hasValue(entry?.value) && map.fields[fieldId]) pagesToKeep.add(Number(map.fields[fieldId].page));
  }
  const officialPages = [...pagesToKeep].sort((a, b) => a - b);
  const output = await PDFDocument.create();
  const copied = await output.copyPages(source, officialPages.map((pageNumber) => pageNumber - 1));
  copied.forEach((page) => output.addPage(page));
  const regular = await output.embedFont(StandardFonts.Helvetica);
  const bold = await output.embedFont(StandardFonts.HelveticaBold);
  const outputPages = new Map(officialPages.map((officialPage, index) => [officialPage, output.getPage(index)]));

  const placedFields = [];
  const preprintedFields = [];
  const unmappedFields = [];
  for (const [fieldId, entry] of Object.entries(values)) {
    if (!hasValue(entry?.value)) continue;
    const field = map.fields[fieldId];
    if (!field) {
      unmappedFields.push(fieldId);
      continue;
    }
    if (["preprinted", "section_selector"].includes(field.format)) {
      preprintedFields.push(fieldId);
      continue;
    }
    const page = outputPages.get(Number(field.page));
    if (page && drawMappedValue(page, field.format === "checkbox" ? bold : regular, entry.value, field)) {
      placedFields.push(fieldId);
    }
  }

  const month = Number(values["entete.mois.valeur"]?.value || 0);
  const year = values["entete.annee.valeur"]?.value;
  if (month >= 1 && month <= 12 && year) {
    const periodText = `Période : ${MONTHS_FR[month]} ${year}`;
    for (const page of output.getPages()) {
      const width = regular.widthOfTextAtSize(periodText, 6);
      page.drawText(periodText, { x: (page.getWidth() - width) / 2, y: 9, size: 6, font: regular, color: grayscale(0.35) });
    }
  }
  if (demo) output.getPages().forEach((page) => addDemoWatermark(page, bold));

  output.setTitle(`Déclaration mensuelle DGI ${year || ""}-${String(month || "").padStart(2, "0")}`);
  output.setSubject(demo ? DEMO_NOTICE : "Formulaire DGI tunisien rempli");
  output.setCreator("9anouni monthly declaration generator");
  output.setProducer("pdf-lib official DGI overlay");
  return {
    data: Buffer.from(await output.save({ useObjectStreams: false })),
    officialPages,
    placedFields,
    preprintedFields,
    unmappedFields,
    sourcePath: resolvedPdf,
    mapPath: resolvedMap,
  };
}
