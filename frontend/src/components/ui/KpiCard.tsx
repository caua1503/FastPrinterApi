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
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export function KpiCard({
  label,
  value,
  tone,
  subtext,
  footer,
  onClick,
  className,
}: KpiCardProps) {
  const baseClassName = cn(
    "bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl p-3.5 sm:px-[18px] sm:py-4 text-left w-full min-w-0",
    onClick &&
      "t-press cursor-pointer hover:border-[var(--text-muted)]/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
    className
  );

  const content = (
    <>
      <div className="flex items-center gap-2 mb-1.5 sm:mb-2 min-w-0">
        {tone && <span aria-hidden="true" className={cn("w-2 h-2 rounded-full shrink-0", dotByTone[tone])} />}
        <span className="text-xs font-medium text-[var(--text-secondary)] truncate">{label}</span>
      </div>
      <div
        key={String(value)}
        className="t-number-pop text-xl sm:text-2xl font-semibold tracking-[-0.025em] leading-[1.15] tabular-nums text-[var(--text-primary)] truncate"
      >
        {value}
      </div>
      {subtext && <div className="text-xs text-[var(--text-muted)] mt-1 tabular-nums truncate">{subtext}</div>}
      {footer && <div className="mt-2.5">{footer}</div>}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClassName}>
        {content}
      </button>
    );
  }

  return <div className={baseClassName}>{content}</div>;
}
