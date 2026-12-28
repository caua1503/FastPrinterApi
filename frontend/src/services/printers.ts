import { apiRequest } from "./api";
import type {
  PrinterApi,
  PrinterCreatePayload,
  PrinterListResponse,
  PrinterMutationResponse,
  PrinterUpdatePayload,
} from "../types";

export interface PrinterListFilters {
  department_id?: number;
  status_id?: number;
  supply_id?: number;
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

  const data = await apiRequest<PrinterListResponse>(`/api/v1/printer/?${params.toString()}`, {
    method: "GET",
    signal,
  });
  return data.printers;
}

export function createPrinter(payload: PrinterCreatePayload): Promise<PrinterMutationResponse> {
  return apiRequest<PrinterMutationResponse>("/api/v1/printer/", {
    method: "POST",
    body: payload,
  });
}

export function updatePrinter(
  id: number,
  payload: PrinterUpdatePayload
): Promise<PrinterMutationResponse> {
  return apiRequest<PrinterMutationResponse>(`/api/v1/printer/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deletePrinter(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/printer/${id}`, {
    method: "DELETE",
  });
}
