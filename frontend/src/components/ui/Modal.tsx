import * as React from "react";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../../lib/utils";

export interface ModalProps {
  open?: boolean;
  onClose?: () => void;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg";
  closable?: boolean;
  closeDisabled?: boolean;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "sm:max-w-md",
  md: "sm:max-w-lg",
  lg: "sm:max-w-2xl",
};

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

const openModalStack: symbol[] = [];
let bodyLockCount = 0;
let previousBodyOverflow: string | null = null;

export function acquireBodyScrollLock(): () => void {
  if (typeof document === "undefined") return () => {};
  if (bodyLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  bodyLockCount += 1;

  let released = false;
  return () => {
    if (released || typeof document === "undefined" || bodyLockCount === 0) return;
    released = true;
    bodyLockCount -= 1;
    if (bodyLockCount === 0) {
      document.body.style.overflow = previousBodyOverflow ?? "";
      previousBodyOverflow = null;
    }
  };
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement
  );
}

export function Modal({
  open = true,
  onClose,
  title,
  description,
  size = "md",
  closable = true,
  closeDisabled = false,
  footer,
  children,
  className,
  bodyClassName,
}: ModalProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const canCloseRef = useRef(closable && !closeDisabled && Boolean(onClose));

  onCloseRef.current = onClose;
  canCloseRef.current = closable && !closeDisabled && Boolean(onClose);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const token = Symbol("modal");
    openModalStack.push(token);
    const releaseBodyScrollLock = acquireBodyScrollLock();

    previousActiveRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    dialogRef.current?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (openModalStack[openModalStack.length - 1] !== token) return;

      if (event.key === "Escape") {
        if (event.defaultPrevented) return;
        if (canCloseRef.current) {
          event.preventDefault();
          onCloseRef.current?.();
        }
        return;
      }

      if (event.key === "Tab") {
        const container = dialogRef.current;
        if (!container) return;

        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          event.preventDefault();
          container.focus({ preventScroll: true });
          return;
        }

        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;

        if (active === container || !container.contains(active)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
          return;
        }

        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      const wasTop = openModalStack[openModalStack.length - 1] === token;
      const index = openModalStack.lastIndexOf(token);
      if (index !== -1) openModalStack.splice(index, 1);
      releaseBodyScrollLock();

      const previous = previousActiveRef.current;
      previousActiveRef.current = null;
      if (wasTop && previous && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  const canClose = closable && !closeDisabled && Boolean(onClose);

  return createPortal(
    <div
      onMouseDown={(event) => {
        if (canClose && event.target === event.currentTarget) {
          onClose?.();
        }
      }}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={cn(
          "w-full max-h-[90dvh] flex flex-col bg-[var(--bg-surface)] border-t sm:border border-[var(--border)] rounded-t-2xl sm:rounded-xl overflow-hidden outline-none shadow-[var(--shadow-popover)]",
          SIZE_CLASSES[size],
          className
        )}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-base font-semibold text-[var(--text-primary)] leading-snug"
            >
              {title}
            </h2>
            {description ? (
              <p id={descId} className="mt-0.5 text-xs text-[var(--text-muted)]">
                {description}
              </p>
            ) : null}
          </div>

          {closable && onClose ? (
            <button
              type="button"
              aria-label="Fechar modal"
              disabled={closeDisabled}
              onClick={onClose}
              className="t-press shrink-0 -mr-1.5 -mt-1 inline-flex size-9 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div
          className={cn(
            "flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5 space-y-3.5",
            !footer && "pb-[max(1rem,env(safe-area-inset-bottom))]",
            bodyClassName
          )}
        >
          {children}
        </div>

        {footer ? (
          <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              {footer}
            </div>
          </div>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
