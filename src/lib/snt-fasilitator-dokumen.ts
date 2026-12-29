import { terbilang } from "./format";
import { renderBrandKopHtml } from "./snt-brand-kop";
import {
  DEFAULT_TTD_KETUA_YAYASAN_URL,
  DEFAULT_TTD_STEMPEL_RE_URL,
  getDefaultSntReportProfile,
  SNT_WILAYAH_2_LOCATIONS,
  type KopSuratOption,
  type SntReportProfile,
} from "./snt-report-templates";

export const SNT_LOCATIONS_OPTIONS = [
  "Jambi - Kab. Tanjung Jabung Timur",
  "Jambi - Kab. Tebo",
  "Sulawesi Tenggara - Kab. Buton Tengah",
  "Nusa Tenggara Timur - Kab. Kupang",
  "Sulawesi Utara - Kab. Minahasa Utara",
  "Maluku Utara - Kota Tidore Kepulauan",
] as const;

export const COMMON_INDONESIAN_BANKS = [
  "BCA",
  "Bank Mandiri",
  "BRI",
  "BNI",
  "BSI",
  "BTN",
  "CIMB Niaga",
  "Bank SulutGo",
  "Bank Jambi",
  "Bank NTT",
  "Bank Sultra",
  "Bank Maluku Malut",
] as const;

export type FacilitatorDokumenKind = "SPK" | "PAKTA";

export type SignaturePresetMode = "DENGAN_TTD" | "TANPA_TTD" | "KUSTOM";

/** Determines whether the current config uses Dengan TTD, Tanpa TTD, or custom per-party signatures. */
export function resolveSignaturePresetMode(
  config: Pick<
    FacilitatorDokumenConfig,
    "sertakanTtdPihakPertama" | "sertakanTtdFasilitator"
  >,
  activeDoc: FacilitatorDokumenKind
): SignaturePresetMode {
  if (activeDoc === "PAKTA") {
    return config.sertakanTtdFasilitator ? "DENGAN_TTD" : "TANPA_TTD";
  }
  if (config.sertakanTtdPihakPertama && config.sertakanTtdFasilitator) {
    return "DENGAN_TTD";
  }
  if (!config.sertakanTtdPihakPertama && !config.sertakanTtdFasilitator) {
    return "TANPA_TTD";
  }
  return "KUSTOM";
}

/** Returns a copy of config with both signatory signatures enabled or both cleared. */
export function applySignaturePresetMode(
  config: FacilitatorDokumenConfig,
  mode: "DENGAN_TTD" | "TANPA_TTD"
): FacilitatorDokumenConfig {
  const enabled = mode === "DENGAN_TTD";
  return {
    ...config,
    sertakanTtdPihakPertama: enabled,
    sertakanTtdFasilitator: enabled,
  };
}

export interface FacilitatorDokumenConfig {
  kopSurat: KopSuratOption;
  kotaPengesahan: string;
  tahunAjaranLabel: string;
  pihakPertamaNama: string;
  pihakPertamaJabatan: string;
  pihakPertamaInstansi: string;
  pihakPertamaAlamat: string;
  sntNomor: string;
  desa: string;
  kecamatan: string;
  kabKota: string;
  provinsi: string;
  spkNomor: string;
  spkTanggal: string;
  spkMasaMulai: string;
  spkMasaSelesai: string;
  spkLokasiTugas: string;
  spkPeranTugas: string;
  honorariumNominal: number;
  tunjanganAkomodasiNominal: number;
  spkUraianHonor: string;
  spkKlausulTambahan: string;
  paktaNomor: string;
  paktaTanggal: string;
  paktaLokasiPenempatan: string;
  paktaCatatanTambahan: string;
  sertakanPasFoto: boolean;
  sertakanRekening: boolean;
  sertakanMateraiBox: boolean;
  sertakanTtdPihakPertama: boolean;
  sertakanTtdFasilitator: boolean;
}

export interface FacilitatorProfileForDoc {
  id: string;
  namaLengkap: string;
  nik?: string | null;
  npwp?: string | null;
  npwpNik?: string | null;
  alamat?: string | null;
  propinsi?: string | null;
  kabKota?: string | null;
  email?: string | null;
  kontak?: string | null;
  bankName?: string | null;
  bankAccount?: string | null;
  namaRekening?: string | null;
  lokasiSNT?: string | null;
  instansi?: string | null;
  jabatan?: string | null;
  pendidikan?: string | null;
  jenisTugas?: string | null;
  ktpUrl?: string | null;
  pasFotoUrl?: string | null;
  ttdUrl?: string | null;
  dokumenData?: unknown;
}

export interface PublicFacilitatorInput {
  namaLengkap: string;
  nik: string;
  npwp: string;
  alamat: string;
  propinsi?: string;
  kabKota?: string;
  lokasiSNT?: string;
  instansi?: string;
  jabatan?: string;
  email: string;
  kontak: string;
  bankName: string;
  bankAccount: string;
  namaRekening: string;
  ktpUrl: string;
  pasFotoUrl: string;
  ttdUrl?: string;
}

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normalizeDigits(val: unknown): string {
  return String(val ?? "").replace(/\D/g, "");
}

/** Normalizes WhatsApp numbers into compact Indonesian digit format starting with 08 or 62. */
export function normalizeWhatsappInput(phone: unknown): string {
  const digits = normalizeDigits(phone);
  if (!digits) return "";
  if (digits.startsWith("620")) return `62${digits.slice(3)}`;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/** Validates core fields submitted via the public facilitator registration link. */
export function validatePublicFacilitatorInput(
  input: Partial<PublicFacilitatorInput>
): { ok: true; data: PublicFacilitatorInput } | { ok: false; error: string } {
  const namaLengkap = String(input.namaLengkap ?? "").trim();
  const nikDigits = normalizeDigits(input.nik);
  const npwpRaw = String(input.npwp ?? "").trim();
  const npwpDigits = normalizeDigits(npwpRaw);
  const alamat = String(input.alamat ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  const kontak = normalizeWhatsappInput(input.kontak);
  const bankName = String(input.bankName ?? "").trim();
  const bankAccount = normalizeDigits(input.bankAccount);
  const namaRekening = String(input.namaRekening ?? "").trim();
  const ktpUrl = String(input.ktpUrl ?? "").trim();
  const pasFotoUrl = String(input.pasFotoUrl ?? "").trim();

  if (namaLengkap.length < 3) {
    return { ok: false, error: "Nama lengkap wajib diisi minimal 3 karakter." };
  }
  if (nikDigits.length !== 16) {
    return { ok: false, error: "NIK wajib terdiri dari 16 digit angka sesuai KTP." };
  }
  if (alamat.length < 8) {
    return { ok: false, error: "Alamat domisili wajib diisi lengkap." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Format alamat email tidak valid." };
  }
  if (kontak.length < 10 || kontak.length > 15) {
    return { ok: false, error: "Nomor WhatsApp wajib diisi dengan 10 sampai 15 digit aktif." };
  }
  if (bankName.length < 2) {
    return { ok: false, error: "Nama bank wajib dipilih atau diisi." };
  }
  if (bankAccount.length < 5) {
    return { ok: false, error: "Nomor rekening wajib diisi minimal 5 digit." };
  }
  if (namaRekening.length < 3) {
    return { ok: false, error: "Nama pemilik sesuai rekening wajib diisi." };
  }
  if (npwpDigits.length > 0 && npwpDigits.length !== 15 && npwpDigits.length !== 16) {
    return { ok: false, error: "NPWP bila diisi harus 15 atau 16 digit." };
  }
  if (!ktpUrl) {
    return { ok: false, error: "Berkas KTP wajib diunggah terlebih dahulu." };
  }
  if (!pasFotoUrl) {
    return { ok: false, error: "Pas foto wajib diunggah terlebih dahulu." };
  }

  return {
    ok: true,
    data: {
      namaLengkap,
      nik: nikDigits,
      npwp: npwpDigits || nikDigits,
      alamat,
      propinsi: String(input.propinsi ?? "").trim() || undefined,
      kabKota: String(input.kabKota ?? "").trim() || undefined,
      lokasiSNT: String(input.lokasiSNT ?? "").trim() || undefined,
      instansi: String(input.instansi ?? "").trim() || undefined,
      jabatan: String(input.jabatan ?? "").trim() || undefined,
      email,
      kontak,
      bankName,
      bankAccount,
      namaRekening,
      ktpUrl,
      pasFotoUrl,
      ttdUrl: String(input.ttdUrl ?? "").trim() || undefined,
    },
  };
}

/** Formats an ISO date string (YYYY-MM-DD) into Indonesian long date format. */
export function formatDateLongId(dateStr?: string | null): string {
  if (!dateStr) return "............................ 2027";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const ROMAN_MONTHS = [
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
  "XII",
] as const;

/** Converts an ISO date string's month into an uppercase Roman numeral. */
export function toRomanMonth(dateStr?: string | null): string {
  const match = /^\d{4}-(\d{2})-\d{2}/.exec(String(dateStr || "").trim());
  const m = match ? Number(match[1]) : new Date().getMonth() + 1;
  return ROMAN_MONTHS[Math.max(0, Math.min(11, m - 1))] || "I";
}

function formatDotNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return safe.toLocaleString("id-ID");
}

function terbilangLower(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  if (safe === 0) return "nol";
  return terbilang(safe).replace(/\s+/g, " ").trim().toLowerCase();
}

function expandKabKotaName(raw?: string | null): string {
  const clean = String(raw || "").trim();
  if (!clean) return "";
  return clean.replace(/^Kab\.\s*/i, "Kabupaten ");
}

/** Resolves SNT number, Kabupaten/Kota, and Provinsi from facilitator profile fields. */
export function resolveFacilitatorPlacement(
  fasilitator: Pick<FacilitatorProfileForDoc, "lokasiSNT" | "kabKota" | "propinsi">
): { sntNomor: string; kabKota: string; provinsi: string } {
  const lokRaw = String(fasilitator.lokasiSNT || "").trim();
  const lokLower = lokRaw.toLowerCase();

  const matched = SNT_WILAYAH_2_LOCATIONS.find((loc) =>
    loc.keywords.some((kw) => lokLower.includes(kw))
  );

  if (matched) {
    const sntMatch = /(SNT\s*\d+)/i.exec(matched.sntLabel);
    return {
      sntNomor: sntMatch ? sntMatch[1].toUpperCase() : matched.sntLabel,
      kabKota: expandKabKotaName(fasilitator.kabKota || matched.label),
      provinsi: String(fasilitator.propinsi || matched.province).trim(),
    };
  }

  const sntFromRaw = /(SNT\s*\d+)/i.exec(lokRaw);
  const parts = lokRaw.split("-").map((s) => s.trim()).filter(Boolean);
  return {
    sntNomor: sntFromRaw ? sntFromRaw[1].toUpperCase() : "",
    kabKota: expandKabKotaName(fasilitator.kabKota || (parts[1] ?? "")),
    provinsi: String(fasilitator.propinsi || (parts[0] ?? "")).trim(),
  };
}

export function composeSpkLokasiTugas(
  sntNomor: string,
  kabKota: string,
  provinsi: string,
  fallback?: string | null
): string {
  const snt = sntNomor.trim();
  const kab = expandKabKotaName(kabKota);
  const prov = provinsi.trim();
  const head = [snt, kab].filter(Boolean).join(" ");
  const full = [head, prov].filter(Boolean).join(", ");
  return full || String(fallback || "").trim() || "[SNT NOMOR] Kabupaten [NAMA KABUPATEN], [PROVINSI]";
}

export function composePaktaLokasiPenempatan(
  sntNomor: string,
  desa: string,
  kecamatan: string
): string {
  const snt = sntNomor.trim() || "[SNT NOMOR]";
  const d = desa.trim() || "[DESA]";
  const k = kecamatan.trim() ? `Kec. ${kecamatan.trim()}` : "Kec. [KECAMATAN]";
  return `${snt}, ${d}, ${k}`;
}

function resolveNik(f: FacilitatorProfileForDoc): string {
  return (
    f.nik ||
    (f.npwpNik && f.npwpNik.replace(/\D/g, "").length === 16 ? f.npwpNik : "") ||
    "-"
  );
}

/** Builds merged SPK and Pakta Integritas configuration for a facilitator. */
export function buildDefaultFacilitatorDokumenConfig(
  fasilitator: FacilitatorProfileForDoc,
  profile?: Partial<SntReportProfile> | null
): FacilitatorDokumenConfig {
  const p = { ...getDefaultSntReportProfile(), ...(profile || {}) };
  const saved =
    fasilitator.dokumenData && typeof fasilitator.dokumenData === "object"
      ? (fasilitator.dokumenData as Partial<FacilitatorDokumenConfig>)
      : {};
  const placement = resolveFacilitatorPlacement(fasilitator);

  const sntNomor = saved.sntNomor ?? placement.sntNomor;
  const desa = saved.desa ?? "";
  const kecamatan = saved.kecamatan ?? "";
  const kabKota = saved.kabKota ?? placement.kabKota;
  const provinsi = saved.provinsi ?? placement.provinsi;

  const defaultSpkTanggal = "2027-01-05";
  const spkTanggal = saved.spkTanggal || defaultSpkTanggal;
  const romanMonth = toRomanMonth(spkTanggal);
  const spkYear = /^\d{4}/.exec(spkTanggal)?.[0] || "2027";
  const shortNum =
    fasilitator.id.replace(/\D/g, "").slice(-3).padStart(3, "0") || "001";

  return {
    kopSurat: saved.kopSurat || "robotic",
    kotaPengesahan: saved.kotaPengesahan || p.kotaPengesahan || "Jakarta",
    tahunAjaranLabel:
      saved.tahunAjaranLabel || "TAHUN AJARAN 2026/2027 – SEMESTER GENAP",
    pihakPertamaNama: saved.pihakPertamaNama || "Jully Tjindrawan",
    pihakPertamaJabatan: saved.pihakPertamaJabatan || "Direktur",
    pihakPertamaInstansi:
      saved.pihakPertamaInstansi || "PT JULLY TJINDRAWAN ROBOTIK",
    pihakPertamaAlamat:
      saved.pihakPertamaAlamat ||
      "Greenville Blok AL No. 01-01A, RT 005/RW 014, Kelurahan Duri Kepa, Kecamatan Kebon Jeruk, Jakarta Barat, DKI Jakarta",
    sntNomor,
    desa,
    kecamatan,
    kabKota,
    provinsi,
    spkNomor: saved.spkNomor || `${shortNum}/SPK/JTR/${romanMonth}/${spkYear}`,
    spkTanggal,
    spkMasaMulai: saved.spkMasaMulai || "2027-01-05",
    spkMasaSelesai: saved.spkMasaSelesai || "2027-06-30",
    spkLokasiTugas:
      saved.spkLokasiTugas ||
      composeSpkLokasiTugas(sntNomor, kabKota, provinsi, fasilitator.lokasiSNT),
    spkPeranTugas:
      saved.spkPeranTugas ||
      "Fasilitator Pembelajaran Koding, Kecerdasan Artifisial (KKA), dan Robotik",
    honorariumNominal:
      typeof saved.honorariumNominal === "number"
        ? saved.honorariumNominal
        : 5825000,
    tunjanganAkomodasiNominal:
      typeof saved.tunjanganAkomodasiNominal === "number"
        ? saved.tunjanganAkomodasiNominal
        : 2000000,
    spkUraianHonor: saved.spkUraianHonor || "",
    spkKlausulTambahan: saved.spkKlausulTambahan || "",
    paktaNomor: saved.paktaNomor || "",
    paktaTanggal: saved.paktaTanggal || spkTanggal,
    paktaLokasiPenempatan:
      saved.paktaLokasiPenempatan ||
      composePaktaLokasiPenempatan(sntNomor, desa, kecamatan),
    paktaCatatanTambahan: saved.paktaCatatanTambahan || "",
    sertakanPasFoto: saved.sertakanPasFoto ?? false,
    sertakanRekening: saved.sertakanRekening ?? false,
    sertakanMateraiBox: saved.sertakanMateraiBox ?? true,
    sertakanTtdPihakPertama: saved.sertakanTtdPihakPertama ?? true,
    sertakanTtdFasilitator: saved.sertakanTtdFasilitator ?? true,
  };
}

function resolvePihakPertamaSignature(
  kop: KopSuratOption,
  profile?: Partial<SntReportProfile> | null
): string {
  if (kop === "maleo") {
    return profile?.ttdKetuaYayasanUrl?.trim() || DEFAULT_TTD_KETUA_YAYASAN_URL;
  }
  return DEFAULT_TTD_STEMPEL_RE_URL;
}

function renderIdentityTableHtml(
  rows: Array<[string, string]>,
  fontSizePt = 10.5
): string {
  return `
    <table style="width:100%; border-collapse:collapse; margin:4px 0 8px 0; font-size:${fontSizePt}pt;">
      ${rows
        .map(
          ([label, val]) => `
        <tr>
          <td style="width:205px; padding:2px 6px 2px 0; vertical-align:top;">${esc(label)}</td>
          <td style="width:14px; padding:2px 4px; vertical-align:top;">:</td>
          <td style="padding:2px 0; vertical-align:top;">${esc(val)}</td>
        </tr>
      `
        )
        .join("")}
    </table>
  `;
}

function wrapA4DocumentHtml(
  title: string,
  bodyHtml: string,
  kopHtml: string,
  options?: { marginCss?: string; fontSizePt?: number; lineHeight?: number }
): string {
  const marginCss = options?.marginCss || "18mm 20mm";
  const fontSizePt = options?.fontSizePt ?? 10.5;
  const lineHeight = options?.lineHeight ?? 1.4;
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4 portrait; margin: ${marginCss}; }
    * { box-sizing: border-box; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #000000;
      font-size: ${fontSizePt}pt;
      line-height: ${lineHeight};
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .doc-sheet {
      width: 100%;
      margin: 0 auto;
    }
    .doc-title {
      text-align: center;
      margin: 4px 0 12px 0;
    }
    .doc-title h1 {
      font-size: 13pt;
      font-weight: 700;
      margin: 0 0 2px 0;
      letter-spacing: 0.02em;
    }
    .doc-title .sub-bold {
      font-size: 11pt;
      font-weight: 700;
      margin: 1px 0;
    }
    .doc-title .sub-normal {
      font-size: 10.5pt;
      font-weight: 400;
      margin: 1px 0;
    }
    .pasal-head {
      text-align: center;
      font-weight: 700;
      margin: 11px 0 4px 0;
      font-size: 10.5pt;
      break-after: avoid;
      page-break-after: avoid;
    }
    .pasal-head div {
      line-height: 1.3;
    }
    ol.clauses {
      margin: 2px 0 6px 0;
      padding-left: 20px;
    }
    ol.clauses li {
      margin-bottom: 3px;
      text-align: justify;
      padding-left: 4px;
    }
    p.body-p {
      margin: 4px 0;
      text-align: justify;
    }
    .materai-box {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border: 1px dashed #64748b;
      padding: 6px 10px;
      font-size: 8.5pt;
      color: #475569;
      min-width: 82px;
      min-height: 44px;
      text-align: center;
    }
    @media print {
      body { margin: 0; }
    }
  </style>
</head>
<body>
  <div class="doc-sheet">
    ${kopHtml}
    ${bodyHtml}
  </div>
</body>
</html>`;
}

function renderMateraiAndSigHtml(
  fasilSigSrc: string,
  showMateraiBox: boolean
): string {
  if (fasilSigSrc && showMateraiBox) {
    return `
      <div style="display:flex; align-items:center; justify-content:center; gap:8px;">
        <span class="materai-box">Materai Rp10.000</span>
        <img src="${esc(fasilSigSrc)}" alt="TTD Fasilitator" style="max-height:60px; max-width:140px; object-fit:contain;" />
      </div>
    `;
  }
  if (fasilSigSrc) {
    return `<img src="${esc(fasilSigSrc)}" alt="TTD Fasilitator" style="max-height:62px; max-width:155px; object-fit:contain;" />`;
  }
  if (showMateraiBox) {
    return `<span class="materai-box">Materai Rp10.000</span>`;
  }
  return "";
}

/** Renders a printable A4 HTML for Surat Perintah Kerja (SPK) matching the official SNT template. */
export function renderSpkDocumentHtml(
  fasilitator: FacilitatorProfileForDoc,
  config: FacilitatorDokumenConfig,
  profile?: Partial<SntReportProfile> | null,
  originPrefix = ""
): string {
  const kopHtml = renderBrandKopHtml(config.kopSurat, profile || undefined, originPrefix);
  const pihakISigSrc = config.sertakanTtdPihakPertama
    ? `${originPrefix}${resolvePihakPertamaSignature(config.kopSurat, profile)}`
    : "";
  const fasilSigSrc =
    config.sertakanTtdFasilitator && fasilitator.ttdUrl
      ? fasilitator.ttdUrl.startsWith("http")
        ? fasilitator.ttdUrl
        : `${originPrefix}${fasilitator.ttdUrl}`
      : "";
  const pasFotoSrc =
    config.sertakanPasFoto && fasilitator.pasFotoUrl
      ? fasilitator.pasFotoUrl.startsWith("http")
        ? fasilitator.pasFotoUrl
        : `${originPrefix}${fasilitator.pasFotoUrl}`
      : "";

  const nik = resolveNik(fasilitator);
  const spkLokasi =
    config.spkLokasiTugas.trim() ||
    composeSpkLokasiTugas(
      config.sntNomor,
      config.kabKota,
      config.provinsi,
      fasilitator.lokasiSNT
    );

  const identityRows: Array<[string, string]> = [
    ["Nama", fasilitator.namaLengkap || "-"],
    ["NIK", nik],
    ["Alamat", fasilitator.alamat || "-"],
    ["No. HP", fasilitator.kontak || "-"],
    ["Jabatan/Penugasan", config.spkPeranTugas],
    ["Wilayah Penugasan", config.provinsi || fasilitator.propinsi || "-"],
    ["Sekolah/Lokasi Penempatan", spkLokasi],
  ];

  if (config.sertakanRekening) {
    identityRows.push([
      "Rekening Pembayaran",
      `${fasilitator.bankName || "-"} · ${fasilitator.bankAccount || "-"} (a.n. ${
        fasilitator.namaRekening || fasilitator.namaLengkap || "-"
      })`,
    ]);
  }

  const honorNum = formatDotNumber(config.honorariumNominal);
  const honorTerbilang = terbilangLower(config.honorariumNominal);
  const akomNum = formatDotNumber(config.tunjanganAkomodasiNominal);
  const akomTerbilang = terbilangLower(config.tunjanganAkomodasiNominal);

  const wakilNama = /^nyonya\s+/i.test(config.pihakPertamaNama.trim())
    ? config.pihakPertamaNama.trim()
    : `Nyonya ${config.pihakPertamaNama.trim()}`;

  const extraClause = config.spkKlausulTambahan.trim()
    ? `<li>${esc(config.spkKlausulTambahan.trim())}</li>`
    : "";

  const bodyHtml = `
    <div class="doc-title">
      <h1>SURAT PERINTAH KERJA</h1>
      <div class="sub-bold">PROGRAM SEKOLAH NASIONAL TERINTEGRASI (SNT)</div>
      <div class="sub-bold">${esc(config.tahunAjaranLabel)}</div>
      <div class="sub-normal">Nomor: ${esc(config.spkNomor)}</div>
    </div>

    <p class="body-p">Yang bertanda tangan di bawah ini:</p>

    <div style="display:flex; align-items:flex-start; gap:8px; margin:2px 0 4px 0; text-align:justify;">
      <span style="min-width:18px;">1.</span>
      <div>
        ${esc(config.pihakPertamaInstansi)}, suatu perseroan terbatas yang didirikan berdasarkan hukum Republik Indonesia, berkedudukan di ${esc(config.pihakPertamaAlamat)}, berdasarkan Akta Pendirian Nomor 08 tanggal 15 Agustus 2018 yang dibuat di hadapan Eddy Suseno, S.H., M.Kn., Notaris di Kota Bekasi, dan telah memperoleh pengesahan dari Menteri Hukum dan Hak Asasi Manusia Republik Indonesia berdasarkan Keputusan Nomor AHU-0041376.AH.01.01.TAHUN 2018 tanggal 31 Agustus 2018, yang telah diubah dengan Akta Nomor 50 tanggal 19 November 2024 yang dibuat di hadapan Makmur Tridharma, S.H., Notaris di Kota Jakarta Barat, dan telah memperoleh pengesahan dari Menteri Hukum Republik Indonesia berdasarkan Keputusan Nomor AHU-0003284.AH.01.02.Tahun 2025 tanggal 21 Januari 2025, dalam hal ini diwakili secara sah oleh ${esc(wakilNama)} selaku ${esc(config.pihakPertamaJabatan)}, sehingga sah bertindak untuk dan atas nama PT Jully Tjindrawan Robotik.
      </div>
    </div>

    <p class="body-p">Selanjutnya disebut “PT JTR”.</p>
    <p class="body-p">Dengan ini memberikan penugasan kepada:</p>

    <div style="display:flex; align-items:flex-start; gap:8px; margin:4px 0 0 0;">
      <span style="min-width:18px;">2.</span>
      <div style="flex:1;">
        <div>Identitas Fasilitator:</div>
        <div style="display:flex; gap:12px; align-items:flex-start;">
          <div style="flex:1;">
            ${renderIdentityTableHtml(identityRows, 10.5)}
          </div>
          ${
            pasFotoSrc
              ? `<div style="width:74px; height:96px; border:1px solid #cbd5e1; padding:2px; flex-shrink:0; margin-top:4px;">
                   <img src="${esc(pasFotoSrc)}" alt="Pas Foto" style="width:100%; height:100%; object-fit:cover;" />
                 </div>`
              : ""
          }
        </div>
      </div>
    </div>

    <p class="body-p">Selanjutnya disebut “Fasilitator”.</p>
    <p class="body-p">PT JTR dan Fasilitator selanjutnya secara bersama-sama disebut “Para Pihak”.</p>
    <p class="body-p">Dengan ini Para Pihak sepakat atas penugasan dengan ketentuan sebagai berikut:</p>

    <div class="pasal-head">
      <div>PASAL 1</div>
      <div>PENUGASAN</div>
    </div>
    <ol class="clauses">
      <li>Fasilitator direkrut dan ditugaskan secara khusus oleh PT JTR untuk melaksanakan tugas sebagai ${esc(config.spkPeranTugas)} dalam Program Sekolah Nasional Terintegrasi (SNT) Tahun Ajaran 2026/2027 Semester Genap.</li>
      <li>Fasilitator melaksanakan tugas sesuai dengan KAK, kurikulum, modul ajar, jadwal, dan ketentuan Program SNT yang berlaku.</li>
      <li>Penugasan Fasilitator berdasarkan SPK ini terbatas pada pelaksanaan Program SNT sesuai dengan wilayah dan lokasi penugasan yang ditetapkan oleh PT JTR.</li>
    </ol>

    <div class="pasal-head">
      <div>PASAL 2</div>
      <div>TUGAS DAN KEWAJIBAN FASILITATOR</div>
    </div>
    <p class="body-p">Fasilitator mempunyai tugas dan kewajiban:</p>
    <ol class="clauses">
      <li>Melaksanakan pembelajaran Koding, Kecerdasan Artifisial (KKA), dan Robotik sesuai dengan ketentuan Program.</li>
      <li>Hadir dan melaksanakan tugas sesuai jadwal yang telah ditetapkan.</li>
      <li>Menyiapkan dan melaksanakan kegiatan pembelajaran dengan penuh tanggung jawab.</li>
      <li>Menjaga keamanan, keselamatan, dan hak peserta didik selama pelaksanaan kegiatan.</li>
      <li>Mematuhi tata tertib dan ketentuan yang berlaku di sekolah/lokasi penempatan.</li>
      <li>Berkoordinasi dengan pihak sekolah dan Tim Koordinator Wilayah 2 mengenai jadwal, perubahan jadwal, ketidakhadiran, dan kendala pelaksanaan kegiatan.</li>
      <li>Membuat dan menyampaikan laporan serta dokumentasi kegiatan secara lengkap dan tepat waktu sesuai dengan ketentuan yang ditetapkan PT JTR.</li>
      <li>Menjaga kerahasiaan data dan informasi yang diperoleh selama melaksanakan tugas.</li>
      <li>Mematuhi Pakta Integritas Fasilitator serta Teacher Rules &amp; Code of Conduct Robotic Explorer yang telah ditandatangani dan merupakan bagian yang tidak terpisahkan dari SPK ini.</li>
    </ol>

    <div class="pasal-head">
      <div>PASAL 3</div>
      <div>WAKTU DAN TEMPAT PENUGASAN</div>
    </div>
    <ol class="clauses">
      <li>Penugasan berlaku sejak tanggal ${esc(formatDateLongId(config.spkMasaMulai))} sampai dengan ${esc(formatDateLongId(config.spkMasaSelesai))}.</li>
      <li>Fasilitator melaksanakan tugas pada wilayah dan sekolah/lokasi penempatan sebagaimana tercantum dalam SPK ini.</li>
      <li>PT JTR dapat melakukan penyesuaian jadwal dan/atau lokasi penugasan sesuai dengan kebutuhan pelaksanaan Program dengan memberitahukan kepada Fasilitator.</li>
    </ol>

    <div class="pasal-head">
      <div>PASAL 4</div>
      <div>HONORARIUM, TUNJANGAN, DAN TRANSPORTASI</div>
    </div>
    <ol class="clauses">
      <li>Atas pelaksanaan tugas berdasarkan SPK ini, Fasilitator berhak menerima honorarium sebesar Rp${esc(honorNum)} (${esc(honorTerbilang)} rupiah) per bulan.</li>
      <li>Selain honorarium sebagaimana dimaksud pada ayat (1), Fasilitator berhak menerima tunjangan akomodasi di lokasi penempatan paling banyak Rp${esc(akomNum)} (${esc(akomTerbilang)} rupiah) per bulan.</li>
      <li>PT JTR hanya menanggung biaya transportasi perpindahan (mobilisasi dan demobilisasi) Fasilitator pada saat awal mulai bertugas ke lokasi penempatan dan pada saat selesainya masa penugasan sesuai jadwal yang ditetapkan PT JTR. Segala biaya transportasi kepulangan maupun perjalanan pribadi Fasilitator di luar kepentingan kedinasan selama masa penugasan berlangsung, termasuk namun tidak terbatas pada perjalanan mudik hari raya keagamaan (seperti Idulfitri/Lebaran, Natal, dan hari raya lainnya), cuti pribadi, atau keperluan keluarga, sepenuhnya menjadi tanggungan dan biaya pribadi Fasilitator.</li>
      <li>Pembayaran honorarium dan tunjangan dilakukan oleh PT JTR sesuai dengan mekanisme pembayaran yang ditetapkan oleh PT JTR.</li>
      <li>Honorarium merupakan imbalan atas pelaksanaan tugas Fasilitator dalam Program SNT selama masa penugasan.</li>
    </ol>

    <div class="pasal-head">
      <div>PASAL 5</div>
      <div>MONITORING DAN EVALUASI</div>
    </div>
    <ol class="clauses">
      <li>PT JTR berhak melakukan monitoring dan evaluasi terhadap pelaksanaan tugas Fasilitator.</li>
      <li>Dalam hal terdapat kekurangan atau ketidaksesuaian dalam pelaksanaan tugas, PT JTR dapat memberikan arahan dan meminta Fasilitator melakukan perbaikan.</li>
      <li>Apabila Fasilitator tidak melaksanakan tugas dengan baik atau melakukan pelanggaran terhadap ketentuan Program dan/atau Pakta Integritas, PT JTR dapat memberikan teguran dan/atau mengambil tindakan terhadap penugasannya.</li>
    </ol>

    <div class="pasal-head">
      <div>PASAL 6</div>
      <div>BERAKHIRNYA PENUGASAN</div>
    </div>
    <p class="body-p">Penugasan Fasilitator berakhir apabila:</p>
    <ol class="clauses">
      <li>Jangka waktu penugasan sebagaimana dimaksud dalam Pasal 3 telah berakhir;</li>
      <li>Program SNT atau kegiatan pada lokasi penugasan dihentikan;</li>
      <li>Fasilitator melakukan pelanggaran terhadap ketentuan Program, SPK, dan/atau Pakta Integritas; atau</li>
      <li>Berdasarkan hasil evaluasi, Fasilitator dinilai tidak dapat melaksanakan tugas sebagaimana mestinya.</li>
    </ol>
    <p class="body-p">Dalam hal penugasan berakhir, PT JTR tetap menyelesaikan hak Fasilitator yang telah timbul sampai dengan tanggal efektif berakhirnya penugasan sesuai dengan ketentuan yang berlaku.</p>

    <div class="pasal-head">
      <div>PASAL 7</div>
      <div>PENUTUP</div>
    </div>
    <ol class="clauses">
      <li>Hal-hal yang belum diatur dalam SPK ini akan mengikuti ketentuan Program dan kebijakan PT JTR sepanjang tidak bertentangan dengan peraturan perundang-undangan.</li>
      <li>SPK ini merupakan surat penugasan khusus untuk pelaksanaan Program SNT dan berlaku selama jangka waktu penugasan sebagaimana dimaksud dalam Pasal 3.</li>
      <li>SPK ini dibuat dalam 2 (dua) rangkap, masing-masing mempunyai kekuatan hukum yang sama dan ditandatangani oleh Para Pihak.</li>
      ${extraClause}
    </ol>

    <p class="body-p" style="margin-top:8px;">
      Demikian Surat Perintah Kerja ini dibuat untuk dilaksanakan dengan penuh tanggung jawab.
    </p>

    <div style="margin-top:14px; break-inside:avoid; page-break-inside:avoid;">
      <div style="margin-bottom:8px;">
        ${esc(config.kotaPengesahan)}, ${esc(formatDateLongId(config.spkTanggal))}
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:10.5pt;">
        <tr>
          <td style="width:50%; text-align:center; vertical-align:top; padding-right:12px;">
            <div style="font-weight:700;">${esc(config.pihakPertamaInstansi)}</div>
            <div style="height:76px; display:flex; align-items:center; justify-content:center; margin:6px 0;">
              ${
                pihakISigSrc
                  ? `<img src="${esc(pihakISigSrc)}" alt="TTD Pihak Pertama" style="max-height:70px; max-width:170px; object-fit:contain;" />`
                  : ""
              }
            </div>
            <div style="font-weight:700;">${esc(config.pihakPertamaNama.toUpperCase())}</div>
            <div>${esc(config.pihakPertamaJabatan)}</div>
          </td>
          <td style="width:50%; text-align:center; vertical-align:top; padding-left:12px;">
            <div style="font-weight:700;">FASILITATOR</div>
            <div style="height:76px; display:flex; align-items:center; justify-content:center; margin:6px 0;">
              ${renderMateraiAndSigHtml(fasilSigSrc, config.sertakanMateraiBox)}
            </div>
            <div style="font-weight:700;">${esc(fasilitator.namaLengkap)}</div>
          </td>
        </tr>
      </table>
    </div>
  `;

  return wrapA4DocumentHtml(
    `SPK - ${fasilitator.namaLengkap}`,
    bodyHtml,
    kopHtml,
    { marginCss: "18mm 20mm", fontSizePt: 10.5, lineHeight: 1.4 }
  );
}

/** Renders a printable A4 HTML for Pakta Integritas matching the official SNT template. */
export function renderPaktaIntegritasHtml(
  fasilitator: FacilitatorProfileForDoc,
  config: FacilitatorDokumenConfig,
  profile?: Partial<SntReportProfile> | null,
  originPrefix = ""
): string {
  const kopHtml = renderBrandKopHtml(config.kopSurat, profile || undefined, originPrefix);
  const fasilSigSrc =
    config.sertakanTtdFasilitator && fasilitator.ttdUrl
      ? fasilitator.ttdUrl.startsWith("http")
        ? fasilitator.ttdUrl
        : `${originPrefix}${fasilitator.ttdUrl}`
      : "";
  const pasFotoSrc =
    config.sertakanPasFoto && fasilitator.pasFotoUrl
      ? fasilitator.pasFotoUrl.startsWith("http")
        ? fasilitator.pasFotoUrl
        : `${originPrefix}${fasilitator.pasFotoUrl}`
      : "";

  const nik = resolveNik(fasilitator);
  const paktaLokasi =
    config.paktaLokasiPenempatan.trim() ||
    composePaktaLokasiPenempatan(config.sntNomor, config.desa, config.kecamatan);
  const kabKota =
    config.kabKota.trim() || expandKabKotaName(fasilitator.kabKota) || "-";
  const provinsi = config.provinsi.trim() || fasilitator.propinsi || "-";

  const identityRows: Array<[string, string]> = [
    ["Nama", fasilitator.namaLengkap || "-"],
    ["NIK", nik],
    ["Jabatan", config.spkPeranTugas],
    ["Lokasi Penempatan", paktaLokasi],
    ["Kabupaten/Kota", kabKota],
    ["Provinsi", provinsi],
  ];

  const extraPoint = config.paktaCatatanTambahan.trim()
    ? `<li>${esc(config.paktaCatatanTambahan.trim())}</li>`
    : "";

  const bodyHtml = `
    <div class="doc-title" style="margin-bottom:10px;">
      <h1>PAKTA INTEGRITAS</h1>
      <div class="sub-bold">${esc(config.spkPeranTugas)}</div>
      <div class="sub-normal">Program Sekolah Nasional Terintegrasi (SNT) – Tahun Ajaran 2026/2027 Semester Genap</div>
      <div class="sub-normal">Wilayah 2 – Robotic Explorer (PT Jully Tjindrawan Robotik)</div>
    </div>

    <p class="body-p">Saya yang bertanda tangan di bawah ini:</p>

    <div style="display:flex; gap:12px; align-items:flex-start;">
      <div style="flex:1;">
        ${renderIdentityTableHtml(identityRows, 10)}
      </div>
      ${
        pasFotoSrc
          ? `<div style="width:72px; height:94px; border:1px solid #cbd5e1; padding:2px; flex-shrink:0;">
               <img src="${esc(pasFotoSrc)}" alt="Pas Foto" style="width:100%; height:100%; object-fit:cover;" />
             </div>`
          : ""
      }
    </div>

    <p class="body-p">Dengan ini menyatakan bahwa saya:</p>

    <ol class="clauses">
      <li>Bersedia melaksanakan tugas sebagai Fasilitator Pembelajaran Koding, Kecerdasan Artifisial (KKA), dan Robotik pada Program Sekolah Nasional Terintegrasi (SNT) dengan penuh tanggung jawab, profesional, dan disiplin, termasuk kehadiran sesuai jadwal pembelajaran intrakurikuler dan ekstrakurikuler yang telah ditetapkan.</li>
      <li>Berkomitmen penuh menyelesaikan masa penugasan hingga berakhir sesuai Surat Perintah Kerja (SPK), dan apabila karena keadaan mendesak yang tidak dapat dihindari bermaksud mengundurkan diri atau berhenti sebelum masa penugasan berakhir, wajib menyampaikan permohonan tertulis terlebih dahulu serta menyediakan dan memastikan telah tersedia fasilitator pengganti yang memenuhi kualifikasi, disetujui oleh PT Jully Tjindrawan Robotik, dan telah melaksanakan serah terima tugas sebelum meninggalkan lokasi penempatan maupun menghentikan pelaksanaan tugas.</li>
      <li>Tidak melakukan dan/atau terlibat dalam praktik Korupsi, Kolusi, dan Nepotisme (KKN), serta tidak meminta, menerima, menjanjikan, memberikan, atau menawarkan hadiah, uang, komisi, fasilitas, atau gratifikasi dalam bentuk apa pun yang berkaitan dengan pelaksanaan tugas dan/atau Program, baik secara langsung maupun tidak langsung.</li>
      <li>Menjaga keselamatan, kenyamanan, dan hak-hak peserta didik, serta tidak melakukan kekerasan fisik, verbal, maupun seksual, perundungan (bullying), diskriminasi, atau perlakuan tidak pantas lainnya terhadap peserta didik.</li>
      <li>Tidak mengambil, menyimpan, menggunakan, atau menyebarluaskan foto, video, rekaman suara, hasil karya, atau informasi mengenai peserta didik untuk kepentingan pribadi, media sosial, promosi, atau kepentingan lain di luar pelaksanaan Program, kecuali berdasarkan kewenangan dan/atau persetujuan yang diperlukan.</li>
      <li>Menjaga kerahasiaan data pribadi peserta didik, data satuan pendidikan, dan informasi lain yang diperoleh selama pelaksanaan tugas, serta tidak menyalahgunakannya untuk kepentingan pribadi maupun pihak lain.</li>
      <li>Melaksanakan pembelajaran sesuai Capaian Pembelajaran, kurikulum, dan modul ajar yang ditetapkan, serta menyusun dan menyampaikan laporan dan dokumentasi kegiatan secara jujur, akurat, dan tepat waktu.</li>
      <li>Tidak melakukan tindakan yang melanggar hukum, ketentuan Program, tata tertib satuan pendidikan, atau kode etik yang berlaku, dan/atau tindakan lain yang secara nyata dapat merugikan pelaksanaan Program atau reputasi PT Jully Tjindrawan Robotik dan/atau Program SNT.</li>
      <li>Bersedia menerima tindakan dan/atau sanksi sesuai dengan tingkat pelanggaran, termasuk teguran tertulis, pembinaan, pembatasan dan/atau penghentian penugasan, dan/atau tindakan lain sesuai dengan ketentuan yang berlaku. Dalam hal pelanggaran tersebut diduga merupakan tindak pidana atau pelanggaran terhadap ketentuan peraturan perundang-undangan, PT Jully Tjindrawan Robotik berhak melakukan pelaporan dan/atau tindakan hukum kepada pihak yang berwenang.</li>
      ${extraPoint}
    </ol>

    <p class="body-p" style="margin:8px 0 12px 0;">
      Demikian Pakta Integritas ini saya buat dengan penuh kesadaran dan tanggung jawab tanpa paksaan dari pihak mana pun.
    </p>

    <table style="width:100%; border-collapse:collapse; margin-top:4px; font-size:10pt; break-inside:avoid; page-break-inside:avoid;">
      <tr>
        <td style="width:52%;"></td>
        <td style="width:48%; text-align:center; vertical-align:top;">
          <div>${esc(config.kotaPengesahan)}, ${esc(formatDateLongId(config.paktaTanggal))}</div>
          <div>Yang menyatakan,</div>
          <div style="height:72px; display:flex; align-items:center; justify-content:center; margin:6px 0;">
            ${renderMateraiAndSigHtml(fasilSigSrc, config.sertakanMateraiBox)}
          </div>
          <div style="font-weight:700;">${esc(fasilitator.namaLengkap)}</div>
        </td>
      </tr>
    </table>
  `;

  return wrapA4DocumentHtml(
    `Pakta Integritas - ${fasilitator.namaLengkap}`,
    bodyHtml,
    kopHtml,
    { marginCss: "14mm 18mm", fontSizePt: 9.5, lineHeight: 1.34 }
  );
}
