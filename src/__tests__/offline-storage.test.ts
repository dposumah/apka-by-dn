import { describe, it, expect, afterEach } from "vitest";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  buildLocalFileUrl,
  extractLocalFileSegmentsFromUrl,
  getMimeTypeForFilename,
  isLocalFileUrl,
  resolveSafeOfflineFilePath,
  sanitizeLocalStorageSegments,
  saveFileToOfflineStorage,
} from "../lib/offline-storage";

describe("offline-storage helpers", () => {
  let tmpDir: string | null = null;

  afterEach(async () => {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true });
      tmpDir = null;
    }
  });

  it("blocks path traversal and malformed segments", () => {
    expect(sanitizeLocalStorageSegments([])).toBeNull();
    expect(sanitizeLocalStorageSegments([".."])).toBeNull();
    expect(sanitizeLocalStorageSegments(["receipts", "..", "secret.env"])).toBeNull();
    expect(sanitizeLocalStorageSegments(["receipts/nested"])).toBeNull();
    expect(sanitizeLocalStorageSegments(["receipts\\nested"])).toBeNull();
    expect(sanitizeLocalStorageSegments(["receipts", "a\0b.png"])).toBeNull();

    expect(resolveSafeOfflineFilePath(["..", "etc", "passwd"], "/tmp/storage")).toBeNull();
    expect(sanitizeLocalStorageSegments(["receipts", "nota-123.pdf"])).toEqual([
      "receipts",
      "nota-123.pdf",
    ]);
  });

  it("builds, detects, and extracts local file API URLs safely", () => {
    const url = buildLocalFileUrl("receipts/Kwitansi B.6a Okt.pdf");
    expect(url).toBe("/api/local-files/receipts/Kwitansi%20B.6a%20Okt.pdf");
    expect(isLocalFileUrl(url)).toBe(true);
    expect(isLocalFileUrl("https://example.supabase.co/storage/v1/object/public/attachments/a.pdf")).toBe(false);

    expect(extractLocalFileSegmentsFromUrl(`${url}?v=1`)).toEqual([
      "receipts",
      "Kwitansi B.6a Okt.pdf",
    ]);
    expect(extractLocalFileSegmentsFromUrl("/api/local-files/../secret.txt")).toBeNull();
  });

  it("detects MIME types and saves uploaded offline files cleanly inside storage root", async () => {
    expect(getMimeTypeForFilename("nota.pdf")).toBe("application/pdf");
    expect(getMimeTypeForFilename("ttd.PNG")).toBe("image/png");
    expect(getMimeTypeForFilename("foto.jpeg")).toBe("image/jpeg");
    expect(getMimeTypeForFilename("unknown.bin")).toBe("application/octet-stream");

    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "apka-offline-test-"));
    const sampleBytes = Buffer.from("%PDF-1.4\n%test");
    const saved = await saveFileToOfflineStorage("receipts", "bukti-offline.pdf", sampleBytes, tmpDir);

    expect(saved).not.toBeNull();
    expect(saved?.publicUrl).toBe("/api/local-files/receipts/bukti-offline.pdf");
    const diskBytes = await fs.readFile(saved!.fullPath);
    expect(diskBytes.equals(sampleBytes)).toBe(true);
  });
});
