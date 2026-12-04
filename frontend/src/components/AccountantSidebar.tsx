import { Link, useRouterState } from "@tanstack/react-router";
import {
  Building2,
  Calculator,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Library,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { useAccess } from "@/hooks/use-access";
import { useI18n } from "@/i18n";
import {
  getWorkspaceConfig,
  getWorkspaceText,
  type WorkspaceActionConfig,
  type WorkspaceLocale,
} from "@/lib/workspace-config";
import { cn } from "@/lib/utils";

type NavItem = {
  id: string;
  to: "/dashboard" | "/clients" | "/tasks" | "/documents" | "/work" | "/bibliotheque" | "/recherche";
  label: Record<WorkspaceLocale, string>;
  icon: LucideIcon;
  search?: Record<string, string | undefined>;
};

const primaryNav: NavItem[] = [
  {
    id: "dashboard",
    to: "/dashboard",
    label: { ar: "لوحة التحكم", fr: "Tableau de bord" },
    icon: LayoutDashboard,
  },
  {
    id: "clients",
    to: "/clients",
    label: { ar: "الشركات والعملاء", fr: "Sociétés & clients" },
    icon: Building2,
  },
  {
    id: "tasks",
    to: "/tasks",
    label: { ar: "المهام", fr: "Tâches" },
    icon: ClipboardList,
  },
  {
    id: "documents",
    to: "/documents",
    label: { ar: "الوثائق", fr: "Documents" },
    icon: FolderOpen,
  },
  {
    id: "work",
    to: "/work",
    label: { ar: "المساعد المهني", fr: "Assistant métier" },
    icon: Sparkles,
  },
  {
    id: "library",
    to: "/bibliotheque",
    label: { ar: "المكتبة", fr: "Bibliothèque" },
    icon: Library,
  },
  {
    id: "search",
    to: "/recherche",
    label: { ar: "البحث", fr: "Recherche" },
    icon: Search,
  },
];

const actionIcons: Record<string, LucideIcon> = {
  "create-pay-slip": FileSpreadsheet,
  "calculate-salary": Calculator,
  "register-employee": UserPlus,
  "review-invoice": ClipboardCheck,
  "add-client": Building2,
  "new-task": ClipboardList,
  "add-document": FileText,
  "ask-assistant": Sparkles,
  "draft-contract": FileText,
  "review-document": ClipboardCheck,
  "formal-notice": FileText,
  "new-case": FolderOpen,
};

const copy: Record<
  WorkspaceLocale,
  {
    navigation: string;
    shortcuts: string;
    collapse: string;
    expand: string;
    close: string;
  }
> = {
  ar: {
    navigation: "التنقل",
    shortcuts: "اختصارات المحاسب",
    collapse: "طي الشريط الجانبي",
    expand: "توسيع الشريط الجانبي",
    close: "إغلاق",
  },
  fr: {
    navigation: "Navigation",
    shortcuts: "Raccourcis comptable",
    collapse: "Réduire la barre latérale",
    expand: "Étendre la barre latérale",
    close: "Fermer",
  },
};

type Props = {
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  mobile?: boolean;
  onNavigate?: () => void;
  className?: string;
};

export function AccountantSidebar({
  collapsed = false,
  onCollapsedChange,
  mobile = false,
  onNavigate,
  className,
}: Props) {
  const { locale } = useI18n();
  const { data: access } = useAccess();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const config = getWorkspaceConfig(access?.profession);
  const c = copy[locale];
  const professionLabel = getWorkspaceText(config.shortLabel, locale);
  const spaceLabel = getWorkspaceText(config.label, locale);
  const isIconOnly = collapsed && !mobile;

  return (
    <aside
      className={cn(
        "flex h-full flex-col border-line bg-surface",
        mobile ? "w-full border-0" : "border-e",
        className,
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 border-b border-line px-3 py-3",
          isIconOnly && "justify-center px-2",
        )}
      >
        {!isIconOnly ? (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold uppercase tracking-wide text-teal">
              {professionLabel}
            </p>
            <p className="truncate text-sm font-extrabold text-ink">{spaceLabel}</p>
          </div>
        ) : null}
        {onCollapsedChange && !mobile ? (
          <button
            type="button"
            onClick={() => onCollapsedChange(!collapsed)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-[8px] text-ink-soft transition hover:bg-surface-2 hover:text-petrol"
            aria-label={collapsed ? c.expand : c.collapse}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4 rtl:-scale-x-100" />
            ) : (
              <PanelLeftClose className="h-4 w-4 rtl:-scale-x-100" />
            )}
          </button>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-3">
        <SectionTitle hidden={isIconOnly}>{c.navigation}</SectionTitle>
        <nav className="space-y-0.5">
          {primaryNav.map((item) => {
            const active =
              item.to === "/dashboard"
                ? pathname === "/dashboard"
                : item.to === "/clients"
                  ? pathname === "/clients" || pathname.startsWith("/workspaces/")
                  : pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <SidebarLink
                key={item.id}
                to={item.to}
                icon={item.icon}
                label={item.label[locale]}
                active={active}
                iconOnly={isIconOnly}
                onNavigate={onNavigate}
              />
            );
          })}
        </nav>

        <div className="my-3 border-t border-line" />

        <SectionTitle hidden={isIconOnly}>{c.shortcuts}</SectionTitle>
        <div className="space-y-0.5">
          {config.quickActions.map((action) => (
            <ShortcutLink
              key={action.id}
              action={action}
              locale={locale}
              iconOnly={isIconOnly}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}

function SectionTitle({ children, hidden }: { children: string; hidden?: boolean }) {
  if (hidden) return <div className="mb-2" />;
  return (
    <p className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-ink-soft/80">
      {children}
    </p>
  );
}

function SidebarLink({
  to,
  icon: Icon,
  label,
  active,
  iconOnly,
  search,
  onNavigate,
}: {
  to: NavItem["to"];
  icon: LucideIcon;
  label: string;
  active?: boolean;
  iconOnly?: boolean;
  search?: Record<string, string | undefined>;
  onNavigate?: () => void;
}) {
  return (
    <Link
      to={to}
      search={search}
      onClick={onNavigate}
      title={iconOnly ? label : undefined}
      className={cn(
        "group flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm font-semibold transition",
        iconOnly && "justify-center px-2",
        active
          ? "bg-petrol text-white shadow-[0_6px_16px_rgba(18,65,79,0.18)]"
          : "text-ink-soft hover:bg-teal/10 hover:text-petrol",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-white" : "text-teal")} aria-hidden />
      {!iconOnly ? <span className="truncate">{label}</span> : null}
    </Link>
  );
}

function ShortcutLink({
  action,
  locale,
  iconOnly,
  onNavigate,
}: {
  action: WorkspaceActionConfig;
  locale: WorkspaceLocale;
  iconOnly?: boolean;
  onNavigate?: () => void;
}) {
  const Icon = actionIcons[action.id] || ClipboardCheck;
  const label = getWorkspaceText(action.label, locale);
  const detail = getWorkspaceText(action.detail, locale);

  const className = cn(
    "group flex w-full items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-start transition hover:bg-teal/10",
    iconOnly && "justify-center px-2",
  );

  const inner = (
    <>
      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-[8px] bg-petrol/[0.08] text-petrol transition group-hover:bg-teal/15 group-hover:text-teal">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      {!iconOnly ? (
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">{label}</span>
          <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-soft">{detail}</span>
        </span>
      ) : null}
    </>
  );

  if (action.href === "/work") {
    return (
      <Link
        to="/work"
        search={{
          mode: action.mode,
          prompt: action.prompt ? getWorkspaceText(action.prompt, locale) : undefined,
        }}
        title={iconOnly ? label : undefined}
        onClick={onNavigate}
        className={className}
      >
        {inner}
      </Link>
    );
  }

  return (
    <Link
      to={action.href}
      title={iconOnly ? label : undefined}
      onClick={onNavigate}
      className={className}
    >
      {inner}
    </Link>
  );
}
