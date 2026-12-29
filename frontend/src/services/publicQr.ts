import { isPreviewMode } from "../config/env";
import {
  createPreviewPublicPrinterRequest,
  getPreviewPublicPrinterInfo,
} from "../data/mockData";
import { apiRequest } from "./api";
import type {
  PublicPrinterInfo,
  PublicPrinterRequestPayload,
  PublicPrinterRequestResponse,
} from "../types";

export async function getPublicPrinterInfo(
  qrToken: string,
  signal?: AbortSignal
): Promise<PublicPrinterInfo> {
  if (isPreviewMode) {
    return getPreviewPublicPrinterInfo(qrToken);
  }
  return apiRequest<PublicPrinterInfo>(
    `/api/v1/public/printer/${encodeURIComponent(qrToken)}`,
    {
      method: "GET",
      skipAuth: true,
      skipAuthRefresh: true,
      signal,
    }
  );
}

export async function createPublicPrinterRequest(
  qrToken: string,
  payload: PublicPrinterRequestPayload
): Promise<PublicPrinterRequestResponse> {
  if (isPreviewMode) {
    return createPreviewPublicPrinterRequest(qrToken, payload);
  }
  return apiRequest<PublicPrinterRequestResponse>(
    `/api/v1/public/printer/${encodeURIComponent(qrToken)}/request`,
    {
      method: "POST",
      body: payload,
      skipAuth: true,
      skipAuthRefresh: true,
    }
  );
}
