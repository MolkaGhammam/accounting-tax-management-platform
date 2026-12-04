import { createFileRoute } from "@tanstack/react-router";
import { FiscalDocumentsPanel } from "@/components/workspace/FiscalDocumentsPanel";
import { usePortal } from "@/components/company/portal-context";
import { PortalPermissionGate } from "@/components/company/portal-ui";
import { requirePortalPermission } from "@/lib/portal-guards";

export const Route = createFileRoute("/portal/sales")({
  beforeLoad: async ({ context }) => requirePortalPermission(context.queryClient, ["manage_sales"]),
  component: () => (
    <PortalPermissionGate anyOf={["manage_sales"]}>
      <SalesPage />
    </PortalPermissionGate>
  ),
});

function SalesPage() {
  const { token, portal } = usePortal();
  return <FiscalDocumentsPanel workspaceId={portal.company.id} kind="sale" showCreation showDocuments allowValidation={false} portalToken={token} />;
}
