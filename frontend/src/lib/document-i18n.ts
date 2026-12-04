/** Affichage localisé des titres / types de documents (ex. fiches de paie stockées en FR). */

export function isPayslipDocumentLike(document: {
  document_type?: string | null;
  title?: string | null;
  file_name?: string | null;
}) {
  const text = `${document.document_type || ""} ${document.title || ""} ${
    document.file_name || ""
  }`.toLowerCase();
  return text.includes("fiche de paie") || text.includes("payslip") || text.includes("بطاقة خلاص");
}

export function localizeDocumentType(
  type: string | null | undefined,
  locale: "ar" | "fr",
): string {
  const raw = String(type || "").trim();
  if (!raw) return raw;
  const key = raw.toLowerCase();
  if (key === "fiche de paie" || key === "payslip" || key === "pay-slip") {
    return locale === "ar" ? "بطاقة خلاص" : "Fiche de paie";
  }
  return raw;
}

export function localizeDocumentTitle(
  document: {
    title?: string | null;
    document_type?: string | null;
    file_name?: string | null;
    period_year?: number | null;
    period_month?: number | null;
    payslip_meta?: { period?: string | null } | null;
  },
  locale: "ar" | "fr",
): string {
  const title = String(document.title || "").trim();
  if (!title || locale === "fr" || !isPayslipDocumentLike(document)) return title;

  const period =
    document.payslip_meta?.period ||
    (document.period_year && document.period_month
      ? `${document.period_year}-${String(document.period_month).padStart(2, "0")}`
      : null);

  const nameMatch = title.match(/\s[-–—]\s(.+)$/);
  const name = nameMatch?.[1]?.trim() || "";

  if (period) {
    const [year, month] = period.split("-");
    if (year && month) {
      return name
        ? `بطاقة خلاص ${month}/${year} - ${name}`
        : `بطاقة خلاص ${month}/${year}`;
    }
  }

  return title
    .replace(/^Fiche de paie/i, "بطاقة خلاص")
    .replace(/^Payslip/i, "بطاقة خلاص");
}
