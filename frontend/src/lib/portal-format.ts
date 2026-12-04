type PortalLocale = "ar" | "fr";

/** dd/mm/yyyy with Latin digits — stable in RTL layouts (Intl ar-TN embeds bidi marks). */
export function formatPortalDate(value: string | null | undefined, _locale: PortalLocale) {
  if (!value) return "—";
  const normalized = value.includes("T") ? value.slice(0, 10) : value;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return normalized.replace(/-/g, "/");
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function formatPortalSalary(value: number | null | undefined, locale: PortalLocale) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  const n = Number(value).toLocaleString(locale === "ar" ? "ar-TN" : "fr-TN");
  return locale === "fr" ? `DT ${n}` : `${n} د.ت`;
}

const DEPARTMENT_LABELS: Record<string, { fr: string; ar: string }> = {
  "atelier soudure": { fr: "Atelier soudure", ar: "ورشة اللحام" },
  administration: { fr: "Administration", ar: "الإدارة" },
  maintenance: { fr: "Maintenance", ar: "الصيانة" },
  qualite: { fr: "Qualité", ar: "الجودة" },
  production: { fr: "Production", ar: "الإنتاج" },
  it: { fr: "IT", ar: "IT" },
};

const POSITION_LABELS: Record<string, { fr: string; ar: string }> = {
  soudeur: { fr: "Soudeur", ar: "لحام" },
  "soudeur qualifie": { fr: "Soudeur qualifié", ar: "لحام مؤهل" },
  "soudeur qualifié": { fr: "Soudeur qualifié", ar: "لحام مؤهل" },
  "chef d'equipe": { fr: "Chef d'équipe", ar: "رئيس فريق" },
  "chef d'équipe": { fr: "Chef d'équipe", ar: "رئيس فريق" },
  "responsable qualite": { fr: "Responsable qualité", ar: "مسؤول الجودة" },
  "responsable qualité": { fr: "Responsable qualité", ar: "مسؤول الجودة" },
  "assistante administrative": { fr: "Assistante administrative", ar: "مساعدة إدارية" },
  "technicien maintenance junior": {
    fr: "Technicien maintenance junior",
    ar: "فني صيانة مبتدئ",
  },
};

export const PORTAL_CONTRACT_TYPES = ["CDI", "CDD", "CIVP", "Stage", "Autre"] as const;

const CONTRACT_LABELS: Record<string, { fr: string; ar: string }> = {
  cdi: { fr: "CDI", ar: "عقد دائم" },
  cdd: { fr: "CDD", ar: "عقد محدد المدة" },
  civp: { fr: "CIVP", ar: "CIVP" },
  stage: { fr: "Stage", ar: "تدريب" },
  autre: { fr: "Autre", ar: "أخرى" },
  freelance: { fr: "Indépendant", ar: "عمل حر" },
  independant: { fr: "Indépendant", ar: "عمل حر" },
  "indépendant": { fr: "Indépendant", ar: "عمل حر" },
};

function normalizeKey(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

export function formatPortalDepartment(value: string | null | undefined, locale: PortalLocale) {
  if (!value?.trim()) return "—";
  const hit = DEPARTMENT_LABELS[normalizeKey(value)];
  if (hit) return locale === "fr" ? hit.fr : hit.ar;
  return value.trim();
}

export function formatPortalPosition(value: string | null | undefined, locale: PortalLocale) {
  if (!value?.trim()) return "—";
  const hit = POSITION_LABELS[normalizeKey(value)];
  if (hit) return locale === "fr" ? hit.fr : hit.ar;
  return value.trim();
}

export function formatPortalContractType(value: string | null | undefined, locale: PortalLocale) {
  if (!value?.trim()) return "—";
  const hit = CONTRACT_LABELS[normalizeKey(value)];
  if (hit) return locale === "fr" ? hit.fr : hit.ar;
  return value.trim();
}
