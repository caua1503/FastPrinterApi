import React from "react";
import type { PrinterStatus } from "../../types";
import { statusLabel } from "../../data/mockData";
import { cn } from "../../lib/utils";

export type StatusTone = "neutral" | "ok" | "info" | "warn" | "danger";

const toneStyles: Record<StatusTone, { bg: string; text: string; dot: string }> = {
  neutral: {
    bg: "bg-[var(--bg-subtle)]",
    text: "text-[var(--text-secondary)]",
    dot: "bg-[var(--text-muted)]",
  },
  ok: {
    bg: "bg-[var(--status-ok-bg)]",
    text: "text-[var(--status-ok)]",
    dot: "bg-[var(--status-ok)]",
  },
  info: {
    bg: "bg-[var(--status-info-bg)]",
    text: "text-[var(--status-info)]",
    dot: "bg-[var(--status-info)]",
  },
  warn: {
    bg: "bg-[var(--status-warn-bg)]",
    text: "text-[var(--status-warn)]",
    dot: "bg-[var(--status-warn)]",
  },
  danger: {
    bg: "bg-[var(--status-danger-bg)]",
    text: "text-[var(--status-danger)]",
    dot: "bg-[var(--status-danger)]",
  },
};

export const printerStatusTone: Record<PrinterStatus, StatusTone> = {
  excelente: "ok",
  bom: "info",
  ruim: "warn",
  critico: "danger",
};

interface BadgeProps {
  tone?: StatusTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

export function Badge({ tone = "neutral", dot = false, children, className }: BadgeProps) {
  const styles = toneStyles[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        tone === "neutral"
          ? "rounded-md border border-[var(--border)]"
          : "rounded-full",
        styles.bg,
        styles.text,
        className
      )}
    >
      {dot && <span aria-hidden="true" className={cn("w-1.5 h-1.5 rounded-full shrink-0", styles.dot)} />}
      {children}
    </span>
  );
}

interface StatusBadgeProps {
  status: PrinterStatus;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const tone = printerStatusTone[status] ?? "neutral";
  return (
    <Badge tone={tone} dot className={className}>
      {statusLabel[status] || status}
    </Badge>
  );
}

export function StatusDot({ status, className }: StatusBadgeProps) {
  const styles = toneStyles[printerStatusTone[status] ?? "neutral"];
  const label = statusLabel[status] || status;

  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]", className)}>
      <span aria-hidden="true" className={cn("w-2 h-2 rounded-full shrink-0", styles.dot)} />
      {label}
    </span>
  );
}
