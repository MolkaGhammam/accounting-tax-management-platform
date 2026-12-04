#!/usr/bin/env python3
"""Fill the official monthly declaration XLSX/XML from an immutable field map.

The script deliberately performs no fiscal calculation.  Its only input is the
typed ``field_map_snapshot`` persisted by the server after calculation and
review.  It uses only Python's standard library so generation is reproducible
in the backend runtime and does not rewrite template styles or comments.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path
from xml.etree import ElementTree as ET


SPREADSHEET_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
OFFICE_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PACKAGE_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
DECLARATION_NS = "urn:tradrly:dgi:declaration-mensuelle:2026"
NUMERIC_TYPES = {"decimal", "rate", "unit_rate", "integer"}
DEMO_NOTICE = "DOCUMENT DE DÉMONSTRATION — NON DESTINÉ AU DÉPÔT"
SOURCE_REFERENCE_MAP_PATH = (
    Path(__file__).resolve().parents[3]
    / "knowledge"
    / "declaration_mensuelle_2026"
    / "field_map.json"
)
BUNDLED_REFERENCE_MAP_PATH = (
    Path(__file__).resolve().parents[2]
    / "templates"
    / "monthly-declaration"
    / "field_map.json"
)
REFERENCE_MAP_PATH = SOURCE_REFERENCE_MAP_PATH if SOURCE_REFERENCE_MAP_PATH.is_file() else BUNDLED_REFERENCE_MAP_PATH

ET.register_namespace("x", SPREADSHEET_NS)
ET.register_namespace("r", OFFICE_REL_NS)
ET.register_namespace("", DECLARATION_NS)


def fail(code: str, message: str, **details: object) -> None:
    print(json.dumps({"ok": False, "code": code, "message": message, "details": details}), file=sys.stderr)
    raise SystemExit(2)


def load_snapshot(path: Path) -> tuple[dict, dict]:
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        fail("FIELD_MAP_INVALID", "Le fichier field_map est illisible.", error=str(error))
    values = payload.get("values")
    if not isinstance(values, dict):
        fail("FIELD_MAP_INVALID", "Le field_map doit contenir un objet values.")
    for field_id, entry in values.items():
        if not isinstance(entry, dict) or "value" not in entry:
            fail("FIELD_MAP_INVALID", "Une entrée field_map est invalide.", field_id=field_id)
        if "[]" in field_id:
            fail(
                "REPEATABLE_ROWS_NOT_IMPLEMENTED",
                "Les tableaux répétables doivent être fournis sous forme de lignes typées, jamais comme une valeur scalaire.",
                field_id=field_id,
            )
    tables = payload.get("tables", payload.get("tableaux", {}))
    if not isinstance(tables, dict):
        fail("FIELD_MAP_INVALID", "Les tableaux du field_map doivent Ãªtre un objet.")
    for table_id, rows in tables.items():
        if not isinstance(rows, list):
            fail("FIELD_MAP_INVALID", "Un tableau doit contenir une liste de lignes.", table_id=table_id)
        if any(not isinstance(row, dict) for row in rows):
            fail("FIELD_MAP_INVALID", "Une ligne de tableau est invalide.", table_id=table_id)
    return values, tables


def load_reference_map(path: Path) -> dict:
    try:
        reference = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as error:
        fail("REFERENCE_FIELD_MAP_INVALID", "Le field_map technique officiel est illisible.", path=str(path), error=str(error))
    if not isinstance(reference.get("fields"), dict) or not isinstance(reference.get("groups"), dict):
        fail("REFERENCE_FIELD_MAP_INVALID", "Le field_map technique officiel est incomplet.", path=str(path))
    return reference


def has_value(value: object) -> bool:
    return value not in {None, ""}


def validate_value(value: object, definition: dict, location: str) -> None:
    if not has_value(value):
        return
    field_type = definition.get("type")
    if field_type in NUMERIC_TYPES:
        try:
            Decimal(str(value))
        except (InvalidOperation, ValueError):
            fail("FIELD_MAP_VALUE_INVALID", "Une valeur numÃ©rique est invalide.", location=location, value=value)
    elif field_type == "bool" and not isinstance(value, bool):
        fail("FIELD_MAP_VALUE_INVALID", "Une valeur boolÃ©enne est invalide.", location=location, value=value)
    elif field_type == "enum":
        allowed = definition.get("enum") or definition.get("valeurs") or []
        if isinstance(allowed, str):
            allowed = allowed.split()
        if allowed and str(value) not in allowed:
            fail("FIELD_MAP_VALUE_INVALID", "Une valeur Ã©numÃ©rÃ©e est invalide.", location=location, value=value, allowed=allowed)


def validate_snapshot_against_reference(values: dict, tables: dict, reference: dict) -> None:
    fields = reference["fields"]
    for field_id, entry in values.items():
        definition = fields.get(field_id)
        if definition is None:
            fail("REFERENCE_FIELD_NOT_FOUND", "Un champ du snapshot est absent du field_map officiel.", field_id=field_id)
        if entry.get("feuille") != definition["sheet"] or entry.get("cellule") != definition["cell"]:
            fail(
                "FIELD_MAP_TARGET_MISMATCH",
                "Le snapshot ne cible pas la cellule officielle du field_map.",
                field_id=field_id,
                expected_sheet=definition["sheet"],
                expected_cell=definition["cell"],
                actual_sheet=entry.get("feuille"),
                actual_cell=entry.get("cellule"),
            )
        if entry.get("type") != definition["type"]:
            fail(
                "FIELD_MAP_TYPE_MISMATCH",
                "Le type du snapshot ne correspond pas au field_map officiel.",
                field_id=field_id,
                expected=definition["type"],
                actual=entry.get("type"),
            )
        validate_value(entry["value"], definition, field_id)

    for table_id, rows in tables.items():
        group = reference["groups"].get(table_id)
        if group is None:
            fail("REFERENCE_TABLE_NOT_FOUND", "Un tableau du snapshot est absent du field_map officiel.", table_id=table_id)
        columns = {column["key"]: column for column in group["cols"]}
        for index, row in enumerate(rows, 1):
            if not any(has_value(value) for value in row.values()):
                fail("TABLE_ROW_EMPTY", "Un tableau ne peut pas contenir une ligne vide.", table_id=table_id, row=index)
            for key, value in row.items():
                column = columns.get(key)
                if column is None:
                    fail("REFERENCE_TABLE_COLUMN_NOT_FOUND", "Une colonne de tableau est absente du field_map officiel.", table_id=table_id, column=key)
                validate_value(value, column, f"{table_id}[{index}].{key}")


def workbook_sheet_paths(archive: zipfile.ZipFile) -> dict[str, str]:
    workbook = ET.fromstring(archive.read("xl/workbook.xml"))
    relationships = ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))
    targets = {
        relation.attrib["Id"]: relation.attrib["Target"].lstrip("/")
        for relation in relationships.findall(f"{{{PACKAGE_REL_NS}}}Relationship")
    }
    paths: dict[str, str] = {}
    for sheet in workbook.findall(f".//{{{SPREADSHEET_NS}}}sheet"):
        relation_id = sheet.attrib.get(f"{{{OFFICE_REL_NS}}}id")
        target = targets.get(relation_id or "")
        if target:
            paths[sheet.attrib["name"]] = target
    return paths


def visibility_updated_workbook(archive: zipfile.ZipFile, active_sheets: set[str]) -> bytes:
    root = ET.fromstring(archive.read("xl/workbook.xml"))
    sheets = root.findall(f".//{{{SPREADSHEET_NS}}}sheet")
    first_active = 0
    for index, sheet in enumerate(sheets):
        if sheet.attrib.get("name") in active_sheets:
            sheet.attrib["state"] = "visible"
            if first_active == 0:
                first_active = index
        else:
            # The spreadsheet template keeps a fixed technical workbook.  Hiding
            # unused pages yields the variable official filing view without
            # breaking styles, comments or workbook relationships.
            sheet.attrib["state"] = "hidden"
    workbook_view = root.find(f".//{{{SPREADSHEET_NS}}}workbookView")
    if workbook_view is not None:
        workbook_view.set("activeTab", str(first_active))
        workbook_view.set("firstSheet", str(first_active))
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def column_number(cell_ref: str) -> int:
    column = "".join(character for character in cell_ref if character.isalpha()).upper()
    number = 0
    for character in column:
        number = number * 26 + ord(character) - ord("A") + 1
    return number


def set_cell_value(sheet_root: ET.Element, cell_ref: str, entry: dict) -> None:
    cell = sheet_root.find(f".//{{{SPREADSHEET_NS}}}c[@r='{cell_ref}']")
    if cell is None:
        row_number = "".join(character for character in cell_ref if character.isdigit())
        sheet_data = sheet_root.find(f"{{{SPREADSHEET_NS}}}sheetData")
        if sheet_data is None:
            fail("XLSX_TEMPLATE_INVALID", "La feuille XLSX ne contient pas sheetData.", cell=cell_ref)
        row = sheet_data.find(f"{{{SPREADSHEET_NS}}}row[@r='{row_number}']")
        if row is None:
            row = ET.Element(f"{{{SPREADSHEET_NS}}}row", {"r": row_number})
            sheet_data.append(row)
        cell = ET.Element(f"{{{SPREADSHEET_NS}}}c", {"r": cell_ref})
        wanted_column = column_number(cell_ref)
        inserted = False
        for index, sibling in enumerate(list(row)):
            if sibling.tag == f"{{{SPREADSHEET_NS}}}c" and column_number(sibling.attrib.get("r", "A1")) > wanted_column:
                row.insert(index, cell)
                inserted = True
                break
        if not inserted:
            row.append(cell)

    for child in list(cell):
        if child.tag in {
            f"{{{SPREADSHEET_NS}}}f",
            f"{{{SPREADSHEET_NS}}}v",
            f"{{{SPREADSHEET_NS}}}is",
        }:
            cell.remove(child)

    value = entry["value"]
    field_type = entry.get("type")
    if field_type == "bool":
        cell.attrib["t"] = "b"
        ET.SubElement(cell, f"{{{SPREADSHEET_NS}}}v").text = "1" if value is True else "0"
    elif field_type in {"decimal", "rate", "unit_rate", "integer"}:
        cell.attrib["t"] = "n"
        ET.SubElement(cell, f"{{{SPREADSHEET_NS}}}v").text = str(value)
    else:
        cell.attrib["t"] = "inlineStr"
        inline = ET.SubElement(cell, f"{{{SPREADSHEET_NS}}}is")
        text = ET.SubElement(inline, f"{{{SPREADSHEET_NS}}}t")
        text.text = str(value)


def configure_print_layout(root: ET.Element, demo: bool, footer_text: str) -> None:
    """Apply portable A4/fit-to-page settings consumed by Excel and LibreOffice."""
    sheet_pr = root.find(f"{{{SPREADSHEET_NS}}}sheetPr")
    if sheet_pr is None:
        sheet_pr = ET.Element(f"{{{SPREADSHEET_NS}}}sheetPr")
        root.insert(0, sheet_pr)
    page_setup_pr = sheet_pr.find(f"{{{SPREADSHEET_NS}}}pageSetUpPr")
    if page_setup_pr is None:
        page_setup_pr = ET.SubElement(sheet_pr, f"{{{SPREADSHEET_NS}}}pageSetUpPr")
    page_setup_pr.set("fitToPage", "1")

    for tag in ("printOptions", "pageMargins", "pageSetup", "headerFooter"):
        existing = root.find(f"{{{SPREADSHEET_NS}}}{tag}")
        if existing is not None:
            root.remove(existing)
    print_nodes = [
        ET.Element(f"{{{SPREADSHEET_NS}}}printOptions", {
            "horizontalCentered": "1", "verticalCentered": "0",
        }),
        ET.Element(f"{{{SPREADSHEET_NS}}}pageMargins", {
            "left": "0.25", "right": "0.25", "top": "0.55", "bottom": "0.45",
            "header": "0.2", "footer": "0.2",
        }),
        ET.Element(f"{{{SPREADSHEET_NS}}}pageSetup", {
            "paperSize": "9", "orientation": "landscape", "fitToWidth": "1", "fitToHeight": "0",
        }),
    ]
    if demo or footer_text:
        header_footer = ET.Element(f"{{{SPREADSHEET_NS}}}headerFooter")
        if demo:
            ET.SubElement(header_footer, f"{{{SPREADSHEET_NS}}}oddHeader").text = f"&C&B{DEMO_NOTICE}"
        if footer_text:
            ET.SubElement(header_footer, f"{{{SPREADSHEET_NS}}}oddFooter").text = f"&C{footer_text}"
        print_nodes.append(header_footer)
    trailing_tags = {
        f"{{{SPREADSHEET_NS}}}rowBreaks", f"{{{SPREADSHEET_NS}}}colBreaks",
        f"{{{SPREADSHEET_NS}}}customProperties", f"{{{SPREADSHEET_NS}}}cellWatches",
        f"{{{SPREADSHEET_NS}}}ignoredErrors", f"{{{SPREADSHEET_NS}}}smartTags",
        f"{{{SPREADSHEET_NS}}}drawing", f"{{{SPREADSHEET_NS}}}legacyDrawing",
        f"{{{SPREADSHEET_NS}}}legacyDrawingHF", f"{{{SPREADSHEET_NS}}}picture",
        f"{{{SPREADSHEET_NS}}}oleObjects", f"{{{SPREADSHEET_NS}}}controls",
        f"{{{SPREADSHEET_NS}}}webPublishItems", f"{{{SPREADSHEET_NS}}}tableParts",
        f"{{{SPREADSHEET_NS}}}extLst",
    }
    insertion = next((index for index, child in enumerate(list(root)) if child.tag in trailing_tags), len(root))
    for offset, node in enumerate(print_nodes):
        root.insert(insertion + offset, node)


def hide_empty_business_rows(root: ET.Element, worksheet: str, values: dict, reference: dict) -> None:
    """Hide catalogue rows having no supplied value, while preserving headers and totals."""
    if worksheet in {"00_Entete", "13_Paiement"}:
        return
    by_row: dict[int, list[str]] = {}
    for field_id, definition in reference["fields"].items():
        if definition.get("sheet") != worksheet:
            continue
        row_number = int("".join(character for character in definition["cell"] if character.isdigit()))
        by_row.setdefault(row_number, []).append(field_id)
    if not by_row:
        return
    supplied = {field_id for field_id, entry in values.items() if has_value(entry.get("value"))}
    last_row = max(by_row)
    sheet_data = root.find(f"{{{SPREADSHEET_NS}}}sheetData")
    if sheet_data is None:
        return
    for row_number, field_ids in by_row.items():
        if row_number == last_row or any(field_id in supplied for field_id in field_ids):
            continue
        row = sheet_data.find(f"{{{SPREADSHEET_NS}}}row[@r='{row_number}']")
        if row is not None:
            row.set("hidden", "1")


def write_xlsx(template: Path, output: Path, values: dict, tables: dict, reference: dict, demo: bool = False) -> None:
    if not template.is_file():
        fail("XLSX_TEMPLATE_MISSING", "Le modèle XLSX est introuvable.", path=str(template))
    try:
        with zipfile.ZipFile(template, "r") as archive:
            worksheet_paths = workbook_sheet_paths(archive)
            changed: dict[str, bytes] = {}
            grouped: dict[str, list[tuple[str, dict]]] = {}
            for field_id, entry in values.items():
                worksheet = entry.get("feuille")
                cell = entry.get("cellule")
                if not worksheet or not cell:
                    fail("FIELD_MAP_INVALID", "Une entrée field_map n'a pas de feuille/cellule.", field_id=field_id)
                grouped.setdefault(worksheet, []).append((cell, entry))
            month_names = ["", "janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"]
            month = int(values.get("entete.mois.valeur", {}).get("value", 0) or 0)
            year = values.get("entete.annee.valeur", {}).get("value", "")
            total = values.get("recap.total.total", {}).get("value", "")
            period_text = f"Période : {month_names[month]} {year}" if 1 <= month <= 12 and year else ""
            total_text = f"Total : {total} TND" if has_value(total) else ""
            footer_text = " | ".join(part for part in (period_text, total_text) if part)

            for worksheet, entries in grouped.items():
                sheet_path = worksheet_paths.get(worksheet)
                if not sheet_path:
                    fail("XLSX_FIELD_SHEET_NOT_FOUND", "La feuille référencée par le field_map est absente du modèle.", worksheet=worksheet)
                root = ET.fromstring(archive.read(sheet_path))
                for cell, entry in entries:
                    set_cell_value(root, cell, entry)
                hide_empty_business_rows(root, worksheet, values, reference)
                configure_print_layout(root, demo, footer_text)
                changed[sheet_path] = ET.tostring(root, encoding="utf-8", xml_declaration=True)

            for table_id, rows in tables.items():
                if not rows:
                    continue
                group = reference["groups"][table_id]
                worksheet = group["sheet"]
                sheet_path = worksheet_paths.get(worksheet)
                if not sheet_path:
                    fail("XLSX_FIELD_SHEET_NOT_FOUND", "La feuille rÃ©fÃ©rencÃ©e par le tableau est absente du modÃ¨le.", worksheet=worksheet)
                root = ET.fromstring(archive.read(sheet_path))
                first_row = group["first_row"]
                columns = group["cols"]
                for index, row in enumerate(rows):
                    for column in columns:
                        value = row.get(column["key"])
                        if not has_value(value):
                            continue
                        set_cell_value(
                            root,
                            f'{column["letter"]}{first_row + index}',
                            {"value": value, "type": column["type"]},
                        )

                total_row = first_row + len(rows)
                set_cell_value(root, f'{columns[0]["letter"]}{total_row}', {"value": "TOTAL", "type": "text"})
                for column in columns:
                    if column["type"] != "decimal":
                        continue
                    total = sum(
                        (Decimal(str(row[column["key"]])) for row in rows if has_value(row.get(column["key"]))),
                        Decimal(0),
                    )
                    set_cell_value(
                        root,
                        f'{column["letter"]}{total_row}',
                        {"value": str(total), "type": "decimal"},
                    )
                changed[sheet_path] = ET.tostring(root, encoding="utf-8", xml_declaration=True)

            active_sheets = set(grouped) | {
                reference["groups"][table_id]["sheet"]
                for table_id, rows in tables.items()
                if rows
            } | {"00_Entete", "12_Recapitulatif", "13_Paiement"}
            changed["xl/workbook.xml"] = visibility_updated_workbook(archive, active_sheets)

            # Always-included pages may have no mapped value but still need the
            # same predictable print setup as the fiscal section pages.
            for worksheet in active_sheets:
                sheet_path = worksheet_paths.get(worksheet)
                if not sheet_path or sheet_path in changed:
                    continue
                root = ET.fromstring(archive.read(sheet_path))
                hide_empty_business_rows(root, worksheet, values, reference)
                configure_print_layout(root, demo, footer_text)
                changed[sheet_path] = ET.tostring(root, encoding="utf-8", xml_declaration=True)

            output.parent.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as written:
                for item in archive.infolist():
                    written.writestr(item, changed.get(item.filename, archive.read(item.filename)))
    except zipfile.BadZipFile as error:
        fail("XLSX_TEMPLATE_INVALID", "Le modèle XLSX n'est pas une archive valide.", error=str(error))


def xml_value(value: object) -> str | None:
    if value is False:
        return None
    if value is True:
        return "X"
    return str(value)


def write_xml(template: Path, output: Path, values: dict, tables: dict, reference: dict) -> None:
    if not template.is_file():
        fail("XML_TEMPLATE_MISSING", "Le modèle XML est introuvable.", path=str(template))
    try:
        tree = ET.parse(template)
    except ET.ParseError as error:
        fail("XML_TEMPLATE_INVALID", "Le modèle XML est invalide.", error=str(error))
    root = tree.getroot()
    champs = {champ.attrib.get("id"): champ for champ in root.findall(f".//{{{DECLARATION_NS}}}champ")}
    for field_id, entry in values.items():
        champ = champs.get(field_id)
        if champ is None:
            fail("XML_FIELD_NOT_FOUND", "Un identifiant field_map est absent du modèle XML.", field_id=field_id)
        champ.attrib.pop("valeur", None)
        champ.text = xml_value(entry["value"])

    # The official template expressly permits omitting empty sections and rows.
    # Header, recap and payment are retained when flagged as always included.
    for section in list(root.findall(f"{{{DECLARATION_NS}}}section")):
        always = section.attrib.get("toujoursIncluse") == "true"
        for table in list(section.findall(f"{{{DECLARATION_NS}}}tableau")):
            table_id = table.attrib.get("id")
            rows = tables.get(table_id, [])
            if not rows:
                section.remove(table)
                continue
            group = reference["groups"][table_id]
            table.attrib.clear()
            table.set("id", table_id)
            for child in list(table):
                table.remove(child)
            xml_rows = ET.SubElement(table, f"{{{DECLARATION_NS}}}lignes")
            for index, row in enumerate(rows, 1):
                xml_row = ET.SubElement(xml_rows, f"{{{DECLARATION_NS}}}ligne", {"n": str(index)})
                for column in group["cols"]:
                    value = row.get(column["key"])
                    if has_value(value):
                        cell = ET.SubElement(xml_row, f"{{{DECLARATION_NS}}}cellule", {"cle": column["key"]})
                        cell.text = str(value)
        for line in list(section.findall(f"{{{DECLARATION_NS}}}ligne")):
            for champ in list(line.findall(f"{{{DECLARATION_NS}}}champ")):
                if not has_value(champ.text):
                    line.remove(champ)
            if not line.findall(f"{{{DECLARATION_NS}}}champ"):
                section.remove(line)
        if not always and not section.findall(f"{{{DECLARATION_NS}}}ligne") and not section.findall(f"{{{DECLARATION_NS}}}tableau"):
            root.remove(section)

    root.set("nombreSections", str(len(root.findall(f"{{{DECLARATION_NS}}}section"))))
    output.parent.mkdir(parents=True, exist_ok=True)
    ET.indent(tree, space="  ")
    tree.write(output, encoding="utf-8", xml_declaration=True)


def validate_xml(xml_output: Path, xsd: Path | None) -> bool:
    if xsd is None:
        return False
    if not xsd.is_file():
        fail("XSD_MISSING", "Le schéma XSD de la déclaration est introuvable.", path=str(xsd))
    executable = shutil.which("xmllint")
    if executable is None:
        fail("XSD_VALIDATOR_UNAVAILABLE", "xmllint est requis pour valider l'XML contre le XSD.")
    completed = subprocess.run(
        [executable, "--noout", "--schema", str(xsd), str(xml_output)],
        capture_output=True,
        text=True,
        check=False,
    )
    if completed.returncode != 0:
        fail("XML_XSD_INVALID", "L'XML généré ne valide pas le XSD.", stderr=completed.stderr.strip())
    return True


def cell_text(cell: ET.Element, field_type: str) -> str | None:
    if field_type == "bool":
        value = cell.find(f"{{{SPREADSHEET_NS}}}v")
        return None if value is None else ("true" if value.text == "1" else "false")
    if field_type in {"decimal", "rate", "unit_rate", "integer"}:
        value = cell.find(f"{{{SPREADSHEET_NS}}}v")
        return None if value is None else value.text
    text = cell.find(f".//{{{SPREADSHEET_NS}}}t")
    return None if text is None else text.text


def normalise_value(value: object) -> str:
    if value is True:
        return "true"
    if value is False:
        return "false"
    return str(value)


def reconcile_legacy_outputs(xlsx: Path, xml: Path, values: dict) -> None:
    try:
        xml_root = ET.parse(xml).getroot()
    except ET.ParseError as error:
        fail("XML_GENERATION_INVALID", "L'XML généré est illisible.", error=str(error))
    xml_values = {
        champ.attrib.get("id"): champ.attrib.get("valeur")
        for champ in xml_root.findall(f".//{{{DECLARATION_NS}}}champ")
    }
    try:
        with zipfile.ZipFile(xlsx, "r") as archive:
            sheet_paths = workbook_sheet_paths(archive)
            parsed_sheets: dict[str, ET.Element] = {}
            for field_id, entry in values.items():
                expected = normalise_value(entry["value"])
                if xml_values.get(field_id) != expected:
                    fail("XML_RECONCILIATION_FAILED", "Une valeur XML diffère du field_map.", field_id=field_id, expected=expected, actual=xml_values.get(field_id))
                sheet = entry["feuille"]
                if sheet not in parsed_sheets:
                    parsed_sheets[sheet] = ET.fromstring(archive.read(sheet_paths[sheet]))
                cell = parsed_sheets[sheet].find(f".//{{{SPREADSHEET_NS}}}c[@r='{entry['cellule']}']")
                actual = None if cell is None else cell_text(cell, entry.get("type", "text"))
                if actual != expected:
                    fail("XLSX_RECONCILIATION_FAILED", "Une valeur XLSX diffère du field_map.", field_id=field_id, expected=expected, actual=actual)
    except zipfile.BadZipFile as error:
        fail("XLSX_GENERATION_INVALID", "Le XLSX généré est illisible.", error=str(error))


def reconcile_outputs(xlsx: Path, xml: Path, values: dict, tables: dict, reference: dict) -> None:
    try:
        xml_root = ET.parse(xml).getroot()
    except ET.ParseError as error:
        fail("XML_GENERATION_INVALID", "Le XML gÃ©nÃ©rÃ© est illisible.", error=str(error))

    xml_values = {
        champ.attrib.get("id"): champ.text
        for champ in xml_root.findall(f".//{{{DECLARATION_NS}}}champ")
    }
    active_sections = {
        reference["fields"][field_id]["section"]
        for field_id, entry in values.items()
        if xml_value(entry["value"]) is not None
    } | {
        reference["groups"][table_id]["section"]
        for table_id, rows in tables.items()
        if rows
    }
    expected_sections = [
        section["id"]
        for section in reference.get("sections", [])
        if section.get("toujours_inclus") or section["id"] in active_sections
    ]
    actual_sections = [section.attrib.get("id") for section in xml_root.findall(f"{{{DECLARATION_NS}}}section")]
    if actual_sections != expected_sections:
        fail(
            "XML_SECTION_RECONCILIATION_FAILED",
            "Les sections XML ne correspondent pas aux seules sections applicables du field_map.",
            expected=expected_sections,
            actual=actual_sections,
        )

    for table_id, expected_rows in tables.items():
        actual_table = xml_root.find(f".//{{{DECLARATION_NS}}}tableau[@id='{table_id}']")
        if expected_rows and actual_table is None:
            fail("XML_TABLE_RECONCILIATION_FAILED", "Un tableau rempli manque dans le XML.", table_id=table_id)
        if not expected_rows:
            continue
        actual_rows = actual_table.findall(f"{{{DECLARATION_NS}}}lignes/{{{DECLARATION_NS}}}ligne")
        if len(actual_rows) != len(expected_rows):
            fail("XML_TABLE_RECONCILIATION_FAILED", "Le XML contient un nombre incorrect de lignes rÃ©pÃ©tables.", table_id=table_id, expected=len(expected_rows), actual=len(actual_rows))
        for index, (expected_row, actual_row) in enumerate(zip(expected_rows, actual_rows), 1):
            actual_cells = {
                cell.attrib.get("cle"): cell.text
                for cell in actual_row.findall(f"{{{DECLARATION_NS}}}cellule")
            }
            expected_cells = {
                key: str(value)
                for key, value in expected_row.items()
                if has_value(value)
            }
            if actual_cells != expected_cells:
                fail(
                    "XML_TABLE_RECONCILIATION_FAILED",
                    "Une ligne rÃ©pÃ©table XML diffÃ¨re du field_map.",
                    table_id=table_id,
                    row=index,
                    expected=expected_cells,
                    actual=actual_cells,
                )

    try:
        with zipfile.ZipFile(xlsx, "r") as archive:
            sheet_paths = workbook_sheet_paths(archive)
            parsed_sheets: dict[str, ET.Element] = {}
            for field_id, entry in values.items():
                expected = normalise_value(entry["value"])
                expected_xml = xml_value(entry["value"])
                if xml_values.get(field_id) != expected_xml:
                    fail("XML_RECONCILIATION_FAILED", "Une valeur XML diffÃ¨re du field_map.", field_id=field_id, expected=expected_xml, actual=xml_values.get(field_id))
                sheet = entry["feuille"]
                if sheet not in parsed_sheets:
                    parsed_sheets[sheet] = ET.fromstring(archive.read(sheet_paths[sheet]))
                cell = parsed_sheets[sheet].find(f".//{{{SPREADSHEET_NS}}}c[@r='{entry['cellule']}']")
                actual = None if cell is None else cell_text(cell, entry.get("type", "text"))
                if actual != expected:
                    fail("XLSX_RECONCILIATION_FAILED", "Une valeur XLSX diffÃ¨re du field_map.", field_id=field_id, expected=expected, actual=actual)

            for table_id, rows in tables.items():
                if not rows:
                    continue
                group = reference["groups"][table_id]
                sheet = group["sheet"]
                if sheet not in parsed_sheets:
                    parsed_sheets[sheet] = ET.fromstring(archive.read(sheet_paths[sheet]))
                root = parsed_sheets[sheet]
                for index, row in enumerate(rows):
                    for column in group["cols"]:
                        value = row.get(column["key"])
                        if not has_value(value):
                            continue
                        cell = root.find(f".//{{{SPREADSHEET_NS}}}c[@r='{column['letter']}{group['first_row'] + index}']")
                        actual = None if cell is None else cell_text(cell, column["type"])
                        expected = normalise_value(value)
                        if actual != expected:
                            fail("XLSX_TABLE_RECONCILIATION_FAILED", "Une cellule rÃ©pÃ©table XLSX diffÃ¨re du field_map.", table_id=table_id, row=index + 1, column=column["key"], expected=expected, actual=actual)

                total_row = group["first_row"] + len(rows)
                total_label = root.find(f".//{{{SPREADSHEET_NS}}}c[@r='{group['cols'][0]['letter']}{total_row}']")
                if total_label is None or cell_text(total_label, "text") != "TOTAL":
                    fail("XLSX_TABLE_TOTAL_MISSING", "La ligne TOTAL du tableau rÃ©pÃ©table est absente.", table_id=table_id)

            workbook = ET.fromstring(archive.read("xl/workbook.xml"))
            active_sheets = {entry["feuille"] for entry in values.values()} | {
                reference["groups"][table_id]["sheet"]
                for table_id, rows in tables.items()
                if rows
            } | {"00_Entete", "12_Recapitulatif", "13_Paiement"}
            for sheet in workbook.findall(f".//{{{SPREADSHEET_NS}}}sheet"):
                actual_state = sheet.attrib.get("state", "visible")
                expected_state = "visible" if sheet.attrib.get("name") in active_sheets else "hidden"
                if actual_state != expected_state:
                    fail("XLSX_SECTION_RECONCILIATION_FAILED", "La visibilitÃ© des feuilles XLSX ne correspond pas aux sections applicables.", sheet=sheet.attrib.get("name"), expected=expected_state, actual=actual_state)
    except zipfile.BadZipFile as error:
        fail("XLSX_GENERATION_INVALID", "Le XLSX gÃ©nÃ©rÃ© est illisible.", error=str(error))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--field-map", required=True, type=Path)
    parser.add_argument("--xlsx-template", required=True, type=Path)
    parser.add_argument("--xml-template", required=True, type=Path)
    parser.add_argument("--xlsx-output", required=True, type=Path)
    parser.add_argument("--xml-output", required=True, type=Path)
    parser.add_argument("--xsd", type=Path)
    parser.add_argument("--reference-map", type=Path, default=REFERENCE_MAP_PATH)
    parser.add_argument("--demo", action="store_true")
    arguments = parser.parse_args()

    values, tables = load_snapshot(arguments.field_map)
    reference = load_reference_map(arguments.reference_map)
    validate_snapshot_against_reference(values, tables, reference)
    write_xlsx(arguments.xlsx_template, arguments.xlsx_output, values, tables, reference, arguments.demo)
    write_xml(arguments.xml_template, arguments.xml_output, values, tables, reference)
    xsd_validated = validate_xml(arguments.xml_output, arguments.xsd)
    reconcile_outputs(arguments.xlsx_output, arguments.xml_output, values, tables, reference)
    print(json.dumps({
        "ok": True,
        "xlsx": str(arguments.xlsx_output),
        "xml": str(arguments.xml_output),
        "xsd_validated": xsd_validated,
        "reconciled": True,
        "field_count": len(values),
        "table_row_count": sum(len(rows) for rows in tables.values()),
    }))


if __name__ == "__main__":
    main()
