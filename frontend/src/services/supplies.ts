import { apiRequest } from "./api";
import type {
  Supply,
  SupplyListResponse,
  SupplyPayload,
  SupplyType,
  SupplyTypeListResponse,
  SupplyTypePayload,
} from "../types";

// shortcut: loads up to 100 items (FilterBase max), add server pagination if lists exceed 100.
export async function listSupplyTypes(signal?: AbortSignal): Promise<SupplyType[]> {
  const data = await apiRequest<SupplyTypeListResponse>("/api/v1/supply/type?limit=100&offset=0", {
    method: "GET",
    signal,
  });
  return data.supply_types;
}

export function createSupplyType(payload: SupplyTypePayload): Promise<SupplyType> {
  return apiRequest<SupplyType>("/api/v1/supply/type", {
    method: "POST",
    body: payload,
  });
}

export function updateSupplyType(id: number, payload: SupplyTypePayload): Promise<SupplyType> {
  return apiRequest<SupplyType>(`/api/v1/supply/type/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteSupplyType(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/supply/type/${id}`, {
    method: "DELETE",
  });
}

export async function listSupplies(signal?: AbortSignal): Promise<Supply[]> {
  const data = await apiRequest<SupplyListResponse>("/api/v1/supply/?limit=100&offset=0", {
    method: "GET",
    signal,
  });
  return data.supplys;
}

export function createSupply(payload: SupplyPayload): Promise<Supply> {
  return apiRequest<Supply>("/api/v1/supply/", {
    method: "POST",
    body: payload,
  });
}

export function updateSupply(id: number, payload: SupplyPayload): Promise<Supply> {
  return apiRequest<Supply>(`/api/v1/supply/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteSupply(id: number): Promise<void> {
  await apiRequest<void>(`/api/v1/supply/${id}`, {
    method: "DELETE",
  });
}
