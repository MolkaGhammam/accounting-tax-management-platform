import jwt from "jsonwebtoken";

export function normalizeArabic(input = "") {
  return input
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u200f\u200e]/g, "")
    .trim();
}

const frAr = [
  ["preavis", "إشعار مسبق"],
  ["préavis", "إشعار مسبق"],
  ["licenciement", "طرد"],
  ["conge", "عطلة"],
  ["congé", "عطلة"],
  ["salaire", "أجر"],
  ["contrat", "عقد"],
  ["heures", "ساعات"],
  ["essai", "تجربة"],
];

export function expandQuery(q = "") {
  const base = normalizeArabic(q);
  const out = new Set();
  if (base) out.add(base);
  const low = q.toLowerCase().trim();
  for (const [fr, ar] of frAr) {
    if (low.includes(fr)) out.add(normalizeArabic(ar));
  }
  return [...out];
}

export function slugify(s = "") {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), email: user.email, roles: user.roles },
    process.env.JWT_ACCESS_SECRET || "dev-change-this-access-secret",
    { expiresIn: process.env.ACCESS_TOKEN_TTL || "7d" },
  );
}

export function toClientId(doc) {
  const obj = doc?.toObject ? doc.toObject() : doc;
  if (!obj) return obj;
  return { ...obj, id: obj._id?.toString?.() ?? obj.id };
}

export function success(data, meta = {}, message = null) {
  return { success: true, data, meta, message };
}

export function failure(code, message, details = null) {
  return { success: false, error: { code, message, details } };
}
