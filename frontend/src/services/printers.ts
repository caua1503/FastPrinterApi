import { isPreviewMode } from "../config/env";
import { getPreviewPrinterByQrToken, regeneratePreviewPrinterQrToken } from "../data/mockData";
import { apiRequest } from "./api";
import type {
  PrinterApi,
  PrinterCreatePayload,
  PrinterListResponse,
  PrinterMutationResponse,
  PrinterQrTokenResponse,
  PrinterSuggestionsResponse,
  PrinterUpdatePayload,
} from "../types";

export interface PrinterListFilters {
  department_id?: number;
  status_id?: number;
  supply_id?: number;
  brand?: string;
  model?: string;
  search?: string;
}

// shortcut: loads up to 100 items (FilterBase max), add server pagination if lists exceed 100.
export async function listPrinters(
  filters?: PrinterListFilters,
  signal?: AbortSignal
): Promise<PrinterApi[]> {
  const params = new URLSearchParams({ limit: "100", offset: "0" });
  if (filters?.department_id !== undefined) {
    params.set("department_id", String(filters.department_id));
  }
  if (filters?.status_id !== undefined) {
    params.set("status_id", String(filters.status_id));
  }
  if (filters?.supply_id !== undefined) {
    params.set("supply_id", String(filters.supply_id));
  }
  const brand = filters?.brand?.trim();
  if (brand) {
    params.set("brand", brand);
  }
  const model = filters?.model?.trim();
  if (model) {
    params.set("model", model);
  }
  const search = filters?.search?.trim();
  if (search) {
    params.set("search", search);
  }

  const data = await apiRequest<PrinterListResponse>(`/api/v1/printer/?${params.toString()}`, {
    method: "GET",
    signal,
  });
  return data.printers;
}

export function getPrinterSuggestions(
  signal?: AbortSignal
): Promise<PrinterSuggestionsResponse> {
  return apiRequest<PrinterSuggestionsResponse>("/api/v1/printer/suggestions", {
    method: "GET",
    signal,
  });
}

function normalizeOptionalText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  return value.trim() || null;
}

function normalizeCreatePayload(payload: PrinterCreatePayload): PrinterCreatePayload {
  const { forecast, ...rest } = payload;
  return {
    ...rest,
    ip: payload.connection_type === "local" ? null : normalizeOptionalText(payload.ip),
    host_name: normalizeOptionalText(payload.host_name),
    ...(forecast ? { forecast } : {}),
  };
}

function normalizeUpdatePayload(payload: PrinterUpdatePayload): PrinterUpdatePayload {
  const normalized: PrinterUpdatePayload = { ...payload };
  if (payload.connection_type === "local") {
    normalized.ip = null;
  } else if ("ip" in payload) {
    normalized.ip = normalizeOptionalText(payload.ip);
  }
  if ("host_name" in payload) {
    normalized.host_name = normalizeOptionalText(payload.host_name);
  }
  if ("forecast" in payload) {
    normalized.forecast = payload.forecast || null;
  }
  return normalized;
}

export function createPrinter(payload: PrinterCreatePayload): Promise<PrinterMutationResponse> {
  return apiRequest<PrinterMutationResponse>("/api/v1/printer/", {
    method: "POST",
    body: normalizeCreatePayload(payload),
  });
}

export function updatePrinter(
  id: number,
  payload: PrinterUpdatePayload
): Promise<PrinterMutationResponse> {
  return apiRequest<PrinterMutationResponse>(`/api/v1/printer/${id}`, {
    method: "PUT",
    body: normalizeUpdatePayload(payload),
  });
}

export async function deletePrinter(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/printer/${id}`, {
    method: "DELETE",
  });
}

export async function getPrinterByQrToken(
  qrToken: string,
  signal?: AbortSignal
): Promise<PrinterApi> {
  if (isPreviewMode) {
    return getPreviewPrinterByQrToken(qrToken);
  }
  return apiRequest<PrinterApi>(`/api/v1/printer/by-qr/${encodeURIComponent(qrToken)}`, {
    method: "GET",
    signal,
  });
}

export async function regeneratePrinterQrToken(
  printerId: number
): Promise<PrinterQrTokenResponse> {
  if (isPreviewMode) {
    return regeneratePreviewPrinterQrToken(printerId);
  }
  return apiRequest<PrinterQrTokenResponse>(
    `/api/v1/printer/${printerId}/qr-token/regenerate`,
    {
      method: "POST",
    }
  );
}
