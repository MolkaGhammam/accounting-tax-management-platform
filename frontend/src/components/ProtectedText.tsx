import type { ReactNode } from "react";

/**
 * Wraps legal content so it cannot be selected, copied, dragged or
 * right-clicked. Content is rendered as plain text — never as a
 * downloadable file.
 */
export function ProtectedText({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const prevent = (e: React.SyntheticEvent) => e.preventDefault();
  return (
    <div
      className={`protected-text ${className}`}
      onCopy={prevent}
      onCut={prevent}
      onContextMenu={prevent}
      onDragStart={prevent}
      aria-label="Contenu protégé"
    >
      {children}
    </div>
  );
}
