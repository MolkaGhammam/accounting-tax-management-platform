import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import JSZip from "jszip";

const root = path.resolve(import.meta.dirname, "../../..");
const packageRoot = path.join(root, "knowledge", "declaration_mensuelle_2026");
const script = path.join(root, "backend", "src", "scripts", "fill_declaration.py");
const xlsxTemplate = path.join(root, "knowledge", "declaration_mensuelle_template.xlsx");
const xmlTemplate = path.join(root, "knowledge", "declaration_mensuelle_template.xml");
const officialXsd = path.join(root, "knowledge", "declaration_mensuelle.xsd");

function decodeXml(value) {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function parseDeclaration(xml) {
  const sections = [];
  const fields = {};
  const tables = {};
  for (const sectionMatch of xml.matchAll(/<section id="([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)) {
    const [, sectionId, body] = sectionMatch;
    sections.push(sectionId);
    for (const fieldMatch of body.matchAll(/<champ id="([^"]+)"([^>]*?)(?<!\/)>(([\s\S]*?))<\/champ>/g)) {
      fields[fieldMatch[1]] = decodeXml(fieldMatch[3]);
    }
    for (const tableMatch of body.matchAll(/<tableau id="([^"]+)">([\s\S]*?)<\/tableau>/g)) {
      const [, tableId, tableBody] = tableMatch;
      tables[tableId] = [];
      for (const rowMatch of tableBody.matchAll(/<ligne n="\d+">([\s\S]*?)<\/ligne>/g)) {
        const row = {};
        for (const cellMatch of rowMatch[1].matchAll(/<cellule cle="([^"]+)">([\s\S]*?)<\/cellule>/g)) {
          row[cellMatch[1]] = decodeXml(cellMatch[2]);
        }
        tables[tableId].push(row);
      }
    }
  }
  return { sections, fields, tables };
}

function snapshotFromReferenceOutput(xml, reference) {
  const parsed = parseDeclaration(xml);
  const values = {};
  for (const [fieldId, value] of Object.entries(parsed.fields)) {
    const definition = reference.fields[fieldId];
    assert.ok(definition, `reference field missing: ${fieldId}`);
    values[fieldId] = {
      value: definition.type === "bool" ? value === "X" : value,
      type: definition.type,
      feuille: definition.sheet,
      cellule: definition.cell,
    };
  }
  return { values, tables: parsed.tables };
}

function runGenerator(arguments_) {
  return new Promise((resolve, reject) => {
    const child = spawn("python", [script, ...arguments_], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

async function workbookSheets(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const workbook = await zip.file("xl/workbook.xml").async("text");
  return [...workbook.matchAll(/<(?:[\w.-]+:)?sheet\s+([^>]+?)(?:\/>|>)/g)].map((match) => {
    const name = match[1].match(/name="([^"]+)"/)?.[1];
    const state = match[1].match(/state="([^"]+)"/)?.[1] || "visible";
    return { name, state };
  });
}

for (const [label, directory] of [
  ["complete", "exemple_sortie_complete"],
  ["salaires seulement", "exemple_sortie_salaires"],
]) {
  test(`supplied ${label} package output is accepted by the application renderer`, async () => {
    const reference = JSON.parse(await readFile(path.join(packageRoot, "field_map.json"), "utf8"));
    const expectedXml = await readFile(path.join(packageRoot, directory, "declaration_remplie.xml"), "utf8");
    const snapshot = snapshotFromReferenceOutput(expectedXml, reference);
    const working = await mkdtemp(path.join(tmpdir(), "declaration-package-"));
    try {
      const fieldMap = path.join(working, "field-map.json");
      const outputXlsx = path.join(working, "declaration.xlsx");
      const outputXml = path.join(working, "declaration.xml");
      await writeFile(fieldMap, JSON.stringify(snapshot), "utf8");
      const result = await runGenerator([
        "--field-map", fieldMap,
        "--xlsx-template", xlsxTemplate,
        "--xml-template", xmlTemplate,
        "--xlsx-output", outputXlsx,
        "--xml-output", outputXml,
        "--xsd", officialXsd,
      ]);
      assert.equal(result.code, 0, result.stderr);
      const generation = JSON.parse(result.stdout);
      assert.equal(generation.xsd_validated, true);
      assert.equal(generation.reconciled, true);
      assert.equal(generation.table_row_count, Object.values(snapshot.tables).reduce((sum, rows) => sum + rows.length, 0));

      const actualXml = await readFile(outputXml, "utf8");
      assert.deepEqual(parseDeclaration(actualXml), parseDeclaration(expectedXml));

      const templateBytes = await readFile(xlsxTemplate);
      const generatedBytes = await readFile(outputXlsx);
      const templateZip = await JSZip.loadAsync(templateBytes);
      const generatedZip = await JSZip.loadAsync(generatedBytes);
      assert.equal(await generatedZip.file("xl/styles.xml").async("text"), await templateZip.file("xl/styles.xml").async("text"));
      assert.deepEqual(
        (await workbookSheets(generatedBytes)).filter((sheet) => sheet.state === "visible").map((sheet) => sheet.name),
        (await workbookSheets(await readFile(path.join(packageRoot, directory, "declaration_remplie.xlsx")))).filter((sheet) => sheet.state === "visible").map((sheet) => sheet.name),
      );
    } finally {
      await rm(working, { recursive: true, force: true });
    }
  });
}
