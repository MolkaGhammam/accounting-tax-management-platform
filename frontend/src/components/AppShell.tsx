import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, Search, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { AccountantSidebar } from "@/components/AccountantSidebar";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import { LangSwitch } from "@/components/LangSwitch";
import { BrandMark } from "@/components/BrandMark";
import { api, clearToken } from "@/lib/api";
import { cn } from "@/lib/utils";

const SIDEBAR_COLLAPSED_KEY = "lango_sidebar_collapsed";

export function AppShell({ children }: { children: ReactNode }) {
  const { t, locale } = useI18n();
  const { data: access } = useAccess();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  });

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, sidebarCollapsed ? "1" : "0");
  }, [sidebarCollapsed]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  async function handleSignOut() {
    setMenuOpen(false);
    await queryClient.cancelQueries();
    queryClient.clear();
    await api.logout().catch(() => null);
    clearToken();
    navigate({ to: "/auth", replace: true });
  }

  const badgeLabel = access
    ? access.isAdmin
      ? t.trial.admin
      : access.subscribed
        ? t.trial.subscribed
        : access.trialDaysLeft > 0
          ? t.trial.daysLeft(access.trialDaysLeft)
          : t.trial.ended
    : null;

  return (
    <div className="min-h-screen bg-paper">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-surface/90 shadow-sm backdrop-blur-xl">
        <div className="flex min-h-14 items-center justify-between gap-2 px-3 py-2 sm:min-h-16 sm:gap-3 sm:px-4 lg:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="grid h-9 w-9 place-items-center rounded-full border border-line bg-surface text-ink transition hover:bg-surface-2 lg:hidden"
              aria-expanded={menuOpen}
              aria-label={
                menuOpen
                  ? locale === "ar"
                    ? "إغلاق القائمة"
                    : "Fermer le menu"
                  : locale === "ar"
                    ? "فتح القائمة"
                    : "Ouvrir le menu"
              }
            >
              {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <Link to="/dashboard" className="relative z-10 min-w-0 shrink-0">
              <BrandMark className="[&_span]:max-w-[9rem] [&_span]:truncate sm:[&_span]:max-w-[14rem] lg:[&_span]:max-w-none" />
            </Link>
          </div>

          <div className="relative z-10 flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              to="/recherche"
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-soft transition-colors hover:border-teal hover:text-teal sm:inline-flex"
              aria-label={t.nav.search}
            >
              <Search className="h-4 w-4" />
            </Link>
            <LangSwitch />
            {badgeLabel ? (
              <span className="hidden max-w-[7rem] truncate rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink-soft xl:inline">
                {badgeLabel}
              </span>
            ) : null}
            {access?.isAdmin ? (
              <Link
                to="/admin"
                className="hidden rounded-full px-3 py-1.5 text-sm font-medium text-ink-soft transition hover:bg-surface-2 hover:text-ink lg:inline-flex"
              >
                {t.nav.admin}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={handleSignOut}
              className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink transition-colors hover:bg-surface-2 sm:inline-flex"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden md:inline">{t.nav.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-3.5rem)] sm:min-h-[calc(100vh-4rem)]">
        <div
          className={cn(
            "sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 transition-[width] duration-200 sm:top-16 sm:h-[calc(100vh-4rem)] lg:block",
            sidebarCollapsed ? "w-[4.25rem]" : "w-[16.5rem]",
          )}
        >
          <AccountantSidebar
            collapsed={sidebarCollapsed}
            onCollapsedChange={setSidebarCollapsed}
            className="h-full"
          />
        </div>

        <main className="min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-6 lg:px-7 lg:py-8">{children}</main>
      </div>

      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
            aria-label={locale === "ar" ? "إغلاق" : "Fermer"}
            onClick={() => setMenuOpen(false)}
          />
          <div className="absolute inset-y-0 start-0 flex w-[min(20rem,88vw)] flex-col bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-3 py-3">
              <BrandMark className="[&_span]:max-w-[10rem] [&_span]:truncate" />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full border border-line text-ink-soft hover:bg-surface-2"
                aria-label={locale === "ar" ? "إغلاق" : "Fermer"}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <AccountantSidebar
              mobile
              onNavigate={() => setMenuOpen(false)}
              className="min-h-0 flex-1"
            />
            <div className="space-y-2 border-t border-line p-3">
              {access?.isAdmin ? (
                <Link
                  to="/admin"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-[10px] px-3 py-2.5 text-sm font-semibold text-ink-soft hover:bg-surface-2 hover:text-ink"
                >
                  {t.nav.admin}
                </Link>
              ) : null}
              {badgeLabel ? (
                <p className="px-3 text-xs font-medium text-ink-soft">{badgeLabel}</p>
              ) : null}
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex w-full items-center gap-2 rounded-[10px] border border-line px-3 py-2.5 text-sm font-semibold text-ink hover:bg-surface-2"
              >
                <LogOut className="h-4 w-4" />
                {t.nav.signOut}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
