export type RabCategoryScope = "PRIMARY_RAB" | "UNBUDGETED" | "IOT";

/**
 * Mengklasifikasikan kategori RAB menjadi 3 lingkup terpisah:
 * - PRIMARY_RAB : RAB Utama (A. Biaya Personel & B. Biaya Nonpersonel) — dasar pelaporan Real & SPJ
 * - UNBUDGETED  : Pengeluaran Lain-lain / Di Luar RAB (C.) — tetap dicatat, tidak masuk laporan Real/SPJ
 * - IOT         : Biaya IoT & Pengadaan Starter Kit IoT (D., E., F., dst.) — dikelola di menu Alat & Bahan IoT
 */
export function classifyRabCategory(categoryName?: string | null): RabCategoryScope {
  const raw = String(categoryName || "").trim();
  const upper = raw.toUpperCase();
  if (!upper) return "PRIMARY_RAB";

  if (
    upper.startsWith("D.") ||
    upper.startsWith("E.") ||
    upper.startsWith("F.") ||
    upper.includes("BIAYA IOT") ||
    upper.includes("STARTER KIT IOT") ||
    upper.includes("PENGADAAN STARTER KIT") ||
    upper.includes("IOT/ROBOTIC")
  ) {
    return "IOT";
  }

  if (
    upper.startsWith("C.") ||
    upper.includes("UNBUDGETED") ||
    upper.includes("LAIN-LAIN") ||
    upper.includes("DI LUAR RAB") ||
    upper.includes("TAK TERDUGA")
  ) {
    return "UNBUDGETED";
  }

  return "PRIMARY_RAB";
}

export function isPrimaryRabCategory(categoryName?: string | null): boolean {
  return classifyRabCategory(categoryName) === "PRIMARY_RAB";
}

export function isUnbudgetedRabCategory(categoryName?: string | null): boolean {
  return classifyRabCategory(categoryName) === "UNBUDGETED";
}

export function isIotRabCategory(categoryName?: string | null): boolean {
  return classifyRabCategory(categoryName) === "IOT";
}

export const SNT_WILAYAH_2_LOCATION_OPTIONS = [
  "Kab. Buton Tengah",
  "Kota Tidore Kepulauan",
  "Kab. Kupang",
  "Kab. Tebo",
  "Kab. Tanjung Jabung Timur",
  "Kab. Minahasa Utara",
] as const;

export type SntWilayah2LocationLabel = (typeof SNT_WILAYAH_2_LOCATION_OPTIONS)[number];

function matchSntLocationText(raw?: string | null): SntWilayah2LocationLabel | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s.includes("buton") || s.includes("baubau") || s.includes("bau-bau") || /\bbuw\b/.test(s)) {
    return "Kab. Buton Tengah";
  }
  if (s.includes("tidore") || s.includes("ternate") || /\btte\b/.test(s)) {
    return "Kota Tidore Kepulauan";
  }
  if (s.includes("kupang") || /\bntt\b/.test(s) || /\bkoe\b/.test(s)) {
    return "Kab. Kupang";
  }
  if (s.includes("tanjung jabung") || s.includes("tanjab")) {
    return "Kab. Tanjung Jabung Timur";
  }
  if (s.includes("tebo")) {
    return "Kab. Tebo";
  }
  if (s.includes("minahasa") || s.includes("minut") || s.includes("manado") || /\bmdc\b/.test(s)) {
    return "Kab. Minahasa Utara";
  }
  return null;
}

/**
 * Mendeteksi nama Lokasi SNT Wilayah 2 standar dari pilihan eksplisit, lokasi fasilitator,
 * atau uraian pengeluaran (termasuk kode bandara BUW/TTE/KOE/MDC).
 */
export function detectSntLocationLabel(params: {
  explicitLokasi?: string | null;
  fasilitatorLokasi?: string | null;
  description?: string | null;
}): string | null {
  const explicit = String(params.explicitLokasi || "").trim();
  if (explicit) {
    return matchSntLocationText(explicit) || explicit;
  }
  return (
    matchSntLocationText(params.fasilitatorLokasi) ||
    matchSntLocationText(params.description) ||
    null
  );
}

/**
 * Mengekstrak nama penerima setelah penanda "— a.n. <Nama>" atau "- a.n. <Nama>" pada uraian transaksi.
 */
export function extractRecipientFromUraian(text?: string | null): string {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const match = raw.match(/(?:—|-|\|)?\s*\ba\.?n\.?\s+([^(\n]+?)\s*$/i);
  if (!match) return "";
  let candidate = match[1].trim();
  if (!candidate || candidate.startsWith("[")) return "";
  const viaMatch = candidate.match(/\bvia\s+(.+)$/i);
  if (viaMatch && viaMatch[1]?.trim()) {
    candidate = viaMatch[1].trim();
  }
  return candidate;
}

/**
 * Menyelaraskan teks uraian pada BKU, Tanda Terima, dan Kwitansi agar seragam
 * mengikuti format "Nama Penerima dan Uraian" BKU: `<Uraian> — a.n. <Nama Penerima>`.
 * Tidak menduplikasi penanda "a.n." bila sudah ada dan mengabaikan placeholder kosong/titik-titik.
 */
export function formatBkuAlignedUraian(
  uraian?: string | null,
  penerima?: string | null
): string {
  const raw = String(uraian || "").trim();
  if (!raw) return "";
  if (/(?:—|-|\|)?\s*\ba\.?n\.?\s+/i.test(raw)) {
    return raw;
  }
  const rec = String(penerima || "").trim();
  if (
    !rec ||
    rec === "-" ||
    /^\.{3,}$/.test(rec.replace(/\s+/g, "")) ||
    raw.toLowerCase().includes(rec.toLowerCase())
  ) {
    return raw;
  }
  return `${raw} — a.n. ${rec}`;
}

/**
 * Membersihkan teks agar aman dipakai sebagai <title> dan nama file PDF saat "Simpan sebagai PDF"
 * maupun saat diunggah otomatis ke Supabase Storage (Windows / macOS / Linux safe).
 */
export function sanitizePdfFileName(raw?: string | null, maxLength = 150): string {
  const cleaned = String(raw || "")
    .replace(/—|–/g, "-")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*-\s*-\s*/g, " - ")
    .trim()
    .replace(/[. ]+$/g, "");

  if (!cleaned) return "Dokumen_SNT_Wilayah_2";
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).trim().replace(/[. -]+$/g, "");
}

/**
 * Membangun judul/nama file PDF yang 100% mengikuti kolom "Nama Penerima dan Uraian" pada BKU
 * tanpa prefix jenis dokumen, contoh:
 * "Honorarium Fasilitator Kab. Buton Tengah bulan September 2026 - a.n. Muliyadi (A.4)"
 */
export function formatBkuPdfTitle(params: {
  uraian?: string | null;
  penerima?: string | null;
  rabDisplayCode?: string | null;
  fallbackTitle?: string | null;
}): string {
  const aligned = formatBkuAlignedUraian(params.uraian, params.penerima);
  const base = aligned || String(params.fallbackTitle || "").trim();
  if (!base) return "Dokumen SNT Wilayah 2";

  const code = String(params.rabDisplayCode || "").trim();
  let withCode = base;
  if (code) {
    const escapedCode = code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const hasCodeAlready = new RegExp(`\\(${escapedCode}\\)`, "i").test(base);
    if (!hasCodeAlready) {
      withCode = `${base} (${code})`;
    }
  }
  return sanitizePdfFileName(withCode);
}

/**
 * Membangun judul/nama file PDF untuk cetak per bulan atau gabungan Pos RAB mengikuti gaya deskripsi BKU.
 * Jika hanya ada 1 transaksi pada bulan/pilihan tersebut, langsung menggunakan deskripsi BKU baris itu.
 */
export function formatBkuMonthlyPdfTitle(params: {
  posName?: string | null;
  rabDisplayCode?: string | null;
  monthLabel?: string | null;
  singleItem?: { uraian?: string | null; penerima?: string | null } | null;
  fallbackTitle?: string | null;
}): string {
  if (params.singleItem && String(params.singleItem.uraian || "").trim()) {
    return formatBkuPdfTitle({
      uraian: params.singleItem.uraian,
      penerima: params.singleItem.penerima,
      rabDisplayCode: params.rabDisplayCode,
      fallbackTitle: params.fallbackTitle,
    });
  }

  const posBase = String(params.posName || params.fallbackTitle || "Dokumen SNT").trim();
  const month = String(params.monthLabel || "").trim();
  const monthPart =
    month && !posBase.toLowerCase().includes(month.toLowerCase())
      ? ` bulan ${month}`
      : "";
  const code = String(params.rabDisplayCode || "").trim();
  const codePart =
    code && !posBase.toLowerCase().includes(`(${code.toLowerCase()})`)
      ? ` (${code})`
      : "";

  return sanitizePdfFileName(`${posBase}${monthPart}${codePart}`);
}
