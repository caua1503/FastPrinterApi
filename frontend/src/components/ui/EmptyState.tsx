import React from "react";
import { cn } from "../../lib/utils";

interface EmptyStateProps {
  message: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ message, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("py-10 px-4 text-center", className)}>
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
      {description && <p className="text-xs text-[var(--text-muted)] mt-1">{description}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}
