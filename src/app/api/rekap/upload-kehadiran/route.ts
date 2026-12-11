import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApiAuth, SNT_MANAGE_ROLES } from "@/lib/auth-check";
import {
  filterParsedAttendanceByBulan,
  matchFacilitatorFromPdfName,
} from "@/lib/rekap-kehadiran";
import { parseAttendancePdfBuffer } from "@/lib/rekap-kehadiran-server";
import {
  isOfflineModeEnabled,
  saveFileToOfflineStorage,
} from "@/lib/offline-storage";

const MAX_PDF_BYTES = 20 * 1024 * 1024;

function isPdfBuffer(buf: Buffer): boolean {
  return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "") || "kehadiran.pdf";
}

export async function POST(req: Request) {
  try {
    const { errorResponse } = await requireApiAuth(SNT_MANAGE_ROLES);
    if (errorResponse) return errorResponse;

    const offlineMode = isOfflineModeEnabled();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "";
    if (!offlineMode && (!supabaseUrl || !supabaseKey)) {
      return NextResponse.json(
        { error: "Konfigurasi Supabase belum lengkap di environment server." },
        { status: 500 }
      );
    }

    const supabase = !offlineMode && supabaseUrl && supabaseKey
      ? createClient(supabaseUrl, supabaseKey)
      : null;
    const formData = await req.formData();

    const rekapId = String(formData.get("rekapId") || "").trim() || null;
    const bulanOverride = String(formData.get("bulan") || "").trim() || null;

    const targetSingleRekap = rekapId
      ? await prisma.rekapHonorarium.findUnique({
          where: { id: rekapId },
          include: { fasilitator: { select: { id: true, namaLengkap: true } } },
        })
      : null;

    if (rekapId && !targetSingleRekap) {
      return NextResponse.json(
        { error: "Data rekap honorarium tidak ditemukan." },
        { status: 404 }
      );
    }

    const rawFiles = [
      ...formData.getAll("files"),
      ...(formData.get("file") ? [formData.get("file")] : []),
    ].filter((f): f is File => f instanceof File && f.size > 0);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: "Pilih minimal 1 file PDF Rekap Kehadiran untuk diunggah." },
        { status: 400 }
      );
    }

    const allFasils = await prisma.fasilitator.findMany({
      select: { id: true, namaLengkap: true },
    });

    const updated: Array<{
      rekapId: string;
      fasilitator: string;
      bulan: string;
      hariHadir: number;
      totalSesi: number;
      fileName: string;
      filePdf: string;
    }> = [];
    const warnings: string[] = [];

    for (const file of rawFiles) {
      if (file.size > MAX_PDF_BYTES) {
        warnings.push(`${file.name}: ukuran melebihi batas 20 MB.`);
        continue;
      }

      const buf = Buffer.from(await file.arrayBuffer());
      if (!isPdfBuffer(buf)) {
        warnings.push(`${file.name}: file bukan PDF valid.`);
        continue;
      }

      const parseMonthHint = targetSingleRekap?.bulan || bulanOverride;
      const parsedRaw = await parseAttendancePdfBuffer(buf, parseMonthHint);
      const targetBulan = parseMonthHint || parsedRaw.bulan;
      const parsed = targetBulan
        ? filterParsedAttendanceByBulan(parsedRaw, targetBulan)
        : parsedRaw;

      const fileNameOnDisk = `${Date.now()}-${sanitizeFileName(file.name)}`;
      let publicUrl = "";

      if (offlineMode) {
        const saved = await saveFileToOfflineStorage(
          "rekap-kehadiran",
          fileNameOnDisk,
          buf
        );
        if (!saved) {
          warnings.push(`${file.name}: gagal menyimpan file PDF ke penyimpanan lokal offline.`);
          continue;
        }
        publicUrl = saved.publicUrl;
      } else if (supabase) {
        const storagePath = `rekap-kehadiran/${fileNameOnDisk}`;
        const { error: uploadErr } = await supabase.storage
          .from("attachments")
          .upload(storagePath, buf, {
            contentType: "application/pdf",
            cacheControl: "3600",
            upsert: true,
          });

        if (uploadErr) {
          warnings.push(`${file.name}: gagal upload ke Supabase (${uploadErr.message}).`);
          continue;
        }

        const { data: pubData } = supabase.storage
          .from("attachments")
          .getPublicUrl(storagePath);
        publicUrl = pubData.publicUrl;
      }

      // Mode 1: Upload khusus untuk 1 baris RekapHonorarium
      if (targetSingleRekap) {
        const targetRekap = targetSingleRekap;

        let matchedEntry = parsed.facilitators.find((f) => {
          const m = matchFacilitatorFromPdfName(f.namaPdf, [targetRekap.fasilitator]);
          return Boolean(m);
        });
        if (!matchedEntry && parsed.facilitators.length === 1) {
          matchedEntry = parsed.facilitators[0];
        }

        await prisma.rekapHonorarium.update({
          where: { id: targetRekap.id },
          data: {
            filePdf: publicUrl,
            ...(matchedEntry && matchedEntry.days.length > 0
              ? {
                  detailKehadiran:
                    matchedEntry.days as unknown as Prisma.InputJsonValue,
                }
              : {}),
          },
        });

        updated.push({
          rekapId: targetRekap.id,
          fasilitator: targetRekap.fasilitator.namaLengkap,
          bulan: targetRekap.bulan,
          hariHadir: matchedEntry?.days.length ?? 0,
          totalSesi: matchedEntry?.totalSesi ?? 0,
          fileName: file.name,
          filePdf: publicUrl,
        });

        if (matchedEntry?.absentDays && matchedEntry.absentDays.length > 0) {
          const absentSummary = matchedEntry.absentDays
            .map((a) => `${a.labelTanggal} (${a.status})`)
            .join(", ");
          warnings.push(
            `${targetRekap.fasilitator.namaLengkap} (${targetRekap.bulan}): terdeteksi ${matchedEntry.absentDays.length} hari Tidak Hadir/Izin pada ${absentSummary} — periksa dan sesuaikan JP/honor bila perlu.`
          );
        }

        if (!matchedEntry) {
          warnings.push(
            `${file.name}: PDF tersimpan sebagai lampiran bukti, namun tabel kehadiran bulan ${targetRekap.bulan} belum terbaca otomatis (PDF hasil scan tanpa teks atau nama berbeda).`
          );
        }
        continue;
      }

      // Mode 2: Bulk upload — otomatis cocokkan semua fasilitator dalam PDF
      if (parsed.facilitators.length === 0) {
        warnings.push(
          `${file.name}: tidak ditemukan baris tanggal kehadiran${targetBulan ? ` untuk bulan ${targetBulan}` : ""} pada PDF ini (jika PDF hasil scan, unggah lewat tombol per fasilitator atau pastikan GEMINI_API_KEY aktif).`
        );
        continue;
      }

      if (!targetBulan) {
        warnings.push(
          `${file.name}: PDF mencakup beberapa bulan atau periode tidak terdeteksi — silakan isi Bulan Target (mis. 2026-11) lalu unggah ulang.`
        );
        continue;
      }

      for (const fac of parsed.facilitators) {
        const matchedFasil = matchFacilitatorFromPdfName(fac.namaPdf, allFasils);
        if (!matchedFasil) {
          warnings.push(
            `${file.name}: fasilitator "${fac.namaPdf}" belum cocok dengan data master fasilitator.`
          );
          continue;
        }

        const rekap = await prisma.rekapHonorarium.findFirst({
          where: {
            fasilitatorId: matchedFasil.id,
            bulan: targetBulan,
          },
        });
        if (!rekap) {
          warnings.push(
            `${file.name}: belum ada rekap bulan ${targetBulan} untuk ${matchedFasil.namaLengkap}.`
          );
          continue;
        }

        await prisma.rekapHonorarium.update({
          where: { id: rekap.id },
          data: {
            filePdf: publicUrl,
            ...(fac.days.length > 0
              ? {
                  detailKehadiran: fac.days as unknown as Prisma.InputJsonValue,
                }
              : {}),
          },
        });

        updated.push({
          rekapId: rekap.id,
          fasilitator: matchedFasil.namaLengkap,
          bulan: targetBulan,
          hariHadir: fac.days.length,
          totalSesi: fac.totalSesi,
          fileName: file.name,
          filePdf: publicUrl,
        });

        if (fac.absentDays && fac.absentDays.length > 0) {
          const absentSummary = fac.absentDays
            .map((a) => `${a.labelTanggal} (${a.status})`)
            .join(", ");
          warnings.push(
            `${matchedFasil.namaLengkap} (${targetBulan}): terdeteksi ${fac.absentDays.length} hari Tidak Hadir/Izin pada ${absentSummary} — periksa dan sesuaikan JP/honor bila perlu.`
          );
        }
      }
    }

    return NextResponse.json({
      success: true,
      updatedCount: updated.length,
      updated,
      warnings,
    });
  } catch (err: unknown) {
    console.error("[upload-kehadiran] error:", err);
    const message =
      err instanceof Error ? err.message : "Gagal memproses PDF kehadiran.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
