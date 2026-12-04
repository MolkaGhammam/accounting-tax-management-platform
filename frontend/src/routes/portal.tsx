import { Outlet, createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CompanyPortalShell } from "@/components/company/CompanyPortalShell";
import { PortalContext } from "@/components/company/portal-context";
import { useI18n } from "@/i18n";
import {
  api,
  clearCompanyToken,
  getCompanyToken,
  type CompanyPermission,
} from "@/lib/api";
import { translatePortalApiError } from "@/lib/portal-api-errors";
import { loadPortalBootstrap, portalBootstrapQueryKey } from "@/lib/portal-guards";

export const Route = createFileRoute("/portal")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const { token, portal } = await loadPortalBootstrap(context.queryClient);
    const onChangePassword = location.pathname.startsWith("/portal/change-password");
    if (portal.mustChangePassword && !onChangePassword) {
      throw redirect({ to: "/portal/change-password", replace: true });
    }
    if (!portal.mustChangePassword && onChangePassword) {
      throw redirect({ to: "/portal", replace: true });
    }
    return { companyToken: token, portalAccess: portal };
  },
  component: CompanyPortalLayout,
});

const copy = {
  fr: {
    invalid: "Session invalide. Reconnectez-vous.",
    expired: "Cet accès a expiré. Contactez votre comptable.",
    revoked: "Cet accès a été révoqué. Contactez votre comptable.",
    disabled: "Cet accès n'est plus disponible. Contactez votre comptable.",
    loading: "Chargement...",
  },
  ar: {
    invalid: "جلسة غير صالحة. أعد تسجيل الدخول.",
    expired: "انتهت صلاحية هذا الوصول. اتصل بمحاسبك.",
    revoked: "تم إلغاء هذا الوصول. اتصل بمحاسبك.",
    disabled: "هذا الوصول غير متاح. اتصل بمحاسبك.",
    loading: "جار التحميل...",
  },
};

function CompanyPortalLayout() {
  const navigate = useNavigate();
  const [sessionToken, setSessionToken] = useState(() => getCompanyToken() || "");
  const { locale, dir } = useI18n();
  const c = copy[locale];

  const accessQuery = useQuery({
    queryKey: portalBootstrapQueryKey(sessionToken),
    queryFn: () => api.companyPortalBootstrap(sessionToken),
    enabled: Boolean(sessionToken),
    retry: false,
    refetchInterval: 30_000,
  });

  const logout = useCallback(() => {
    clearCompanyToken();
    setSessionToken("");
    navigate({ to: "/auth", replace: true });
  }, [navigate]);

  useEffect(() => {
    if (!accessQuery.isError || !sessionToken) return;
    logout();
  }, [accessQuery.isError, sessionToken, logout]);

  const portal = accessQuery.data;
  const hasPermission = useCallback(
    (...keys: CompanyPermission[]) => {
      if (!portal) return false;
      return keys.some((k) => portal.permissions.includes(k));
    },
    [portal],
  );

  const ctx = useMemo(() => {
    if (!portal || !sessionToken) return null;
    return {
      token: sessionToken,
      portal,
      locale,
      hasPermission,
      logout,
    };
  }, [portal, sessionToken, locale, hasPermission, logout]);

  if (accessQuery.isLoading || !portal || !ctx) {
    return (
      <main className="min-h-screen bg-paper px-4 py-8 text-ink" dir={dir}>
        <div className="mx-auto max-w-lg rounded-[14px] border border-line bg-surface p-5 text-sm text-ink-soft">
          {accessQuery.isError ? translatePortalApiError(accessQuery.error, locale) : c.loading}
        </div>
      </main>
    );
  }

  return (
    <PortalContext.Provider value={ctx}>
      <div dir={dir} lang={locale === "ar" ? "ar-TN" : "fr-FR"}>
        {portal.mustChangePassword ? (
          <Outlet />
        ) : (
          <CompanyPortalShell>
            <Outlet />
          </CompanyPortalShell>
        )}
      </div>
    </PortalContext.Provider>
  );
}
