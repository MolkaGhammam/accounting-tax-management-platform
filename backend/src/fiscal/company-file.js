import {
  CompanyEstablishment,
  OpeningBalance,
  TaxProfileVersion,
  WorkspaceClient,
} from "../models/index.js";
import { isCategoryCode, isLegalForm, isVatCode, isWithholdingCode } from "./company-catalog.js";

const MONEY = /^\d+(\.\d{1,3})?$/;

function filled(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function moneyOrNull(value) {
  if (value == null || value === "") return null;
  const text = String(value).trim().replace(",", ".");
  if (!MONEY.test(text)) return null;
  return text.includes(".") ? text.padEnd(text.indexOf(".") + 4, "0").slice(0, text.indexOf(".") + 4) : `${text}.000`;
}

function isZeroMoney(value) {
  return moneyOrNull(value) === "0.000";
}

export function profileFromBody(body = {}) {
  const codes = Array.isArray(body.withholding_codes)
    ? body.withholding_codes.filter((code) => isWithholdingCode(code))
    : [];
  return {
    taxpayer_kind: body.taxpayer_kind === "physical" ? "physical" : body.taxpayer_kind === "moral" ? "moral" : null,
    fiscal_regime: body.fiscal_regime === "reel" || body.fiscal_regime === "forfaitaire" ? body.fiscal_regime : null,
    vat_status: ["subject", "not_subject", "partial", "unknown"].includes(body.vat_status) ? body.vat_status : "unknown",
    prorata_current: moneyOrNull(body.prorata_current),
    prorata_previous: moneyOrNull(body.prorata_previous),
    withholding_collector: Boolean(body.withholding_collector),
    withholding_codes: codes,
    tfp_applicable: Boolean(body.tfp_applicable),
    tfp_activity_category: filled(body.tfp_activity_category) ? String(body.tfp_activity_category).trim() : null,
    tfp_exemption_ref: filled(body.tfp_exemption_ref) ? String(body.tfp_exemption_ref).trim() : null,
    foprolos_applicable: Boolean(body.foprolos_applicable),
    tcl_method: ["turnover", "admin_price", "income_tax"].includes(body.tcl_method) ? body.tcl_method : null,
    hotel_applicable: Boolean(body.hotel_applicable),
    hotel_allocation_status: "RULE_UNCONFIRMED",
    license_applicable: Boolean(body.license_applicable),
    stamp_applicable: Boolean(body.stamp_applicable),
    consumption_applicable: Boolean(body.consumption_applicable),
    coverage: "partial",
  };
}

export function identityFiscalFields(body = {}) {
  const fields = {};
  const assign = (key, max = 180) => {
    if (body[key] === undefined) return;
    const value = body[key] == null ? "" : String(body[key]).trim();
    fields[key] = value ? value.slice(0, max) : null;
  };
  assign("vat_code", 8);
  assign("category_code", 8);
  assign("address_street", 240);
  assign("postal_code", 12);
  assign("city", 80);
  assign("governorate", 80);
  assign("activity_label", 180);
  assign("activity_code", 40);
  assign("activity_start_date", 40);
  assign("activity_end_date", 40);
  assign("follow_up_start", 7);
  assign("rne_number", 40);
  assign("prorata_current", 16);
  assign("prorata_previous", 16);
  assign("tfp_activity_category", 40);
  assign("tfp_exemption_ref", 180);
  if (body.taxpayer_kind === "moral" || body.taxpayer_kind === "physical" || body.taxpayer_kind === null) {
    fields.taxpayer_kind = body.taxpayer_kind;
  }
  if (body.fiscal_regime === "reel" || body.fiscal_regime === "forfaitaire" || body.fiscal_regime === null || body.fiscal_regime === "") {
    fields.fiscal_regime = body.fiscal_regime || null;
  }
  if (body.withholding_collector !== undefined) fields.withholding_collector = Boolean(body.withholding_collector);
  if (body.withholding_codes !== undefined) {
    fields.withholding_codes = Array.isArray(body.withholding_codes)
      ? body.withholding_codes.filter((code) => isWithholdingCode(code))
      : [];
  }
  for (const key of [
    "tfp_applicable",
    "foprolos_applicable",
    "hotel_applicable",
    "license_applicable",
    "stamp_applicable",
    "consumption_applicable",
  ]) {
    if (body[key] !== undefined) fields[key] = Boolean(body[key]);
  }
  if (body.tcl_method !== undefined) {
    fields.tcl_method = ["turnover", "admin_price", "income_tax"].includes(body.tcl_method) ? body.tcl_method : null;
  }
  if (body.hotel_applicable) fields.hotel_allocation_status = "RULE_UNCONFIRMED";
  if (fields.vat_code && !isVatCode(fields.vat_code)) fields.vat_code = null;
  if (fields.category_code && !isCategoryCode(fields.category_code)) fields.category_code = null;
  // Code carte drives statut: A=assujetti, P=partiel, B/N=non assujetti
  if (fields.vat_code === "A") fields.vat_status = "subject";
  else if (fields.vat_code === "P") fields.vat_status = "partial";
  else if (fields.vat_code === "B" || fields.vat_code === "N") fields.vat_status = "not_subject";
  else if (body.vat_status === "subject") fields.vat_code = fields.vat_code || "A";
  else if (body.vat_status === "partial") fields.vat_code = fields.vat_code || "P";
  else if (body.vat_status === "not_subject") fields.vat_code = fields.vat_code || "B";
  if (body.legal_form && isLegalForm(body.legal_form)) fields.legal_form = body.legal_form;
  if (fields.prorata_current) fields.prorata_current = moneyOrNull(fields.prorata_current);
  if (fields.prorata_previous) fields.prorata_previous = moneyOrNull(fields.prorata_previous);
  return fields;
}

function mapDoc(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    ...item,
    _id: undefined,
    user_id: item.user_id?.toString?.() ?? item.user_id,
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    approved_by: item.approved_by?.toString?.() ?? item.approved_by ?? null,
    approved_at: item.approved_at?.toISOString?.() ?? item.approved_at ?? null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at,
  };
}

export async function loadCompanyFiscal(userId, workspaceId) {
  const [profile, establishments, opening] = await Promise.all([
    TaxProfileVersion.findOne({ user_id: userId, workspace_id: workspaceId }).sort({ created_at: -1 }).lean(),
    CompanyEstablishment.find({ user_id: userId, workspace_id: workspaceId }).sort({ code: 1 }).lean(),
    OpeningBalance.findOne({ user_id: userId, workspace_id: workspaceId }).lean(),
  ]);
  return {
    tax_profile: mapDoc(profile),
    establishments: establishments.map(mapDoc),
    opening_balance: mapDoc(opening),
  };
}

export async function saveCompanyFiscal(userId, workspace, body) {
  const source = { ...body, ...(body.tax_profile || {}) };
  const profileFields = profileFromBody(source);
  const validFrom = filled(body.activity_start_date)
    ? String(body.activity_start_date).slice(0, 10)
    : filled(source.valid_from)
      ? String(source.valid_from).slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const existing = await TaxProfileVersion.findOne({
    user_id: userId,
    workspace_id: workspace._id,
    status: "draft",
  });
  if (existing && workspace.fiscal_status !== "active") {
    Object.assign(existing, profileFields, { valid_from: validFrom });
    await existing.save();
  } else if (!existing) {
    await TaxProfileVersion.create({
      ...profileFields,
      user_id: userId,
      workspace_id: workspace._id,
      valid_from: validFrom,
      status: "draft",
    });
  }

  if (Array.isArray(body.establishments)) {
    await CompanyEstablishment.deleteMany({ user_id: userId, workspace_id: workspace._id });
    const rows = body.establishments
      .filter((row) => filled(row?.name))
      .map((row, index) => ({
        user_id: userId,
        workspace_id: workspace._id,
        code: Number.isFinite(Number(row.code)) ? Number(row.code) : index,
        name: String(row.name).trim().slice(0, 180),
        street: filled(row.street) ? String(row.street).trim() : null,
        postal_code: filled(row.postal_code) ? String(row.postal_code).trim() : null,
        city: filled(row.city) ? String(row.city).trim() : null,
        governorate: filled(row.governorate) ? String(row.governorate).trim() : null,
        municipality: filled(row.municipality) ? String(row.municipality).trim() : null,
        activity_start: filled(row.activity_start) ? String(row.activity_start).trim() : null,
        activity_end: filled(row.activity_end) ? String(row.activity_end).trim() : null,
        built_surface: moneyOrNull(row.built_surface),
        unbuilt_surface: moneyOrNull(row.unbuilt_surface),
        hotel_class: filled(row.hotel_class) ? String(row.hotel_class).trim() : null,
        license_cat1: Number(row.license_cat1) || 0,
        license_cat2: Number(row.license_cat2) || 0,
        license_cat3: Number(row.license_cat3) || 0,
        is_quarry: Boolean(row.is_quarry),
      }));
    if (rows.length) await CompanyEstablishment.insertMany(rows);
  }

  if (body.opening_balance) {
    const opening = body.opening_balance;
    await OpeningBalance.findOneAndUpdate(
      { user_id: userId, workspace_id: workspace._id },
      {
        $set: {
          user_id: userId,
          workspace_id: workspace._id,
          period: filled(opening.period) ? String(opening.period).trim().slice(0, 7) : null,
          reference: filled(opening.reference) ? String(opening.reference).trim() : null,
          vat_credit: moneyOrNull(opening.vat_credit) || "0.000",
          vat_credit_confirmed_zero: Boolean(opening.vat_credit_confirmed_zero),
          tfp_balance: moneyOrNull(opening.tfp_balance) || "0.000",
          tfp_confirmed_zero: Boolean(opening.tfp_confirmed_zero),
          tcl_cumulative: moneyOrNull(opening.tcl_cumulative) || "0.000",
          tcl_confirmed_zero: Boolean(opening.tcl_confirmed_zero),
          proof_note: filled(opening.proof_note) ? String(opening.proof_note).trim() : null,
        },
      },
      { upsert: true, new: true },
    );
  }

  return loadCompanyFiscal(userId, workspace._id);
}

function balanceBlock(amount, confirmed, proof, code) {
  const money = moneyOrNull(amount) || "0.000";
  if (isZeroMoney(money)) {
    return confirmed ? null : `${code}_ZERO_NOT_CONFIRMED`;
  }
  return filled(proof) ? null : `${code}_PROOF_REQUIRED`;
}

export function activationBlockers(client, fiscal) {
  const blockers = [];
  if (client.kind !== "company") blockers.push("KIND_NOT_COMPANY");
  if (!filled(client.name)) blockers.push("NAME_REQUIRED");
  if (!filled(client.matricule_fiscal)) blockers.push("MATRICULE_REQUIRED");
  if (!isVatCode(client.vat_code)) blockers.push("VAT_CODE_REQUIRED");
  if (!isCategoryCode(client.category_code)) blockers.push("CATEGORY_CODE_REQUIRED");
  if (!isLegalForm(client.legal_form)) blockers.push("LEGAL_FORM_REQUIRED");
  if (client.taxpayer_kind !== "moral" && client.taxpayer_kind !== "physical") blockers.push("TAXPAYER_KIND_REQUIRED");
  if (client.fiscal_regime !== "reel" && client.fiscal_regime !== "forfaitaire") blockers.push("FISCAL_REGIME_REQUIRED");
  if (!filled(client.activity_label)) blockers.push("ACTIVITY_REQUIRED");
  if (!filled(client.address_street) || !filled(client.postal_code) || !filled(client.city)) {
    blockers.push("ADDRESS_REQUIRED");
  }
  if (!filled(client.activity_start_date)) blockers.push("ACTIVITY_START_REQUIRED");
  if (!["subject", "not_subject", "partial"].includes(client.vat_status)) blockers.push("VAT_STATUS_REQUIRED");
  if (client.vat_status === "partial" && !filled(client.prorata_current)) blockers.push("PRORATA_REQUIRED");
  if (client.tfp_applicable && !filled(client.tfp_activity_category)) blockers.push("TFP_CATEGORY_REQUIRED");
  const establishments = fiscal.establishments || [];
  if (!establishments.some((item) => item.code === 0)) blockers.push("HEAD_OFFICE_REQUIRED");
  if ((client.tcl_method || client.hotel_applicable) && establishments.some((item) => !filled(item.municipality))) {
    blockers.push("MUNICIPALITY_REQUIRED");
  }
  const opening = fiscal.opening_balance;
  if (!opening || !filled(opening.period)) blockers.push("OPENING_PERIOD_REQUIRED");
  else {
    for (const code of [
      balanceBlock(opening.vat_credit, opening.vat_credit_confirmed_zero, opening.proof_note, "VAT"),
      balanceBlock(opening.tfp_balance, opening.tfp_confirmed_zero, opening.proof_note, "TFP"),
      balanceBlock(opening.tcl_cumulative, opening.tcl_confirmed_zero, opening.proof_note, "TCL"),
    ]) {
      if (code) blockers.push(code);
    }
  }
  const employees = Number(client.employee_count) || 0;
  if (employees > 0) {
    if (!filled(client.cnss_employer_number)) blockers.push("CNSS_REQUIRED");
    if (!filled(client.collective_agreement) && !filled(client.collective_agreement_slug)) {
      blockers.push("AGREEMENT_REQUIRED");
    }
    if (!filled(client.weekly_hours)) blockers.push("WEEKLY_HOURS_REQUIRED");
    if (!filled(client.rest_day)) blockers.push("REST_DAY_REQUIRED");
  }
  if (!filled(client.legal_representative_name)) blockers.push("REPRESENTATIVE_REQUIRED");
  return blockers;
}

export async function activateCompanyFiscal(user, client) {
  const fiscal = await loadCompanyFiscal(user._id, client._id);
  const blockers = activationBlockers(client, fiscal);
  if (blockers.length) return { ok: false, blockers, fiscal };
  const duplicate = await WorkspaceClient.findOne({
    user_id: user._id,
    matricule_fiscal: client.matricule_fiscal,
    _id: { $ne: client._id },
  }).lean();
  if (duplicate) return { ok: false, blockers: ["MATRICULE_DUPLICATE"], fiscal };

  const accountantName = user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || user.email;
  await WorkspaceClient.updateOne(
    { _id: client._id, user_id: user._id },
    {
      $set: {
        fiscal_status: "active",
        accountant_name: accountantName,
        accountant_email: user.email,
        accountant_phone: user.phone || null,
        accountant_firm: user.job || accountantName,
      },
    },
  );
  await TaxProfileVersion.updateMany(
    { user_id: user._id, workspace_id: client._id, status: "draft" },
    { $set: { status: "approved", approved_by: user._id, approved_at: new Date(), coverage: "partial" } },
  );
  return { ok: true, blockers: [], fiscal: await loadCompanyFiscal(user._id, client._id) };
}
