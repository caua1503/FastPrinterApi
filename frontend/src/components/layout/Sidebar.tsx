import React from "react";
import type { PageKey } from "../../types";
import {
  LayoutDashboard,
  Printer,
  Wrench,
  History,
  Bell,
  BarChart3,
  Settings,
  LogOut,
} from "lucide-react";
import { cn } from "../../lib/utils";

interface SidebarProps {
  activePage: PageKey;
  onSelectPage: (page: PageKey) => void;
}

interface NavItemConfig {
  key: PageKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItemConfig[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "impressoras", label: "Impressoras", icon: Printer },
  { key: "manutencoes", label: "Manutenções", icon: Wrench },
  { key: "recargas", label: "Recargas", icon: History },
  { key: "alertas", label: "Alertas", icon: Bell },
  { key: "relatorios", label: "Relatórios", icon: BarChart3 },
  { key: "configuracoes", label: "Configurações", icon: Settings },
];

export function Sidebar({ activePage, onSelectPage }: SidebarProps) {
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
        {navItems.map((item) => {
          const isActive = activePage === item.key;
          const Icon = item.icon;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectPage(item.key)}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "t-press flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] w-full text-left max-md:justify-center max-md:px-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                isActive
                  ? "bg-[var(--bg-active)] text-[var(--text-primary)] font-medium"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-md:hidden">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-2.5 border-t border-[var(--border)]">
        <button
          type="button"
          onClick={() => alert("Sessão finalizada")}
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
