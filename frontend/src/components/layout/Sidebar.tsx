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

          return (
            <button
              key={route.page}
              type="button"
              onClick={() => onSelectPage(route.page)}
              aria-label={route.label}
              title={route.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "t-press flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] w-full text-left max-md:justify-center max-md:px-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                isActive
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-md:hidden">{route.label}</span>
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
