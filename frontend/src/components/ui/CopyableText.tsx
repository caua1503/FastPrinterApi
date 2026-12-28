import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "../../lib/utils";

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback for non-HTTPS origins (e.g. LAN HTTP :8088) or denied clipboard permission.
    }
  }

  if (typeof document === "undefined") return false;

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.left = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

export interface CopyableTextProps {
  value: string;
  label?: string;
  displayValue?: string;
  mono?: boolean;
  className?: string;
}

export function CopyableText({
  value,
  label,
  displayValue,
  mono = true,
  className,
}: CopyableTextProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = useCallback(
    async (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      const ok = await copyTextWithFallback(value);
      if (!ok || !mountedRef.current) return;

      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        if (!mountedRef.current) return;
        setCopied(false);
        timerRef.current = null;
      }, 1500);
    },
    [value]
  );

  const ariaLabel = copied
    ? `${label || value} copiado`
    : `Copiar ${label || value}`;

  return (
    <button
      type="button"
      onClick={(e) => void handleCopy(e)}
      aria-label={ariaLabel}
      title={copied ? "Copiado" : `Copiar ${label || value}`}
      className={cn(
        "t-press inline-flex items-center gap-[5px] max-w-full min-w-0 rounded-[5px] px-1.5 py-[1px] bg-[var(--bg-subtle)] border border-transparent hover:border-[var(--border)] text-[11px] leading-[1.5] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
        mono && "font-mono tabular-nums",
        copied &&
          "text-[var(--status-ok)] hover:text-[var(--status-ok)] border-[var(--status-ok)]/35 hover:border-[var(--status-ok)]/45",
        className
      )}
    >
      <span className="truncate">{copied ? "Copiado" : (displayValue ?? value)}</span>
      <span key={copied ? "ok" : "copy"} className="t-icon-swap inline-flex items-center shrink-0">
        {copied ? (
          <Check className="w-3 h-3 text-[var(--status-ok)]" aria-hidden="true" />
        ) : (
          <Copy className="w-3 h-3 opacity-75" aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

export interface CopyableIpProps {
  ip: string;
  className?: string;
}

export function CopyableIp({ ip, className }: CopyableIpProps) {
  return (
    <CopyableText
      value={ip}
      label={`IP ${ip}`}
      mono
      className={className}
    />
  );
}
