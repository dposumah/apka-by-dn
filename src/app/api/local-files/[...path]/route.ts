import fs from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import {
  getMimeTypeForFilename,
  resolveSafeOfflineFilePath,
} from "@/lib/offline-storage";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json(
        { error: "Unauthorized: Akses ditolak" },
        { status: 401 }
      );
    }

    const { path: rawSegments } = await context.params;
    const decodedSegments = (rawSegments || []).map((seg) => {
      try {
        return decodeURIComponent(seg);
      } catch {
        return seg;
      }
    });

    const targetPath = resolveSafeOfflineFilePath(decodedSegments);
    if (!targetPath) {
      return NextResponse.json({ error: "Path berkas tidak valid" }, { status: 400 });
    }

    let fileBuffer: Buffer;
    try {
      fileBuffer = await fs.readFile(targetPath);
    } catch {
      return NextResponse.json({ error: "Berkas lokal tidak ditemukan" }, { status: 404 });
    }

    const contentType = getMimeTypeForFilename(targetPath);
    const baseName = path.basename(targetPath);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${baseName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Local file serve error:", error);
    return NextResponse.json(
      { error: "Gagal membaca berkas lokal" },
      { status: 500 }
    );
  }
}
