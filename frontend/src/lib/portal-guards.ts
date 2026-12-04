import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import {
  api,
  getCompanyToken,
  type CompanyPermission,
  type CompanyPortalBootstrap,
} from "@/lib/api";

export function portalBootstrapQueryKey(token: string) {
  return ["company-portal", token] as const;
}

export async function loadPortalBootstrap(queryClient: QueryClient): Promise<{
  token: string;
  portal: CompanyPortalBootstrap;
}> {
  const token = getCompanyToken();
  if (!token) {
    throw redirect({ to: "/auth", replace: true });
  }

  try {
    const portal = await queryClient.ensureQueryData({
      queryKey: portalBootstrapQueryKey(token),
      queryFn: () => api.companyPortalBootstrap(token),
    });
    return { token, portal };
  } catch {
    throw redirect({ to: "/auth", replace: true });
  }
}

export function assertPortalPermission(
  permissions: CompanyPermission[],
  anyOf: CompanyPermission[],
) {
  if (!anyOf.some((key) => permissions.includes(key))) {
    throw redirect({ to: "/portal", replace: true });
  }
}

/** Aligné backend : seules les saisies en attente / rejetées restent modifiables. */
export function isPortalSubmissionMutable(reviewStatus?: string | null) {
  return !reviewStatus || reviewStatus === "pending_review" || reviewStatus === "rejected";
}

export async function requirePortalPermission(
  queryClient: QueryClient,
  anyOf: CompanyPermission[],
) {
  const { token, portal } = await loadPortalBootstrap(queryClient);
  assertPortalPermission(portal.permissions, anyOf);
  return { token, portal };
}
