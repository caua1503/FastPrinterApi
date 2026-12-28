import { apiRequest } from "./api";
import type { Department, DepartmentListResponse, DepartmentPayload } from "../types";

// shortcut: loads up to 100 items (FilterBase max), add server pagination if lists exceed 100.
export async function listDepartments(signal?: AbortSignal): Promise<Department[]> {
  const data = await apiRequest<DepartmentListResponse>("/api/v1/department/?limit=100&offset=0", {
    method: "GET",
    signal,
  });
  return data.departments;
}

export function createDepartment(payload: DepartmentPayload): Promise<Department> {
  return apiRequest<Department>("/api/v1/department/", {
    method: "POST",
    body: payload,
  });
}

export function updateDepartment(id: number, payload: DepartmentPayload): Promise<Department> {
  return apiRequest<Department>(`/api/v1/department/${id}`, {
    method: "PUT",
    body: payload,
  });
}

export async function deleteDepartment(id: number): Promise<void> {
  await apiRequest<unknown>(`/api/v1/department/${id}`, {
    method: "DELETE",
  });
}
