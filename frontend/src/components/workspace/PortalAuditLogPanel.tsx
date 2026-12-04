import { useQuery } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ScrollText,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, type PortalAuditEvent } from "@/lib/api";
import { LocalizedDateInput } from "@/components/ui/localized-date-input";
import { formatPortalDate, formatPortalSalary } from "@/lib/portal-format";
import { cn } from "@/lib/utils";

type Locale = "ar" | "fr";

const ACTION_LABELS: Record<string, { fr: string; ar: string }> = {
  "company_access.created": { fr: "Accès créé", ar: "إنشاء وصول" },
  "company_access.updated": { fr: "Accès modifié", ar: "تعديل الوصول" },
  "company_access.revoked": { fr: "Accès révoqué", ar: "إلغاء الوصول" },
  "employee.created": { fr: "Employé créé", ar: "إنشاء موظف" },
  "employee.updated": { fr: "Employé modifié", ar: "تعديل موظف" },
  "absence.created": { fr: "Absence ajoutée", ar: "إضافة غياب" },
  "absence.updated": { fr: "Absence modifiée", ar: "تعديل غياب" },
  "absence.deleted": { fr: "Absence supprimée", ar: "حذف غياب" },
  "advance.created": { fr: "Avance / prêt créé", ar: "إنشاء سلفة / قرض" },
  "advance.updated": { fr: "Avance / prêt modifié", ar: "تعديل سلفة / قرض" },
  "advance.deleted": { fr: "Avance / prêt supprimé", ar: "حذف سلفة / قرض" },
  "payroll_variable.created": { fr: "Variable / prime créée", ar: "إنشاء متغير / منحة" },
  "payroll_variable.updated": { fr: "Variable / prime modifiée", ar: "تعديل متغير / منحة" },
  "payroll_variable.deleted": { fr: "Variable / prime supprimée", ar: "حذف متغير / منحة" },
  "document.created": { fr: "Document déposé", ar: "رفع مستند" },
  "submission.approved": { fr: "Soumission approuvée", ar: "اعتماد إرسال" },
  "submission.rejected": { fr: "Soumission rejetée", ar: "رفض إرسال" },
};

const ACTION_FAMILIES = [
  { value: "employee", fr: "Employés", ar: "الموظفون" },
  { value: "absence", fr: "Absences", ar: "الغيابات" },
  { value: "advance", fr: "Avances / prêts", ar: "السلف / القروض" },
  { value: "payroll_variable", fr: "Primes / variables", ar: "المنح / المتغيرات" },
  { value: "document", fr: "Documents", ar: "المستندات" },
  { value: "company_access", fr: "Accès entreprise", ar: "وصول الشركة" },
  { value: "submission", fr: "Soumissions", ar: "الإرسالات" },
] as const;

function actionLabel(action: string, fr: boolean) {
  const hit = ACTION_LABELS[action];
  if (hit) return fr ? hit.fr : hit.ar;
  return fr ? "Action" : "إجراء";
}

function entityTypeLabel(entityType: string, fr: boolean) {
  const hit = ACTION_FAMILIES.find((item) => item.value === entityType);
  if (hit) return fr ? hit.fr : hit.ar;
  const extras: Record<string, { fr: string; ar: string }> = {
    WorkspaceEmployee: { fr: "Employé", ar: "موظف" },
    AbsenceRecord: { fr: "Absence", ar: "غياب" },
    SalaryAdvance: { fr: "Avance / prêt", ar: "سلفة / قرض" },
    PayrollVariable: { fr: "Prime / variable", ar: "منحة / متغير" },
    WorkspaceDocument: { fr: "Document", ar: "مستند" },
    ExternalCompanyAccess: { fr: "Accès entreprise", ar: "وصول الشركة" },
  };
  const extra = extras[entityType];
  if (extra) return fr ? extra.fr : extra.ar;
  return fr ? "Élément" : "عنصر";
}

function formatWhen(value: string | null, locale: Locale) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString(locale === "fr" ? "fr-FR" : "ar-TN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function actorMeta(row: PortalAuditEvent, fr: boolean) {
  if (row.actorType === "external_access") {
    return {
      key: `external:${row.actorId}`,
      label: row.actorLabel || (fr ? "Portail entreprise" : "بوابة الشركة"),
      className: "bg-teal/10 text-teal",
    };
  }
  if (row.actorType === "user") {
    return {
      key: `user:${row.actorId}`,
      label: fr ? "Comptable" : "المحاسب",
      className: "bg-slate-100 text-slate-700",
    };
  }
  return {
    key: `system:${row.actorId}`,
    label: fr ? "Système" : "النظام",
    className: "bg-amber-50 text-amber-800",
  };
}

function summarizeValue(value: unknown, locale: Locale) {
  const fr = locale === "fr";
  if (value == null) return "—";
  if (typeof value !== "object") return String(value);
  const obj = value as Record<string, unknown>;
  const bits: string[] = [];
  if (obj.firstName || obj.lastName) {
    bits.push(`${obj.firstName || ""} ${obj.lastName || ""}`.trim());
  }
  if (obj.kind === "loan" || obj.kind === "advance") {
    bits.push(obj.kind === "loan" ? (fr ? "Prêt" : "قرض") : fr ? "Avance" : "سلفة");
  }
  if (typeof obj.type === "string") {
    const typeMap: Record<string, { fr: string; ar: string }> = {
      transport: { fr: "Transport", ar: "نقل" },
      meal: { fr: "Repas", ar: "وجبة" },
      performance: { fr: "Productivité", ar: "إنتاجية" },
      occasional: { fr: "Occasionnelle", ar: "ظرفية" },
      other: { fr: "Autre", ar: "أخرى" },
      sick: { fr: "Maladie", ar: "مرض" },
      authorized: { fr: "Autorisée", ar: "مبرّر" },
      unjustified: { fr: "Non justifiée", ar: "غير مبرّر" },
    };
    const hit = typeMap[obj.type];
    bits.push(hit ? (fr ? hit.fr : hit.ar) : obj.type);
  }
  if (obj.amount != null) {
    bits.push(formatPortalSalary(Number(obj.amount), locale));
  }
  if (obj.title != null) bits.push(String(obj.title));
  if (obj.date != null) {
    bits.push(formatPortalDate(String(obj.date), locale));
  }
  if (obj.permissions && Array.isArray(obj.permissions)) {
    bits.push(`${obj.permissions.length} ${fr ? "droits" : "صلاحيات"}`);
  }
  if (typeof obj.status === "string") {
    const statusMap: Record<string, { fr: string; ar: string }> = {
      active: { fr: "Actif", ar: "نشط" },
      suspended: { fr: "Suspendu", ar: "معلق" },
      left: { fr: "Parti", ar: "مغادر" },
      pending_review: { fr: "En revue", ar: "قيد المراجعة" },
      approved: { fr: "Approuvé", ar: "معتمد" },
      rejected: { fr: "Rejeté", ar: "مرفوض" },
    };
    const hit = statusMap[obj.status];
    bits.push(hit ? (fr ? hit.fr : hit.ar) : obj.status);
  }
  return bits.filter(Boolean).join(" · ") || "—";
}

type ActorGroup = {
  key: string;
  label: string;
  className: string;
  events: PortalAuditEvent[];
  lastAt: string | null;
};

type Filters = {
  q: string;
  actorType: "all" | "external_access" | "user";
  actionFamily: string;
  from: string;
  to: string;
};

const emptyFilters: Filters = {
  q: "",
  actorType: "all",
  actionFamily: "",
  from: "",
  to: "",
};

export function PortalAuditLogPanel({
  workspaceId,
  locale,
}: {
  workspaceId: string;
  locale: Locale;
}) {
  const fr = locale === "fr";
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Filters>(emptyFilters);
  const [applied, setApplied] = useState<Filters>(emptyFilters);
  const [openKeys, setOpenKeys] = useState<Set<string>>(() => new Set());
  const limit = 50;

  useEffect(() => {
    const t = window.setTimeout(() => {
      setApplied((prev) => {
        if (prev.q === draft.q) return prev;
        return { ...prev, q: draft.q };
      });
    }, 350);
    return () => window.clearTimeout(t);
  }, [draft.q]);

  useEffect(() => {
    setPage(1);
    setOpenKeys(new Set());
  }, [applied.q, applied.actorType, applied.actionFamily, applied.from, applied.to]);

  const query = useQuery({
    queryKey: ["portal-audit", workspaceId, page, applied],
    queryFn: () =>
      api.portalAuditLog(workspaceId, {
        page,
        limit,
        actorType: applied.actorType === "all" ? undefined : applied.actorType,
        actionFamily: applied.actionFamily || undefined,
        q: applied.q.trim() || undefined,
        from: applied.from || undefined,
        to: applied.to || undefined,
      }),
  });

  const items = query.data?.items || [];
  const pagination = query.data?.pagination;
  const totalPages = pagination?.totalPages || 1;

  const groups = useMemo(() => {
    const map = new Map<string, ActorGroup>();
    for (const row of items) {
      const meta = actorMeta(row, fr);
      const existing = map.get(meta.key);
      if (existing) {
        existing.events.push(row);
      } else {
        map.set(meta.key, {
          key: meta.key,
          label: meta.label,
          className: meta.className,
          events: [row],
          lastAt: row.createdAt,
        });
      }
    }
    return [...map.values()].sort((a, b) =>
      String(b.lastAt || "").localeCompare(String(a.lastAt || "")),
    );
  }, [items, fr]);

  const hasActiveFilters =
    applied.q.trim() !== "" ||
    applied.actorType !== "all" ||
    applied.actionFamily !== "" ||
    applied.from !== "" ||
    applied.to !== "";

  function applyFilters(next: Filters) {
    setApplied(next);
    setDraft(next);
    setPage(1);
    setOpenKeys(new Set());
  }

  function toggle(key: string) {
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <section className="rounded-[18px] border border-line bg-surface p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2">
          <ScrollText className="mt-0.5 h-5 w-5 text-teal" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold text-ink">
              {fr ? "Journal d'audit" : "سجل التدقيق"}
            </h2>
            <p className="text-xs text-ink-soft">
              {fr
                ? "Recherchez et filtrez les actions, puis déroulez un acteur."
                : "ابحث وصفِّ الإجراءات ثم وسّع فاعلاً."}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700">
          {groups.length} {fr ? "acteurs" : "فاعلين"} · {pagination?.total ?? 0}{" "}
          {fr ? "événements" : "أحداث"}
        </span>
      </div>

      <div className="mb-4 space-y-2 rounded-xl border border-line bg-white p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={draft.q}
            onChange={(e) => setDraft((prev) => ({ ...prev, q: e.target.value }))}
            placeholder={
              fr
                ? "Rechercher (action, email, entité…)"
                : "بحث (إجراء، بريد، كيان…)"
            }
            className="w-full rounded-lg border border-line py-2 pe-3 ps-9 text-sm outline-none focus:border-teal"
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-[11px] font-semibold text-slate-500">
            {fr ? "Acteur" : "الفاعل"}
            <select
              value={draft.actorType}
              onChange={(e) => {
                const actorType = e.target.value as Filters["actorType"];
                applyFilters({ ...draft, actorType });
              }}
              className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs font-semibold text-ink"
            >
              <option value="all">{fr ? "Tous" : "الكل"}</option>
              <option value="external_access">
                {fr ? "Portail entreprise" : "بوابة الشركة"}
              </option>
              <option value="user">{fr ? "Comptable" : "المحاسب"}</option>
            </select>
          </label>

          <label className="text-[11px] font-semibold text-slate-500">
            {fr ? "Famille d'action" : "عائلة الإجراء"}
            <select
              value={draft.actionFamily}
              onChange={(e) => applyFilters({ ...draft, actionFamily: e.target.value })}
              className="mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-xs font-semibold text-ink"
            >
              <option value="">{fr ? "Toutes" : "الكل"}</option>
              {ACTION_FAMILIES.map((f) => (
                <option key={f.value} value={f.value}>
                  {fr ? f.fr : f.ar}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] font-semibold text-slate-500">
              {fr ? "Du" : "من"}
              <LocalizedDateInput
                locale={locale}
                value={draft.from}
                onChange={(e) => applyFilters({ ...draft, from: e.target.value })}
                className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2 text-xs font-semibold text-ink"
              />
            </label>
            <label className="text-[11px] font-semibold text-slate-500">
              {fr ? "Au" : "إلى"}
              <LocalizedDateInput
                locale={locale}
                value={draft.to}
                onChange={(e) => applyFilters({ ...draft, to: e.target.value })}
                className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-2 text-xs font-semibold text-ink"
              />
            </label>
          </div>
        </div>

        {hasActiveFilters ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => applyFilters(emptyFilters)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[11px] font-bold text-ink hover:border-teal hover:text-teal"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {fr ? "Réinitialiser" : "إعادة ضبط"}
            </button>
          </div>
        ) : null}
      </div>

      {query.isLoading ? (
        <p className="text-sm text-ink-soft">{fr ? "Chargement…" : "جار التحميل…"}</p>
      ) : groups.length === 0 ? (
        <p className="rounded-[12px] border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">
          {hasActiveFilters
            ? fr
              ? "Aucun résultat pour ces filtres."
              : "لا توجد نتائج لهذه التصفية."
            : fr
              ? "Aucun événement d'audit pour le moment."
              : "لا توجد أحداث تدقيق حالياً."}
        </p>
      ) : (
        <>
          <ul className="space-y-2">
            {groups.map((group) => {
              const open = openKeys.has(group.key);
              const lastAction = group.events[0];
              return (
                <li
                  key={group.key}
                  className="overflow-hidden rounded-xl border border-line bg-white"
                >
                  <button
                    type="button"
                    onClick={() => toggle(group.key)}
                    className="flex w-full items-center gap-3 px-3.5 py-2.5 text-start hover:bg-slate-50"
                  >
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-slate-400 transition",
                        open ? "rotate-0" : "-rotate-90",
                      )}
                    />
                    <span
                      className={cn(
                        "inline-flex shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        group.className,
                      )}
                    >
                      {group.label}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
                      {fr ? "Dernière action :" : "آخر إجراء:"}{" "}
                      <span className="font-semibold text-ink">
                        {actionLabel(lastAction?.action || "", fr)}
                      </span>
                      {lastAction ? (
                        <span className="text-slate-400">
                          {" · "}
                          {summarizeValue(
                            lastAction.newValue ?? lastAction.previousValue,
                            locale,
                          )}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                      {group.events.length}
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-slate-400" dir="ltr">
                      {formatWhen(group.lastAt, locale)}
                    </span>
                  </button>

                  {open ? (
                    <div className="border-t border-line bg-slate-50/60 px-3 py-2">
                      <ul className="max-h-56 space-y-1 overflow-y-auto pe-1">
                        {group.events.map((row) => (
                          <li
                            key={row.id}
                            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] ring-1 ring-line/70"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-ink">
                                {actionLabel(row.action, fr)}
                              </p>
                              <p className="truncate text-slate-500">
                                {entityTypeLabel(row.entityType, fr)}
                                {" · "}
                                {summarizeValue(row.newValue ?? row.previousValue, locale)}
                              </p>
                            </div>
                            <time
                              className="shrink-0 font-semibold text-slate-400"
                              dir="ltr"
                            >
                              {formatWhen(row.createdAt, locale)}
                            </time>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
            <p className="font-semibold">
              {fr ? `Page ${page} / ${totalPages}` : `صفحة ${page} / ${totalPages}`}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  setOpenKeys(new Set());
                }}
                className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronLeft className="h-3.5 w-3.5" />
                )}
              </button>
              <span className="grid h-7 min-w-7 place-items-center rounded-full bg-petrol px-2 text-[11px] font-bold text-white">
                {page}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  setOpenKeys(new Set());
                }}
                className="grid h-7 w-7 place-items-center rounded-full border border-line disabled:opacity-40"
              >
                {locale === "ar" ? (
                  <ChevronLeft className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
