import React, { useEffect, useRef } from "react";
import type { PageKey } from "../../types";
import {
  LayoutDashboard,
  Printer,
  Building2,
  Package,
  Wrench,
  Bell,
  BarChart3,
  Settings,
  LogOut,
  X,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { useAuth } from "../../context/AuthContext";
import { useAlertsCount } from "../../context/AlertsCountContext";
import { APP_ROUTES, type RouteConfig, type RouteSection } from "../../context/RouterContext";
import { acquireBodyScrollLock } from "../ui/Modal";

interface SidebarProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const SECTION_ORDER: RouteSection[] = ["Operação", "Cadastros", "Análise", "Sistema"];

const pageIcons: Record<PageKey, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  impressoras: Printer,
  servicos: Wrench,
  alertas: Bell,
  departamentos: Building2,
  suprimentos: Package,
  relatorios: BarChart3,
  configuracoes: Settings,
};

export function Sidebar({
  activePage,
  onSelectPage,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const { hasRole, logout } = useAuth();
  const { pendingCount } = useAlertsCount();
  const drawerRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const visibleRoutes = APP_ROUTES.filter((route) => hasRole(route.minRole));

  useEffect(() => {
    if (!mobileOpen) return;

    closeButtonRef.current?.focus();
    const releaseBodyScrollLock = acquireBodyScrollLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        onCloseMobile?.();
        return;
      }

      if (e.key === "Tab" && drawerRef.current) {
        const focusable = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !drawerRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !drawerRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      releaseBodyScrollLock();
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (page: PageKey) => {
    onSelectPage(page);
    if (mobileOpen) {
      onCloseMobile?.();
    }
  };

  const groupedRoutes = SECTION_ORDER.map((section) => ({
    section,
    routes: visibleRoutes.filter((route) => route.section === section),
  })).filter((group) => group.routes.length > 0);

  const renderRouteButton = (route: RouteConfig, compactRail: boolean) => {
    const isActive = activePage === route.page;
    const Icon = pageIcons[route.page];
    const showAlertBadge = route.page === "alertas" && pendingCount > 0;
    const badgeText = pendingCount > 99 ? "99+" : String(pendingCount);

    return (
      <button
        key={route.page}
        type="button"
        onClick={() => handleSelect(route.page)}
        aria-label={showAlertBadge ? `${route.label} (${pendingCount} pendentes)` : route.label}
        title={showAlertBadge ? `${route.label} (${pendingCount} pendentes)` : route.label}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "t-press relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
          compactRail && "md:justify-center md:px-0 lg:justify-start lg:px-3",
          isActive
            ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
            : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        )}
      >
        <span className="relative inline-flex shrink-0">
          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
          {showAlertBadge && compactRail && (
            <span
              aria-hidden="true"
              className="hidden md:block lg:hidden absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--status-danger)]"
            />
          )}
        </span>
        <span className={cn("truncate flex-1", compactRail && "md:hidden lg:inline")}>
          {route.label}
        </span>
        {showAlertBadge && (
          <span
            className={cn(
              "text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-[var(--status-danger-bg)] text-[var(--status-danger)] font-medium leading-none",
              compactRail && "md:hidden lg:inline-flex"
            )}
          >
            {badgeText}
          </span>
        )}
      </button>
    );
  };

  const renderNavItems = (compactRail: boolean) =>
    groupedRoutes.map((group, index) => (
      <div
        key={group.section}
        role="group"
        aria-label={group.section}
        className={cn("flex flex-col gap-0.5", index > 0 && "pt-2")}
      >
        {index > 0 && compactRail && (
          <div
            aria-hidden="true"
            className="hidden md:block lg:hidden border-t border-[var(--border-subtle)] mx-2 mb-2"
          />
        )}
        <div
          className={cn(
            "px-3 pt-1 pb-1 text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)] select-none",
            compactRail && "md:hidden lg:block"
          )}
        >
          {group.section}
        </div>
        {group.routes.map((route) => renderRouteButton(route, compactRail))}
      </div>
    ));

  return (
    <>
      <aside className="hidden md:flex md:w-[68px] lg:w-[224px] bg-[var(--bg-surface)] border-r border-[var(--border)] flex-col shrink-0 select-none">
        <div className="h-14 flex items-center gap-2.5 md:justify-center md:px-0 lg:justify-start lg:px-4 border-b border-[var(--border)] shrink-0">
          <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
            <Printer className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)] truncate md:hidden lg:inline">
            FastPrinter
          </span>
        </div>

        <nav aria-label="Navegação principal" className="flex-1 flex flex-col gap-0.5 p-2.5 overflow-y-auto">
          {renderNavItems(true)}
        </nav>

        <div className="p-2.5 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={() => void logout()}
            aria-label="Sair"
            title="Sair"
            className="t-press flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] w-full text-left md:justify-center md:px-0 lg:justify-start lg:px-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate md:hidden lg:inline">Sair</span>
          </button>
        </div>
      </aside>

      {mobileOpen && (
        <div className="md:hidden fixed inset-0 z-40">
          <div
            aria-hidden="true"
            onClick={onCloseMobile}
            className="t-backdrop-in fixed inset-0 bg-black/50"
          />
          <aside
            ref={drawerRef}
            id="mobile-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navegação"
            className="t-drawer-in fixed inset-y-0 left-0 z-50 w-[248px] max-w-[82vw] bg-[var(--bg-surface)] border-r border-[var(--border)] flex flex-col select-none shadow-lg"
          >
            <div className="h-14 flex items-center justify-between gap-2 px-4 border-b border-[var(--border)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
                  <Printer className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)] truncate">
                  FastPrinter
                </span>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar menu"
                className="t-press inline-flex items-center justify-center size-9 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Navegação principal" className="flex-1 flex flex-col gap-0.5 p-2.5 overflow-y-auto">
              {renderNavItems(false)}
            </nav>

            <div className="p-2.5 border-t border-[var(--border)]">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  void logout();
                }}
                aria-label="Sair"
                className="t-press flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Sair</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
