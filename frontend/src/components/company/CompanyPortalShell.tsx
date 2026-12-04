import { Link, useRouterState } from "@tanstack/react-router";
import { Building2, LogOut } from "lucide-react";
import { LangSwitch } from "@/components/LangSwitch";
import { cn } from "@/lib/utils";
import { usePortal } from "./portal-context";
import { PortalHelpCard } from "./PortalHelpCard";
import { filterPortalNav } from "./portal-nav";

function initialsFrom(text: string) {
  const parts = text.trim().split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] || ""}${parts[1]![0] || ""}`.toUpperCase();
  return (text.slice(0, 2) || "CO").toUpperCase();
}

export function CompanyPortalShell({ children }: { children: React.ReactNode }) {
  const { portal, locale, logout } = usePortal();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const nav = filterPortalNav(portal.permissions);
  const roleLabel = locale === "fr" ? "Représentant entreprise" : "ممثل الشركة";
  const displayName =
    portal.loginEmail?.split("@")[0]?.replace(/[._]/g, " ") || portal.company.name;
  const initials = initialsFrom(displayName);

  return (
    <div className="min-h-screen bg-[#f4f7f7] text-ink" lang={locale === "ar" ? "ar-TN" : "fr-FR"}>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-teal/15 text-sm font-extrabold text-teal">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold capitalize text-ink">{displayName}</p>
              <p className="truncate text-[11px] text-ink-soft">{roleLabel}</p>
            </div>
            <LangSwitch />
            <button
              type="button"
              onClick={logout}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-[10px] border border-line px-2.5 py-2 text-xs font-bold text-ink hover:border-teal sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">
                {locale === "fr" ? "Déconnexion" : "تسجيل الخروج"}
              </span>
            </button>
          </div>

          <div className="flex min-w-0 items-center gap-2 sm:justify-end">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal/10 text-teal">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <p className="truncate font-display text-sm font-extrabold text-ink sm:text-lg">
              {portal.company.name}
            </p>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1400px] gap-0 lg:gap-5 lg:px-5 lg:py-5">
        <aside className="hidden w-[240px] shrink-0 flex-col lg:flex">
          <div className="flex min-h-[calc(100vh-7rem)] flex-col rounded-[18px] border border-line bg-white p-3 shadow-[0_12px_36px_rgba(15,27,45,0.04)]">
            <nav className="flex-1 space-y-1">
              {nav.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === "/portal"
                    ? pathname === "/portal" || pathname === "/portal/"
                    : pathname === item.to || pathname.startsWith(`${item.to}/`);
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className={cn(
                      "flex items-center gap-2.5 rounded-[12px] px-3 py-2.5 text-sm font-semibold transition",
                      active
                        ? "bg-teal/10 text-teal"
                        : "text-ink-soft hover:bg-[#f3f6f6] hover:text-ink",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {locale === "fr" ? item.fr : item.ar}
                  </Link>
                );
              })}
            </nav>

            <PortalHelpCard />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <div className="border-b border-line bg-white px-3 py-2 lg:hidden">
            <div className="mobile-nav-scroll pb-1">
              {nav.map((item) => {
                const active =
                  item.to === "/portal"
                    ? pathname === "/portal" || pathname === "/portal/"
                    : pathname === item.to || pathname.startsWith(`${item.to}/`);
                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    className={cn(
                      "shrink-0 rounded-full px-3 py-1.5 text-xs font-bold",
                      active ? "bg-petrol text-white" : "bg-[#eef2f2] text-ink-soft",
                    )}
                  >
                    {locale === "fr" ? item.fr : item.ar}
                  </Link>
                );
              })}
            </div>
            <div className="mt-2">
              <PortalHelpCard />
            </div>
          </div>
          <main className="px-4 py-5 sm:px-5 lg:rounded-[18px] lg:border lg:border-line lg:bg-white lg:px-6 lg:py-6 lg:shadow-[0_12px_36px_rgba(15,27,45,0.04)]">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
