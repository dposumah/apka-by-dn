import fs from "fs/promises";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import {
  extractLocalFileSegmentsFromUrl,
  getMimeTypeForFilename,
  isLocalFileUrl,
  isOfflineModeEnabled,
  resolveSafeOfflineFilePath,
} from "@/lib/offline-storage";

export const dynamic = "force-dynamic";

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

function isAllowedRemoteReceiptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const supabaseEnv =
      process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";
    if (supabaseEnv) {
      try {
        const sbHost = new URL(supabaseEnv).hostname.toLowerCase();
        if (host === sbHost) return true;
      } catch {
        // Ignore malformed env URL
      }
    }
    return (
      host.endsWith(".supabase.co") ||
      host.endsWith(".supabase.in") ||
      host === "drive.google.com" ||
      host.endsWith(".googleusercontent.com")
    );
  } catch {
    return false;
  }
}

/**
 * Mengembalikan isi file lampiran (khususnya PDF) dalam format JSON base64
 * melalui HTTP POST agar tidak dicegat oleh ekstensi download manager (seperti IDM)
 * yang mengintersepsi permintaan GET *.pdf / application/pdf menjadi 0 byte.
 */
export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized: Akses ditolak" },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    const rawUrl = typeof body.url === "string" ? body.url.trim() : "";
    if (!rawUrl) {
      return NextResponse.json(
        { ok: false, error: "Parameter url wajib diisi" },
        { status: 400 }
      );
    }

    // Normalisasi URL relatif atau absolute same-origin yang mengarah ke /api/local-files/
    let normalizedUrl = rawUrl;
    if (/^https?:\/\//i.test(rawUrl)) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.pathname.startsWith("/api/local-files/")) {
          normalizedUrl = parsed.pathname;
        }
      } catch {
        // biarkan seperti semula
      }
    }

    let fileBuffer: Buffer | null = null;
    let mimeType = "application/pdf";

    if (isLocalFileUrl(normalizedUrl)) {
      const segments = extractLocalFileSegmentsFromUrl(normalizedUrl);
      const targetPath = segments ? resolveSafeOfflineFilePath(segments) : null;
      if (!targetPath) {
        return NextResponse.json(
          { ok: false, error: "Path berkas lokal tidak valid" },
          { status: 400 }
        );
      }
      try {
        fileBuffer = await fs.readFile(targetPath);
      } catch {
        return NextResponse.json(
          { ok: false, error: "Berkas lokal tidak ditemukan" },
          { status: 404 }
        );
      }
      mimeType = getMimeTypeForFilename(targetPath);
    } else if (isAllowedRemoteReceiptUrl(normalizedUrl)) {
      let loadedLocally = false;
      if (isOfflineModeEnabled()) {
        try {
          const parsedRemote = new URL(normalizedUrl);
          const baseName = decodeURIComponent(
            parsedRemote.pathname.slice(parsedRemote.pathname.lastIndexOf("/") + 1)
          );
          const fallbackPath = baseName
            ? resolveSafeOfflineFilePath(["receipts", baseName])
            : null;
          if (fallbackPath) {
            fileBuffer = await fs.readFile(fallbackPath);
            mimeType = getMimeTypeForFilename(fallbackPath);
            loadedLocally = true;
          }
        } catch {
          // Lanjut coba fetch remote jika ada internet
        }
      }
      if (!loadedLocally) {
        const remoteRes = await fetch(normalizedUrl, { cache: "no-store" });
        if (!remoteRes.ok) {
          return NextResponse.json(
            { ok: false, error: `Gagal mengunduh berkas sumber (HTTP ${remoteRes.status})` },
            { status: 502 }
          );
        }
        const arrBuf = await remoteRes.arrayBuffer();
        fileBuffer = Buffer.from(arrBuf);
        mimeType = remoteRes.headers.get("content-type") || "application/pdf";
      }
    } else {
      return NextResponse.json(
        { ok: false, error: "Sumber URL lampiran tidak diizinkan" },
        { status: 400 }
      );
    }

    if (!fileBuffer || fileBuffer.length === 0) {
      return NextResponse.json(
        { ok: false, error: "Ukuran berkas lampiran kosong (0 byte)" },
        { status: 422 }
      );
    }

    const expectsPdf = normalizedUrl.toLowerCase().split("?")[0].endsWith(".pdf");
    if (expectsPdf) {
      const pdfHeader = fileBuffer.subarray(0, 5).toString("ascii");
      if (pdfHeader !== "%PDF-") {
        return NextResponse.json(
          { ok: false, error: "Konten berkas bukan PDF yang valid (kemungkinan redirect/HTML)" },
          { status: 422 }
        );
      }
    }

    if (fileBuffer.length > MAX_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Ukuran berkas melebihi batas 25 MB" },
        { status: 413 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        mimeType,
        byteLength: fileBuffer.length,
        base64: fileBuffer.toString("base64"),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    );
  } catch (error) {
    console.error("Receipt data fetch error:", error);
    return NextResponse.json(
      { ok: false, error: "Gagal memuat data lampiran" },
      { status: 500 }
    );
  }
}
