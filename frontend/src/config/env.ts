// Bun only inlines defined BUN_PUBLIC_* vars in dev; guard unset vars against ReferenceError in browser.
function readEnv(getter: () => string | undefined): string | undefined {
  try {
    return getter();
  } catch {
    return undefined;
  }
}

// Fail-closed: production builds statically fold NODE_ENV and BUN_PUBLIC_PREVIEW_MODE so preview cannot be enabled.
export const isPreviewMode: boolean =
  readEnv(() => process.env.NODE_ENV) !== "production" &&
  readEnv(() => process.env.BUN_PUBLIC_PREVIEW_MODE) === "true";

export const apiBaseUrl: string = (
  readEnv(() => process.env.BUN_PUBLIC_API_URL) || ""
).replace(/\/+$/, "");
