import React from "react";
import type { StatusTone } from "./StatusBadge";
import { cn } from "../../lib/utils";

const dotByTone: Record<StatusTone, string> = {
  neutral: "bg-[var(--text-muted)]",
  ok: "bg-[var(--status-ok)]",
  info: "bg-[var(--status-info)]",
  warn: "bg-[var(--status-warn)]",
  danger: "bg-[var(--status-danger)]",
};

interface KpiCardProps {
  label: string;
  value: number | string;
  tone?: StatusTone;
  subtext?: string;
  className?: string;
}

export function KpiCard({ label, value, tone, subtext, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        "bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-5 text-left",
        className
      )}
    >
      <div className="flex items-center gap-2 mb-2">
        {tone && <span className={cn("w-2 h-2 rounded-full shrink-0", dotByTone[tone])} />}
        <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      </div>
      <div
        key={String(value)}
        className="t-number-pop text-2xl font-semibold tracking-tight tabular-nums text-[var(--text-primary)]"
      >
        {value}
      </div>
      {subtext && <div className="text-xs text-[var(--text-muted)] mt-1">{subtext}</div>}
    </div>
  );
}
