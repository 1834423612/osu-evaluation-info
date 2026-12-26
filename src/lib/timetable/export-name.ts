export const exportSite = "osu-course.kjch.net";

// Keep importable backups and calendar feeds byte-for-byte compatible.
export function archiveFilename(file: string, at = new Date()) {
  return downloadFilename(
    file.replace(/(\.[a-z0-9]+)$/i, "-" + exportSite + "$1"),
    at,
  );
}

/** Use the device clock at download time, after the page and version suffix. */
export function downloadFilename(file: string, at = new Date()) {
  const components = [
    at.getMonth() + 1,
    at.getDate(),
    at.getHours(),
    at.getMinutes(),
    at.getSeconds(),
  ];
  const stamp =
    at.getFullYear() +
    components.map((n) => String(n).padStart(2, "0")).join("");
  return file.replace(/(\.[a-z0-9]+)$/i, "_" + stamp + "$1");
}
