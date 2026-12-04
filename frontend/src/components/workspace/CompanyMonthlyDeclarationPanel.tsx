import { MonthlyDeclarationSourcesPanel } from "@/components/workspace/MonthlyDeclarationSourcesPanel";

/**
 * Single entry point for the monthly declaration.
 *
 * The former summary and the standalone FOPROLOS/TCL calculator deliberately
 * stay outside this route: they used independent engines and could disagree
 * with the immutable declaration snapshot used to generate XML/XLSX.
 */
export function CompanyMonthlyDeclarationPanel({ workspaceId }: { workspaceId: string }) {
  return <MonthlyDeclarationSourcesPanel workspaceId={workspaceId} />;
}
