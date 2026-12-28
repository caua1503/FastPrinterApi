import { apiRequest } from "./api";
import type { StatusItem, StatusListResponse } from "../types";

// shortcut: loads up to 100 items (FilterBase max), add server pagination if lists exceed 100.
export async function listStatuses(signal?: AbortSignal): Promise<StatusItem[]> {
  const data = await apiRequest<StatusListResponse>("/api/v1/status/?limit=100&offset=0", {
    method: "GET",
    signal,
  });
  return data.status;
}
