import { apiRequest } from "./api";
import type {
  PrinterMaintenanceForecast,
  PrinterMaintenanceInfoItem,
  PrinterMaintenanceInfoListResponse,
} from "../types";

// shortcut: loads up to 100 items (FilterBase max), add server pagination if lists exceed 100.
export async function listPrinterMaintenanceInfo(
  signal?: AbortSignal
): Promise<PrinterMaintenanceInfoItem[]> {
  const data = await apiRequest<PrinterMaintenanceInfoListResponse>(
    "/api/v1/core/info/printer?limit=100&offset=0",
    {
      method: "GET",
      signal,
    }
  );
  return data.list;
}

export function getPrinterMaintenanceForecast(
  printerId: number,
  signal?: AbortSignal
): Promise<PrinterMaintenanceForecast> {
  return apiRequest<PrinterMaintenanceForecast>(`/api/v1/core/info/printer/${printerId}`, {
    method: "GET",
    signal,
  });
}
