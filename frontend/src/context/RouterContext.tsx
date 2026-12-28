import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PageKey, UserRole } from "../types";

export interface RouteConfig {
  path: string;
  page: PageKey;
  label: string;
  title: string;
  minRole: UserRole;
}

export const LOGIN_PATH = "/login";

export const APP_ROUTES: RouteConfig[] = [
  { path: "/", page: "dashboard", label: "Dashboard", title: "Visão geral", minRole: "guest" },
  { path: "/impressoras", page: "impressoras", label: "Impressoras", title: "Impressoras", minRole: "member" },
  { path: "/departamentos", page: "departamentos", label: "Departamentos", title: "Departamentos", minRole: "member" },
  { path: "/suprimentos", page: "suprimentos", label: "Suprimentos", title: "Suprimentos", minRole: "member" },
  { path: "/manutencoes", page: "manutencoes", label: "Manutenções", title: "Manutenções", minRole: "member" },
  { path: "/recargas", page: "recargas", label: "Recargas", title: "Histórico de recargas", minRole: "member" },
  { path: "/alertas", page: "alertas", label: "Alertas", title: "Alertas e notificações", minRole: "member" },
  { path: "/relatorios", page: "relatorios", label: "Relatórios", title: "Relatórios", minRole: "member" },
  { path: "/configuracoes", page: "configuracoes", label: "Configurações", title: "Configurações", minRole: "admin" },
];

export const PAGE_PATHS: Record<PageKey, string> = {
  dashboard: "/",
  impressoras: "/impressoras",
  departamentos: "/departamentos",
  suprimentos: "/suprimentos",
  manutencoes: "/manutencoes",
  recargas: "/recargas",
  alertas: "/alertas",
  relatorios: "/relatorios",
  configuracoes: "/configuracoes",
};

function normalizePath(rawPath: string): string {
  const withoutQuery = rawPath.split(/[?#]/)[0] ?? "/";
  const trimmed = withoutQuery.replace(/\/+$/, "");
  return trimmed || "/";
}

export function getRouteByPath(pathname: string): RouteConfig | undefined {
  const normalized = normalizePath(pathname);
  return APP_ROUTES.find((route) => route.path === normalized);
}

interface RouterContextValue {
  pathname: string;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  navigateToPage: (page: PageKey, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [pathname, setPathname] = useState<string>(() =>
    normalizePath(window.location.pathname)
  );

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const nextPath = normalizePath(to);
    if (nextPath === normalizePath(window.location.pathname)) {
      setPathname(nextPath);
      return;
    }
    if (options?.replace) {
      window.history.replaceState(null, "", nextPath);
    } else {
      window.history.pushState(null, "", nextPath);
    }
    setPathname(nextPath);
  }, []);

  const navigateToPage = useCallback(
    (page: PageKey, options?: { replace?: boolean }) => {
      navigate(PAGE_PATHS[page], options);
    },
    [navigate]
  );

  const value = useMemo(
    () => ({ pathname, navigate, navigateToPage }),
    [pathname, navigate, navigateToPage]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error("useRouter deve ser usado dentro de RouterProvider");
  }
  return ctx;
}
