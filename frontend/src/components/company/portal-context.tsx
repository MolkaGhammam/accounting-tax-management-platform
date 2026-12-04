import { createContext, useContext } from "react";
import type { CompanyPermission, CompanyPortalBootstrap } from "@/lib/api";

export type PortalContextValue = {
  token: string;
  portal: CompanyPortalBootstrap;
  locale: "ar" | "fr";
  hasPermission: (...keys: CompanyPermission[]) => boolean;
  logout: () => void;
};

export const PortalContext = createContext<PortalContextValue | null>(null);

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) throw new Error("usePortal must be used within portal layout");
  return ctx;
}
