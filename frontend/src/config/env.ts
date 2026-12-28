// Fail-closed: production builds statically fold NODE_ENV and BUN_PUBLIC_PREVIEW_MODE so preview cannot be enabled.
export const isPreviewMode: boolean =
  process.env.NODE_ENV !== "production" &&
  process.env.BUN_PUBLIC_PREVIEW_MODE === "true";

export const apiBaseUrl: string = (process.env.BUN_PUBLIC_API_URL || "").replace(/\/+$/, "");
