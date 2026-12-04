import { Outlet, createFileRoute } from "@tanstack/react-router";
import { PortalPermissionGate } from "@/components/company/portal-ui";
import { requirePortalPermission } from "@/lib/portal-guards";

export const Route = createFileRoute("/portal/employees")({
  beforeLoad: async ({ context }) => {
    await requirePortalPermission(context.queryClient, ["view_employees"]);
  },
  component: () => (
    <PortalPermissionGate anyOf={["view_employees"]}>
      <Outlet />
    </PortalPermissionGate>
  ),
});
