import React, { useEffect, useRef, useState } from "react";
import { LogOut, Menu, Settings } from "lucide-react";
import type { PageKey, UserRole } from "../../types";
import { ThemeSwitcher } from "../ui/ThemeSwitcher";
import { Badge } from "../ui/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { APP_ROUTES } from "../../context/RouterContext";
import { cn } from "../../lib/utils";

interface TopbarProps {
  activePage: PageKey;
  onSelectPage?: (page: PageKey) => void;
  mobileMenuOpen?: boolean;
  onToggleMobileMenu?: () => void;
  menuButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

const pageTitles: Record<PageKey, string> = Object.fromEntries(
  APP_ROUTES.map((r) => [r.page, r.title])
) as Record<PageKey, string>;

const roleLabels: Record<UserRole, string> = {
  admin: "Administrador",
  member: "Membro",
  guest: "Convidado",
};

const previewRoles: UserRole[] = ["admin", "member", "guest"];

export function Topbar({
  activePage,
  onSelectPage,
  mobileMenuOpen = false,
  onToggleMobileMenu,
  menuButtonRef,
}: TopbarProps) {
  const { user, logout, isPreview, hasRole, setPreviewRole } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const title = pageTitles[activePage] || "Visão geral";

  const displayName = user?.name || user?.login || "Usuário";
  const displayLogin = user?.login || "";
  const displayRole = user ? roleLabels[user.role] : "";
  const initial = displayName.trim().charAt(0).toUpperCase() || "U";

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
    <header className="sticky top-0 z-20 h-14 bg-[var(--bg-surface)] border-b border-[var(--border)] flex items-center justify-between gap-2 sm:gap-4 px-3.5 sm:px-6 shrink-0">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        {onToggleMobileMenu && (
          <button
            ref={menuButtonRef}
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-sidebar-drawer"
            className="md:hidden t-press inline-flex items-center justify-center size-9 -ml-1 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
        <h1
          key={activePage}
          className="t-text-swap text-sm sm:text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)] m-0 truncate min-w-0"
        >
          {title}
        </h1>
        {isPreview && (
          <Badge tone="warn" dot className="shrink-0">
            <span className="sm:hidden">Preview</span>
            <span className="hidden sm:inline">Preview · dados simulados</span>
          </Badge>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        <ThemeSwitcher />

        <div ref={menuRef} className="relative">
          <button
            ref={triggerRef}
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Menu do usuário"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="t-press flex items-center gap-2 sm:gap-2.5 p-1 sm:pl-2 sm:pr-1 rounded-lg hover:bg-[var(--bg-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
          >
            <div className="text-right leading-tight max-sm:hidden">
              <div className="text-xs font-medium text-[var(--text-primary)]">{displayName}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{displayRole}</div>
            </div>
            <span className="w-8 h-8 rounded-full bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] select-none">
              {initial}
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Opções da conta"
              className="t-dropdown absolute right-0 mt-1.5 w-52 max-w-[calc(100vw-1.5rem)] rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] p-1.5 shadow-sm z-30"
            >
              <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1">
                <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                  {displayName}
                </div>
                <div className="text-[11px] text-[var(--text-muted)] truncate">
                  @{displayLogin} · {displayRole}
                </div>
              </div>

              {isPreview && setPreviewRole && (
                <div className="px-2 py-1.5 mb-1 border-b border-[var(--border-subtle)]">
                  <div className="text-[11px] text-[var(--text-muted)] mb-1.5">
                    Perfil simulado
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {previewRoles.map((role) => {
                      const active = user?.role === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => setPreviewRole(role)}
                          className={cn(
                            "px-1.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40",
                            active
                              ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                              : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          )}
                        >
                          {role}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {onSelectPage && hasRole("admin") && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onSelectPage("configuracoes");
                    setMenuOpen(false);
                  }}
                  className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
                >
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Configurações</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void logout();
                }}
                className="flex items-center gap-2 w-full px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isPreview ? "Ir para Login" : "Sair"}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
