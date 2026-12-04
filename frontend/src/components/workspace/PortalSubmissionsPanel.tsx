import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Inbox, X } from "lucide-react";
import { toast } from "sonner";
import { BONUS_TYPE_META, normalizeBonusType } from "@/components/company/EmployeeBonusesPanel";
import { ReviewBadge } from "@/components/company/portal-ui";
import { api, type PortalSubmissions } from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { formatPortalDate, formatPortalSalary } from "@/lib/portal-format";

type Locale = "ar" | "fr";

const KIND_LABELS: Record<string, { fr: string; ar: string }> = {
  absence: { fr: "Absence", ar: "غياب" },
  advance: { fr: "Avance", ar: "سلفة" },
  payroll_variable: { fr: "Variable de paie", ar: "متغير راتب" },
  document: { fr: "Document", ar: "مستند" },
};

const ABSENCE_TYPE_LABELS: Record<string, { fr: string; ar: string }> = {
  sick: { fr: "Maladie", ar: "مرض" },
  authorized: { fr: "Autorisée", ar: "مبرّر" },
  unjustified: { fr: "Non justifiée", ar: "غير مبرّر" },
  other: { fr: "Autre", ar: "أخرى" },
};

const DOCUMENT_CATEGORY_LABELS: Record<string, { fr: string; ar: string }> = {
  general: { fr: "Général", ar: "عام" },
  invoice: { fr: "Facture", ar: "فاتورة" },
  receipt: { fr: "Reçu", ar: "إيصال" },
  justification: { fr: "Justificatif", ar: "مبرر" },
  contract: { fr: "Contrat", ar: "عقد" },
  other: { fr: "Autre", ar: "أخرى" },
};

type FlatItem = {
  kind: string;
  id: string;
  label: string;
  meta: string;
};

function labelOf(map: Record<string, { fr: string; ar: string }>, key: string | null | undefined, fr: boolean) {
  if (!key) return "—";
  const hit = map[key];
  if (hit) return fr ? hit.fr : hit.ar;
  return key;
}

function flatten(data: PortalSubmissions, locale: Locale): FlatItem[] {
  const fr = locale === "fr";
  const items: FlatItem[] = [];
  for (const row of data.absences) {
    items.push({
      kind: "absence",
      id: row.id,
      label: fr
        ? `Absence ${formatPortalDate(row.startDate, locale)}`
        : `غياب ${formatPortalDate(row.startDate, locale)}`,
      meta: labelOf(ABSENCE_TYPE_LABELS, row.absenceType, fr),
    });
  }
  for (const row of data.advances) {
    const isLoan = row.kind === "loan";
    items.push({
      kind: "advance",
      id: row.id,
      label: isLoan
        ? fr
          ? `Prêt ${formatPortalSalary(row.amount, locale)}`
          : `قرض ${formatPortalSalary(row.amount, locale)}`
        : fr
          ? `Avance ${formatPortalSalary(row.amount, locale)}`
          : `سلفة ${formatPortalSalary(row.amount, locale)}`,
      meta: formatPortalDate(row.date, locale),
    });
  }
  for (const row of data.payrollVariables) {
    const type = normalizeBonusType(row.type);
    const typeLabel = fr ? BONUS_TYPE_META[type].fr : BONUS_TYPE_META[type].ar;
    items.push({
      kind: "payroll_variable",
      id: row.id,
      label: `${typeLabel} ${formatPortalSalary(row.amount, locale)}`,
      meta: formatPortalDate(row.date, locale),
    });
  }
  for (const row of data.documents) {
    items.push({
      kind: "document",
      id: row.id,
      label: row.title,
      meta: labelOf(DOCUMENT_CATEGORY_LABELS, row.documentCategory, fr),
    });
  }
  return items;
}

export function PortalSubmissionsPanel({
  workspaceId,
  locale,
}: {
  workspaceId: string;
  locale: Locale;
}) {
  const fr = locale === "fr";
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["portal-submissions", workspaceId],
    queryFn: () => api.portalSubmissions(workspaceId),
  });

  const review = useMutation({
    mutationFn: ({
      kind,
      id,
      decision,
    }: {
      kind: string;
      id: string;
      decision: "approve" | "reject";
    }) => api.reviewPortalSubmission(workspaceId, kind, id, { decision }),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.decision === "approve"
          ? fr
            ? "Approuvé"
            : "تم الاعتماد"
          : fr
            ? "Rejeté"
            : "مرفوض",
      );
      qc.invalidateQueries({ queryKey: ["portal-submissions", workspaceId] });
    },
    onError: (e: Error) => toast.error(translatePortalApiError(e, locale)),
  });

  const items = query.data ? flatten(query.data, locale) : [];
  const total = query.data?.counts.total ?? 0;

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Inbox className="h-5 w-5 text-teal" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-ink">
              {fr ? "Soumissions entreprise" : "إرسالات الشركة"}
            </h2>
            <p className="text-xs text-ink-soft">
              {fr
                ? "Approuvez ou rejetez les données envoyées via le portail."
                : "اعتمدوا أو ارفضوا البيانات المرسلة عبر البوابة."}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-teal/10 px-2.5 py-1 text-xs font-bold text-teal">
          {total}
        </span>
      </div>

      {query.isLoading ? (
        <p className="text-sm text-ink-soft">{fr ? "Chargement…" : "جار التحميل…"}</p>
      ) : items.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">
          {fr ? "Aucune soumission en attente." : "لا توجد إرسالات قيد الانتظار."}
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const kind = KIND_LABELS[item.kind];
            return (
              <li
                key={`${item.kind}-${item.id}`}
                className="flex flex-col gap-3 rounded-[12px] border border-line bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {kind ? (fr ? kind.fr : kind.ar) : item.kind}
                    </span>
                    <ReviewBadge status="pending_review" locale={locale} />
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold text-ink">{item.label}</p>
                  <p className="text-xs text-ink-soft" dir="ltr">
                    {item.meta}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-1.5">
                  <button
                    type="button"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ kind: item.kind, id: item.id, decision: "approve" })}
                    className="inline-flex items-center justify-center gap-1 rounded-[8px] bg-emerald-600 px-2.5 py-2 text-xs font-bold text-white disabled:opacity-50 sm:py-1.5"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {fr ? "Approuver" : "اعتماد"}
                  </button>
                  <button
                    type="button"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ kind: item.kind, id: item.id, decision: "reject" })}
                    className="inline-flex items-center justify-center gap-1 rounded-[8px] border border-rose-200 px-2.5 py-2 text-xs font-bold text-rose-700 disabled:opacity-50 sm:py-1.5"
                  >
                    <X className="h-3.5 w-3.5" />
                    {fr ? "Rejeter" : "رفض"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
