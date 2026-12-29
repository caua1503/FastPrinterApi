import * as React from "react";
import { cn } from "../../lib/utils";

const fieldClasses =
  "h-9 w-full min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-3 text-base sm:text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors outline-none focus-visible:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function Input({ className, type = "text", ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(fieldClasses, className)}
      {...props}
    />
  );
}

function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(fieldClasses, "cursor-pointer", className)}
      {...props}
    />
  );
}

export { Input, NativeSelect };
