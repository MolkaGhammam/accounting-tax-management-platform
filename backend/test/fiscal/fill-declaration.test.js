import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import JSZip from "jszip";
import { loadMonthlyDeclarationFieldMap } from "../../src/services/monthly-declaration-field-map.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const script = path.join(root, "backend", "src", "scripts", "fill_declaration.py");
const xlsxTemplate = path.join(root, "knowledge", "declaration_mensuelle_template.xlsx");
const xmlTemplate = path.join(root, "knowledge", "declaration_mensuelle_template.xml");
const officialXsd = path.join(root, "knowledge", "declaration_mensuelle.xsd");

function runPython(arguments_) {
  return new Promise((resolve, reject) => {
    const process = spawn("python", [script, ...arguments_], { windowsHide: true });
    let stdout = "";
    let stderr = "";
    process.stdout.on("data", (chunk) => { stdout += chunk; });
    process.stderr.on("data", (chunk) => { stderr += chunk; });
    process.on("error", reject);
    process.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("fill_declaration writes only field-map values and omits unused XML sections", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "monthly-declaration-"));
  try {
    const catalog = await loadMonthlyDeclarationFieldMap();
    const field = (id, value) => {
      const definition = catalog.fields.find((item) => item.id === id);
      assert.ok(definition, `field missing: ${id}`);
      return [id, { value, type: definition.type, feuille: definition.feuille, cellule: definition.cellule }];
    };
    const snapshot = {
      values: Object.fromEntries([
        field("entete.code_declaration.valeur", "0"),
        field("entete.mois.valeur", 10),
        field("entete.annee.valeur", 2026),
        field("entete.raison_sociale.valeur", "Société test"),
        field("entete.coche_ras.valeur", true),
        field("entete.coche_tva.valeur", false),
        field("ras.l01.base", "1000.000"),
        field("ras.l01.montant", "10.000"),
        field("recap.ras.total", "10.000"),
        field("recap.total.total", "10.000"),
      ]),
    };
    const fieldMap = path.join(directory, "field-map.json");
    const xlsx = path.join(directory, "declaration.xlsx");
    const xml = path.join(directory, "declaration.xml");
    await writeFile(fieldMap, JSON.stringify(snapshot), "utf8");

    const result = await runPython([
      "--field-map", fieldMap,
      "--xlsx-template", xlsxTemplate,
      "--xml-template", xmlTemplate,
      "--xlsx-output", xlsx,
      "--xml-output", xml,
      "--xsd", officialXsd,
    ]);
    assert.equal(result.code, 0, result.stderr);
    const generation = JSON.parse(result.stdout);
    assert.equal(generation.xsd_validated, true);
    assert.equal(generation.reconciled, true);

    const generatedXml = await readFile(xml, "utf8");
    assert.match(generatedXml, /id="ras\.l01\.montant"[^>]*>10\.000<\/champ>/);
    assert.doesNotMatch(generatedXml, /<section[^>]+id="tva"/);

    const xlsxBytes = await readFile(xlsx);
    assert.ok(xlsxBytes.subarray(0, 2).equals(Buffer.from("PK")));
    const zip = await JSZip.loadAsync(xlsxBytes);
    const workbook = await zip.file("xl/workbook.xml").async("text");
    assert.match(workbook, /name="01_RAS"[^>]*state="visible"/);
    assert.match(workbook, /name="05_TVA"[^>]*state="hidden"/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
