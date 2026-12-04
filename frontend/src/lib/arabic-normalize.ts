// Normalize Arabic text for search: strip diacritics, tatweel, unify alef/ya/ta marbuta.
export function normalizeArabic(input: string): string {
  if (!input) return "";
  return input
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u200f\u200e]/g, "")
    .trim();
}

const FR_AR: Array<[string, string]> = [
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

export function expandQuery(q: string): string[] {
  const base = normalizeArabic(q);
  const out = new Set<string>();
  if (base) out.add(base);
  const low = q.toLowerCase().trim();
  for (const [fr, ar] of FR_AR) {
    if (low.includes(fr)) out.add(normalizeArabic(ar));
  }
  return [...out];
}
