import {
  Banknote,
  CalendarDays,
  CalendarX2,
  FolderOpen,
  Gift,
  Headphones,
  LayoutDashboard,
  Settings,
  ShoppingBag,
  ShoppingCart,
  UserRound,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { CompanyPermission } from "@/lib/api";

export type PortalNavId = "overview" | "employees" | "documents" | "settings" | "sales" | "purchases";

export type PortalNavItem = {
  id: PortalNavId;
  to: string;
  icon: LucideIcon;
  permissions: CompanyPermission[] | null;
  fr: string;
  ar: string;
};

/** Sidebar principal — modules RH via fiche employé. */
export const PORTAL_NAV: PortalNavItem[] = [
  {
    id: "overview",
    to: "/portal",
    icon: LayoutDashboard,
    permissions: null,
    fr: "Vue d'ensemble",
    ar: "نظرة عامة",
  },
  {
    id: "employees",
    to: "/portal/employees",
    icon: UsersRound,
    permissions: ["view_employees"],
    fr: "Employés",
    ar: "الموظفون",
  },
  {
    id: "documents",
    to: "/portal/documents",
    icon: FolderOpen,
    permissions: ["upload_documents", "upload_invoices", "view_uploaded_documents"],
    fr: "Documents",
    ar: "المستندات",
  },
  {
    id: "settings",
    to: "/portal/settings",
    icon: Settings,
    permissions: null,
    fr: "Paramètres",
    ar: "الإعدادات",
  },
  {
    id: "sales",
    to: "/portal/sales",
    icon: ShoppingCart,
    permissions: ["manage_sales"],
    fr: "Vente",
    ar: "المبيعات",
  },
  {
    id: "purchases",
    to: "/portal/purchases",
    icon: ShoppingBag,
    permissions: ["manage_purchases"],
    fr: "Achat",
    ar: "المشتريات",
  },
];

export function filterPortalNav(permissions: CompanyPermission[]) {
  return PORTAL_NAV.filter((item) => {
    if (!item.permissions) return true;
    return item.permissions.some((p) => permissions.includes(p));
  });
}

/** Landing after portal login: dashboard, else first permitted module. */
export function portalLandingPath(permissions: CompanyPermission[]): "/portal" | "/portal/employees" | "/portal/documents" | "/portal/settings" {
  const nav = filterPortalNav(permissions);
  const preferred = nav.find((item) => item.id === "overview") || nav[0];
  if (!preferred) return "/portal";
  if (preferred.to === "/portal/employees") return "/portal/employees";
  if (preferred.to === "/portal/documents") return "/portal/documents";
  if (preferred.to === "/portal/settings") return "/portal/settings";
  return "/portal";
}

export type EmployeeTabId =
  | "profile"
  | "absences"
  | "holidays"
  | "bonuses"
  | "convention"
  | "salary"
  | "advances";

export type EmployeeAction = {
  id: EmployeeTabId;
  icon: LucideIcon;
  permissions: CompanyPermission[] | null;
  fr: string;
  ar: string;
  /** Open the add form after navigating to the tab */
  openAdd?: boolean;
};

export function employeeRowActions(): EmployeeAction[] {
  return [
    {
      id: "profile",
      icon: UserRound,
      permissions: ["view_employees"],
      fr: "Voir le profil",
      ar: "عرض الملف الشخصي",
    },
    {
      id: "absences",
      icon: CalendarX2,
      permissions: ["manage_absences"],
      fr: "Absences",
      ar: "الغيابات",
      openAdd: true,
    },
    {
      id: "holidays",
      icon: CalendarDays,
      permissions: ["manage_absences"],
      fr: "Jours fériés",
      ar: "العطل الرسمية",
    },
    {
      id: "bonuses",
      icon: Gift,
      permissions: ["submit_payroll_variables"],
      fr: "Primes",
      ar: "المنح",
      openAdd: true,
    },
    {
      id: "convention",
      icon: Gift,
      permissions: ["view_employees"],
      fr: "Primes convention",
      ar: "منح الاتفاقية",
    },
    {
      id: "salary",
      icon: Wallet,
      permissions: ["submit_salary_advances", "submit_payroll_variables"],
      fr: "Salaire",
      ar: "الراتب",
    },
    {
      id: "advances",
      icon: Banknote,
      permissions: ["submit_salary_advances"],
      fr: "Avances et prêts",
      ar: "السلفات والقروض",
      openAdd: true,
    },
  ];
}

export function filterEmployeeActions(permissions: CompanyPermission[]) {
  return employeeRowActions().filter((item) => {
    if (!item.permissions) return true;
    return item.permissions.some((p) => permissions.includes(p));
  });
}

export const helpCopy = {
  fr: {
    title: "Besoin d'aide ?",
    hint: "Contactez votre comptable pour toute question.",
    action: "Envoyer un message",
  },
  ar: {
    title: "تحتاج إلى مساعدة؟",
    hint: "تواصل مع محاسبكم لأي استفسار.",
    action: "إرسال رسالة",
  },
};

export { Headphones };
