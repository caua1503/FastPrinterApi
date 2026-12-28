import React from "react";
import { cn } from "../../lib/utils";

interface EmptyStateProps {
  message: string;
  description?: string;
  className?: string;
}

export function EmptyState({ message, description, className }: EmptyStateProps) {
  return (
    <div className={cn("py-10 px-4 text-center", className)}>
      <p className="text-sm text-[var(--text-secondary)]">{message}</p>
      {description && <p className="text-xs text-[var(--text-muted)] mt-1">{description}</p>}
    </div>
  );
}
