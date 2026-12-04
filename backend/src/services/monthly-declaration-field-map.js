import path from "node:path";
import { fileURLToPath } from "node:url";
import { readInlineXlsxSheet } from "./xlsx-inline-reader.js";

const FIELD_MAP_HEADERS = Object.freeze([
  "id",
  "section",
  "feuille",
  "cellule",
  "colonne",
  "type",
  "role",
  "defaut",
  "valeurs",
  "unite",
  "libelle_fr",
  "libelle_ar",
  "calcul",
]);

const TEMPLATE_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../knowledge/declaration_mensuelle_template.xlsx",
);

const FIELD_MAP_SHEET_PATH = "xl/worksheets/sheet23.xml";

function fieldMapError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Reads the `_Champs` worksheet embedded in the supplied declaration XLSX.
 *
 * This is a structural map (field id -> worksheet/cell/type/role), not a
 * fiscal binding. A legal rule review is still required before a declaration
 * calculation assigns a business value to a tax field.
 */
export async function loadMonthlyDeclarationFieldMap({ templatePath = TEMPLATE_PATH } = {}) {
  const rows = await readInlineXlsxSheet(templatePath, FIELD_MAP_SHEET_PATH);
  const headers = rows[0] || [];
  if (FIELD_MAP_HEADERS.some((header, index) => headers[index] !== header)) {
    throw fieldMapError(
      "MONTHLY_DECLARATION_FIELD_MAP_HEADER_INVALID",
      "La feuille _Champs ne contient pas les colonnes attendues.",
    );
  }

  const ids = new Set();
  const fields = [];
  for (const row of rows.slice(1)) {
    if (!row?.[0]) continue;
    /* `_Champs` contains one visual separator before repeatable tables. */
    if (!row[1] && !row[2] && !row[3]) continue;
    const field = Object.fromEntries(FIELD_MAP_HEADERS.map((header, index) => [header, row[index] || ""]));
    if (ids.has(field.id)) {
      throw fieldMapError(
        "MONTHLY_DECLARATION_FIELD_MAP_DUPLICATE_ID",
        `Identifiant de champ dupliqué : ${field.id}`,
      );
    }
    if (!field.section || !field.feuille || !field.cellule || !field.type || !field.role) {
      throw fieldMapError(
        "MONTHLY_DECLARATION_FIELD_MAP_FIELD_INVALID",
        `Définition de champ incomplète : ${field.id}`,
      );
    }
    ids.add(field.id);
    fields.push(field);
  }

  if (!fields.length) {
    throw fieldMapError(
      "MONTHLY_DECLARATION_FIELD_MAP_EMPTY",
      "La feuille _Champs ne contient aucun champ déclaratif.",
    );
  }

  return {
    templatePath,
    worksheet: "_Champs",
    fieldCount: fields.length,
    fields,
  };
}
