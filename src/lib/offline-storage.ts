import fs from "fs/promises";
import path from "path";

export const LOCAL_FILES_API_PREFIX = "/api/local-files/";

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
};

export function isOfflineModeEnabled(): boolean {
  return process.env.OFFLINE_MODE === "1" || process.env.OFFLINE_MODE === "true";
}

/**
 * Resolves the local storage root directory for offline receipts, PDFs, and signatures.
 * Uses OFFLINE_STORAGE_DIR when configured, otherwise defaults to ../offline-data/storage
 * relative to the apka project root.
 */
export function getOfflineStorageRoot(): string {
  const customDir = process.env.OFFLINE_STORAGE_DIR?.trim();
  if (customDir) {
    return path.resolve(customDir);
  }
  return path.resolve(process.cwd(), "..", "offline-data", "storage");
}

/**
 * Validates and sanitizes a relative storage path (e.g. "receipts/file.pdf")
 * preventing directory traversal, null bytes, or absolute path escapes.
 */
export function sanitizeLocalStorageSegments(segments: string[]): string[] | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;
  const cleaned: string[] = [];
  for (const raw of segments) {
    if (typeof raw !== "string") return null;
    const part = raw.trim();
    if (!part || part === "." || part === "..") return null;
    if (part.includes("\0") || part.includes("/") || part.includes("\\")) return null;
    cleaned.push(part);
  }
  return cleaned;
}

/**
 * Resolves a safe absolute file path inside the offline storage root.
 * Returns null if the resolved path escapes the storage root.
 */
export function resolveSafeOfflineFilePath(
  segments: string[],
  storageRoot: string = getOfflineStorageRoot()
): string | null {
  const cleaned = sanitizeLocalStorageSegments(segments);
  if (!cleaned) return null;

  const rootResolved = path.resolve(storageRoot);
  const target = path.resolve(rootResolved, ...cleaned);
  const rel = path.relative(rootResolved, target);

  if (!rel || rel.startsWith("..") || path.isAbsolute(rel)) {
    return null;
  }
  return target;
}

export function isLocalFileUrl(url?: string | null): boolean {
  if (typeof url !== "string") return false;
  return url.trim().startsWith(LOCAL_FILES_API_PREFIX);
}

export function extractLocalFileSegmentsFromUrl(url: string): string[] | null {
  const trimmed = String(url || "").trim();
  if (!trimmed.startsWith(LOCAL_FILES_API_PREFIX)) return null;
  const withoutQuery = trimmed.split("?")[0];
  const rawRel = withoutQuery.slice(LOCAL_FILES_API_PREFIX.length);
  const parts = rawRel
    .split("/")
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  return sanitizeLocalStorageSegments(parts);
}

export function buildLocalFileUrl(relativePath: string): string {
  const parts = relativePath
    .split(/[\\/]+/)
    .filter(Boolean)
    .map((p) => encodeURIComponent(p));
  return `${LOCAL_FILES_API_PREFIX}${parts.join("/")}`;
}

export function getMimeTypeForFilename(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}

export async function saveFileToOfflineStorage(
  folder: string,
  fileName: string,
  buffer: Buffer,
  storageRoot: string = getOfflineStorageRoot()
): Promise<{ fullPath: string; publicUrl: string } | null> {
  const safeFolder = String(folder || "receipts")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "receipts";

  const fullPath = resolveSafeOfflineFilePath([safeFolder, fileName], storageRoot);
  if (!fullPath) return null;

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);

  return {
    fullPath,
    publicUrl: buildLocalFileUrl(`${safeFolder}/${fileName}`),
  };
}
