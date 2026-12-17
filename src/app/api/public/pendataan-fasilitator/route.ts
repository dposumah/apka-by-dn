import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import * as bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  isOfflineModeEnabled,
  saveFileToOfflineStorage,
} from "@/lib/offline-storage";
import { validatePublicFacilitatorInput } from "@/lib/snt-fasilitator-dokumen";

const MAX_KTP_BYTES = 10 * 1024 * 1024;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const IMAGE_MIME_EXTENSIONS: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
};

const KTP_MIME_EXTENSIONS: Record<string, string[]> = {
  ...IMAGE_MIME_EXTENSIONS,
  "application/pdf": ["pdf"],
};

function matchesMagicBytes(mime: string, buf: Buffer): boolean {
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (mime === "application/pdf") {
    return buf.length >= 4 && buf.subarray(0, 4).toString("ascii") === "%PDF";
  }
  return false;
}

async function validateAndStorePublicFile(params: {
  file: File;
  folder: "ktp" | "pas-foto" | "signatures";
  allowedMimes: Record<string, string[]>;
  maxBytes: number;
  label: string;
  offlineMode: boolean;
  supabase: SupabaseClient | null;
  slugBase: string;
}): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const {
    file,
    folder,
    allowedMimes,
    maxBytes,
    label,
    offlineMode,
    supabase,
    slugBase,
  } = params;

  const exts = allowedMimes[file.type];
  if (!exts) {
    return {
      ok: false,
      error: `${label} harus berupa format berkas yang diizinkan (JPG, PNG, WEBP${
        folder === "ktp" ? ", atau PDF" : ""
      }).`,
    };
  }
  if (file.size <= 0 || file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `Ukuran ${label} wajib kurang dari ${mb} MB.`,
    };
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (!matchesMagicBytes(file.type, buf)) {
    return {
      ok: false,
      error: `Isi berkas ${label} tidak valid atau tidak sesuai format.`,
    };
  }

  const rawExt = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const ext = exts.includes(rawExt) ? rawExt : exts[0];
  const safeSlug = slugBase
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40) || "fasilitator";
  const fileName = `${safeSlug}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;

  if (offlineMode) {
    const saved = await saveFileToOfflineStorage(folder, fileName, buf);
    if (!saved) {
      return { ok: false, error: `Gagal menyimpan berkas ${label} secara lokal.` };
    }
    return { ok: true, url: saved.publicUrl };
  }

  if (!supabase) {
    return { ok: false, error: "Penyimpanan cloud belum dikonfigurasi pada server." };
  }

  const storagePath = `${folder}/${fileName}`;
  const { error: uploadErr } = await supabase.storage
    .from("attachments")
    .upload(storagePath, buf, {
      contentType: file.type,
      cacheControl: "3600",
      upsert: false,
    });

  if (uploadErr) {
    return {
      ok: false,
      error: `Gagal mengunggah ${label}: ${uploadErr.message}`,
    };
  }

  const { data: pub } = supabase.storage
    .from("attachments")
    .getPublicUrl(storagePath);

  return { ok: true, url: pub.publicUrl };
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    // Honeypot bot guard
    const honeypot = String(formData.get("website") || "").trim();
    if (honeypot) {
      return NextResponse.json({ error: "Permintaan ditolak." }, { status: 400 });
    }

    const ktpFile = formData.get("ktpFile");
    const pasFotoFile = formData.get("pasFotoFile");
    const ttdFile = formData.get("ttdFile");

    if (!(ktpFile instanceof File) || ktpFile.size === 0) {
      return NextResponse.json(
        { error: "Berkas KTP wajib diunggah." },
        { status: 400 }
      );
    }
    if (!(pasFotoFile instanceof File) || pasFotoFile.size === 0) {
      return NextResponse.json(
        { error: "Pas foto wajib diunggah." },
        { status: 400 }
      );
    }

    // Validasi teks sebelum unggah berkas ke storage
    const preCheck = validatePublicFacilitatorInput({
      namaLengkap: String(formData.get("namaLengkap") || ""),
      nik: String(formData.get("nik") || ""),
      npwp: String(formData.get("npwp") || ""),
      alamat: String(formData.get("alamat") || ""),
      propinsi: String(formData.get("propinsi") || ""),
      kabKota: String(formData.get("kabKota") || ""),
      lokasiSNT: String(formData.get("lokasiSNT") || ""),
      instansi: String(formData.get("instansi") || ""),
      jabatan: String(formData.get("jabatan") || ""),
      email: String(formData.get("email") || ""),
      kontak: String(formData.get("kontak") || ""),
      bankName: String(formData.get("bankName") || ""),
      bankAccount: String(formData.get("bankAccount") || ""),
      namaRekening: String(formData.get("namaRekening") || ""),
      ktpUrl: "pending-upload",
      pasFotoUrl: "pending-upload",
    });

    if (!preCheck.ok) {
      return NextResponse.json({ error: preCheck.error }, { status: 400 });
    }

    const validText = preCheck.data;

    // Cegah duplikasi email atau NIK yang sudah terdaftar
    const [existingByEmail, existingByNik, existingUser] = await Promise.all([
      prisma.fasilitator.findFirst({
        where: { email: { equals: validText.email, mode: "insensitive" } },
        select: { id: true },
      }),
      prisma.fasilitator.findFirst({
        where: {
          OR: [{ nik: validText.nik }, { npwpNik: validText.nik }],
        },
        select: { id: true },
      }),
      prisma.user.findUnique({
        where: { email: validText.email },
        select: { id: true },
      }),
    ]);

    if (existingByEmail || existingUser) {
      return NextResponse.json(
        {
          error:
            "Alamat email ini sudah terdaftar. Hubungi Admin bila Anda perlu memperbarui data.",
        },
        { status: 409 }
      );
    }

    if (existingByNik) {
      return NextResponse.json(
        {
          error:
            "NIK ini sudah tercatat pada sistem. Hubungi Admin bila Anda perlu memperbarui data.",
        },
        { status: 409 }
      );
    }

    const offlineMode = isOfflineModeEnabled();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      "";
    if (!offlineMode && (!supabaseUrl || !supabaseKey)) {
      return NextResponse.json(
        { error: "Konfigurasi penyimpanan server belum lengkap." },
        { status: 500 }
      );
    }
    const supabase: SupabaseClient | null =
      !offlineMode && supabaseUrl && supabaseKey
        ? createClient(supabaseUrl, supabaseKey)
        : null;

    const ktpStored = await validateAndStorePublicFile({
      file: ktpFile,
      folder: "ktp",
      allowedMimes: KTP_MIME_EXTENSIONS,
      maxBytes: MAX_KTP_BYTES,
      label: "Berkas KTP",
      offlineMode,
      supabase,
      slugBase: validText.namaLengkap,
    });
    if (!ktpStored.ok) {
      return NextResponse.json({ error: ktpStored.error }, { status: 400 });
    }

    const fotoStored = await validateAndStorePublicFile({
      file: pasFotoFile,
      folder: "pas-foto",
      allowedMimes: IMAGE_MIME_EXTENSIONS,
      maxBytes: MAX_PHOTO_BYTES,
      label: "Pas Foto",
      offlineMode,
      supabase,
      slugBase: validText.namaLengkap,
    });
    if (!fotoStored.ok) {
      return NextResponse.json({ error: fotoStored.error }, { status: 400 });
    }

    let ttdUrl: string | null = null;
    if (ttdFile instanceof File && ttdFile.size > 0) {
      const ttdStored = await validateAndStorePublicFile({
        file: ttdFile,
        folder: "signatures",
        allowedMimes: IMAGE_MIME_EXTENSIONS,
        maxBytes: MAX_PHOTO_BYTES,
        label: "Tanda Tangan Digital",
        offlineMode,
        supabase,
        slugBase: validText.namaLengkap,
      });
      if (!ttdStored.ok) {
        return NextResponse.json({ error: ttdStored.error }, { status: 400 });
      }
      ttdUrl = ttdStored.url;
    }

    const defaultPasswordHash = await bcrypt.hash("SNT2026", 10);

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: validText.email,
          name: validText.namaLengkap,
          password: defaultPasswordHash,
          role: "FASILITATOR",
          isActive: false,
        },
      });

      const fasilitator = await tx.fasilitator.create({
        data: {
          namaLengkap: validText.namaLengkap,
          nik: validText.nik,
          npwp: validText.npwp,
          npwpNik: validText.npwp || validText.nik,
          alamat: validText.alamat,
          propinsi: validText.propinsi || null,
          kabKota: validText.kabKota || null,
          lokasiSNT: validText.lokasiSNT || null,
          instansi: validText.instansi || null,
          jabatan: validText.jabatan || null,
          email: validText.email,
          kontak: validText.kontak,
          bankName: validText.bankName,
          bankAccount: validText.bankAccount,
          namaRekening: validText.namaRekening,
          ktpUrl: ktpStored.url,
          pasFotoUrl: fotoStored.url,
          ttdUrl,
          isActive: false,
          userId: user.id,
        },
        select: {
          id: true,
          namaLengkap: true,
          nik: true,
          npwp: true,
          email: true,
          kontak: true,
          bankName: true,
          bankAccount: true,
          namaRekening: true,
          lokasiSNT: true,
        },
      });

      return fasilitator;
    });

    revalidatePath("/fasilitator");

    return NextResponse.json({
      success: true,
      fasilitator: created,
    });
  } catch (err: unknown) {
    console.error("[public/pendataan-fasilitator] error:", err);
    const message =
      err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan pendaftaran.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
