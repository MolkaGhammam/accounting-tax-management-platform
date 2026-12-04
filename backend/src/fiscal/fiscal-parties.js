import { FiscalParty } from "../models/index.js";
import { assertCompanyWorkspace } from "./guards.js";

export class PartyError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
    this.name = "PartyError";
  }
}

const IS_OK = new Set(["10", "20", "35", "40"]);
const NR_OK = new Set(["15", "20"]);

function mapParty(doc) {
  if (!doc) return null;
  const item = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(item._id),
    workspace_id: item.workspace_id?.toString?.() ?? item.workspace_id,
    name: item.name,
    tax_id: item.tax_id || null,
    person_type: item.person_type,
    is_rate: item.is_rate || null,
    regime: item.regime || null,
    resident: item.resident !== false,
    nr_band: item.nr_band || null,
    notes: item.notes || null,
    created_at: item.created_at?.toISOString?.() ?? item.created_at ?? null,
    updated_at: item.updated_at?.toISOString?.() ?? item.updated_at ?? null,
  };
}

function sanitizeBody(body = {}, { partial = false } = {}) {
  const out = {};
  if (body.name != null || !partial) {
    const name = String(body.name || "").trim();
    if (!name) {
      const error = new PartyError("PARTY_NAME_REQUIRED", "Nom du tiers requis.");
      error.status = 422;
      throw error;
    }
    out.name = name.slice(0, 200);
  }
  if (body.tax_id !== undefined) {
    out.tax_id = body.tax_id ? String(body.tax_id).trim().slice(0, 40) : null;
  }
  if (body.person_type != null || !partial) {
    const pt = String(body.person_type || "pm").toLowerCase();
    if (!["pm", "pp"].includes(pt)) {
      const error = new PartyError("PARTY_TYPE_INVALID", "person_type: pm ou pp.");
      error.status = 422;
      throw error;
    }
    out.person_type = pt;
  }
  if (body.is_rate !== undefined) {
    if (body.is_rate == null || body.is_rate === "") out.is_rate = null;
    else {
      const is = String(body.is_rate);
      if (!IS_OK.has(is)) {
        const error = new PartyError("PARTY_IS_INVALID", "is_rate: 10, 20, 35 ou 40.");
        error.status = 422;
        throw error;
      }
      out.is_rate = is;
    }
  }
  if (body.regime !== undefined) {
    if (body.regime == null || body.regime === "") out.regime = null;
    else {
      const regime = String(body.regime).toLowerCase();
      if (!["reel", "forfait"].includes(regime)) {
        const error = new PartyError("PARTY_REGIME_INVALID", "regime: reel ou forfait.");
        error.status = 422;
        throw error;
      }
      out.regime = regime;
    }
  }
  if (body.resident !== undefined) {
    out.resident = Boolean(body.resident);
  } else if (!partial) {
    out.resident = true;
  }
  if (body.nr_band !== undefined) {
    if (body.nr_band == null || body.nr_band === "") out.nr_band = null;
    else {
      const band = String(body.nr_band);
      if (!NR_OK.has(band)) {
        const error = new PartyError("PARTY_NR_INVALID", "nr_band: 15 ou 20.");
        error.status = 422;
        throw error;
      }
      out.nr_band = band;
    }
  }
  if (body.notes !== undefined) {
    out.notes = body.notes ? String(body.notes).trim().slice(0, 500) : null;
  }
  return out;
}

export async function listFiscalParties(userId, workspace) {
  assertCompanyWorkspace(workspace, PartyError, "Les tiers");
  const rows = await FiscalParty.find({ user_id: userId, workspace_id: workspace._id })
    .sort({ name: 1 })
    .limit(200)
    .lean();
  return rows.map(mapParty);
}

export async function createFiscalParty(userId, workspace, body) {
  assertCompanyWorkspace(workspace, PartyError, "Les tiers");
  const payload = sanitizeBody(body, { partial: false });
  const doc = await FiscalParty.create({
    user_id: userId,
    workspace_id: workspace._id,
    ...payload,
  });
  return mapParty(doc);
}

export async function updateFiscalParty(userId, workspace, partyId, body) {
  assertCompanyWorkspace(workspace, PartyError, "Les tiers");
  const payload = sanitizeBody(body, { partial: true });
  const doc = await FiscalParty.findOneAndUpdate(
    { _id: partyId, user_id: userId, workspace_id: workspace._id },
    { $set: payload },
    { new: true, runValidators: true },
  );
  if (!doc) {
    const error = new PartyError("PARTY_NOT_FOUND", "Tiers introuvable.");
    error.status = 404;
    throw error;
  }
  return mapParty(doc);
}

export async function deleteFiscalParty(userId, workspace, partyId) {
  assertCompanyWorkspace(workspace, PartyError, "Les tiers");
  const result = await FiscalParty.deleteOne({
    _id: partyId,
    user_id: userId,
    workspace_id: workspace._id,
  });
  if (!result.deletedCount) {
    const error = new PartyError("PARTY_NOT_FOUND", "Tiers introuvable.");
    error.status = 404;
    throw error;
  }
  return { ok: true };
}

export async function resolvePartiesForLines(userId, workspaceId, lines = []) {
  const ids = [
    ...new Set(
      lines
        .map((line) => line?.party_id)
        .filter(Boolean)
        .map((id) => String(id)),
    ),
  ];
  if (!ids.length) return new Map();
  const rows = await FiscalParty.find({
    user_id: userId,
    workspace_id: workspaceId,
    _id: { $in: ids },
  }).lean();
  return new Map(rows.map((row) => [String(row._id), mapParty(row)]));
}
