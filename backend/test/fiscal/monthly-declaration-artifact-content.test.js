import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { generateMonthlyDeclarationArtifacts } from "../../src/services/monthly-declaration-generation-service.js";
import { inspectPdf } from "../../src/services/monthly-declaration-pdf-service.js";

const root = path.resolve(import.meta.dirname, "../../..");
const templatePath = path.join(root, "knowledge", "declaration_mensuelle_template.xlsx");
const referencePath = path.join(root, "knowledge", "declaration_mensuelle_2026", "field_map.json");
const xsdPath = path.join(root, "knowledge", "declaration_mensuelle.xsd");

async function readUserWorkbook(bytes) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  const values = [];
  workbook.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell({ includeEmpty: false }, (cell) => {
    values.push(String(cell.value));
  })));
  return { workbook, text: values.join("\n") };
}

test("Portfolio Sample 1 artifacts share one snapshot and produce a clean workbook plus the filled official DGI PDF", async () => {
  const reference = JSON.parse(await readFile(referencePath, "utf8"));
  const values = {
    "entete.code_declaration.valeur": "0",
    "entete.mois.valeur": 10,
    "entete.annee.valeur": 2026,
    "entete.mf_identifiant.valeur": "1452789/A/M/000",
    "entete.raison_sociale.valeur": "Portfolio Sample 1",
    "entete.adresse.valeur": "10 avenue Habib Bourguiba, Tunis",
    "entete.code_postal.valeur": "1000",
    "entete.activite.valeur": "Conseil et services informatiques",
    "entete.coche_ras.valeur": true,
    "entete.coche_tfp.valeur": true,
    "entete.coche_foprolos.valeur": true,
    "entete.coche_tva.valeur": true,
    "entete.coche_tcl.valeur": true,
    "ras.l01.base": "6000.000",
    "ras.l01.montant": "1074.134",
    "ras.l03.montant": "25.430",
    "ras.l04_res_pp.base": "4760.000",
    "ras.l04_res_pp.taux": "0.050000",
    "ras.l04_res_pp.montant": "238.000",
    "ras.total.montant": "1337.564",
    "tfp.autres.base": "6000.000",
    "tfp.autres.taux": "0.0200",
    "tfp.autres.du": "120.000",
    "tfp.total.du": "120.000",
    "tfp.reste.valeur": "120.000",
    "tfp.reste_sens.valeur": "B",
    "foprolos.contribution.base": "6000.000",
    "foprolos.contribution.taux": "0.0100",
    "foprolos.contribution.du": "60.000",
    "tva.ca_19.base": "21500.000",
    "tva.ca_19.du": "4085.000",
    "tva.ach_autres_local.base": "7500.000",
    "tva.ach_autres_local.deductible": "1425.000",
    "tva.total.du": "4085.000",
    "tva.total.deductible": "1425.000",
    "tva.reste.valeur": "2660.000",
    "tva.excedent_precedent.valeur": "500.000",
    "tva.reste_final.valeur": "2160.000",
    "tva.reste_final_sens.valeur": "B",
    "tcl.r1_local.base": "21500.000",
    "tcl.r1_local.du": "43.000",
    "tcl.tcl_mois.valeur": "43.000",
    "recap.ras.principal": "1337.564",
    "recap.ras.du": "1337.564",
    "recap.ras.total": "1337.564",
    "recap.tfp.principal": "120.000",
    "recap.tfp.du": "120.000",
    "recap.tfp.total": "120.000",
    "recap.foprolos.principal": "60.000",
    "recap.foprolos.du": "60.000",
    "recap.foprolos.total": "60.000",
    "recap.tva.principal": "2160.000",
    "recap.tva.du": "2160.000",
    "recap.tva.total": "2160.000",
    "recap.tcl.principal": "43.000",
    "recap.tcl.du": "43.000",
    "recap.tcl.total": "43.000",
    "recap.total.principal": "3720.564",
    "recap.total.du": "3720.564",
    "recap.total.total": "3720.564",
  };
  const snapshotValues = Object.fromEntries(Object.entries(values).map(([id, value]) => {
    const definition = reference.fields[id];
    assert.ok(definition, `missing field definition: ${id}`);
    return [id, { value, type: definition.type, feuille: definition.sheet, cellule: definition.cell }];
  }));
  const declaration = {
    _id: "6ac7df3f84a404ab13240866",
    year: 2026,
    month: 10,
    status: "approved",
    metadata: { demo_marker: "test-only" },
    anomalies: [],
    company_snapshot: { commercial_name: "Portfolio Sample 1" },
    tax_calculation_snapshot: { version: 1 },
    recap_snapshot: { total_to_pay: "3720.564" },
    field_map_snapshot: { values: snapshotValues, tables: {} },
    async save() {},
  };
  const documents = [];
  const documentModel = {
    async create(payload) {
      const document = { ...payload, _id: `artifact-${documents.length + 1}` };
      documents.push(document);
      return document;
    },
    async findOne(query) {
      return documents.find((document) => String(document._id) === String(query._id)
        && String(document.workspace_id) === String(query.workspace_id)
        && String(document.user_id) === String(query.user_id)
        && String(document.monthly_declaration_id) === String(query.monthly_declaration_id)
        && document.artifact_type === query.artifact_type) || null;
    },
  };

  const first = await generateMonthlyDeclarationArtifacts({
    declaration,
    workspace: { _id: "workspace-alpha", name: "Portfolio Sample 1" },
    userId: "user-alpha",
    xsdPath,
    documentModel,
  });
  assert.equal(documents.length, 3);
  assert.notDeepEqual(first.xlsxDocument.file_data, await readFile(templatePath));
  assert.equal(first.xlsxDocument.file_name, "declaration-mensuelle-Alpha-Services-2026-10.xlsx");

  const xmlText = first.xmlDocument.file_data.toString("utf8");
  for (const [id, expected] of Object.entries(values)) {
    const serialized = expected === true ? "X" : String(expected);
    assert.match(xmlText, new RegExp(`id="${id.replaceAll(".", "\\.")}"[^>]*>${serialized.replaceAll("/", "\\/")}<`));
  }

  const { workbook, text: xlsxText } = await readUserWorkbook(first.xlsxDocument.file_data);
  assert.equal(workbook.worksheets[0].name, "Identification");
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), [
    "Identification", "Retenues \u00e0 la source", "TFP", "FOPROLOS", "TVA", "TCL", "R\u00e9capitulatif", "Paiement et signature",
  ]);
  assert.match(xlsxText, /Portfolio Sample 1/);
  assert.match(xlsxText, /3720\.564/);
  assert.match(xlsxText, /résidents, personnes physiques/i);
  assert.match(xlsxText, /DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT/);
  assert.match(xlsxText, /Recette des finances/);
  assert.match(xlsxText, /Code de paiement/);
  assert.match(xlsxText, /Numéro du reçu/);
  assert.match(xlsxText, /Nom du signataire/);
  assert.match(xlsxText, /À compléter lors du dépôt ou du paiement/);
  assert.match(workbook.subject, /Statut : DEMO/);
  assert.match(workbook.description, /ID déclaration : 6ac7df3f84a404ab13240866/);
  const identification = workbook.getWorksheet("Identification");
  const monthRow = identification.getRow(5);
  const yearRow = identification.getRow(6);
  assert.equal(monthRow.getCell(1).value, "Mois");
  assert.equal(monthRow.getCell(2).value, 10);
  assert.equal(monthRow.getCell(2).numFmt, undefined);
  assert.equal(yearRow.getCell(1).value, "Année");
  assert.equal(yearRow.getCell(2).value, 2026);
  assert.equal(yearRow.getCell(2).numFmt, undefined);
  assert.doesNotMatch(xlsxText, /_LisezMoi|_Champs|ID ligne|entete\.|recap\.|VRAI/);
  const xlsxZip = await JSZip.loadAsync(first.xlsxDocument.file_data);
  const internalText = (await Promise.all(Object.values(xlsxZip.files)
    .filter((file) => !file.dir && /\.(?:xml|rels)$/.test(file.name))
    .map((file) => file.async("text")))).join("\n");
  assert.doesNotMatch(internalText, /_LisezMoi|_Champs|ID ligne|entete\.|recap\.|VRAI/);

  const pdf = await inspectPdf(first.pdfDocument.file_data);
  const pdfMetadata = await PDFDocument.load(first.pdfDocument.file_data);
  const normalized = pdf.text.replaceAll(/\s+/g, " ").replaceAll(",", ".");
  assert.equal(pdf.pageCount, 6);
  assert.equal(pdfMetadata.getSubject(), "DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT");
  assert.match(normalized, /Portfolio Sample 1/);
  assert.match(normalized, /octobre 2026/);
  assert.match(normalized, /3\s*720\.564/);
  assert.match(normalized, /X/);
  assert.doesNotMatch(normalized, /_LisezMoi|_Champs|ID ligne|entete\.|recap\.|VRAI/);
  assert.deepEqual(declaration.generation_snapshot.official_pdf_pages, [1, 4, 5, 8, 9, 10]);
  const pdfDocument = await PDFDocument.load(first.pdfDocument.file_data);
  for (const page of pdfDocument.getPages()) {
    assert.ok(Math.abs(page.getWidth() - 595.32) < 0.1);
    assert.ok(Math.abs(page.getHeight() - 841.92) < 0.1);
  }
  assert.equal(first.xmlDocument.snapshot_sha256, first.xlsxDocument.snapshot_sha256);
  assert.equal(first.pdfDocument.snapshot_sha256, first.xlsxDocument.snapshot_sha256);
  assert.equal(await documentModel.findOne({
    _id: first.pdfDocument._id,
    workspace_id: "workspace-other",
    user_id: "user-alpha",
    monthly_declaration_id: declaration._id,
    artifact_type: "pdf",
  }), null);

  const second = await generateMonthlyDeclarationArtifacts({
    declaration,
    workspace: { _id: "workspace-alpha", name: "Portfolio Sample 1" },
    userId: "user-alpha",
    xsdPath,
    documentModel,
  });
  assert.equal(second.reused, true);
  assert.equal(documents.length, 3);
});
