import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMonthlyDeclarationFieldMap } from "../../src/services/monthly-declaration-field-map.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const xmlTemplate = path.join(root, "knowledge", "declaration_mensuelle_template.xml");

function xmlFieldIds(xml) {
  return [...xml.matchAll(/<champ\s+id="([^"]+)"/g)].map((match) => match[1]);
}

test("_Champs contains every scalar XML field and its repeatable-table targets", async () => {
  const [map, xml] = await Promise.all([
    loadMonthlyDeclarationFieldMap(),
    readFile(xmlTemplate, "utf8"),
  ]);
  const xmlIds = xmlFieldIds(xml);
  const mapIds = map.fields.map((field) => field.id);
  const mapIdSet = new Set(mapIds);
  const xmlIdSet = new Set(xmlIds);
  const repeatableOnlyIds = mapIds.filter((id) => !xmlIdSet.has(id));

  // The XML has scalar <champ> nodes. `_Champs` also describes the columns
  // used by the XML's repeatable <tableau> nodes, which intentionally have no
  // scalar <champ id="..."> counterpart.
  assert.equal(xmlIds.length, 535);
  assert.equal(map.fieldCount, 579);
  assert.equal(new Set(mapIds).size, mapIds.length);
  assert.equal(new Set(xmlIds).size, xmlIds.length);
  assert.deepEqual([...xmlIdSet].filter((id) => !mapIdSet.has(id)), []);
  assert.equal(repeatableOnlyIds.length, 44);
  assert.ok(repeatableOnlyIds.every((id) => /\[\]\./.test(id)));
  assert.equal(map.fields.find((field) => field.id === "entete.mois.valeur")?.cellule, "D6");
  assert.equal(map.fields.find((field) => field.id === "ras.l01.montant")?.feuille, "01_RAS");
  assert.equal(map.fields.find((field) => field.id === "tva.reste_final.valeur")?.type, "decimal");
});

test("field-map labels decode the XLSX XML entities", async () => {
  const map = await loadMonthlyDeclarationFieldMap();
  const field = map.fields.find((item) => item.id === "entete.annee.valeur");
  assert.equal(field?.libelle_fr, "Année");
  assert.equal(field?.libelle_ar, "السنة");
});
