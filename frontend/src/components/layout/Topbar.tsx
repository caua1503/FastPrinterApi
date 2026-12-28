import React, { useEffect, useRef, useState } from "react";
import { LogOut, Settings } from "lucide-react";
import type { PageKey } from "../../types";
import { ThemeSwitcher } from "../ui/ThemeSwitcher";

interface TopbarProps {
  activePage: PageKey;
  onSelectPage?: (page: PageKey) => void;
}

const pageTitles: Record<PageKey, string> = {
  dashboard: "Visão geral",
  impressoras: "Impressoras",
  manutencoes: "Manutenções",
  recargas: "Histórico de recargas",
  alertas: "Alertas e notificações",
  relatorios: "Relatórios",
  configuracoes: "Configurações",
};

export function Topbar({ activePage, onSelectPage }: TopbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const title = pageTitles[activePage] || "Visão geral";

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  return (
    <header className="h-14 bg-[var(--bg-surface)] border-b border-[var(--border)] flex items-center justify-between gap-4 px-6 shrink-0">
      <h1
        key={activePage}
        className="t-text-swap text-base font-semibold text-[var(--text-primary)] m-0 truncate"
      >
        {title}
      </h1>

      <div className="flex items-center gap-3 shrink-0">
        <ThemeSwitcher />

        <div ref={menuRef} className="relative">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Menu do usuário"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="t-press flex items-center gap-2.5 pl-2 pr-1 py-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            <div className="text-right leading-tight max-sm:hidden">
              <div className="text-xs font-medium text-[var(--text-primary)]">admin</div>
              <div className="text-[11px] text-[var(--text-muted)]">Administrador</div>
            </div>
            <span className="w-8 h-8 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] select-none">
              A
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Opções da conta"
              className="t-dropdown absolute right-0 mt-1.5 w-48 rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] p-1.5 shadow-sm z-30"
            >
              <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1">
                <div className="text-xs font-medium text-[var(--text-primary)]">admin</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">admin@empresa.com</div>
              </div>

              {onSelectPage && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectPage("configuracoes");
                    setMenuOpen(false);
                  }}
                  className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Configurações</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  alert("Sessão finalizada");
                }}
                className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sair</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
