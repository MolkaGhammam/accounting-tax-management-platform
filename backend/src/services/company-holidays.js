/** Fixed Tunisian public holidays — codes are stable; UI localizes labels. */
export const TUNISIAN_HOLIDAY_DEFS = Object.freeze([
  { month: 1, day: 1, code: "new_year", fr: "Nouvel An", ar: "رأس السنة الميلادية" },
  {
    month: 3,
    day: 20,
    code: "independence",
    fr: "Fête de l'Indépendance",
    ar: "عيد الاستقلال",
  },
  { month: 4, day: 9, code: "martyrs", fr: "Jour des Martyrs", ar: "عيد الشهداء" },
  { month: 5, day: 1, code: "labour", fr: "Fête du Travail", ar: "عيد الشغل" },
  {
    month: 7,
    day: 25,
    code: "republic",
    fr: "Fête de la République",
    ar: "عيد الجمهورية",
  },
  { month: 8, day: 13, code: "women", fr: "Fête de la Femme", ar: "عيد المرأة" },
  {
    month: 10,
    day: 15,
    code: "evacuation",
    fr: "Fête de l'Évacuation",
    ar: "عيد الجلاء",
  },
]);

export function tunisianFixedHolidaysForYear(year) {
  const y = Number(year);
  if (!Number.isFinite(y) || y < 2000 || y > 2100) return [];
  return TUNISIAN_HOLIDAY_DEFS.map((row) => {
    const mm = String(row.month).padStart(2, "0");
    const dd = String(row.day).padStart(2, "0");
    return {
      date: `${y}-${mm}-${dd}`,
      label: row.fr,
      code: row.code,
    };
  });
}
