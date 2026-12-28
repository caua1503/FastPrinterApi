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

function parseTargetLocation(rawTarget: string): { pathname: string; search: string } {
  const withoutHash = rawTarget.split("#")[0] ?? "/";
  const qIndex = withoutHash.indexOf("?");
  if (qIndex === -1) {
    return { pathname: normalizePath(withoutHash), search: "" };
  }
  const pathname = normalizePath(withoutHash.slice(0, qIndex));
  const rawQuery = withoutHash.slice(qIndex + 1);
  return { pathname, search: rawQuery ? `?${rawQuery}` : "" };
}

export function getRouteByPath(pathname: string): RouteConfig | undefined {
  const normalized = normalizePath(pathname);
  return APP_ROUTES.find((route) => route.path === normalized);
}

export interface NavigateOptions {
  replace?: boolean;
  query?: Record<string, string | number | undefined | null>;
}

interface RouterContextValue {
  pathname: string;
  search: string;
  searchParams: URLSearchParams;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  navigateToPage: (page: PageKey, options?: NavigateOptions) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [locationState, setLocationState] = useState<{ pathname: string; search: string }>(() => ({
    pathname: normalizePath(window.location.pathname),
    search: window.location.search || "",
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        pathname: normalizePath(window.location.pathname),
        search: window.location.search || "",
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const next = parseTargetLocation(to);
    const fullNext = `${next.pathname}${next.search}`;
    const currentFull = `${normalizePath(window.location.pathname)}${window.location.search || ""}`;
    if (fullNext === currentFull) {
      setLocationState(next);
      return;
    }
    if (options?.replace) {
      window.history.replaceState(null, "", fullNext);
    } else {
      window.history.pushState(null, "", fullNext);
    }
    setLocationState(next);
  }, []);

  const navigateToPage = useCallback(
    (page: PageKey, options?: NavigateOptions) => {
      let target = PAGE_PATHS[page];
      if (options?.query) {
        const params = new URLSearchParams();
        for (const [key, val] of Object.entries(options.query)) {
          if (val !== undefined && val !== null && String(val) !== "") {
            params.set(key, String(val));
          }
        }
        const qs = params.toString();
        if (qs) {
          target = `${target}?${qs}`;
        }
      }
      navigate(target, { replace: options?.replace });
    },
    [navigate]
  );

  const searchParams = useMemo(
    () => new URLSearchParams(locationState.search),
    [locationState.search]
  );

  const value = useMemo(
    () => ({
      pathname: locationState.pathname,
      search: locationState.search,
      searchParams,
      navigate,
      navigateToPage,
    }),
    [locationState.pathname, locationState.search, searchParams, navigate, navigateToPage]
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
