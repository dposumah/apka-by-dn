import {
  DEFAULT_ROBOTIC_PREPARER_LABEL,
  DEFAULT_SLIP_KEGIATAN_LABEL,
  resolveMaleoBkuTaxRule,
  resolvePersonnelRoleFromRab,
} from "./snt-brand-kop";
import { getExpenseReceiptUrls } from "./expense-receipts";
import {
  buildDraftFromDriveMockupPreset,
  buildMonthlyPersonnelDraft,
  DEFAULT_SNT_ADMIN_PROFILE,
  DEFAULT_SNT_KORWIL_PROFILE,
  EvidenceDocType,
  EvidenceLineItem,
  GenericEvidenceDraft,
  getDefaultGenericEvidenceDraft,
  getHonorTimPresetByRabCode,
  matchWilayah2LocationId,
  pickPrimaryWilayah2Facilitator,
  SNT_HONOR_MONTH_OPTIONS,
} from "./snt-evidence-docs";
import {
  getValidKwitansiNumber,
  KopSuratOption,
  SNT_WILAYAH_2_LOCATIONS,
  SntExpenseRecord,
  SntFasilitatorRecord,
  SntReportProfile,
} from "./snt-report-templates";
import { extractRecipientFromUraian, formatBkuAlignedUraian } from "./snt-rab-scope";

export type RabPosCode =
  | "1"
  | "2"
  | "3"
  | "4"
  | "5"
  | "1a"
  | "1b"
  | "1c"
  | "2a"
  | "2b"
  | "2c"
  | "3a"
  | "3b"
  | "4a"
  | "4b"
  | "4c"
  | "5a"
  | "6a"
  | "6b"
  | "7a"
  | "7b"
  | "7c"
  | "7d";

/**
 * 19 Pos RAB aktif lingkup Wilayah 2 (mengeluarkan 4 pos pusat/lintas-wilayah A.1, B.5a, B.7b, B.7d).
 */
export const WILAYAH_2_EXCLUSIVE_RAB_CODES: ReadonlySet<string> = new Set([
  "2",
  "3",
  "4",
  "5",
  "1a",
  "1b",
  "1c",
  "2a",
  "2b",
  "2c",
  "3a",
  "3b",
  "4a",
  "4b",
  "4c",
  "6a",
  "6b",
  "7a",
  "7c",
]);

export const CENTRAL_SHARED_RAB_CODES: ReadonlySet<string> = new Set([
  "1",
  "5a",
  "7b",
  "7d",
]);

export function isWilayah2ExclusiveRabCode(code?: string | null): boolean {
  const normalized = String(code || "").trim().toLowerCase();
  return WILAYAH_2_EXCLUSIVE_RAB_CODES.has(normalized);
}

export interface RabPosDocDefaults {
  includeInvoice: boolean;
  includeTandaTerima: boolean;
  includeSlipGaji: boolean;
  includeKwitansi: boolean;
  includeKontrakSewa?: boolean;
}

export interface RabPosCatalogMeta {
  code: RabPosCode;
  displayCode: string;
  group: "A" | "B";
  shortTitle: string;
  fullTitle: string;
  rabFormula: string;
  rabBudget: number;
  template13Ref: string;
  defaultKop: KopSuratOption;
  defaultDocs: RabPosDocDefaults;
  isMonthlyByDefault: boolean;
  hasTahap1Preset: boolean;
  tahap1Label?: string;
  pdfDocType: EvidenceDocType;
}

export const RAB_POS_CATALOG: RabPosCatalogMeta[] = [
  // ==================== A. BIAYA PERSONEL (5 POS) ====================
  {
    code: "1",
    displayCode: "A.1",
    group: "A",
    shortTitle: "Ketua Tim Pelaksana",
    fullTitle: "Pos A.1 — Honorarium Ketua Tim Pelaksana",
    rabFormula: "4 bln × 4 jam × Rp900.000",
    rabBudget: 14400000,
    template13Ref: "Pos A.1 · SK penugasan, log jam kerja (4 jam/bln), bukti terima / invoice / kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: true,
    hasTahap1Preset: false,
    pdfDocType: "HONOR_TIM",
  },
  {
    code: "2",
    displayCode: "A.2",
    group: "A",
    shortTitle: "Tim Program — Penyusunan Modul",
    fullTitle: "Pos A.2 — Tim Program Koding KA & Robotika (Penyusunan Modul SMP)",
    rabFormula: "13 modul × Rp5.000.000",
    rabBudget: 65000000,
    template13Ref: "Pos A.2 · SK Tim Program, naskah modul SMP (13 modul), BAST, invoice RE & kwitansi (PPh 23 2%)",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "3",
    displayCode: "A.3",
    group: "A",
    shortTitle: "Koordinator Wilayah 2",
    fullTitle: "Pos A.3 — Honorarium Koordinator Wilayah 2",
    rabFormula: "1 org × 12 jam × 3,5 bln × Rp900.000",
    rabBudget: 37800000,
    template13Ref: "Pos A.3 · Sep–Nov 12 jam (Rp10,8 jt/bln) + Des 6 jam / 0,5 bln (Rp5,4 jt) · Tanda Terima & Slip Honorarium",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: true, includeKwitansi: false },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I LPD (3 bln = Rp32.018.823)",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "4",
    displayCode: "A.4",
    group: "A",
    shortTitle: "Fasilitator Koding & KA (6 Lokasi)",
    fullTitle: "Pos A.4 — Honorarium Fasilitator Koding, KA & Robotika (6 Lokasi SNT)",
    rabFormula: "6 lokasi × 3,5 bln × Rp5.729.876",
    rabBudget: 120327396,
    template13Ref: "Pos A.4 · 6 lokasi × 3,5 bln (Sep–Nov 1 bln + Des 0,5 bln) = Rp120.327.396 · Daftar Tanda Terima & Slip Honorarium auto profil fasil",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: true, includeKwitansi: false },
    isMonthlyByDefault: true,
    hasTahap1Preset: false,
    pdfDocType: "HONOR_FASIL_BULANAN",
  },
  {
    code: "5",
    displayCode: "A.5",
    group: "A",
    shortTitle: "Tenaga Administrasi",
    fullTitle: "Pos A.5 — Honorarium Tenaga Administrasi SNT Wilayah 2",
    rabFormula: "1 org × 3,5 bln × Rp5.729.876",
    rabBudget: 20054566,
    template13Ref: "Pos A.5 · Sep–Nov 1 bln (Rp5.729.876) + Des 0,5 bln (Rp2.864.938) · Tanda Terima & Slip Honorarium",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: true, includeKwitansi: false },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I LPD (3 bln = Rp9.987.397)",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },

  // ==================== B. BIAYA NONPERSONEL (18 POS) ====================
  {
    code: "1a",
    displayCode: "B.1a",
    group: "B",
    shortTitle: "Laporan Pendahuluan",
    fullTitle: "Pos B.1a — Penyusunan & Pencetakan Laporan Pendahuluan",
    rabFormula: "1 salinan × Rp200.000",
    rabBudget: 200000,
    template13Ref: "Pos B.1a · Dokumen Laporan Pendahuluan, invoice & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "1b",
    displayCode: "B.1b",
    group: "B",
    shortTitle: "Laporan Bulanan",
    fullTitle: "Pos B.1b — Penyusunan & Pencetakan Laporan Bulanan (6 Lokasi)",
    rabFormula: "6 laporan × 3 kali × Rp200.000",
    rabBudget: 3600000,
    template13Ref: "Pos B.1b · Laporan bulanan per lokasi SNT (Sep, Okt, Nov), invoice & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I 80% = Rp2.880.000",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "1c",
    displayCode: "B.1c",
    group: "B",
    shortTitle: "Laporan Akhir",
    fullTitle: "Pos B.1c — Penyusunan & Pencetakan Laporan Akhir",
    rabFormula: "1 salinan × Rp200.000",
    rabBudget: 200000,
    template13Ref: "Pos B.1c · Dokumen Laporan Akhir SNT Wilayah 2, invoice & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "2a",
    displayCode: "B.2a",
    group: "B",
    shortTitle: "Perjadin Korwil — Transportasi",
    fullTitle: "Pos B.2a — Perjalanan Dinas Koordinator Wilayah (Transportasi)",
    rabFormula: "6 lokasi × 2 kunjungan × Rp7.500.000",
    rabBudget: 90000000,
    template13Ref: "Pos B.2a · Surat tugas/SPD, tiket & boarding pass, laporan kunjungan, tanda terima & kwitansi",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Selisih Tahap I = Rp53.567.179",
    pdfDocType: "KORWIL_TRANSPORT",
  },
  {
    code: "2b",
    displayCode: "B.2b",
    group: "B",
    shortTitle: "Perjadin Korwil — Uang Harian",
    fullTitle: "Pos B.2b — Perjalanan Dinas Koordinator Wilayah (Uang Harian)",
    rabFormula: "6 lokasi × 3 hari × 2 kunj × Rp400.000",
    rabBudget: 14400000,
    template13Ref: "Pos B.2b · Daftar uang harian (Rp400.000/hari), tanda terima & kwitansi",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Selisih Tahap I = Rp10.320.000",
    pdfDocType: "KORWIL_UANG_HARIAN",
  },
  {
    code: "2c",
    displayCode: "B.2c",
    group: "B",
    shortTitle: "Perjadin Korwil — Penginapan",
    fullTitle: "Pos B.2c — Perjalanan Dinas Koordinator Wilayah (Uang Penginapan)",
    rabFormula: "6 lokasi × 2 malam × 2 kunj × Rp600.000",
    rabBudget: 14400000,
    template13Ref: "Pos B.2c · Bill hotel / penginapan (maks. Rp600.000/malam), tanda terima & kwitansi",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Selisih Tahap I = Rp9.048.285",
    pdfDocType: "KORWIL_PENGINAPAN",
  },
  {
    code: "3a",
    displayCode: "B.3a",
    group: "B",
    shortTitle: "Transport Pindah Fasilitator (PP)",
    fullTitle: "Pos B.3a — Biaya Perjalanan Pindah Fasilitator (Jakarta–SNT PP)",
    rabFormula: "6 org × Rp7.500.000",
    rabBudget: 45000000,
    template13Ref: "Pos B.3a · Tiket/bukti perjalanan pindah 6 lokasi SNT, tanda terima & kwitansi",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "PINDAH_FASIL",
  },
  {
    code: "3b",
    displayCode: "B.3b",
    group: "B",
    shortTitle: "Bantuan Sewa Rumah Fasilitator",
    fullTitle: "Pos B.3b — Bantuan Sewa Rumah / Kost Fasilitator (Kontrak & Bulanan)",
    rabFormula: "6 org × 4 bln × Rp2.000.000",
    rabBudget: 48000000,
    template13Ref: "Pos B.3b · Surat Perjanjian Kontrak Sewa Rumah/Kost + Kwitansi/Tanda Terima Bulanan",
    defaultKop: "maleo",
    defaultDocs: {
      includeInvoice: false,
      includeTandaTerima: true,
      includeSlipGaji: false,
      includeKwitansi: true,
      includeKontrakSewa: true,
    },
    isMonthlyByDefault: true,
    hasTahap1Preset: false,
    pdfDocType: "SEWA_RUMAH",
  },
  {
    code: "4a",
    displayCode: "B.4a",
    group: "B",
    shortTitle: "Pelatihan In/On Boarding (Narasumber)",
    fullTitle: "Pos B.4a — Pelatihan In/On Boarding oleh Tim Program (Narasumber)",
    rabFormula: "1 org × 106 jam × Rp200.000",
    rabBudget: 21200000,
    template13Ref: "Pos B.4a · Jadwal pelatihan, daftar hadir, invoice & kwitansi narasumber",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I (88 jam = Rp17.600.000)",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "4b",
    displayCode: "B.4b",
    group: "B",
    shortTitle: "Sertifikasi Internasional STEM.org",
    fullTitle: "Pos B.4b — Biaya Sertifikasi Internasional STEM.org (Master of Trainer)",
    rabFormula: "6 org × Rp4.000.000",
    rabBudget: 24000000,
    template13Ref: "Pos B.4b · Bukti sertifikasi STEM.org, invoice & kwitansi",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Selisih Tahap I = Rp2.000.000",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "4c",
    displayCode: "B.4c",
    group: "B",
    shortTitle: "Akomodasi Pelatihan / ToT",
    fullTitle: "Pos B.4c — Akomodasi Pelatihan / Training of Trainers (ToT)",
    rabFormula: "6 org × 14 hari × Rp160.000",
    rabBudget: 13440000,
    template13Ref: "Pos B.4c · Daftar hadir 14 hari, rincian akomodasi, invoice paket RE, tanda terima & kwitansi",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "AKOMODASI_TOT",
  },
  {
    code: "5a",
    displayCode: "B.5a",
    group: "B",
    shortTitle: "Langganan LMS KKA / Robotika",
    fullTitle: "Pos B.5a — Langganan Platform LMS KKA & Robotika (6 Lokasi × 80 Akun)",
    rabFormula: "6 lokasi × 4 bln × 80 akun × Rp55.000",
    rabBudget: 105600000,
    template13Ref: "Pos B.5a · Daftar akun aktif LMS per lokasi, invoice & kwitansi langganan",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I 80% = Rp84.480.000",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "6a",
    displayCode: "B.6a",
    group: "B",
    shortTitle: "Pembinaan Kompetisi Coding & Robotika",
    fullTitle: "Pos B.6a — Biaya Pembinaan Kompetisi Coding, KA & Robotika",
    rabFormula: "6 lokasi × 15 pert × 2 lomba × Rp700.000",
    rabBudget: 126000000,
    template13Ref: "Pos B.6a · Jurnal pertemuan, daftar peserta, bukti lomba, invoice paket RE, daftar tanda terima & kwitansi",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I 80% (6 lok × 24 pert = Rp100,8 jt)",
    pdfDocType: "PEMBINAAN_KOMPETISI",
  },
  {
    code: "6b",
    displayCode: "B.6b",
    group: "B",
    shortTitle: "Transport Lokal Kompetisi",
    fullTitle: "Pos B.6b — Biaya Transport Lokal Pembinaan Kompetisi",
    rabFormula: "6 lokasi × 15 pert × 2 lomba × Rp150.000",
    rabBudget: 27000000,
    template13Ref: "Pos B.6b · Daftar hadir, invoice paket RE & tanda terima transport lokal pembinaan kompetisi + kwitansi",
    defaultKop: "robotic",
    defaultDocs: { includeInvoice: true, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: true,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I 80% (6 lok × 24 pert = Rp21,6 jt)",
    pdfDocType: "TRANSPORT_KOMPETISI",
  },
  {
    code: "7a",
    displayCode: "B.7a",
    group: "B",
    shortTitle: "ATK & Cetak Buku",
    fullTitle: "Pos B.7a — Pengadaan ATK, Pencetakan Buku & Perlengkapan (6 Lokasi)",
    rabFormula: "6 lokasi × Rp5.055.900",
    rabBudget: 30335400,
    template13Ref: "Pos B.7a · Invoice tersendiri Bintang Cemerlang Stationery (PDF) + Tanda Terima per lokasi SNT",
    defaultKop: "maleo",
    defaultDocs: { includeInvoice: false, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: false },
    isMonthlyByDefault: false,
    hasTahap1Preset: true,
    tahap1Label: "Tahap I 80% = Rp24.268.320",
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "7b",
    displayCode: "B.7b",
    group: "B",
    shortTitle: "Langganan Video Conference",
    fullTitle: "Pos B.7b — Langganan Video Conference (Zoom / Meeting)",
    rabFormula: "porsi 6/17 × 1 akun",
    rabBudget: 1063765,
    template13Ref: "Pos B.7b · Bukti langganan akun video conference, invoice & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "7c",
    displayCode: "B.7c",
    group: "B",
    shortTitle: "Hardisk Eksternal 1 TB (6 Unit)",
    fullTitle: "Pos B.7c — Pengadaan Penyimpanan Hardisk Eksternal 1 TB (6 Lokasi)",
    rabFormula: "6 lokasi × Rp3.000.000",
    rabBudget: 18000000,
    template13Ref: "Pos B.7c · Invoice toko elektronik, BAST 6 unit HDD 1 TB, tanda terima & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: true, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
  {
    code: "7d",
    displayCode: "B.7d",
    group: "B",
    shortTitle: "Penyimpanan Awan (Cloud Storage)",
    fullTitle: "Pos B.7d — Langganan Penyimpanan Awan (Cloud Storage)",
    rabFormula: "porsi 6/17 × 1 akun",
    rabBudget: 1058824,
    template13Ref: "Pos B.7d · Bukti langganan Cloud Storage, invoice & kwitansi",
    defaultKop: "lpd",
    defaultDocs: { includeInvoice: true, includeTandaTerima: false, includeSlipGaji: false, includeKwitansi: true },
    isMonthlyByDefault: false,
    hasTahap1Preset: false,
    pdfDocType: "INVOICE_KUITANSI_MITRA",
  },
];

export function normalizeRabPosCode(rawCode?: string | null): RabPosCode | null {
  const cleaned = String(rawCode || "")
    .trim()
    .toLowerCase()
    .replace(/^[ab]\.?/, "");
  const found = RAB_POS_CATALOG.find((m) => m.code === cleaned);
  return found ? found.code : null;
}

export function getRabPosMeta(code: RabPosCode): RabPosCatalogMeta {
  return RAB_POS_CATALOG.find((m) => m.code === code) || RAB_POS_CATALOG[2]; // fallback A.3
}

function defaultSlipProfileForPos(meta: RabPosCatalogMeta) {
  const isAdmin = meta.code === "5";
  const nama = isAdmin ? DEFAULT_SNT_ADMIN_PROFILE.nama : DEFAULT_SNT_KORWIL_PROFILE.nama;
  const peran =
    meta.code === "3" || meta.code === "4" || meta.code === "5"
      ? resolvePersonnelRoleFromRab(meta.code, meta.fullTitle, "Wilayah 2")
      : `${meta.shortTitle} — SNT Wilayah 2`;
  const npwpNik = isAdmin
    ? DEFAULT_SNT_ADMIN_PROFILE.npwpNik
    : DEFAULT_SNT_KORWIL_PROFILE.npwpNik;

  return {
    slipNamaPenerima: nama,
    slipPeranJabatan: peran,
    slipKegiatan: DEFAULT_SLIP_KEGIATAN_LABEL,
    slipNpwpNik: npwpNik,
    slipRekening: "",
    slipDisiapkanOleh: DEFAULT_SNT_ADMIN_PROFILE.nama,
  };
}

export function buildRealExpenseLineItems(
  expenses: SntExpenseRecord[],
  fallbackTitle: string,
  defaultPenerima: string = DEFAULT_SNT_KORWIL_PROFILE.nama
): EvidenceLineItem[] {
  const sorted = [...(expenses || [])].sort((a, b) => {
    const da = new Date(a.date || a.createdAt || 0).getTime();
    const db = new Date(b.date || b.createdAt || 0).getTime();
    return da - db;
  });

  return sorted.map((exp) => {
    const d = exp.date || exp.createdAt;
    const tanggal = d ? new Date(d).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);
    const rawDesc = (exp.description || "").trim() || fallbackTitle;
    const desc = rawDesc
      .replace(/\s*\(\s*3\s*hari\s*[×x]\s*2\s*kunj(?:ungan)?\s*[×x]\s*Rp\s*400\.000\s*\)/gi, "")
      .trim();
    const matchedLocId =
      matchWilayah2LocationId(exp.lokasiSnt) ||
      matchWilayah2LocationId(exp.fasilitator?.lokasiSNT) ||
      matchWilayah2LocationId(desc);
    const matchedLocLabel = matchedLocId
      ? SNT_WILAYAH_2_LOCATIONS.find((l) => l.id === matchedLocId)?.label
      : undefined;
    const lokasi =
      (exp.lokasiSnt && exp.lokasiSnt.trim()) ||
      matchedLocLabel ||
      exp.fasilitator?.lokasiSNT ||
      (/baubau|bau-bau|buton|\bbuw\b/i.test(desc)
        ? "Kab. Buton Tengah"
        : /ternate|tidore|\btte\b/i.test(desc)
          ? "Kota Tidore Kepulauan"
          : /kupang|\bkoe\b/i.test(desc)
            ? "Kab. Kupang"
            : /manado|minahasa|\bmdc\b/i.test(desc)
              ? "Kab. Minahasa Utara"
              : "Wilayah 2");
    const receiptUrls = getExpenseReceiptUrls(exp);
    const noDokumen = getValidKwitansiNumber(exp) || undefined;
    return {
      id: `real-${exp.id}`,
      tanggal,
      lokasi,
      uraian: desc,
      penerima: exp.fasilitator?.namaLengkap || defaultPenerima,
      volume: 1,
      satuan: "transaksi",
      hargaSatuan: Number(exp.amount) || 0,
      nominal: Number(exp.amount) || 0,
      noDokumen,
      receiptUrls,
    };
  });
}

export function isKorwilRealExpensePos(code: string): boolean {
  const c = String(code || "").trim().toLowerCase();
  return c === "2a" || c === "2b" || c === "2c" || c === "3a";
}

/**
 * Pos RAB tiket transportasi PP & penginapan yang menggunakan data pengeluaran aktual (REAL)
 * beserta lampiran dokumen pendukung (tiket / boarding pass / bill hotel) yang sudah diupload:
 * - B.2a: Perjalanan Dinas Korwil - Transportasi (Tiket)
 * - B.2c: Perjalanan Dinas Korwil - Penginapan (Bill Hotel)
 * - B.3a: Biaya Perjalanan Pindah Fasilitator (Transport PP)
 */
export function isActualTicketTransportPos(code: string): boolean {
  const c = String(code || "")
    .trim()
    .toLowerCase()
    .replace(/^[ab]\.?/, "");
  return c === "2a" || c === "2c" || c === "3a";
}

/**
 * Mengonversi transaksi PELAPORAN (BKU/SPJ) dari DB menjadi baris rincian EvidenceLineItem
 * yang persis selaras tanggal, uraian, nominal, dan nomor kwitansinya dengan BKU Utama & BKU Sendiri,
 * sembari menjaga nama fasilitator dari daftar fasilitator aplikasi pada pos fasilitator.
 */
export function buildBkuPelaporanLineItems(
  expenses: SntExpenseRecord[],
  fallbackTitle: string,
  rabCode: string,
  fasilitators: SntFasilitatorRecord[] = [],
  defaultPenerima: string = DEFAULT_SNT_KORWIL_PROFILE.nama
): EvidenceLineItem[] {
  const normCode = String(rabCode || "")
    .trim()
    .toLowerCase()
    .replace(/^[ab]\.?/, "");
  const isFasilPos = ["4", "3a", "3b", "6a", "6b", "7a"].includes(normCode);

  const sorted = [...(expenses || [])].sort((a, b) => {
    const da = new Date(a.date || a.createdAt || 0).getTime();
    const db = new Date(b.date || b.createdAt || 0).getTime();
    return da - db;
  });

  return sorted.map((exp) => {
    const d = exp.date || exp.createdAt;
    const tanggal = d
      ? new Date(d).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    const desc = (exp.description || "").trim() || fallbackTitle;
    const matchedLocId =
      matchWilayah2LocationId(exp.lokasiSnt) ||
      matchWilayah2LocationId(exp.fasilitator?.lokasiSNT) ||
      matchWilayah2LocationId(desc);
    const matchedLocLabel = matchedLocId
      ? SNT_WILAYAH_2_LOCATIONS.find((l) => l.id === matchedLocId)?.label
      : undefined;
    const lokasi =
      (exp.lokasiSnt && exp.lokasiSnt.trim()) ||
      matchedLocLabel ||
      exp.fasilitator?.lokasiSNT ||
      "Wilayah 2";

    const appPrimaryFasil = matchedLocId
      ? pickPrimaryWilayah2Facilitator(fasilitators, matchedLocId)?.namaLengkap
      : undefined;

    let penerima = defaultPenerima;
    if (normCode === "3") {
      penerima = DEFAULT_SNT_KORWIL_PROFILE.nama;
    } else if (normCode === "5") {
      penerima = DEFAULT_SNT_ADMIN_PROFILE.nama;
    } else if (isFasilPos) {
      penerima =
        exp.fasilitator?.namaLengkap?.trim() ||
        appPrimaryFasil ||
        extractRecipientFromUraian(desc) ||
        defaultPenerima;
    } else {
      penerima =
        exp.fasilitator?.namaLengkap?.trim() ||
        extractRecipientFromUraian(desc) ||
        defaultPenerima;
    }

    const amount = Math.max(0, Math.round(Number(exp.amount) || 0));
    let volume = 1;
    let satuan = "transaksi";
    let hargaSatuan = amount;

    const unitPattern = desc.match(
      /\(\s*(\d+(?:[.,]\d+)?)\s*(pertemuan|hari|malam|bulan|unit|orang|org|paket|jam|salinan|laporan)?\s*[×x]\s*Rp\.?\s*([\d.]+)/i
    );
    if (unitPattern) {
      const parsedVol = Number(unitPattern[1].replace(",", "."));
      const parsedUnitPrice = Number(unitPattern[3].replace(/\./g, ""));
      if (
        Number.isFinite(parsedVol) &&
        parsedVol > 0 &&
        Number.isFinite(parsedUnitPrice) &&
        parsedUnitPrice > 0 &&
        Math.abs(Math.round(parsedVol * parsedUnitPrice) - amount) <= 10
      ) {
        volume = parsedVol;
        satuan = (unitPattern[2] || "unit").toLowerCase();
        hargaSatuan = parsedUnitPrice;
      }
    } else if (normCode === "3" || normCode === "5") {
      satuan = "bulan";
    } else if (normCode === "3b") {
      satuan = "bulan";
    }

    const receiptUrls = getExpenseReceiptUrls(exp);
    const noDokumen = getValidKwitansiNumber(exp) || undefined;

    return {
      id: `db-${exp.id}`,
      tanggal,
      lokasi,
      uraian: desc,
      penerima,
      volume,
      satuan,
      hargaSatuan,
      nominal: amount,
      noDokumen,
      receiptUrls,
    };
  });
}

export const SNT_KOMPETISI_BKU_PERIODS = [
  { key: "2026-10", tanggal: "2026-10-30", label: "Oktober 2026", meetings: 10 },
  { key: "2026-11", tanggal: "2026-11-30", label: "November 2026", meetings: 12 },
  { key: "2026-12", tanggal: "2026-12-05", label: "1-5 Desember 2026", meetings: 4 },
] as const;

/**
 * Membangun draft pelaporan standar berbasis Rincian Pagu RAB untuk setiap Pos RAB (23 pos).
 */
export function buildDefaultRabPosDraft(
  code: RabPosCode,
  profile?: Partial<SntReportProfile>,
  fasilitators?: SntFasilitatorRecord[]
): GenericEvidenceDraft {
  const meta = getRabPosMeta(code);
  const maleoName = "Yayasan Maleo Talenta Cendekia";
  const signerName = DEFAULT_SNT_KORWIL_PROFILE.nama;
  const slipProfile = defaultSlipProfileForPos(meta);
  const bkuTaxRule = resolveMaleoBkuTaxRule(meta.code, 1000000);
  const baseFlags = {
    rabCode: meta.code,
    rabCodeLabel: meta.displayCode,
    kopSurat: meta.defaultKop,
    showRabCode: true,
    includeInvoice: meta.defaultDocs.includeInvoice,
    includeDaftarTandaTerima: meta.defaultDocs.includeTandaTerima,
    includeSlipGaji: meta.defaultDocs.includeSlipGaji,
    includeKwitansi: meta.defaultDocs.includeKwitansi,
    tandaTerimaDibayarkanOleh: DEFAULT_ROBOTIC_PREPARER_LABEL,
    monthlyPrintFilter: (meta.isMonthlyByDefault ? "SPLIT_EACH_MONTH" : "ALL") as GenericEvidenceDraft["monthlyPrintFilter"],
    kwitansiTaxMode: bkuTaxRule.taxMode,
    kwitansiPpnPct: bkuTaxRule.ppnPct,
    kwitansiPpnBasis: bkuTaxRule.ppnBasis,
    kwitansiPphType: bkuTaxRule.pphType,
    kwitansiPphPct: bkuTaxRule.pphPct,
    ...slipProfile,
  };

  // Tujuan rekening transfer pada Invoice & dokumen lain default menggunakan data Korwil
  // (khusus Pos A.5 Tenaga Administrasi menggunakan data Admin), tetap bisa diedit bebas.
  const defaultBank =
    code === "5"
      ? {
          bankName: "",
          bankAccount: DEFAULT_SNT_ADMIN_PROFILE.rekening,
          bankHolder: DEFAULT_SNT_ADMIN_PROFILE.nama,
        }
      : {
          bankName: profile?.lpdBankName?.trim() || "",
          bankAccount: DEFAULT_SNT_KORWIL_PROFILE.rekening,
          bankHolder: DEFAULT_SNT_KORWIL_PROFILE.nama,
        };

  if (code === "3") {
    const d = buildMonthlyPersonnelDraft("3", "RAB_4_BULAN", profile);
    return { ...d, ...baseFlags, ...defaultBank };
  }

  if (code === "5") {
    const d = buildMonthlyPersonnelDraft("5", "RAB_4_BULAN", profile);
    return { ...d, ...baseFlags, ...defaultBank };
  }

  if (code === "1") {
    return {
      ...baseFlags,
      ...defaultBank,
      ditagihkanKepada: maleoName,
      alamatTagihan: profile?.alamatYayasanMaleo || "",
      upTagihan: profile?.upYayasanMaleo || "",
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      includePphColumn: false,
      pphPct: 0,
      signerName,
      signerTitle: "Ketua Tim Pelaksana",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – Desember 2026 (4 Bulan)",
      tanggalDokumen: "2026-09-30",
      sudahTerimaDari: maleoName,
      catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items: getHonorTimPresetByRabCode("1").map((it) => ({
        ...it,
        penerima: signerName,
      })),
    };
  }

  if (code === "2") {
    const d = buildDraftFromDriveMockupPreset("TIM_A2", profile);
    return {
      ...d,
      ...baseFlags,
      ...defaultBank,
      kopSurat: "robotic",
      useRoboticPackageInvoice: true,
      invoiceNo: "INV/RE/2026/X/001",
      roboticInvoiceDate: "2026-10-23",
      jatuhTempo: "2026-10-30",
      tanggalDokumen: "2026-10-30",
      bankName: profile?.reBankName?.trim() || "BCA",
      bankAccount: profile?.reBankAccount?.trim() || "704 082 7000",
      bankHolder: profile?.reBankHolder?.trim() || "PT Jully Tjindrawan Robotik",
      programLabel: "SNT Wilayah 2 (KKA & Robotika)",
      catatanInvoice: "Mohon cantumkan nomor invoice pada keterangan transfer.",
      signerName,
      signerTitle: "CEO, PT Jully Tjindrawan Robotik",
      judulDokumen: "Paket Penyusunan Modul Koding, KA & Robotika Jenjang SMP",
      periodeLabel: "Oktober 2026",
      catatan: "Pagu RAB A.2: 13 modul × Rp5.000.000 = Rp65.000.000 (PPh 23 2% = Rp1.300.000, Netto Rp63.700.000)",
      items: [
        {
          id: "a2-rab-1",
          tanggal: "2026-10-30",
          lokasi: "Wilayah 2 (6 Lokasi)",
          uraian: "Paket penyusunan modul Koding dan Kecerdasan Artifisial (KKA) & Robotika jenjang SMP (13 modul × Rp5.000.000)",
          penerima: "PT Jully Tjindrawan Robotik",
          volume: 13,
          satuan: "modul",
          hargaSatuan: 5000000,
          nominal: 65000000,
        },
      ],
    };
  }

  if (code === "1a") {
    return {
      ...baseFlags,
      ...defaultBank,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Direktur",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September 2026",
      tanggalDokumen: "2026-09-30",
      sudahTerimaDari: maleoName,
      catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items: [
        {
          id: "b1a-1",
          tanggal: "2026-09-30",
          lokasi: "Wilayah 2",
          uraian: "Penyusunan & pencetakan Laporan Pendahuluan SNT Wilayah 2",
          penerima: signerName,
          volume: 1,
          satuan: "salinan",
          hargaSatuan: 200000,
          nominal: 200000,
        },
      ],
    };
  }

  if (code === "1b") {
    const b1bDates = ["2026-10-05", "2026-11-05", "2026-12-04"];
    return {
      ...baseFlags,
      ...defaultBank,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Direktur",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – November 2026 (3 Kali × 6 Lokasi)",
      tanggalDokumen: "2026-10-05",
      sudahTerimaDari: maleoName,
      catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items: SNT_HONOR_MONTH_OPTIONS.slice(0, 3).map((m, idx) => ({
        id: `b1b-${m.key}`,
        tanggal: b1bDates[idx] || m.defaultDate,
        lokasi: "Wilayah 2 (6 Lokasi)",
        uraian: `Biaya penggandaan & penjilidan Laporan Bulanan ke-${idx + 1} (${m.label.replace(" 2026", "")}) - 6 lokasi`,
        penerima: signerName,
        volume: 6,
        satuan: "laporan",
        hargaSatuan: 200000,
        nominal: 1200000,
      })),
    };
  }

  if (code === "1c") {
    return {
      ...baseFlags,
      ...defaultBank,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Direktur",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "Desember 2026",
      tanggalDokumen: "2026-12-05",
      sudahTerimaDari: maleoName,
      catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items: [
        {
          id: "b1c-1",
          tanggal: "2026-12-05",
          lokasi: "Wilayah 2",
          uraian: "Biaya penggandaan & penjilidan Laporan Akhir SNT Wilayah 2",
          penerima: signerName,
          volume: 1,
          satuan: "salinan",
          hargaSatuan: 200000,
          nominal: 200000,
        },
      ],
    };
  }

  if (code === "2a") {
    return {
      ...baseFlags,
      ...defaultBank,
      includeReceiptAttachments: true,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Koordinator Wilayah 2",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – Desember 2026 (Data Pengeluaran Riil)",
      tanggalDokumen: "2026-10-31",
      sudahTerimaDari: maleoName,
      catatan: `Pos ${meta.displayCode}: Menggunakan data pengeluaran riil tiket transportasi Korwil beserta lampiran receipt.`,
      items: SNT_WILAYAH_2_LOCATIONS.map((loc, idx) => ({
        id: `b2a-${idx + 1}`,
        tanggal: "2026-10-31",
        lokasi: loc.label,
        uraian: `Transportasi PP Perjalanan Dinas Monev Korwil — ${loc.label} (2 kunjungan × Rp7.500.000)`,
        penerima: signerName,
        volume: 2,
        satuan: "kunjungan",
        hargaSatuan: 7500000,
        nominal: 15000000,
      })),
    };
  }

  if (code === "2b") {
    return {
      ...baseFlags,
      ...defaultBank,
      includeReceiptAttachments: true,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Koordinator Wilayah 2",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – Desember 2026 (Data Pengeluaran Riil)",
      tanggalDokumen: "2026-10-31",
      sudahTerimaDari: maleoName,
      catatan: `Pos ${meta.displayCode}: Menggunakan data pengeluaran riil uang harian perjalanan dinas Korwil.`,
      items: SNT_WILAYAH_2_LOCATIONS.map((loc, idx) => ({
        id: `b2b-${idx + 1}`,
        tanggal: "2026-10-31",
        lokasi: loc.label,
        uraian: `Uang Harian Perjalanan Dinas Monev Korwil — ${loc.label}`,
        penerima: signerName,
        volume: 6,
        satuan: "hari",
        hargaSatuan: 400000,
        nominal: 2400000,
      })),
    };
  }

  if (code === "2c") {
    return {
      ...baseFlags,
      ...defaultBank,
      includeReceiptAttachments: true,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Koordinator Wilayah 2",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – Desember 2026 (Data Pengeluaran Riil)",
      tanggalDokumen: "2026-10-31",
      sudahTerimaDari: maleoName,
      catatan: `Pos ${meta.displayCode}: Menggunakan data pengeluaran riil penginapan Korwil beserta lampiran bill/receipt hotel.`,
      items: SNT_WILAYAH_2_LOCATIONS.map((loc, idx) => ({
        id: `b2c-${idx + 1}`,
        tanggal: "2026-10-31",
        lokasi: loc.label,
        uraian: `Penginapan Hotel Perjalanan Dinas Monev Korwil — ${loc.label} (2 malam × 2 kunjungan × Rp600.000)`,
        penerima: signerName,
        volume: 4,
        satuan: "malam",
        hargaSatuan: 600000,
        nominal: 2400000,
      })),
    };
  }

  if (code === "3a") {
    const legacy = getDefaultGenericEvidenceDraft("PINDAH_FASIL", maleoName);
    return {
      ...legacy,
      ...baseFlags,
      ...defaultBank,
      includeReceiptAttachments: true,
      judulDokumen: meta.fullTitle,
      catatan: `Pos ${meta.displayCode}: Menggunakan data pengeluaran riil perjalanan pindah fasilitator beserta lampiran tiket/receipt.`,
    };
  }

  if (code === "3b") {
    const items = SNT_WILAYAH_2_LOCATIONS.flatMap((loc) =>
      SNT_HONOR_MONTH_OPTIONS.map((m) => ({
        id: `b3b-${loc.id}-${m.key}`,
        tanggal: m.defaultDate,
        lokasi: loc.label,
        uraian: `Bantuan Sewa Rumah / Kost Fasilitator ${loc.label} — Bulan ${m.label}`,
        penerima: "",
        volume: 1,
        satuan: "bulan",
        hargaSatuan: 2000000,
        nominal: 2000000,
      }))
    );
    return {
      ...baseFlags,
      ...defaultBank,
      ditagihkanKepada: maleoName,
      programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
      ppnPct: 0,
      signerName,
      signerTitle: "Ketua Tim Pelaksana",
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "September – Desember 2026 (4 Bulan)",
      tanggalDokumen: "2026-09-30",
      sudahTerimaDari: maleoName,
      catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items,
    };
  }

  const roboticBank = {
    bankName: profile?.reBankName?.trim() || "BCA",
    bankAccount: profile?.reBankAccount?.trim() || "704 082 7000",
    bankHolder: profile?.reBankHolder?.trim() || "PT Jully Tjindrawan Robotik",
    alamatTagihan:
      profile?.alamatYayasanMaleo?.trim() ||
      "Intermark Indonesia, Ruko Alfresco Dining No.8, Jalan Lingkar Timur, BSD City, Rawa Mekarjaya, Kec. Serpong, Kota Tangerang Selatan, Banten 15310",
    programLabel: "SNT Wilayah 2 (KKA & Robotika)",
    catatanInvoice: "Mohon cantumkan nomor invoice pada keterangan transfer.",
    signerTitle: "CEO, PT Jully Tjindrawan Robotik",
    useRoboticPackageInvoice: true,
  };

  if (code === "4a") {
    const d = buildDraftFromDriveMockupPreset("RE_B4A", profile);
    return {
      ...d,
      ...baseFlags,
      ...roboticBank,
      invoiceNo: "INV/RE/2026/IX/001",
      roboticInvoiceDate: "2026-09-09",
      tanggalDokumen: "2026-10-09",
      signerName,
      items: [
        {
          id: "b4a-rab-1",
          tanggal: "2026-10-09",
          lokasi: "Wilayah 2 (6 Lokasi)",
          uraian: "Biaya Pelatihan In 1 Calon Fasilitator (26 Agust - 08 Sept)",
          penerima: signerName,
          volume: 106,
          satuan: "jam",
          hargaSatuan: 200000,
          nominal: 21200000,
        },
      ],
    };
  }

  if (code === "4b") {
    const d = buildDraftFromDriveMockupPreset("RE_B4B", profile);
    return {
      ...d,
      ...baseFlags,
      ...roboticBank,
      invoiceNo: "INV/RE/2026/IX/001",
      roboticInvoiceDate: "2026-09-09",
      tanggalDokumen: "2026-09-15",
      signerName,
      items: [
        {
          id: "b4b-rab-1",
          tanggal: "2026-09-15",
          lokasi: "Wilayah 2 (6 Lokasi)",
          uraian: "Biaya sertifikasi internasional master of trainer STEM.org (6 org x Rp4.000.000)",
          penerima: signerName,
          volume: 6,
          satuan: "orang",
          hargaSatuan: 4000000,
          nominal: 24000000,
        },
      ],
    };
  }

  if (code === "4c") {
    const legacy = getDefaultGenericEvidenceDraft("AKOMODASI_TOT", maleoName);
    return {
      ...legacy,
      ...baseFlags,
      ...roboticBank,
      invoiceNo: "INV/RE/2026/IX/001",
      roboticInvoiceDate: "2026-09-09",
      tanggalDokumen: "2026-09-21",
      signerName,
      judulDokumen: meta.fullTitle,
    };
  }

  if (code === "5a") {
    const d = buildDraftFromDriveMockupPreset("MALEO_B5", profile);
    return {
      ...d,
      ...baseFlags,
      ...defaultBank,
      periodeLabel: "September – Desember 2026 (4 Bulan)",
      items: SNT_HONOR_MONTH_OPTIONS.map((m) => ({
        id: `b5a-${m.key}`,
        tanggal: m.defaultDate,
        lokasi: "Wilayah 2 (6 Lokasi)",
        uraian: `Langganan Platform LMS KKA & Robotika — Bulan ${m.label} (6 lokasi × 80 akun × Rp55.000)`,
        penerima: maleoName,
        volume: 480,
        satuan: "akun",
        hargaSatuan: 55000,
        nominal: 26400000,
      })),
    };
  }

  if (code === "6a") {
    const items: EvidenceLineItem[] = [];
    for (const period of SNT_KOMPETISI_BKU_PERIODS) {
      SNT_WILAYAH_2_LOCATIONS.forEach((loc, locIdx) => {
        const primaryFasil = pickPrimaryWilayah2Facilitator(fasilitators || [], loc.id)?.namaLengkap || "";
        const baseDesc = `Honor pembinaan kompetisi Coding, AI & Robotika ${loc.label}, ${period.label} (${period.meetings} pertemuan x Rp700.000)`;
        items.push({
          id: `b6a-${period.key}-${locIdx + 1}`,
          tanggal: period.tanggal,
          lokasi: loc.label,
          uraian: formatBkuAlignedUraian(baseDesc, primaryFasil),
          penerima: primaryFasil,
          volume: period.meetings,
          satuan: "pertemuan",
          hargaSatuan: 700000,
          nominal: period.meetings * 700000,
        });
      });
    }
    return {
      ...baseFlags,
      ...roboticBank,
      invoiceNo: "INV/RE/2026/XII/002",
      ditagihkanKepada: maleoName,
      ppnPct: 0,
      includePphColumn: false,
      pphPct: 0,
      signerName,
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "Oktober – 5 Desember 2026 (26 Pertemuan / Lokasi sesuai BKU)",
      tanggalDokumen: "2026-12-05",
      sudahTerimaDari: maleoName,
      catatan: `Sesuai BKU (Okt 10 pert, Nov 12 pert, 1-5 Des 4 pert = 26/30 pert per lokasi) · Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items,
    };
  }

  if (code === "6b") {
    const items: EvidenceLineItem[] = [];
    for (const period of SNT_KOMPETISI_BKU_PERIODS) {
      SNT_WILAYAH_2_LOCATIONS.forEach((loc, locIdx) => {
        const primaryFasil = pickPrimaryWilayah2Facilitator(fasilitators || [], loc.id)?.namaLengkap || "";
        const baseDesc = `Transport lokal peserta/pembina kompetisi ${loc.label}, ${period.label} (${period.meetings} pertemuan x Rp150.000)`;
        items.push({
          id: `b6b-${period.key}-${locIdx + 1}`,
          tanggal: period.tanggal,
          lokasi: loc.label,
          uraian: formatBkuAlignedUraian(baseDesc, primaryFasil),
          penerima: primaryFasil,
          volume: period.meetings,
          satuan: "pertemuan",
          hargaSatuan: 150000,
          nominal: period.meetings * 150000,
        });
      });
    }
    return {
      ...baseFlags,
      ...roboticBank,
      invoiceNo: "INV/RE/2026/XII/002",
      ditagihkanKepada: maleoName,
      ppnPct: 0,
      signerName,
      recipientMode: "MANUAL",
      judulDokumen: meta.fullTitle,
      periodeLabel: "Oktober – 5 Desember 2026 (26 Pertemuan / Lokasi sesuai BKU)",
      tanggalDokumen: "2026-12-05",
      sudahTerimaDari: maleoName,
      catatan: `Sesuai BKU (Okt 10 pert, Nov 12 pert, 1-5 Des 4 pert = 26/30 pert per lokasi) · Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
      items,
    };
  }

  if (code === "7a") {
    const d = buildDraftFromDriveMockupPreset("B7A_ATK", profile);
    return {
      ...d,
      ...baseFlags,
      ...defaultBank,
      includeReceiptAttachments: true,
      catatan: "Invoice ATK Bintang Cemerlang Stationery terlampir.",
      signerName,
      periodeLabel: "September – Desember 2026 (Pagu RAB Penuh)",
      items: SNT_WILAYAH_2_LOCATIONS.map((loc, idx) => ({
        id: `b7a-${idx + 1}`,
        tanggal: "2026-11-26",
        lokasi: loc.label,
        uraian: `Pengadaan ATK, Cetak Buku Modul & Perlengkapan — ${loc.label}`,
        penerima: "",
        volume: 1,
        satuan: "paket",
        hargaSatuan: 5055900,
        nominal: 5055900,
      })),
    };
  }

  if (code === "7c") {
    const d = buildDraftFromDriveMockupPreset("B7C_HDD", profile);
    return { ...d, ...baseFlags, ...defaultBank, signerName };
  }

  // B.7b (Video Conference) & B.7d (Cloud Storage) & fallback A.4
  return {
    ...baseFlags,
    ...defaultBank,
    ditagihkanKepada: maleoName,
    programLabel: "Sekolah Nasional Terintegrasi (SNT) 2026 — Wilayah 2",
    ppnPct: 0,
    signerName,
    signerTitle: "Direktur",
    recipientMode: "MANUAL",
    judulDokumen: meta.fullTitle,
    periodeLabel: "September – Desember 2026",
    tanggalDokumen: "2026-11-26",
    sudahTerimaDari: maleoName,
    catatan: `Pagu RAB ${meta.displayCode}: ${meta.rabFormula}`,
    items: [
      {
        id: `pos-${code}-1`,
        tanggal: "2026-11-26",
        lokasi: "Wilayah 2 (6 Lokasi)",
        uraian: `${meta.fullTitle} (${meta.rabFormula})`,
        penerima: signerName,
        volume: 1,
        satuan: "paket",
        hargaSatuan: meta.rabBudget,
        nominal: meta.rabBudget,
      },
    ],
  };
}

/**
 * Membangun preset Target Realisasi Tahap I (80%) untuk Pos RAB yang memiliki paket Tahap I.
 */
export function buildTahap1RabPosDraft(
  code: RabPosCode,
  profile?: Partial<SntReportProfile>
): GenericEvidenceDraft | null {
  const meta = getRabPosMeta(code);
  const slipProfile = defaultSlipProfileForPos(meta);
  const bankDefaults =
    code === "5"
      ? {
          bankName: "",
          bankAccount: DEFAULT_SNT_ADMIN_PROFILE.rekening,
          bankHolder: DEFAULT_SNT_ADMIN_PROFILE.nama,
        }
      : {
          bankName: profile?.lpdBankName?.trim() || "",
          bankAccount: DEFAULT_SNT_KORWIL_PROFILE.rekening,
          bankHolder: DEFAULT_SNT_KORWIL_PROFILE.nama,
        };
  const docFlags = {
    includeInvoice: meta.defaultDocs.includeInvoice,
    includeDaftarTandaTerima: meta.defaultDocs.includeTandaTerima,
    includeSlipGaji: meta.defaultDocs.includeSlipGaji,
    includeKwitansi: meta.defaultDocs.includeKwitansi,
    tandaTerimaDibayarkanOleh: DEFAULT_ROBOTIC_PREPARER_LABEL,
    ...bankDefaults,
    ...slipProfile,
  };

  if (code === "2") return { ...buildDraftFromDriveMockupPreset("TIM_A2", profile), ...docFlags };
  if (code === "3") return { ...buildMonthlyPersonnelDraft("3", "LPD_3_BULAN", profile), ...docFlags };
  if (code === "5") return { ...buildMonthlyPersonnelDraft("5", "LPD_3_BULAN", profile), ...docFlags };
  if (code === "1b") {
    const d = buildDraftFromDriveMockupPreset("LPD_B1", profile);
    return {
      ...d,
      ...docFlags,
      rabCode: "1b",
      rabCodeLabel: "B.1b",
      items: d.items.filter((it) => it.id === "lpd-b1b"),
    };
  }
  if (code === "2a") return { ...getDefaultGenericEvidenceDraft("KORWIL_TRANSPORT", "Yayasan Maleo Talenta Cendekia"), ...docFlags, kopSurat: meta.defaultKop, rabCodeLabel: "B.2a" };
  if (code === "2b") return { ...getDefaultGenericEvidenceDraft("KORWIL_UANG_HARIAN", "Yayasan Maleo Talenta Cendekia"), ...docFlags, kopSurat: meta.defaultKop, rabCodeLabel: "B.2b" };
  if (code === "2c") return { ...getDefaultGenericEvidenceDraft("KORWIL_PENGINAPAN", "Yayasan Maleo Talenta Cendekia"), ...docFlags, kopSurat: meta.defaultKop, rabCodeLabel: "B.2c" };
  if (code === "4a") return { ...buildDraftFromDriveMockupPreset("RE_B4A", profile), ...docFlags };
  if (code === "4b") return { ...buildDraftFromDriveMockupPreset("RE_B4B", profile), ...docFlags };
  if (code === "5a") return { ...buildDraftFromDriveMockupPreset("MALEO_B5", profile), ...docFlags };
  if (code === "6a") return { ...buildDraftFromDriveMockupPreset("RE_B6A", profile), ...docFlags };
  if (code === "6b") return { ...getDefaultGenericEvidenceDraft("TRANSPORT_KOMPETISI", "Yayasan Maleo Talenta Cendekia"), ...docFlags, kopSurat: meta.defaultKop, rabCodeLabel: "B.6b" };
  if (code === "7a") return { ...buildDraftFromDriveMockupPreset("B7A_ATK", profile), ...docFlags };

  return null;
}
