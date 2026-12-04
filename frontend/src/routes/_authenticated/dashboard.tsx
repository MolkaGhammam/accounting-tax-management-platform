import { createFileRoute } from "@tanstack/react-router";
import { WorkspaceListingPage } from "@/components/workspace/WorkspaceListingPage";

export const Route = createFileRoute("/_authenticated/dashboard")({
  component: WorkspaceListingPage,
});
