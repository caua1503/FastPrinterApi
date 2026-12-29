import { apiRequest } from "./api";
import { isPreviewMode } from "../config/env";
import {
  createPreviewMaintenanceHistory,
  createPreviewRefillHistory,
  createPreviewTrashHistory,
  createPreviewVisit,
  deletePreviewVisit,
  listPreviewVisits,
  resolvePreviewVisit,
  updatePreviewVisit,
} from "../data/mockData";
import type {
  PrinterVisit,
  PrinterVisitCreatePayload,
  PrinterVisitFilters,
  PrinterVisitListResponse,
  PrinterVisitUpdatePayload,
  AlertHistory,
  AlertHistoryListResponse,
  AlertHistoryPayload,
  HistoryListFilters,
  MaintenanceHistory,
  MaintenanceHistoryListResponse,
  MaintenanceHistoryPayload,
  PrinterTrashHistory,
  PrinterTrashHistoryListResponse,
  PrinterTrashHistoryPayload,
  RefillHistory,
  RefillHistoryListResponse,
  RefillHistoryPayload,
} from "../types";

// shortcut: defaults to limit=100 (FilterBase max); callers can pass offset/limit when total > 100.
function buildHistoryQuery(filters?: HistoryListFilters): string {
  const params = new URLSearchParams({
    limit: String(filters?.limit ?? 100),
    offset: String(filters?.offset ?? 0),
    order_by: filters?.order_by ?? "desc",
  });

  if (filters?.time_start) {
    params.set("time_start", filters.time_start);
  }
  if (filters?.time_end) {
    params.set("time_end", filters.time_end);
  }
  if (filters?.printer_id !== undefined) {
    params.set("printer_id", String(filters.printer_id));
  }

  return params.toString();
}

export function listRefillHistory(
  filters?: HistoryListFilters,
  signal?: AbortSignal
): Promise<RefillHistoryListResponse> {
  return apiRequest<RefillHistoryListResponse>(
    `/api/v1/history/recharge?${buildHistoryQuery(filters)}`,
    { method: "GET", signal }
  );
}

export async function createRefillHistory(payload: RefillHistoryPayload): Promise<RefillHistory> {
  if (isPreviewMode) return createPreviewRefillHistory(payload);
  return apiRequest<RefillHistory>("/api/v1/history/recharge", {
    method: "POST",
    body: payload,
  });
}

export function updateRefillHistory(
  id: number,
  payload: RefillHistoryPayload
): Promise<RefillHistory> {
  return apiRequest<RefillHistory>(`/api/v1/history/recharge/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteRefillHistory(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/history/recharge/${id}`, {
    method: "DELETE",
  });
}

export function listMaintenanceHistory(
  filters?: HistoryListFilters,
  signal?: AbortSignal
): Promise<MaintenanceHistoryListResponse> {
  return apiRequest<MaintenanceHistoryListResponse>(
    `/api/v1/history/maintenance?${buildHistoryQuery(filters)}`,
    { method: "GET", signal }
  );
}

export async function createMaintenanceHistory(
  payload: MaintenanceHistoryPayload
): Promise<MaintenanceHistory> {
  if (isPreviewMode) return createPreviewMaintenanceHistory(payload);
  return apiRequest<MaintenanceHistory>("/api/v1/history/maintenance", {
    method: "POST",
    body: payload,
  });
}

export function updateMaintenanceHistory(
  id: number,
  payload: MaintenanceHistoryPayload
): Promise<MaintenanceHistory> {
  return apiRequest<MaintenanceHistory>(`/api/v1/history/maintenance/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteMaintenanceHistory(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/history/maintenance/${id}`, {
    method: "DELETE",
  });
}

export function listTrashHistory(
  filters?: HistoryListFilters,
  signal?: AbortSignal
): Promise<PrinterTrashHistoryListResponse> {
  return apiRequest<PrinterTrashHistoryListResponse>(
    `/api/v1/history/trash?${buildHistoryQuery(filters)}`,
    { method: "GET", signal }
  );
}

export async function createTrashHistory(
  payload: PrinterTrashHistoryPayload
): Promise<PrinterTrashHistory> {
  if (isPreviewMode) return createPreviewTrashHistory(payload);
  return apiRequest<PrinterTrashHistory>("/api/v1/history/trash", {
    method: "POST",
    body: payload,
  });
}

export function updateTrashHistory(
  id: number,
  payload: PrinterTrashHistoryPayload
): Promise<PrinterTrashHistory> {
  return apiRequest<PrinterTrashHistory>(`/api/v1/history/trash/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteTrashHistory(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/history/trash/${id}`, {
    method: "DELETE",
  });
}

export function listAlertHistory(
  filters?: HistoryListFilters,
  signal?: AbortSignal
): Promise<AlertHistoryListResponse> {
  return apiRequest<AlertHistoryListResponse>(
    `/api/v1/history/alert?${buildHistoryQuery(filters)}`,
    { method: "GET", signal }
  );
}

export function updateAlertHistory(
  id: number,
  payload: AlertHistoryPayload
): Promise<AlertHistory> {
  return apiRequest<AlertHistory>(`/api/v1/history/alert/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteAlertHistory(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/history/alert/${id}`, {
    method: "DELETE",
  });
}

function buildVisitQuery(filters?: PrinterVisitFilters): string {
  const params = new URLSearchParams({
    limit: String(filters?.limit ?? 100),
    offset: String(filters?.offset ?? 0),
    order_by: filters?.order_by ?? "desc",
  });

  if (filters?.printer_id !== undefined) {
    params.set("printer_id", String(filters.printer_id));
  }
  if (filters?.only_open) {
    params.set("only_open", "true");
  }
  if (filters?.due_until) {
    params.set("due_until", filters.due_until);
  }
  if (filters?.time_start) {
    params.set("time_start", filters.time_start);
  }
  if (filters?.time_end) {
    params.set("time_end", filters.time_end);
  }

  return params.toString();
}

export async function listPrinterVisits(
  filters?: PrinterVisitFilters,
  signal?: AbortSignal
): Promise<PrinterVisitListResponse> {
  if (isPreviewMode) return listPreviewVisits(filters);
  return apiRequest<PrinterVisitListResponse>(`/api/v1/history/visit?${buildVisitQuery(filters)}`, {
    method: "GET",
    signal,
  });
}

export async function createPrinterVisit(
  payload: PrinterVisitCreatePayload
): Promise<PrinterVisit> {
  if (isPreviewMode) return createPreviewVisit(payload);
  return apiRequest<PrinterVisit>("/api/v1/history/visit", {
    method: "POST",
    body: payload,
  });
}

export async function updatePrinterVisit(
  id: number,
  payload: PrinterVisitUpdatePayload
): Promise<PrinterVisit> {
  if (isPreviewMode) return updatePreviewVisit(id, payload);
  return apiRequest<PrinterVisit>(`/api/v1/history/visit/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function resolvePrinterVisit(id: number): Promise<PrinterVisit> {
  if (isPreviewMode) return resolvePreviewVisit(id);
  return apiRequest<PrinterVisit>(`/api/v1/history/visit/${id}/resolve`, {
    method: "POST",
  });
}

export async function deletePrinterVisit(id: number): Promise<void> {
  if (isPreviewMode) {
    deletePreviewVisit(id);
    return;
  }
  await apiRequest<void>(`/api/v1/history/visit/${id}`, {
    method: "DELETE",
  });
}
