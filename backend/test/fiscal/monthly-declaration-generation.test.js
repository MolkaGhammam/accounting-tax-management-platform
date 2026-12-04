import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { generateMonthlyDeclarationArtifacts } from "../../src/services/monthly-declaration-generation-service.js";
import { loadMonthlyDeclarationFieldMap } from "../../src/services/monthly-declaration-field-map.js";

const permissiveDeclarationXsd = `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:tradrly:dgi:declaration-mensuelle:2026" xmlns="urn:tradrly:dgi:declaration-mensuelle:2026" elementFormDefault="qualified">
  <xs:element name="declarationMensuelle"><xs:complexType><xs:sequence><xs:any minOccurs="0" maxOccurs="unbounded" processContents="skip"/></xs:sequence><xs:anyAttribute processContents="skip"/></xs:complexType></xs:element>
</xs:schema>`;

test("approved declaration creates reconciled XML/XLSX/PDF documents only after XSD validation", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "monthly-generation-"));
  try {
    const catalog = await loadMonthlyDeclarationFieldMap();
    const entry = (id, value) => {
      const field = catalog.fields.find((item) => item.id === id);
      return [id, { value, type: field.type, feuille: field.feuille, cellule: field.cellule }];
    };
    const xsd = path.join(directory, "declaration.xsd");
    await writeFile(xsd, permissiveDeclarationXsd, "utf8");
    const created = [];
    const declaration = {
      _id: "declaration-1",
      year: 2026,
      month: 10,
      status: "approved",
      anomalies: [],
      tax_calculation_snapshot: { version: 1 },
      recap_snapshot: { total_to_pay: "10.000" },
      field_map_snapshot: {
        values: Object.fromEntries([
          entry("entete.code_declaration.valeur", "0"),
          entry("entete.mois.valeur", 10),
          entry("entete.annee.valeur", 2026),
          entry("entete.raison_sociale.valeur", "Société test"),
          entry("recap.total.total", "10.000"),
        ]),
      },
      async save() { this.saved = true; },
    };
    const documentModel = {
      async create(payload) {
        created.push(payload);
        return { ...payload, _id: `artifact-${created.length}` };
      },
    };

    const result = await generateMonthlyDeclarationArtifacts({
      declaration,
      workspace: { _id: "workspace-1" },
      userId: "user-1",
      xsdPath: xsd,
      documentModel,
    });

    assert.equal(declaration.status, "generated");
    assert.equal(declaration.generation_snapshot.xsd_validated, true);
    assert.equal(declaration.generation_snapshot.reconciled, true);
    assert.equal(declaration.saved, true);
    assert.equal(created.length, 3);
    assert.equal(created[0].file_mime, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.equal(created[1].file_mime, "application/xml");
    assert.equal(created[2].file_mime, "application/pdf");
    assert.equal(created[2].artifact_type, "pdf");
    assert.ok(created.every((item) => Buffer.isBuffer(item.file_data) && item.file_data.length > 0));
    assert.equal(String(result.xlsxDocument._id), "artifact-1");
    assert.equal(String(result.xmlDocument._id), "artifact-2");
    assert.equal(String(result.pdfDocument._id), "artifact-3");
    assert.ok(declaration.generation_snapshot.pdf_page_count > 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("generation fails closed when the official XSD is unavailable", async () => {
  const declaration = {
    status: "approved",
    anomalies: [],
    tax_calculation_snapshot: { version: 1 },
    recap_snapshot: { total_to_pay: "0.000" },
    field_map_snapshot: { values: {} },
  };
  await assert.rejects(
    generateMonthlyDeclarationArtifacts({
      declaration,
      workspace: { _id: "workspace-1" },
      userId: "user-1",
      xsdPath: path.join(tmpdir(), "missing-official-declaration.xsd"),
      documentModel: { create: async () => { throw new Error("must not create an artifact"); } },
    }),
    (error) => error?.code === "XSD_MISSING",
  );
});

test("generation rejects XML that does not satisfy the supplied XSD", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "monthly-generation-invalid-xsd-"));
  try {
    const restrictiveXsd = path.join(directory, "restrictive.xsd");
    await writeFile(restrictiveXsd, `<?xml version="1.0" encoding="UTF-8"?>
<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:tradrly:dgi:declaration-mensuelle:2026" xmlns="urn:tradrly:dgi:declaration-mensuelle:2026" elementFormDefault="qualified">
  <xs:element name="differentRoot" type="xs:string"/>
</xs:schema>`, "utf8");
    const declaration = {
      _id: "declaration-invalid-xsd",
      year: 2026,
      month: 10,
      status: "approved",
      anomalies: [],
      tax_calculation_snapshot: { version: 1 },
      recap_snapshot: { total_to_pay: "0.000" },
      field_map_snapshot: { values: {} },
    };
    await assert.rejects(
      generateMonthlyDeclarationArtifacts({
        declaration,
        workspace: { _id: "workspace-1" },
        userId: "user-1",
        xsdPath: restrictiveXsd,
        documentModel: { create: async () => { throw new Error("must not persist invalid artifacts"); } },
      }),
      (error) => error?.code === "XML_XSD_INVALID",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
