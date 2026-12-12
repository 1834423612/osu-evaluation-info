/** Public build flag controls fixture routing only. It never grants database access. */
function usesDevLauncher() {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_WAHO_SANDBOX === "1"
  );
}

/** The isolated preview port serves this build, but forwards public reads. */
export function isLivePreview() {
  return (
    usesDevLauncher() &&
    typeof window !== "undefined" &&
    Boolean(process.env.NEXT_PUBLIC_WAHO_PREVIEW_PORT) &&
    window.location.port === process.env.NEXT_PUBLIC_WAHO_PREVIEW_PORT
  );
}

export function isDevSandbox() {
  return usesDevLauncher() && !isLivePreview();
}
