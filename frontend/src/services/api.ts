import { apiBaseUrl } from "../config/env";
import type { DashboardSummary, TokenResponse, UserMeResponse } from "../types";

const ACCESS_TOKEN_KEY = "fastprinter_access_token";
const REFRESH_TOKEN_KEY = "fastprinter_refresh_token";

const NO_REFRESH_PATHS = new Set([
  "/api/v1/auth/token",
  "/api/v1/auth/refresh-token",
  "/api/v1/auth/logout",
]);

export class ApiError extends Error {
  status: number;
  detail: string;
  data?: unknown;

  constructor(status: number, detail: string, data?: unknown) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.data = data;
  }
}

export interface StoredTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

export function getStoredTokens(): StoredTokens {
  try {
    return {
      accessToken: localStorage.getItem(ACCESS_TOKEN_KEY),
      refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
    };
  } catch {
    return { accessToken: null, refreshToken: null };
  }
}

let authEpoch = 0;

export function setStoredTokens(accessToken: string, refreshToken?: string | null): void {
  authEpoch += 1;
  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken !== undefined) {
      if (refreshToken) {
        localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
      } else {
        localStorage.removeItem(REFRESH_TOKEN_KEY);
      }
    }
  } catch {
    // Storage unavailable (private mode or blocked); session stays in memory only for current request.
  }
}

export function clearStoredTokens(): void {
  authEpoch += 1;
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore storage errors on cleanup.
  }
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

function notifyUnauthorized(): void {
  clearStoredTokens();
  unauthorizedHandler?.();
}

function buildUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${apiBaseUrl}${normalized}`;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) {
    return undefined;
  }
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractErrorDetail(status: number, data: unknown): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail?: unknown }).detail;
    if (typeof detail === "string" && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0];
      if (first && typeof first === "object" && "msg" in first && typeof first.msg === "string") {
        return first.msg;
      }
    }
  }
  if (typeof data === "string" && data.trim()) {
    return data;
  }
  if (status === 401) return "Sessão expirada ou credenciais inválidas.";
  if (status === 403) return "Você não tem permissão para acessar este recurso.";
  if (status >= 500) return "Erro interno ao comunicar com o servidor.";
  return `Erro na requisição (${status}).`;
}

type RefreshResult =
  | { status: "ok"; token: string }
  | { status: "unauthorized" }
  | { status: "error"; error: ApiError };

let refreshPromise: Promise<RefreshResult> | null = null;

async function refreshAccessTokenDetailed(): Promise<RefreshResult> {
  if (refreshPromise) return refreshPromise;

  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return { status: "unauthorized" };

  const startEpoch = authEpoch;

  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const response = await fetch(buildUrl("/api/v1/auth/refresh-token"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token_str: refreshToken }),
      });

      const data = await parseBody(response);

      if (response.status === 401 || response.status === 403) {
        return { status: "unauthorized" };
      }

      if (!response.ok) {
        return {
          status: "error",
          error: new ApiError(response.status, extractErrorDetail(response.status, data), data),
        };
      }

      if (!data || typeof data !== "object" || !("access_token" in data)) {
        return { status: "unauthorized" };
      }

      const token = (data as TokenResponse).access_token;
      if (typeof token !== "string" || !token) return { status: "unauthorized" };

      // Avoid writing a refreshed token if logout/login happened while the refresh was in flight.
      if (authEpoch !== startEpoch || getStoredTokens().refreshToken !== refreshToken) {
        return { status: "unauthorized" };
      }

      setStoredTokens(token);
      return { status: "ok", token };
    } catch {
      return {
        status: "error",
        error: new ApiError(0, "Não foi possível conectar ao servidor. Verifique sua conexão."),
      };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function refreshAccessToken(): Promise<string | null> {
  const result = await refreshAccessTokenDetailed();
  return result.status === "ok" ? result.token : null;
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: BodyInit | Record<string, unknown> | null;
  skipAuth?: boolean;
  skipAuthRefresh?: boolean;
}

async function executeRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
  retried = false
): Promise<T> {
  const { body, headers: customHeaders, skipAuth = false, skipAuthRefresh = false, ...rest } = options;
  const headers = new Headers(customHeaders);

  let resolvedBody: BodyInit | undefined;
  if (body instanceof FormData || body instanceof URLSearchParams || typeof body === "string" || body instanceof Blob) {
    resolvedBody = body;
  } else if (body !== undefined && body !== null) {
    if (!headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    resolvedBody = JSON.stringify(body);
  }

  if (!skipAuth) {
    const { accessToken } = getStoredTokens();
    if (accessToken && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${accessToken}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path), {
      ...rest,
      headers,
      body: resolvedBody,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(0, "Não foi possível conectar ao servidor. Verifique sua conexão.");
  }

  if (response.status === 401) {
    const pathname = (path.split(/[?#]/)[0] ?? path).replace(/\/+$/, "") || "/";
    const isAuthPath = NO_REFRESH_PATHS.has(pathname);
    const canRefresh = !retried && !skipAuth && !skipAuthRefresh && !isAuthPath;

    if (canRefresh) {
      const refreshResult = await refreshAccessTokenDetailed();
      if (refreshResult.status === "ok") {
        const retryHeaders = new Headers(customHeaders);
        retryHeaders.set("Authorization", `Bearer ${refreshResult.token}`);
        return executeRequest<T>(path, { ...options, headers: retryHeaders }, true);
      }
      if (refreshResult.status === "error") {
        throw refreshResult.error;
      }
      notifyUnauthorized();
    } else if (!isAuthPath && !skipAuth && !skipAuthRefresh) {
      notifyUnauthorized();
    }
  }

  const data = await parseBody(response);
  if (!response.ok) {
    throw new ApiError(response.status, extractErrorDetail(response.status, data), data);
  }

  return data as T;
}

export function apiRequest<T>(path: string, options?: ApiRequestOptions): Promise<T> {
  return executeRequest<T>(path, options, false);
}

export function loginRequest(
  username: string,
  password: string,
  remember = true
): Promise<TokenResponse> {
  const form = new URLSearchParams();
  form.set("username", username);
  form.set("password", password);
  form.set("refresh", remember ? "true" : "false");

  return apiRequest<TokenResponse>("/api/v1/auth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    skipAuth: true,
    skipAuthRefresh: true,
  });
}

export function logoutRequest(refreshToken: string): Promise<void> {
  return apiRequest<void>("/api/v1/auth/logout", {
    method: "POST",
    body: { refresh_token_str: refreshToken },
    skipAuthRefresh: true,
  });
}

export function fetchMe(): Promise<UserMeResponse> {
  return apiRequest<UserMeResponse>("/api/v1/user/me", { method: "GET" });
}

export function changePasswordRequest(currentPassword: string, newPassword: string): Promise<void> {
  return apiRequest<void>("/api/v1/user/change-password", {
    method: "PUT",
    body: {
      current_password: currentPassword,
      new_password: newPassword,
    },
  });
}

export function completeFirstAccessRequest(): Promise<void> {
  return apiRequest<void>("/api/v1/user/first-access", {
    method: "POST",
  });
}

export function fetchDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>("/api/v1/core/dashboard", {
    method: "GET",
    signal,
  });
}
