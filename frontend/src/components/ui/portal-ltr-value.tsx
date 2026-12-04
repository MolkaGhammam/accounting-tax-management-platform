import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Keeps numbers/dates readable inside RTL pages. */
export function PortalLtrValue({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span dir="ltr" className={cn("inline-block text-start tabular-nums", className)}>
      {children}
    </span>
  );
}
