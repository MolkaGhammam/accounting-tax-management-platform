import { createFileRoute } from "@tanstack/react-router";
import { FiscalDocumentsPanel } from "@/components/workspace/FiscalDocumentsPanel";
import { usePortal } from "@/components/company/portal-context";
import { PortalPermissionGate } from "@/components/company/portal-ui";
import { requirePortalPermission } from "@/lib/portal-guards";

export const Route = createFileRoute("/portal/purchases")({
  beforeLoad: async ({ context }) => requirePortalPermission(context.queryClient, ["manage_purchases"]),
  component: () => (
    <PortalPermissionGate anyOf={["manage_purchases"]}>
      <PurchasesPage />
    </PortalPermissionGate>
  ),
});

function PurchasesPage() {
  const { token, portal } = usePortal();
  return <FiscalDocumentsPanel workspaceId={portal.company.id} kind="purchase" showCreation showDocuments allowValidation={false} portalToken={token} />;
}
