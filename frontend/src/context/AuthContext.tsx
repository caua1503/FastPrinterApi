import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { isPreviewMode } from "../config/env";
import {
  ApiError,
  changePasswordRequest,
  clearStoredTokens,
  completeFirstAccessRequest,
  fetchMe,
  getStoredTokens,
  loginRequest,
  logoutRequest,
  refreshAccessToken,
  setStoredTokens,
  setUnauthorizedHandler,
} from "../services/api";
import type { AuthUser, UserMeResponse, UserRole } from "../types";
import { getPublicPrinterToken, LOGIN_PATH, useRouter } from "./RouterContext";

const ROLE_LEVEL: Record<UserRole, number> = {
  guest: 0,
  member: 1,
  admin: 2,
};

export function hasMinRole(role: UserRole | undefined, minRole: UserRole): boolean {
  if (!role) return false;
  return ROLE_LEVEL[role] >= ROLE_LEVEL[minRole];
}

function isValidRole(value: unknown): value is UserRole {
  return value === "admin" || value === "member" || value === "guest";
}

interface JwtClaims {
  first_access?: boolean;
  role?: UserRole;
}

function parseJwtClaims(token: string | null): JwtClaims {
  if (!token) return {};
  const parts = token.split(".");
  if (parts.length < 2 || !parts[1]) return {};
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded)) as Record<string, unknown>;
    return {
      first_access: typeof payload.first_access === "boolean" ? payload.first_access : undefined,
      role: isValidRole(payload.role) ? payload.role : undefined,
    };
  } catch {
    return {};
  }
}

function buildAuthUser(me: UserMeResponse, accessToken: string | null): AuthUser {
  const claims = parseJwtClaims(accessToken);
  // Fail-closed: default to "guest" when /user/me does not yet expose role.
  const role: UserRole = isValidRole(me.role) ? me.role : claims.role ?? "guest";
  const firstAccess =
    typeof me.first_access === "boolean" ? me.first_access : Boolean(claims.first_access);

  return {
    id: me.id,
    login: me.login,
    name: me.name,
    role,
    first_access: firstAccess,
  };
}

function createPreviewUser(role: UserRole): AuthUser {
  return {
    id: 0,
    login: "preview",
    name: "Usuário Preview",
    role,
    first_access: false,
  };
}

export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPreview: boolean;
  login: (username: string, password: string, remember?: boolean) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
  completeFirstAccess: (currentPassword: string, newPassword: string) => Promise<void>;
  hasRole: (minRole: UserRole) => boolean;
  setPreviewRole?: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { navigate } = useRouter();
  const [previewRole, setPreviewRoleState] = useState<UserRole>("admin");
  const [user, setUser] = useState<AuthUser | null>(() =>
    isPreviewMode ? createPreviewUser("admin") : null
  );
  const [isLoading, setIsLoading] = useState<boolean>(() => !isPreviewMode);
  const authVersionRef = useRef(0);

  const setPreviewRole = useCallback((role: UserRole) => {
    setPreviewRoleState(role);
    if (isPreviewMode) {
      setUser(createPreviewUser(role));
    }
  }, []);

  const handleUnauthorized = useCallback(() => {
    authVersionRef.current += 1;
    setUser(null);
    if (!getPublicPrinterToken(window.location.pathname)) {
      navigate(LOGIN_PATH, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (isPreviewMode) return;
    setUnauthorizedHandler(handleUnauthorized);
    return () => setUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    if (isPreviewMode) {
      const mock = createPreviewUser(previewRole);
      setUser(mock);
      return mock;
    }

    const version = authVersionRef.current;
    const { accessToken, refreshToken } = getStoredTokens();
    if (!accessToken && !refreshToken) {
      if (authVersionRef.current === version) {
        setUser(null);
      }
      return null;
    }

    try {
      if (!accessToken && refreshToken) {
        const refreshed = await refreshAccessToken();
        if (authVersionRef.current !== version) return null;
        if (!refreshed) {
          clearStoredTokens();
          setUser(null);
          return null;
        }
      }

      const me = await fetchMe();
      if (authVersionRef.current !== version) return null;
      const latest = getStoredTokens().accessToken;
      const authUser = buildAuthUser(me, latest);
      setUser(authUser);
      return authUser;
    } catch {
      if (authVersionRef.current === version) {
        clearStoredTokens();
        setUser(null);
      }
      return null;
    }
  }, [previewRole]);

  useEffect(() => {
    if (isPreviewMode) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      await refreshSession();
      if (!cancelled) {
        setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [refreshSession]);

  const login = useCallback(
    async (username: string, password: string, remember = true): Promise<AuthUser> => {
      if (isPreviewMode) {
        const mock = createPreviewUser(previewRole);
        setUser(mock);
        return mock;
      }

      const version = ++authVersionRef.current;
      const tokens = await loginRequest(username, password, remember);
      setStoredTokens(tokens.access_token, tokens.refresh_token ?? null);

      try {
        const me = await fetchMe();
        const authUser = buildAuthUser(me, tokens.access_token);
        if (authVersionRef.current === version) {
          setUser(authUser);
        }
        return authUser;
      } catch (err) {
        if (authVersionRef.current === version) {
          clearStoredTokens();
          setUser(null);
        }
        throw err;
      }
    },
    [previewRole]
  );

  const logout = useCallback(async (): Promise<void> => {
    if (isPreviewMode) {
      navigate(LOGIN_PATH);
      return;
    }

    authVersionRef.current += 1;
    const { refreshToken } = getStoredTokens();
    try {
      if (refreshToken) {
        try {
          await logoutRequest(refreshToken);
        } catch (err) {
          // If the access token expired before clicking logout, refresh once to revoke the server refresh token.
          if (err instanceof ApiError && err.status === 401) {
            const renewed = await refreshAccessToken();
            if (renewed) {
              await logoutRequest(refreshToken);
            }
          }
        }
      }
    } catch {
      // Clear local session regardless of server revocation errors.
    } finally {
      clearStoredTokens();
      setUser(null);
      navigate(LOGIN_PATH, { replace: true });
    }
  }, [navigate]);

  const completeFirstAccess = useCallback(
    async (currentPassword: string, newPassword: string): Promise<void> => {
      if (isPreviewMode) {
        setUser((prev) => (prev ? { ...prev, first_access: false } : prev));
        return;
      }

      await changePasswordRequest(currentPassword, newPassword);
      try {
        await completeFirstAccessRequest();
      } catch {
        throw new ApiError(
          500,
          "Sua senha foi alterada, mas não foi possível concluir o primeiro acesso. Faça login novamente com a nova senha."
        );
      }

      const refreshed = await refreshAccessToken();
      if (!refreshed) {
        await logout();
        return;
      }
      setUser((prev) => (prev ? { ...prev, first_access: false } : prev));
    },
    [logout]
  );

  const hasRole = useCallback(
    (minRole: UserRole) => hasMinRole(user?.role, minRole),
    [user?.role]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      isPreview: isPreviewMode,
      login,
      logout,
      refreshSession,
      completeFirstAccess,
      hasRole,
      ...(isPreviewMode ? { setPreviewRole } : {}),
    }),
    [user, isLoading, login, logout, refreshSession, completeFirstAccess, hasRole, setPreviewRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }
  return ctx;
}
