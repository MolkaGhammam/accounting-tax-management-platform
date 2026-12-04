import { createFileRoute } from "@tanstack/react-router";
import {
  FolderOpen,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { CompanyHolidaysPanel } from "@/components/company/CompanyHolidaysPanel";
import { usePortal } from "@/components/company/portal-context";
import { PortalLtrValue } from "@/components/ui/portal-ltr-value";
import { formatPortalDate } from "@/lib/portal-format";
import type { CompanyPermission } from "@/lib/api";
export const Route = createFileRoute("/portal/settings")({
  component: PortalSettingsPage,
});

const PERMISSION_CATALOG: Array<{
  keys: CompanyPermission[];
  matchKey: CompanyPermission;
  icon: LucideIcon;
  fr: { title: string; description: string };
  ar: { title: string; description: string };
}> = [
  {
    keys: ["view_employees"],
    matchKey: "view_employees",
    icon: UsersRound,
    fr: {
      title: "Employés",
      description: "Liste, profil, absences, avances, primes et salaire.",
    },
    ar: {
      title: "الموظفون",
      description: "القائمة والملف والغيابات والسلف والمنح والراتب.",
    },
  },
  {
    keys: ["upload_documents", "upload_invoices", "view_uploaded_documents"],
    matchKey: "view_uploaded_documents",
    icon: FolderOpen,
    fr: {
      title: "Documents",
      description: "Déposer et consulter factures, reçus et justificatifs.",
    },
    ar: {
      title: "المستندات",
      description: "رفع وعرض الفواتير والإيصالات والمبررات.",
    },
  },
];

function PortalSettingsPage() {
  const { portal, token, locale, hasPermission } = usePortal();
  const fr = locale === "fr";
  const canManageHolidays = hasPermission("view_employees");

  const grantedRows = PERMISSION_CATALOG.filter((item) =>
    item.matchKey === "view_employees"
      ? hasPermission("view_employees")
      : item.keys.some((k) => hasPermission(k)),
  );
  const expiry = portal.expiresAt
    ? formatPortalDate(portal.expiresAt, locale)
    : fr
      ? "Sans expiration"
      : "بدون انتهاء";

  return (
    <div className="flex h-[calc(100dvh-8.5rem)] flex-col gap-2.5 overflow-hidden lg:h-[calc(100dvh-9.5rem)]">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-lg font-extrabold text-ink">{fr ? "Paramètres" : "الإعدادات"}</h1>
          <p className="text-xs text-slate-500">
            {fr
              ? "Accès, permissions et calendrier des jours fériés"
              : "الوصول والصلاحيات وتقويم العطل الرسمية"}
          </p>
        </div>
        <p className="text-xs text-slate-400">
          {fr
            ? "Contactez votre comptable pour modifier ces droits."
            : "تواصلوا مع محاسبكم لتعديل هذه الصلاحيات."}
        </p>
      </div>

      <section className="rounded-xl border border-line bg-white px-3.5 py-2.5">
        <div className="grid gap-2 sm:grid-cols-3 sm:divide-x sm:divide-line">
          <div className="sm:pe-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {fr ? "Entreprise" : "الشركة"}
            </p>
            <p className="truncate text-sm font-semibold text-ink">{portal.company.name}</p>
          </div>
          <div className="sm:px-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {fr ? "E-mail" : "البريد"}
            </p>
            <p className="truncate text-sm font-semibold text-ink" dir="ltr">
              {portal.loginEmail || "—"}
            </p>
          </div>
          <div className="sm:ps-3">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              {fr ? "Expiration" : "الانتهاء"}
            </p>
            <p className="truncate text-sm font-semibold text-ink">
              {portal.expiresAt ? (
                <PortalLtrValue>{expiry}</PortalLtrValue>
              ) : (
                expiry
              )}
            </p>
          </div>
        </div>
      </section>

      <div
        className={
          canManageHolidays
            ? "grid min-h-0 flex-1 gap-2.5 overflow-hidden lg:grid-cols-2"
            : "flex min-h-0 flex-1 flex-col overflow-hidden"
        }
      >
        <section className="flex min-h-0 flex-col rounded-xl border border-line bg-white p-3.5">
          <div className="mb-2">
            <h2 className="text-sm font-bold text-ink">{fr ? "Droits" : "الصلاحيات"}</h2>
            <p className="text-[11px] text-slate-500">
              {fr ? "Accordées par votre comptable" : "ممنوحة من محاسبكم"}
            </p>
          </div>

          {grantedRows.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line bg-slate-50/80 px-3 py-6 text-center text-xs text-slate-500">
              {fr
                ? "Aucun module actif. Contactez votre comptable."
                : "لا توجد وحدات نشطة. تواصلوا مع محاسبكم."}
            </p>
          ) : (
            <div className="grid flex-1 grid-cols-1 content-start gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
              {grantedRows.map((item) => {
                const Icon = item.icon;
                const copy = fr ? item.fr : item.ar;
                return (
                  <div
                    key={item.matchKey}
                    className="flex items-center gap-2 rounded-lg border border-teal/20 bg-teal/[0.04] px-2.5 py-2"
                    title={copy.description}
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal text-white">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink">{copy.title}</p>
                      <p className="truncate text-[10px] text-slate-500">{copy.description}</p>
                    </div>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-teal" aria-hidden="true" />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {canManageHolidays && token ? (
          <CompanyHolidaysPanel token={token} locale={locale} />
        ) : null}
      </div>
    </div>
  );
}
