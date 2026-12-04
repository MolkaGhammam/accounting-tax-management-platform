import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { constants as fsConstants, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFile as execFileCallback } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WorkspaceDocument } from "../models/index.js";
import { inspectPdf } from "./monthly-declaration-pdf-service.js";
import { generateOfficialMonthlyDeclarationPdf } from "./monthly-declaration-official-pdf-service.js";
import { createMonthlyDeclarationUserWorkbook } from "./monthly-declaration-user-xlsx-service.js";

const execFile = promisify(execFileCallback);
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const workspaceRoot = path.resolve(backendRoot, "..");
const sourceAssets = path.join(workspaceRoot, "knowledge");
const bundledAssets = path.join(backendRoot, "templates", "monthly-declaration");
const assetRoot = existsSync(sourceAssets) ? sourceAssets : bundledAssets;
const templateXlsx = path.join(assetRoot, "declaration_mensuelle_template.xlsx");
const templateXml = path.join(assetRoot, "declaration_mensuelle_template.xml");
const generatorScript = path.join(backendRoot, "src", "scripts", "fill_declaration.py");

function generationError(status, code, message, details = null) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  error.details = details;
  return error;
}

function hasBlockingAnomaly(declaration) {
  const isDemo = declaration.metadata?.demo_marker === "monthly-declaration-e2e-alpha-2026-10";
  return (declaration.anomalies || []).some((item) => {
    const blocking = !item?.severity || item.severity === "blocking";
    return blocking && !(isDemo && item.code === "SUPPLIER_WITHHOLDING_OFFICIAL_LINE_CONFLICT");
  });
}

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function fileSegment(value) {
  return String(value || "entreprise")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "entreprise";
}

function parseGeneratorFailure(error) {
  const text = String(error?.stderr || "").trim();
  try {
    const parsed = JSON.parse(text.split(/\r?\n/).filter(Boolean).at(-1));
    return generationError(422, parsed.code || "DECLARATION_GENERATION_FAILED", parsed.message || "La génération a échoué.", parsed.details || null);
  } catch {
    return generationError(422, "DECLARATION_GENERATION_FAILED", "La génération de la déclaration a échoué.", {
      stderr: text || null,
    });
  }
}

async function requiredReadable(filePath, code, label) {
  try {
    await access(filePath, fsConstants.R_OK);
  } catch {
    throw generationError(422, code, `${label} est introuvable.`, { path: filePath });
  }
}

/**
 * Generates immutable XML/XLSX/PDF artifacts from the persisted calculation map.
 * It intentionally refuses to calculate, refresh sources, or generate without
 * the official XSD validation step.
 */
export async function generateMonthlyDeclarationArtifacts({
  declaration,
  workspace,
  userId,
  xsdPath = process.env.MONTHLY_DECLARATION_XSD_PATH || path.join(assetRoot, "declaration_mensuelle.xsd"),
  templates = { xlsx: templateXlsx, xml: templateXml },
  documentModel = WorkspaceDocument,
}) {
  if (!["approved", "generated"].includes(declaration.status)) {
    throw generationError(409, "MONTHLY_DECLARATION_NOT_APPROVED", "La déclaration doit être approuvée avant sa génération.");
  }
  if (hasBlockingAnomaly(declaration)) {
    throw generationError(422, "MONTHLY_DECLARATION_BLOCKING_ANOMALIES", "Les anomalies bloquantes doivent être résolues avant la génération.");
  }
  if (!declaration.tax_calculation_snapshot || !declaration.recap_snapshot || !declaration.field_map_snapshot?.values) {
    throw generationError(422, "MONTHLY_DECLARATION_CALCULATION_MISSING", "Le calcul, le récapitulatif et le field_map figés sont requis avant la génération.");
  }
  await Promise.all([
    requiredReadable(templates.xlsx, "XLSX_TEMPLATE_MISSING", "Le modèle XLSX"),
    requiredReadable(templates.xml, "XML_TEMPLATE_MISSING", "Le modèle XML"),
    requiredReadable(generatorScript, "DECLARATION_GENERATOR_MISSING", "Le générateur fill_declaration.py"),
    requiredReadable(xsdPath, "XSD_MISSING", "Le schéma XSD officiel"),
  ]);

  const directory = await mkdtemp(path.join(tmpdir(), "monthly-declaration-"));
  const period = `${declaration.year}-${String(declaration.month).padStart(2, "0")}`;
  const companyName = declaration.company_snapshot?.commercial_name || declaration.company_snapshot?.name || workspace.commercial_name || workspace.name;
  const stem = `declaration-mensuelle-${fileSegment(companyName)}-${period}`;
  const fieldMapPath = path.join(directory, "field-map.json");
  const technicalXlsxOutput = path.join(directory, `${stem}-technical.xlsx`);
  const xlsxOutput = path.join(directory, `${stem}.xlsx`);
  const xmlOutput = path.join(directory, `${stem}.xml`);

  try {
    const fieldMapJson = JSON.stringify(declaration.field_map_snapshot);
    const fieldMapHash = sha256(fieldMapJson);
    const previousVersion = Number(declaration.generation_snapshot?.version || 0);
    const version = previousVersion + 1;

    if (
      declaration.status === "generated"
      && previousVersion > 0
      && declaration.generation_snapshot?.pdf_converter === "pdf-lib-official-dgi-overlay-v7"
      && declaration.generation_snapshot?.xlsx_renderer === "exceljs-user-workbook"
    ) {
      const stored = declaration.generation_snapshot?.artifacts || {};
      const kinds = ["xlsx", "xml", "pdf"];
      if (kinds.every((kind) => stored[kind]?.document_id) && typeof documentModel.findOne === "function") {
        const documents = await Promise.all(kinds.map((kind) => documentModel.findOne({
          _id: stored[kind].document_id,
          workspace_id: workspace._id,
          user_id: userId,
          monthly_declaration_id: declaration._id,
          artifact_type: kind,
        })));
        if (documents.every(Boolean)) {
          return {
            declaration,
            xlsxDocument: documents[0],
            xmlDocument: documents[1],
            pdfDocument: documents[2],
            reused: true,
          };
        }
      }
    }
    await writeFile(fieldMapPath, fieldMapJson, "utf8");
    let stdout;
    try {
      ({ stdout } = await execFile(
        process.env.PYTHON_PATH || (process.platform === "win32" ? "python" : "python3"),
        [
          generatorScript,
          "--field-map", fieldMapPath,
          "--xlsx-template", templates.xlsx,
          "--xml-template", templates.xml,
          "--xlsx-output", technicalXlsxOutput,
          "--xml-output", xmlOutput,
          "--xsd", xsdPath,
          ...(declaration.metadata?.demo_marker || declaration.metadata?.test_only ? ["--demo"] : []),
        ],
        { windowsHide: true, maxBuffer: 1024 * 1024 },
      ));
    } catch (error) {
      throw parseGeneratorFailure(error);
    }
    let generatorResult;
    try {
      generatorResult = JSON.parse(String(stdout).trim());
    } catch {
      throw generationError(422, "DECLARATION_GENERATION_FAILED", "Le générateur n'a pas retourné de résultat vérifiable.");
    }
    if (!generatorResult.ok || !generatorResult.xsd_validated || !generatorResult.reconciled) {
      throw generationError(422, "DECLARATION_RECONCILIATION_FAILED", "Les artefacts générés ne sont pas validés et réconciliés.", generatorResult);
    }

    const demo = Boolean(declaration.metadata?.demo_marker || declaration.metadata?.test_only);
    const [xlsxData, officialPdf] = await Promise.all([
      createMonthlyDeclarationUserWorkbook({ snapshot: declaration.field_map_snapshot, declaration, demo }),
      generateOfficialMonthlyDeclarationPdf({ snapshot: declaration.field_map_snapshot, demo }),
    ]);
    await writeFile(xlsxOutput, xlsxData);
    const [xmlData, pdfData] = await Promise.all([readFile(xmlOutput), Promise.resolve(officialPdf.data)]);
    const pdfInspection = await inspectPdf(pdfData);
    if (!pdfInspection.pageCount || !pdfInspection.text.trim()) {
      throw generationError(422, "MONTHLY_DECLARATION_PDF_INVALID", "Le PDF généré est vide ou illisible.");
    }
    if (/ID ligne|entete\.|recap\.|\bVRAI\b/.test(pdfInspection.text)) {
      throw generationError(422, "MONTHLY_DECLARATION_PDF_TECHNICAL_CONTENT", "Le PDF officiel contient encore des éléments techniques interdits.");
    }
    const generatedAt = new Date();
    const commonArtifact = (kind, data) => ({
      user_id: userId,
      workspace_id: workspace._id,
      document_type: "monthly-tax-declaration",
      document_category: "other",
      status: "final",
      processing_status: "approved",
      period_year: declaration.year,
      period_month: declaration.month,
      monthly_declaration_id: declaration._id,
      artifact_type: kind,
      artifact_version: version,
      snapshot_sha256: fieldMapHash,
      artifact_sha256: sha256(data),
      artifact_generated_at: generatedAt,
    });
    const [xlsxDocument, xmlDocument, pdfDocument] = await Promise.all([
      documentModel.create({
        ...commonArtifact("xlsx", xlsxData),
        title: `Déclaration mensuelle ${period} — XLSX`,
        notes: JSON.stringify({ monthly_declaration_id: String(declaration._id), artifact: "xlsx" }),
        file_name: `${stem}.xlsx`,
        file_mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        file_size: xlsxData.length,
        file_data: xlsxData,
      }),
      documentModel.create({
        ...commonArtifact("xml", xmlData),
        title: `Déclaration mensuelle ${period} — XML`,
        notes: JSON.stringify({ monthly_declaration_id: String(declaration._id), artifact: "xml" }),
        file_name: `${stem}.xml`,
        file_mime: "application/xml",
        file_size: xmlData.length,
        file_data: xmlData,
      }),
      documentModel.create({
        ...commonArtifact("pdf", pdfData),
        title: `Déclaration mensuelle ${period} — PDF imprimable`,
        notes: JSON.stringify({ monthly_declaration_id: String(declaration._id), artifact: "pdf" }),
        file_name: `${stem}.pdf`,
        file_mime: "application/pdf",
        file_size: pdfData.length,
        file_data: pdfData,
      }),
    ]);

    declaration.status = "generated";
    declaration.generated_at = generatedAt;
    declaration.generated_by = userId;
    declaration.generation_snapshot = {
      version,
      generated_at: generatedAt.toISOString(),
      generator: "src/scripts/fill_declaration.py",
      xlsx_renderer: "exceljs-user-workbook",
      pdf_converter: "pdf-lib-official-dgi-overlay-v7",
      pdf_page_count: pdfInspection.pageCount,
      official_pdf_pages: officialPdf.officialPages,
      official_pdf_placed_fields: officialPdf.placedFields,
      official_pdf_preprinted_fields: officialPdf.preprintedFields,
      official_pdf_unmapped_fields: officialPdf.unmappedFields,
      official_pdf_source: officialPdf.sourcePath,
      official_pdf_field_map: officialPdf.mapPath,
      field_map_sha256: fieldMapHash,
      xsd_path: xsdPath,
      xsd_validated: true,
      reconciled: true,
      artifacts: {
        xlsx: {
          document_id: String(xlsxDocument._id),
          file_name: xlsxDocument.file_name,
          sha256: sha256(xlsxData),
          size: xlsxData.length,
        },
        xml: {
          document_id: String(xmlDocument._id),
          file_name: xmlDocument.file_name,
          sha256: sha256(xmlData),
          size: xmlData.length,
        },
        pdf: {
          document_id: String(pdfDocument._id),
          file_name: pdfDocument.file_name,
          sha256: sha256(pdfData),
          size: pdfData.length,
          page_count: pdfInspection.pageCount,
        },
      },
    };
    await declaration.save();
    return { declaration, xlsxDocument, xmlDocument, pdfDocument, reused: false };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function artifactDocumentId(declaration, kind) {
  const id = declaration?.generation_snapshot?.artifacts?.[kind]?.document_id;
  return id || null;
}
