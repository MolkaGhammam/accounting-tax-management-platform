import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ExcelJS from "exceljs";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workspaceRoot = path.resolve(backendRoot, "..");
const sourceMap = path.join(workspaceRoot, "knowledge", "declaration_mensuelle_2026", "field_map.json");
const bundledMap = path.join(backendRoot, "templates", "monthly-declaration", "field_map.json");
const DEMO_NOTICE = "DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT";
const PAYMENT_TIME_NOTICE = "À compléter lors du dépôt ou du paiement";
const MONTHS_FR = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const SHEETS = [
  ["entete", "Identification"],
  ["ras", "Retenues à la source"],
  ["tfp", "TFP"],
  ["foprolos", "FOPROLOS"],
  ["dc", "Droit de consommation"],
  ["tva", "TVA"],
  ["autres", "Autres taxes"],
  ["timbre", "Droit de timbre"],
  ["hotel", "Taxe hôtelière"],
  ["tcl", "TCL"],
  ["licence", "Droit de licence"],
  ["recap", "Récapitulatif"],
  ["paiement", "Paiement et signature"],
];

function hasValue(value) {
  return value !== null && value !== undefined && value !== "" && value !== false;
}

function display(value, type) {
  if (!hasValue(value)) return "";
  if (type === "bool") return value === true ? "X" : "";
  if (type === "rate" || type === "unit_rate") return `${(Number(value) * 100).toFixed(2)} %`;
  if (type === "decimal") return Number(value);
  return value;
}

async function loadReference() {
  try {
    return JSON.parse(await readFile(sourceMap, "utf8"));
  } catch {
    return JSON.parse(await readFile(bundledMap, "utf8"));
  }
}

function styleSheet(sheet, demo) {
  sheet.views = [{ state: "frozen", ySplit: 3, showGridLines: false }];
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: "1:3",
  };
  sheet.pageMargins = { left: 0.25, right: 0.25, top: 0.55, bottom: 0.45, header: 0.2, footer: 0.2 };
  if (demo) {
    sheet.headerFooter.oddHeader = `&C&B${DEMO_NOTICE}`;
    sheet.headerFooter.evenHeader = `&C&B${DEMO_NOTICE}`;
  }
  sheet.columns = [
    { key: "label", width: 52 },
    { key: "base", width: 18 },
    { key: "taux", width: 14 },
    { key: "montant", width: 18 },
    { key: "deductible", width: 18 },
    { key: "valeur", width: 30 },
  ];
}

function applyHeader(row) {
  row.height = 23;
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF174F63" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = { bottom: { style: "thin", color: { argb: "FF8097A1" } } };
  });
}

function addPaymentRows(sheet, values, declaration) {
  const value = (id) => values[id]?.value ?? "";
  const company = declaration?.company_snapshot || {};
  const rows = [
    ["Recette des finances", value("paiement.recette.valeur") || PAYMENT_TIME_NOTICE],
    ["Code de la recette", value("paiement.code_recette.valeur") || PAYMENT_TIME_NOTICE],
    ["Code de paiement", value("paiement.code_paiement.valeur") || PAYMENT_TIME_NOTICE],
    ["Numéro du reçu", value("paiement.num_quittance.valeur") || PAYMENT_TIME_NOTICE],
    ["Date du reçu", value("paiement.date_quittance.valeur") || PAYMENT_TIME_NOTICE],
    ["Lieu de déclaration", value("paiement.lieu_signature.valeur") || company.city || ""],
    ["Date de déclaration", value("paiement.date_signature.valeur") || ""],
    ["Nom du signataire", company.legal_representative_name || ""],
    ["Qualité ou fonction du signataire", company.legal_representative_role || ""],
    ["Signature", ""],
    ["Observation", declaration?.metadata?.payment_information?.observation || ""],
  ];
  for (const item of rows) {
    const row = sheet.addRow(item);
    sheet.mergeCells(row.number, 2, row.number, 6);
  }
}

export async function createMonthlyDeclarationUserWorkbook({ snapshot, declaration = null, demo = false }) {
  const reference = await loadReference();
  const workbook = new ExcelJS.Workbook();
  const values = snapshot?.values || {};
  const month = Number(values["entete.mois.valeur"]?.value || declaration?.month || 0);
  const year = values["entete.annee.valeur"]?.value || declaration?.year || "";
  const companyName = values["entete.raison_sociale.valeur"]?.value || declaration?.company_snapshot?.commercial_name || declaration?.company_snapshot?.name || "Entreprise";
  const periodLabel = month >= 1 && month <= 12 ? `${MONTHS_FR[month]} ${year}` : String(year);
  const generatedAt = new Date();

  workbook.creator = "9anouni monthly declaration generator";
  workbook.lastModifiedBy = "9anouni monthly declaration generator";
  workbook.created = generatedAt;
  workbook.modified = generatedAt;
  workbook.title = `Déclaration mensuelle — ${companyName} — ${periodLabel}`;
  workbook.subject = demo ? `Statut : DEMO — Période : ${periodLabel}` : `Période : ${periodLabel}`;
  workbook.company = String(companyName);
  workbook.category = demo ? "DEMO" : "Déclaration fiscale";
  workbook.keywords = `déclaration mensuelle, ${periodLabel}, ${companyName}${demo ? ", DEMO" : ""}`;
  workbook.description = `Société : ${companyName}; période : ${periodLabel}; ID déclaration : ${declaration?._id || "non disponible"}; date de génération : ${generatedAt.toISOString()}`;
  workbook.calcProperties.fullCalcOnLoad = false;

  for (const [section, title] of SHEETS) {
    const entries = Object.entries(values).filter(([id, entry]) => {
      const definition = reference.fields[id];
      return definition?.section === section && hasValue(entry?.value);
    });
    if (!entries.length && !["entete", "recap", "paiement"].includes(section)) continue;
    const sheet = workbook.addWorksheet(title);
    styleSheet(sheet, demo);
    sheet.mergeCells("A1:F1");
    const titleCell = sheet.getCell("A1");
    titleCell.value = title;
    titleCell.font = { bold: true, size: 16, color: { argb: "FF174F63" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    sheet.getRow(1).height = 28;
    sheet.mergeCells("A2:F2");
    const context = sheet.getCell("A2");
    context.value = `${companyName} · ${periodLabel}${demo ? ` · ${DEMO_NOTICE}` : ""}`;
    context.font = { bold: demo, size: 9, color: { argb: demo ? "FF9A3412" : "FF475569" } };
    context.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    sheet.getRow(2).height = demo ? 24 : 20;
    const header = sheet.addRow(section === "entete" || section === "paiement"
      ? [section === "paiement" ? "Information" : "Rubrique", "Valeur", "", "", "", ""]
      : ["Rubrique", "Base", "Taux", "Montant dû", "Déductible", "Valeur"]);
    applyHeader(header);

    if (section === "paiement") {
      addPaymentRows(sheet, values, declaration);
    } else if (section === "entete") {
      for (const [id, entry] of entries) {
        const definition = reference.fields[id];
        const row = sheet.addRow([definition.label_fr, display(entry.value, definition.type)]);
        sheet.mergeCells(row.number, 2, row.number, 6);
      }
    } else {
      const lines = new Map();
      for (const [id, entry] of entries) {
        const definition = reference.fields[id];
        const line = definition.line || id.split(".").slice(0, -1).join(".");
        if (!lines.has(line)) lines.set(line, { label: definition.label_fr });
        const target = lines.get(line);
        const column = definition.col || id.split(".").at(-1);
        target[column] = display(entry.value, definition.type);
      }
      for (const line of lines.values()) {
        sheet.addRow([
          line.label,
          line.base ?? line.principal ?? "",
          line.taux ?? "",
          line.montant ?? line.du ?? "",
          line.deductible ?? line.deduction ?? "",
          line.valeur ?? line.total ?? line.penalites ?? "",
        ]);
      }
    }

    for (let rowNumber = 4; rowNumber <= sheet.rowCount; rowNumber += 1) {
      const row = sheet.getRow(rowNumber);
      row.height = 22;
      row.eachCell({ includeEmpty: true }, (cell, column) => {
        cell.alignment = { vertical: "middle", horizontal: column === 1 ? "left" : "right", wrapText: true };
        cell.border = {
          bottom: { style: "hair", color: { argb: "FFD0D9DD" } },
          left: { style: "hair", color: { argb: "FFD0D9DD" } },
          right: { style: "hair", color: { argb: "FFD0D9DD" } },
        };
        if (section !== "entete" && typeof cell.value === "number") cell.numFmt = '# ##0.000 "TND"';
      });
    }
    sheet.autoFilter = section === "entete" || section === "paiement" ? undefined : `A3:F${Math.max(3, sheet.rowCount)}`;
    sheet.pageSetup.printArea = `A1:F${Math.max(4, sheet.rowCount)}`;
  }

  workbook.views = [{ activeTab: 0, firstSheet: 0, visibility: "visible" }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
