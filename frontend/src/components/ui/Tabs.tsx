import React from "react";
import { cn } from "../../lib/utils";

export interface TabItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

interface UnderlineTabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  size?: "sm" | "md";
}

export function UnderlineTabs<T extends string = string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
  size = "md",
}: UnderlineTabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "flex items-center border-b border-[var(--border)] overflow-x-auto no-scrollbar max-w-full",
        size === "sm" ? "gap-4 sm:gap-[18px]" : "gap-4 sm:gap-5",
        className
      )}
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.value)}
            className={cn(
              "t-press relative inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 -mb-px px-0 py-3 text-[13px] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
              active
                ? "border-[var(--accent)] text-[var(--text-primary)] font-semibold"
                : "border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]"
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="font-mono text-[11px] tabular-nums px-1.5 py-[1px] rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
