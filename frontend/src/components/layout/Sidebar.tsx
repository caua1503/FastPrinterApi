import React from "react";
import type { PageKey } from "../../types";
import {
  LayoutDashboard,
  Printer,
  Building2,
  Package,
  Wrench,
  History,
  Bell,
  BarChart3,
  Settings,
  LogOut,
} from "lucide-react";
import { cn } from "../../lib/utils";
import { useAuth } from "../../context/AuthContext";
import { useAlertsCount } from "../../context/AlertsCountContext";
import { APP_ROUTES } from "../../context/RouterContext";

interface SidebarProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
}

const pageIcons: Record<PageKey, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  impressoras: Printer,
  departamentos: Building2,
  suprimentos: Package,
  manutencoes: Wrench,
  recargas: History,
  alertas: Bell,
  relatorios: BarChart3,
  configuracoes: Settings,
};

export function Sidebar({ activePage, onSelectPage }: SidebarProps) {
  const { hasRole, logout } = useAuth();
  const { pendingCount } = useAlertsCount();
  const visibleRoutes = APP_ROUTES.filter((route) => hasRole(route.minRole));

  return (
    <aside className="w-[224px] max-md:w-[68px] bg-[var(--bg-surface)] border-r border-[var(--border)] flex flex-col shrink-0 select-none">
      <div className="h-14 flex items-center gap-2.5 px-4 max-md:justify-center max-md:px-0 border-b border-[var(--border)] shrink-0">
        <span className="w-7 h-7 rounded-lg bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center shrink-0">
          <Printer className="w-4 h-4" />
        </span>
        <span className="text-sm font-semibold tracking-tight text-[var(--text-primary)] truncate max-md:hidden">
          FastPrinter
        </span>
      </div>

      <nav aria-label="Navegação principal" className="flex-1 flex flex-col gap-0.5 p-2.5">
        {visibleRoutes.map((route) => {
          const isActive = activePage === route.page;
          const Icon = pageIcons[route.page];
          const showAlertBadge = route.page === "alertas" && pendingCount > 0;
          const badgeText = pendingCount > 99 ? "99+" : String(pendingCount);

          return (
            <button
              key={route.page}
              type="button"
              onClick={() => onSelectPage(route.page)}
              aria-label={showAlertBadge ? `${route.label} (${pendingCount} pendentes)` : route.label}
              title={showAlertBadge ? `${route.label} (${pendingCount} pendentes)` : route.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "t-press relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] w-full text-left max-md:justify-center max-md:px-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                isActive
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              )}
            >
              <span className="relative inline-flex shrink-0">
                <Icon className="w-4 h-4 shrink-0" />
                {showAlertBadge && (
                  <span
                    aria-hidden="true"
                    className="hidden max-md:block absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--status-danger)]"
                  />
                )}
              </span>
              <span className="truncate flex-1 max-md:hidden">{route.label}</span>
              {showAlertBadge && (
                <span className="max-md:hidden text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-[var(--status-danger-bg)] text-[var(--status-danger)] font-medium leading-none">
                  {badgeText}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-2.5 border-t border-[var(--border)]">
        <button
          type="button"
          onClick={() => void logout()}
          aria-label="Sair"
          title="Sair"
          className="t-press flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] w-full text-left max-md:justify-center max-md:px-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate max-md:hidden">Sair</span>
        </button>
      </div>
    </aside>
  );
}
