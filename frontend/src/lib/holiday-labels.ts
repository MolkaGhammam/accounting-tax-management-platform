/** Tunisian fixed holidays — shared codes for AR/FR display. */
export const TUNISIAN_HOLIDAY_LABELS: Record<
  string,
  { fr: string; ar: string; month: number; day: number }
> = {
  new_year: { fr: "Nouvel An", ar: "رأس السنة الميلادية", month: 1, day: 1 },
  independence: {
    fr: "Fête de l'Indépendance",
    ar: "عيد الاستقلال",
    month: 3,
    day: 20,
  },
  martyrs: { fr: "Jour des Martyrs", ar: "عيد الشهداء", month: 4, day: 9 },
  labour: { fr: "Fête du Travail", ar: "عيد الشغل", month: 5, day: 1 },
  republic: {
    fr: "Fête de la République",
    ar: "عيد الجمهورية",
    month: 7,
    day: 25,
  },
  women: { fr: "Fête de la Femme", ar: "عيد المرأة", month: 8, day: 13 },
  evacuation: {
    fr: "Fête de l'Évacuation",
    ar: "عيد الجلاء",
    month: 10,
    day: 15,
  },
};

const BY_MD = new Map(
  Object.entries(TUNISIAN_HOLIDAY_LABELS).map(([code, row]) => [
    `${String(row.month).padStart(2, "0")}-${String(row.day).padStart(2, "0")}`,
    code,
  ]),
);

const BY_STORED_LABEL = new Map<string, string>();
for (const [code, row] of Object.entries(TUNISIAN_HOLIDAY_LABELS)) {
  BY_STORED_LABEL.set(row.fr.toLowerCase(), code);
  BY_STORED_LABEL.set(row.ar, code);
}

function holidayCodeFrom(date?: string | null, label?: string | null, code?: string | null) {
  if (code && TUNISIAN_HOLIDAY_LABELS[code]) return code;
  const md = String(date || "").slice(5, 10);
  if (md && BY_MD.has(md)) return BY_MD.get(md)!;
  const key = String(label || "").trim().toLowerCase();
  if (key && BY_STORED_LABEL.has(key)) return BY_STORED_LABEL.get(key)!;
  if (label && BY_STORED_LABEL.has(label.trim())) return BY_STORED_LABEL.get(label.trim())!;
  return null;
}

/** Localize seeded / known Tunisian holiday names; keep custom labels as-is. */
export function localizeHolidayLabel(
  locale: "ar" | "fr",
  input: { date?: string | null; label?: string | null; code?: string | null },
) {
  const code = holidayCodeFrom(input.date, input.label, input.code);
  if (!code) return input.label || "";
  const row = TUNISIAN_HOLIDAY_LABELS[code];
  return locale === "ar" ? row.ar : row.fr;
}
