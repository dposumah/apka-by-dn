import { getExpenseReceiptUrls, normalizeReceiptUrlList } from "./expense-receipts";
import {
  computeKwitansiTaxBreakdown,
  KwitansiTaxConfig,
  resolveMaleoBkuTaxRule,
} from "./snt-brand-kop";
import { RAB_POS_CATALOG, isWilayah2ExclusiveRabCode } from "./snt-rab-pos-catalog";
import { extractRecipientFromUraian, formatBkuAlignedUraian } from "./snt-rab-scope";
import {
  getValidKwitansiNumber,
  isPelaporanOnlyReportRabCode,
  normalizeExpenseRealizationType,
  RealizationBasisMode,
  SntExpenseRecord,
  SntRabCategoryRecord,
  SntReportProfile,
} from "./snt-report-templates";

export interface SwakelolaMonthDef {
  key: string; // "2026-08" .. "2026-12"
  label: string; // "September"
  fullLabel: string; // "September 2026"
  sheetName: string; // "BKU Sept"
  tahap: 1 | 2;
  defaultEndDate: string;
}

export const SWAKELOLA_ALL_MONTHS: SwakelolaMonthDef[] = [
  { key: "2026-08", label: "Agustus", fullLabel: "Agustus 2026", sheetName: "BKU Agt", tahap: 1, defaultEndDate: "2026-08-31" },
  { key: "2026-09", label: "September", fullLabel: "September 2026", sheetName: "BKU Sept", tahap: 1, defaultEndDate: "2026-09-30" },
  { key: "2026-10", label: "Oktober", fullLabel: "Oktober 2026", sheetName: "BKU Okt", tahap: 1, defaultEndDate: "2026-10-31" },
  { key: "2026-11", label: "November", fullLabel: "November 2026", sheetName: "BKU Nov", tahap: 1, defaultEndDate: "2026-11-30" },
  { key: "2026-12", label: "Desember", fullLabel: "Desember 2026", sheetName: "BKU Des", tahap: 2, defaultEndDate: "2026-12-31" },
];

export interface SwakelolaMetadata {
  namaLembaga: string;
  judulKegiatanPajak: string;
  kementerian: string;
  unitOrganisasi: string;
  lokasi: string;
  satuanKerja: string;
  tahunAnggaran: string;
  kppn: string;
  spDipa: string;
  mak: string;
  kotaPengesahan: string;
  jabatanMengetahui?: string;
  ketuaTimPelaksana: string;
  nipKetua: string;
  tenagaAdministrasi: string;
  nipAdmin: string;
}

export interface SwakelolaTaxEntry {
  golongan: string;
  ppn: number;
  pph21: number;
  pph22: number;
  pph23: number;
  sspb: number;
  sudahDisetor?: boolean;
  tanggalSetor?: string;
  noBuktiSetor?: string;
  namaOverride?: string;
}

export interface SwakelolaManualTaxRow {
  id: string;
  monthKey: string; // "2026-09" etc.
  tanggal: string;
  nama: string;
  uraian: string;
  jumlahDana: number;
  golongan: string;
  ppn: number;
  pph21: number;
  pph22: number;
  pph23: number;
  sspb: number;
  sudahDisetor?: boolean;
}

export type SwakelolaManualBkuKind =
  | "TRANSFER_PUSAT"
  | "BUNGA_BANK"
  | "PAJAK_BUNGA"
  | "TARIK_TUNAI"
  | "PERGESERAN_BANK"
  | "SETOR_PAJAK"
  | "LAINNYA";

export interface SwakelolaManualBkuEntry {
  id: string;
  monthKey: string;
  kind: SwakelolaManualBkuKind;
  tanggal: string;
  noBukti: string;
  uraian: string;
  debit: number;
  kredit: number;
  receiptUrl?: string;
}

export interface SwakelolaBkuClosing {
  tanggalPenutupanText?: string;
  kasTunai?: number;
  pajakBelumDisetor?: number;
  kasBank?: number;
  bungaBank?: number;
  uangPembukaanRekening?: number;
  isManualOverride?: boolean;
}

export type SwakelolaBkuTaxMode = "WITH_TAX" | "NON_TAX";
export type SwakelolaBkuVersionMode = "MALEO_W2" | "WILAYAH_2";

export const DEFAULT_SWAKELOLA_KONTRAK_HEADER =
  "Kontrak Swakelola Tipe III No. 0438/PPK1.3/PR/2026 tanggal 8 September 2026 — Rek. Bank Mandiri 1640009711146 a.n. Yayasan Maleo Talenta";

export const SWAKELOLA_MALEO_SIGNERS = {
  jabatanMengetahui: "Ketua Tim Pelaksana",
  ketuaTimPelaksana: "Mutiara Hikma Mahendradatta, BBA., MBA",
  nipKetua: "-",
  tenagaAdministrasi: "Rika Anggia, S.Ak., M.Ak.",
  nipAdmin: "-",
} as const;

export const SWAKELOLA_WILAYAH2_SIGNERS = {
  jabatanMengetahui: "Koordinator Wilayah 2",
  ketuaTimPelaksana: "Jully Tjindrawan, MBA",
  nipKetua: "3173055009710007",
  tenagaAdministrasi: "Galvin Amaris Limbrawan",
  nipAdmin: "3173050304000006",
} as const;

export interface SwakelolaBkuDriveLink {
  id: string;
  label: string;
  url: string;
  docType?: string;
}

export interface SwakelolaReportConfig {
  metadata: SwakelolaMetadata;
  includeAugust: boolean;
  bkuVersion?: SwakelolaBkuVersionMode;
  bkuTaxMode?: SwakelolaBkuTaxMode;
  realisasiTaxMode?: SwakelolaBkuTaxMode;
  /** Otomatis terapkan tarif pemotongan pajak resmi BKU Utama Yayasan Maleo (PPh 21 & PPh 23) untuk transaksi yang belum punya override manual. */
  autoApplyMaleoBkuTax?: boolean;
  termin1Percent: number;
  termin2Percent: number;
  customPaguTotal?: number; // 0/undefined => auto dari RAB resmi A+B
  customTermin1Amount?: number; // 0/undefined => auto 70% pagu
  customTermin2Amount?: number; // 0/undefined => auto 30% pagu
  taxByExpenseId: Record<string, SwakelolaTaxEntry>;
  manualTaxRows: SwakelolaManualTaxRow[];
  manualBkuEntries: SwakelolaManualBkuEntry[];
  closingByMonth: Record<string, SwakelolaBkuClosing>;
  driveLinksByRowKey?: Record<string, SwakelolaBkuDriveLink[]>;
}

export interface NormalizedSwakelolaExpense {
  id: string;
  rabCode: string;
  rabDisplayCode: string;
  rabName: string;
  rabGroup: "A" | "B";
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  noBukti: string;
  penerima: string;
  description: string;
  amount: number;
  realizationType: "REAL" | "PELAPORAN";
  receiptUrls: string[];
}

export interface SwakelolaBkuRow {
  id: string;
  tanggal: string;
  noBukti: string;
  uraian: string;
  debit: number;
  kredit: number;
  saldo: number;
  rowKind: "SALDO_AWAL" | "MANUAL" | "BELANJA" | "PAJAK_POTONG" | "PAJAK_SETOR";
  sourceExpenseId?: string;
  sourceManualId?: string;
  rabDisplayCode?: string;
  realizationType?: "REAL" | "PELAPORAN";
  receiptUrls?: string[];
  linkRowKey?: string;
  driveLinks?: SwakelolaBkuDriveLink[];
  excelTag?: string;
  excelNote?: string;
}

export function isValidSwakelolaLinkUrl(raw?: string | null): boolean {
  const s = String(raw || "").trim();
  return /^https?:\/\/\S+$/i.test(s);
}

export function sanitizeSwakelolaDriveLinks(
  rawList: unknown
): SwakelolaBkuDriveLink[] {
  if (!Array.isArray(rawList)) return [];
  const out: SwakelolaBkuDriveLink[] = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<SwakelolaBkuDriveLink>;
    const url = String(obj.url || "").trim();
    if (!isValidSwakelolaLinkUrl(url)) continue;
    const label = String(obj.label || "").trim() || `Bukti Dokumen ${i + 1}`;
    out.push({
      id: String(obj.id || "").trim() || `drv-${i + 1}`,
      label,
      url,
      docType: obj.docType ? String(obj.docType).trim() : undefined,
    });
  }
  return out;
}

export interface SwakelolaBkuClosingComputed {
  tanggalPenutupanText: string;
  kasTunai: number;
  pajakBelumDisetor: number;
  kasBank: number;
  bungaBank: number;
  uangPembukaanRekening: number;
  totalPenutupan: number;
  isManualOverride: boolean;
}

export interface SwakelolaBkuMonthSheet {
  month: SwakelolaMonthDef;
  bkuTaxMode: SwakelolaBkuTaxMode;
  saldoAwal: number;
  rows: SwakelolaBkuRow[];
  totalDebit: number;
  totalKredit: number;
  saldoAkhir: number;
  closing: SwakelolaBkuClosingComputed;
}

export interface SwakelolaRealisasiRow {
  no: number;
  code: string;
  displayCode: string;
  group: "A" | "B";
  name: string;
  pagu: number;
  byMonthAmount: Record<string, number>;
  byMonthPph21: Record<string, number>;
  jumlahRealisasi: number;
  saldoDanaDitransfer: number;
  sisaPagu: number;
  receiptUrls: string[];
}

export interface SwakelolaRealisasiSheetModel {
  key: "tahap1" | "tahap2" | "total";
  sheetName: "Tahap 1" | "Tahap 2" | "Total";
  realisasiTaxMode: SwakelolaBkuTaxMode;
  titleLine1: string;
  titleLine2: string;
  saldoAwalLabel: string;
  transferSummaryLabel: string;
  realisasiSummaryLabel: string;
  tidakTerserapLabel: string;
  months: SwakelolaMonthDef[];
  paguTotal: number;
  danaDitransfer: number;
  rows: SwakelolaRealisasiRow[];
  totalByMonthAmount: Record<string, number>;
  totalByMonthPph21: Record<string, number>;
  totalRealisasi: number;
  totalPagu: number;
  saldoAkhirTransfer: number;
  totalSisaPagu: number;
  tidakTerserap: number;
  serapanPct: number;
}

export interface SwakelolaRealisasiBundle {
  tahap1: SwakelolaRealisasiSheetModel;
  tahap2: SwakelolaRealisasiSheetModel;
  total: SwakelolaRealisasiSheetModel;
}

export interface SwakelolaTaxRowComputed {
  no: number;
  id: string;
  monthKey: string;
  tanggal: string;
  nama: string;
  uraian: string;
  jumlahDana: number;
  golongan: string;
  ppn: number;
  pph21: number;
  pph22: number;
  pph23: number;
  sspb: number;
  jumlahPajak: number;
  sudahDisetor: boolean;
  source: "EXPENSE" | "MANUAL";
  expenseId?: string;
  rabDisplayCode?: string;
}

export interface SwakelolaRekapPajakModel {
  periodLabel: string;
  rows: SwakelolaTaxRowComputed[];
  totalDana: number;
  totalPpn: number;
  totalPph21: number;
  totalPph22: number;
  totalPph23: number;
  totalSspb: number;
  totalPajak: number;
  totalBelumDisetor: number;
}

export function getDefaultSwakelolaConfig(
  profile?: Partial<SntReportProfile>
): SwakelolaReportConfig {
  return {
    metadata: {
      namaLembaga: "Yayasan Maleo Talenta Cendekia",
      judulKegiatanPajak:
        "KEGIATAN PENYEDIAAN FASILITATOR KKA & ROBOTIKA PROGRAM SEKOLAH NASIONAL TERINTEGRASI (SNT) WILAYAH 2",
      kementerian: "(138) Pendidikan Dasar dan Menengah",
      unitOrganisasi:
        "(04) Direktorat Jenderal Pendidikan Anak Usia Dini, Pendidikan Dasar dan Pendidikan Menengah",
      lokasi: "(01) DKI Jakarta",
      satuanKerja:
        "(693220) Sekretariat Direktorat Jenderal Pendidikan Anak Usia Dini, Pendidikan Dasar dan Pendidikan Menengah",
      tahunAnggaran: "2026",
      kppn: "KPPN Jakarta III",
      spDipa:
        profile?.nomorPks?.trim() && profile.nomorPks.trim() !== "-"
          ? profile.nomorPks.trim()
          : DEFAULT_SWAKELOLA_KONTRAK_HEADER,
      mak: "522191",
      kotaPengesahan: profile?.kotaPengesahan?.trim() || "Jakarta",
      jabatanMengetahui: SWAKELOLA_WILAYAH2_SIGNERS.jabatanMengetahui,
      ketuaTimPelaksana: profile?.ketuaTimPelaksana?.trim() || SWAKELOLA_WILAYAH2_SIGNERS.ketuaTimPelaksana,
      nipKetua: SWAKELOLA_WILAYAH2_SIGNERS.nipKetua,
      tenagaAdministrasi: SWAKELOLA_WILAYAH2_SIGNERS.tenagaAdministrasi,
      nipAdmin: SWAKELOLA_WILAYAH2_SIGNERS.nipAdmin,
    },
    includeAugust: false,
    bkuVersion: "WILAYAH_2",
    bkuTaxMode: "WITH_TAX",
    realisasiTaxMode: "WITH_TAX",
    autoApplyMaleoBkuTax: false,
    termin1Percent: profile?.termin1Persen || 70,
    termin2Percent: profile?.termin2Persen || 30,
    customPaguTotal: profile?.customPaguKontrak || 0,
    customTermin1Amount: 0,
    customTermin2Amount: 0,
    taxByExpenseId: {},
    manualTaxRows: [],
    manualBkuEntries: [],
    closingByMonth: {},
    driveLinksByRowKey: {},
  };
}

export function mergeSwakelolaConfig(
  saved: unknown,
  profile?: Partial<SntReportProfile>
): SwakelolaReportConfig {
  const base = getDefaultSwakelolaConfig(profile);
  if (!saved || typeof saved !== "object") return base;
  const s = saved as Partial<SwakelolaReportConfig>;
  const mergedMeta = {
    ...base.metadata,
    ...(s.metadata || {}),
  };
  if (!mergedMeta.spDipa?.trim() || mergedMeta.spDipa.trim() === "-") {
    mergedMeta.spDipa = base.metadata.spDipa;
  }
  if (!mergedMeta.jabatanMengetahui?.trim()) {
    mergedMeta.jabatanMengetahui = base.metadata.jabatanMengetahui;
  }
  if (!mergedMeta.nipKetua?.trim() || mergedMeta.nipKetua.trim() === "-") {
    mergedMeta.nipKetua = base.metadata.nipKetua;
  }
  if (!mergedMeta.nipAdmin?.trim() || mergedMeta.nipAdmin.trim() === "-") {
    mergedMeta.nipAdmin = base.metadata.nipAdmin;
  }
  return {
    ...base,
    ...s,
    metadata: mergedMeta,
    taxByExpenseId: s.taxByExpenseId && typeof s.taxByExpenseId === "object" ? s.taxByExpenseId : {},
    manualTaxRows: Array.isArray(s.manualTaxRows) ? s.manualTaxRows : [],
    manualBkuEntries: Array.isArray(s.manualBkuEntries) ? s.manualBkuEntries : [],
    closingByMonth: s.closingByMonth && typeof s.closingByMonth === "object" ? s.closingByMonth : {},
    driveLinksByRowKey:
      s.driveLinksByRowKey && typeof s.driveLinksByRowKey === "object"
        ? Object.fromEntries(
            Object.entries(s.driveLinksByRowKey)
              .map(([k, v]) => [k, sanitizeSwakelolaDriveLinks(v)] as const)
              .filter(([, v]) => v.length > 0)
          )
        : {},
  };
}

/**
 * Mengembalikan konfigurasi efektif (termasuk penandatangan & header kontrak)
 * sesuai `bkuVersion` aktif ("MALEO_W2" vs "WILAYAH_2").
 */
export function resolveEffectiveSwakelolaConfig(
  config: SwakelolaReportConfig
): SwakelolaReportConfig {
  const version: SwakelolaBkuVersionMode = config.bkuVersion || "WILAYAH_2";
  const meta = { ...config.metadata };
  if (!meta.spDipa?.trim() || meta.spDipa.trim() === "-") {
    meta.spDipa = DEFAULT_SWAKELOLA_KONTRAK_HEADER;
  }
  if (version === "MALEO_W2") {
    return {
      ...config,
      bkuVersion: "MALEO_W2",
      metadata: {
        ...meta,
        jabatanMengetahui: SWAKELOLA_MALEO_SIGNERS.jabatanMengetahui,
        ketuaTimPelaksana: SWAKELOLA_MALEO_SIGNERS.ketuaTimPelaksana,
        nipKetua: SWAKELOLA_MALEO_SIGNERS.nipKetua,
        tenagaAdministrasi: SWAKELOLA_MALEO_SIGNERS.tenagaAdministrasi,
        nipAdmin: SWAKELOLA_MALEO_SIGNERS.nipAdmin,
      },
    };
  }
  return {
    ...config,
    bkuVersion: "WILAYAH_2",
    metadata: meta,
  };
}

/**
 * Mengonversi pengaturan pajak Kwitansi (PPN % Eksklusif/Inklusif & PPh 21/22/23/4(2) %)
 * menjadi entri pajak Swakelola (SwakelolaTaxEntry) agar otomatis memotong di BKU (PJK P)
 * dan masuk ke Rekap Pajak tanpa input ganda.
 * Mengembalikan null bila mode Tanpa Pajak atau total pajak = 0.
 */
export function buildSwakelolaTaxEntryFromKwitansi(
  amount: number,
  kwitansiTax?: KwitansiTaxConfig | null
): SwakelolaTaxEntry | null {
  if (!kwitansiTax) return null;
  const breakdown = computeKwitansiTaxBreakdown(amount, kwitansiTax);
  if (!breakdown.showTaxBreakdown || (breakdown.ppnAmount <= 0 && breakdown.pphAmount <= 0)) {
    return null;
  }
  return {
    golongan: "-",
    ppn: breakdown.ppnAmount,
    pph21: breakdown.pphType === "PPH21" ? breakdown.pphAmount : 0,
    pph22: breakdown.pphType === "PPH22" ? breakdown.pphAmount : 0,
    pph23:
      breakdown.pphType === "PPH23" || breakdown.pphType === "PPH4_2"
        ? breakdown.pphAmount
        : 0,
    sspb: 0,
    sudahDisetor: false,
  };
}

export function getActiveSwakelolaMonths(includeAugust: boolean): SwakelolaMonthDef[] {
  return includeAugust
    ? [...SWAKELOLA_ALL_MONTHS]
    : SWAKELOLA_ALL_MONTHS.filter((m) => m.key !== "2026-08");
}

function buildDynamicMonthDef(monthKey: string): SwakelolaMonthDef | null {
  const m = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  if (monthIdx < 0 || monthIdx > 11) return null;
  const shortMonths = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agt", "Sept", "Okt", "Nov", "Des"];
  const fullMonths = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  return {
    key: monthKey,
    label: fullMonths[monthIdx],
    fullLabel: `${fullMonths[monthIdx]} ${year}`,
    sheetName: `BKU ${shortMonths[monthIdx]}${year !== 2026 ? ` ${String(year).slice(-2)}` : ""}`,
    tahap: year > 2026 || monthIdx >= 11 ? 2 : 1,
    defaultEndDate: `${monthKey}-${String(lastDay).padStart(2, "0")}`,
  };
}

function getEffectiveSwakelolaMonths(
  includeAugust: boolean,
  expenses: Array<{ monthKey?: string }>,
  manualEntries: Array<{ monthKey?: string; tanggal?: string }> = []
): SwakelolaMonthDef[] {
  const base = getActiveSwakelolaMonths(includeAugust);
  const byKey = new Map(base.map((m) => [m.key, m]));
  const extraKeys = new Set<string>();

  for (const e of expenses) {
    if (e.monthKey && !byKey.has(e.monthKey)) {
      if (e.monthKey === "2026-08" && !includeAugust) continue;
      extraKeys.add(e.monthKey);
    }
  }
  for (const m of manualEntries) {
    const k = m.monthKey || (m.tanggal ? m.tanggal.slice(0, 7) : "");
    if (k && !byKey.has(k)) {
      if (k === "2026-08" && !includeAugust) continue;
      extraKeys.add(k);
    }
  }

  for (const k of Array.from(extraKeys).sort()) {
    const def = buildDynamicMonthDef(k);
    if (def) byKey.set(k, def);
  }

  return Array.from(byKey.values()).sort((a, b) => a.key.localeCompare(b.key));
}

function toIsoDateOnly(input?: string | Date | null, fallback = "2026-09-30"): string {
  if (!input) return fallback;
  if (typeof input === "string") {
    const trimmed = input.trim();
    const m = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1];
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toISOString().slice(0, 10);
}

/**
 * Mengekstrak daftar pengeluaran RAB resmi (A & B) sesuai basis data yang dipilih:
 * - PELAPORAN_ONLY: hanya entri PELAPORAN
 * - REAL: hanya entri REAL
 * - PELAPORAN_SMART: per Pos RAB, jika ada entri PELAPORAN pakai PELAPORAN, jika belum ada pakai REAL
 */
export function extractSwakelolaExpenses(
  categories: SntRabCategoryRecord[],
  basis: RealizationBasisMode = "PELAPORAN_ONLY"
): {
  expenses: NormalizedSwakelolaExpense[];
  budgetByCode: Record<string, number>;
  officialPaguTotal: number;
} {
  const catalogByCode = new Map(
    RAB_POS_CATALOG.map((m) => [m.code.toLowerCase(), m])
  );
  const budgetByCode: Record<string, number> = {};
  for (const m of RAB_POS_CATALOG) {
    budgetByCode[m.code.toLowerCase()] = m.rabBudget;
  }

  const expenses: NormalizedSwakelolaExpense[] = [];

  for (const cat of categories || []) {
    const upperCat = (cat.name || "").trim().toUpperCase();
    const isOfficialCat =
      upperCat.startsWith("A.") ||
      upperCat.startsWith("B.") ||
      upperCat.includes("PERSONEL");
    if (!isOfficialCat) continue;

    for (const item of cat.items || []) {
      const codeKey = (item.code || "").trim().toLowerCase();
      const meta = catalogByCode.get(codeKey);
      if (!meta) continue;

      if (Number(item.totalBudget) > 0) {
        budgetByCode[codeKey] = Number(item.totalBudget);
      }

      const approved = (item.expenses || []).filter(
        (e: SntExpenseRecord) => !e.status || e.status === "APPROVED"
      );
      const pelaporanOnly = approved.filter(
        (e) => normalizeExpenseRealizationType(e.realizationType) === "PELAPORAN"
      );
      const realOnly = approved.filter(
        (e) => normalizeExpenseRealizationType(e.realizationType) === "REAL"
      );

      const isPelaporanOnlyPos = isPelaporanOnlyReportRabCode(codeKey);
      let chosen: SntExpenseRecord[] = [];
      if (basis === "REAL") {
        chosen = realOnly;
      } else if (basis === "PELAPORAN_ONLY") {
        chosen = pelaporanOnly;
      } else if (basis === "PELAPORAN_SMART") {
        // Per Pos RAB: gunakan PELAPORAN bila ada, fallback ke REAL hanya jika Pos tersebut belum punya PELAPORAN (B.3b tetap khusus PELAPORAN)
        chosen = isPelaporanOnlyPos
          ? pelaporanOnly
          : pelaporanOnly.length > 0
            ? pelaporanOnly
            : realOnly;
      } else {
        chosen = isPelaporanOnlyPos ? pelaporanOnly : approved;
      }

      for (const exp of chosen) {
        const date = toIsoDateOnly(exp.date || exp.createdAt, "2026-09-30");
        const monthKey = date.slice(0, 7);
        const noKwt = getValidKwitansiNumber(exp);
        const rawInv = Array.isArray(exp.invoiceRecord)
          ? exp.invoiceRecord[0]?.noInvoice
          : exp.invoiceRecord?.noInvoice;
        const noInv = rawInv && !rawInv.includes("TEMP") ? rawInv : null;
        const noBukti = noKwt || noInv || exp.vendorReceiptNo?.trim() || "-";
        const penerima =
          exp.fasilitator?.namaLengkap?.trim() ||
          extractRecipientFromUraian(exp.description) ||
          "";

        expenses.push({
          id: exp.id,
          rabCode: meta.code,
          rabDisplayCode: meta.displayCode,
          rabName: item.name || meta.shortTitle,
          rabGroup: meta.group,
          date,
          monthKey,
          noBukti,
          penerima,
          description: exp.description || meta.shortTitle,
          amount: Number(exp.amount) || 0,
          realizationType: normalizeExpenseRealizationType(exp.realizationType),
          receiptUrls: getExpenseReceiptUrls(exp),
        });
      }
    }
  }

  expenses.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const officialPaguTotal = RAB_POS_CATALOG.reduce(
    (sum, m) => sum + (budgetByCode[m.code.toLowerCase()] || m.rabBudget),
    0
  );

  return { expenses, budgetByCode, officialPaguTotal };
}

export function sumTaxEntry(t?: Partial<SwakelolaTaxEntry> | null): number {
  if (!t) return 0;
  return (
    (Number(t.ppn) || 0) +
    (Number(t.pph21) || 0) +
    (Number(t.pph22) || 0) +
    (Number(t.pph23) || 0) +
    (Number(t.sspb) || 0)
  );
}

function describeTaxPieces(t: SwakelolaTaxEntry): string {
  const parts: string[] = [];
  if (Number(t.ppn) > 0) parts.push("PPN");
  if (Number(t.pph21) > 0) parts.push("PPh Ps 21");
  if (Number(t.pph22) > 0) parts.push("PPh Ps 22");
  if (Number(t.pph23) > 0) parts.push("PPh Ps 23");
  if (Number(t.sspb) > 0) parts.push("SSPB");
  return parts.join(", ");
}

function formatBkuSequentialVoucher(seq: number, isoDate: string): string {
  const romanMonths = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-/);
  const year = m ? m[1] : "2026";
  const monthIdx = m ? Math.max(0, Math.min(11, Number(m[2]) - 1)) : 8;
  const seqStr = String(seq).padStart(3, "0");
  return `${seqStr}/BKU-SNT/MTC/${romanMonths[monthIdx]}/${year}`;
}

export function formatSwakelolaBkuDescription(
  exp: Pick<NormalizedSwakelolaExpense, "description" | "penerima" | "rabName" | "rabDisplayCode">
): string {
  const rawDesc = (exp.description || "").trim();
  const cleanPenerima =
    exp.penerima && exp.penerima !== "-" && exp.penerima !== exp.rabName
      ? exp.penerima.trim()
      : "";
  const descWithRecipient = formatBkuAlignedUraian(rawDesc, cleanPenerima);
  return `${descWithRecipient} (${exp.rabDisplayCode})`;
}

/**
 * Membangun Buku Kas Umum (BKU) berurutan per bulan dengan saldo awal tersambung
 * antar bulan, baris belanja RAB, baris otomatis potong/setor pajak (PJK P / PJK S),
 * entri manual non-RAB, dan Berita Acara Penutupan Kas akhir bulan.
 */
/**
 * Membangun entri pajak otomatis sesuai aturan BKU Utama Yayasan Maleo Talenta Cendekia
 * (Sheet "Petunjuk & Asumsi" R21–R26):
 * - A.3, B.4a, B.6a : PPh 21 Bukan Pegawai 2,5%
 * - A.4, A.5        : PPh 21 Pegawai Tidak Tetap TER A 0,5%
 * - B.1a/1b/1c      : PPh 23 Jasa Percetakan non-PKP 2%
 * - B.4b            : PPh 23 PKP 2% × DPP (100/111)
 * - Jadwal setor R26: Masa 2026-09 disetor 2026-10-14, Masa 2026-10 disetor 2026-11-13,
 *   Masa 2026-11 & 2026-12 belum disetor per penutupan 5 Des 2026.
 */
export function buildMaleoBkuAutoTaxEntry(
  exp: Pick<NormalizedSwakelolaExpense, "rabCode" | "amount" | "monthKey" | "date">
): SwakelolaTaxEntry | undefined {
  const rule = resolveMaleoBkuTaxRule(exp.rabCode, exp.amount);
  if (!rule.taxable || rule.totalTax <= 0) return undefined;

  const monthKey = exp.monthKey || (exp.date ? exp.date.slice(0, 7) : "");
  let sudahDisetor = false;
  let tanggalSetor: string | undefined;
  let noBuktiSetor: string | undefined;

  if (monthKey === "2026-09") {
    sudahDisetor = true;
    tanggalSetor = "2026-10-14";
    noBuktiSetor = "PJK-S/IX";
  } else if (monthKey === "2026-10") {
    sudahDisetor = true;
    tanggalSetor = "2026-11-13";
    noBuktiSetor = "PJK-S/X";
  }

  return {
    golongan: rule.golongan,
    ppn: 0,
    pph21: rule.pph21,
    pph22: 0,
    pph23: rule.pph23,
    sspb: 0,
    sudahDisetor,
    tanggalSetor,
    noBuktiSetor,
  };
}

/**
 * Mengembalikan entri pajak efektif untuk satu transaksi BKU/Realisasi/Rekap Pajak:
 * 1) Menggunakan override manual `config.taxByExpenseId[exp.id]` bila sudah tersimpan;
 * 2) Bila `config.autoApplyMaleoBkuTax` aktif, menghitung otomatis sesuai tarif resmi BKU Utama.
 */
export function resolveEffectiveSwakelolaTaxEntry(
  exp: Pick<NormalizedSwakelolaExpense, "id" | "rabCode" | "amount" | "monthKey" | "date">,
  config: SwakelolaReportConfig
): SwakelolaTaxEntry | undefined {
  if (Object.prototype.hasOwnProperty.call(config.taxByExpenseId, exp.id)) {
    return config.taxByExpenseId[exp.id];
  }
  if (!config.autoApplyMaleoBkuTax) return undefined;
  return buildMaleoBkuAutoTaxEntry(exp);
}

/**
 * Membangun peta `taxByExpenseId` lengkap untuk seluruh transaksi yang kena pajak
 * sesuai aturan BKU Utama (mempertahankan override yang sudah ada bila `overwriteExisting` false).
 */
export function buildMaleoBkuTaxMapForExpenses(
  expenses: NormalizedSwakelolaExpense[],
  existingTaxMap: Record<string, SwakelolaTaxEntry> = {},
  overwriteExisting = false
): Record<string, SwakelolaTaxEntry> {
  const next: Record<string, SwakelolaTaxEntry> = { ...existingTaxMap };
  for (const exp of expenses) {
    if (!overwriteExisting && Object.prototype.hasOwnProperty.call(next, exp.id)) {
      continue;
    }
    const autoEntry = buildMaleoBkuAutoTaxEntry(exp);
    if (autoEntry) {
      next[exp.id] = autoEntry;
    } else if (overwriteExisting) {
      delete next[exp.id];
    }
  }
  return next;
}

export function buildSwakelolaBkuMonths(
  expenses: NormalizedSwakelolaExpense[],
  config: SwakelolaReportConfig,
  options?: { bkuTaxMode?: SwakelolaBkuTaxMode }
): SwakelolaBkuMonthSheet[] {
  const isMaleoVersion = config.bkuVersion === "MALEO_W2";
  const scopedExpenses = isMaleoVersion
    ? expenses.filter((e) => isWilayah2ExclusiveRabCode(e.rabCode))
    : expenses;
  const bkuTaxMode: SwakelolaBkuTaxMode =
    options?.bkuTaxMode || config.bkuTaxMode || "WITH_TAX";
  const includeTaxInBku = bkuTaxMode === "WITH_TAX";
  const months = getEffectiveSwakelolaMonths(
    config.includeAugust,
    scopedExpenses,
    config.manualBkuEntries || []
  );
  const sheets: SwakelolaBkuMonthSheet[] = [];
  let runningCarryOver = 0;
  let cumulativeUnpaidTax = 0;
  let cumulativeBankInterest = 0;
  let bkuVoucherSeq = 0;

  const activeMonthKeys = new Set(months.map((m) => m.key));
  type DeferredTaxSetorItem = {
    exp: NormalizedSwakelolaExpense;
    tax: SwakelolaTaxEntry;
    totalTax: number;
    taxLabel: string;
    taxNameSuffix: string;
    tanggalSetor: string;
  };
  const deferredTaxSetorByMonth = new Map<string, DeferredTaxSetorItem[]>();

  for (let mIdx = 0; mIdx < months.length; mIdx++) {
    const month = months[mIdx];
    const saldoAwal = mIdx === 0 ? 0 : runningCarryOver;
    const rows: SwakelolaBkuRow[] = [];
    let saldo = saldoAwal;

    if (mIdx > 0) {
      rows.push({
        id: `saldo-awal-${month.key}`,
        tanggal: `${month.key}-01`,
        noBukti: "",
        uraian: "Saldo Awal",
        debit: saldoAwal,
        kredit: 0,
        saldo: saldoAwal,
        rowKind: "SALDO_AWAL",
      });
    }

    // Gabungkan mutasi manual BKU bulan ini, setor pajak masa lalu yang jatuh di bulan ini, & belanja RAB bulan ini
    type PendingEvent =
      | { sortDate: string; order: number; kind: "MANUAL"; item: SwakelolaManualBkuEntry }
      | { sortDate: string; order: number; kind: "DEFERRED_TAX_SETOR"; item: DeferredTaxSetorItem }
      | { sortDate: string; order: number; kind: "EXPENSE"; item: NormalizedSwakelolaExpense };

    const events: PendingEvent[] = [];

    for (const mEntry of config.manualBkuEntries || []) {
      if (!includeTaxInBku && mEntry.kind === "SETOR_PAJAK") continue;
      const mKey = mEntry.monthKey || (mEntry.tanggal ? mEntry.tanggal.slice(0, 7) : "");
      if (mKey !== month.key) continue;
      // Transfer pusat didahulukan (order 0) pada tanggal yang sama agar saldo masuk sebelum belanja
      const order = mEntry.kind === "TRANSFER_PUSAT" ? 0 : 1;
      events.push({
        sortDate: mEntry.tanggal || `${month.key}-01`,
        order,
        kind: "MANUAL",
        item: mEntry,
      });
    }

    for (const dItem of deferredTaxSetorByMonth.get(month.key) || []) {
      events.push({
        sortDate: dItem.tanggalSetor,
        order: 1.5,
        kind: "DEFERRED_TAX_SETOR",
        item: dItem,
      });
    }

    for (const exp of scopedExpenses) {
      if (exp.monthKey !== month.key) continue;
      events.push({
        sortDate: exp.date,
        order: 2,
        kind: "EXPENSE",
        item: exp,
      });
    }

    events.sort(
      (a, b) =>
        a.sortDate.localeCompare(b.sortDate) ||
        a.order - b.order
    );

    for (const ev of events) {
      if (ev.kind === "MANUAL") {
        const it = ev.item;
        const debit = Math.max(0, Number(it.debit) || 0);
        const kredit = Math.max(0, Number(it.kredit) || 0);
        saldo = saldo + debit - kredit;
        if (it.kind === "BUNGA_BANK") {
          cumulativeBankInterest += debit;
        } else if (it.kind === "PAJAK_BUNGA") {
          cumulativeBankInterest = Math.max(0, cumulativeBankInterest - kredit);
        } else if (it.kind === "SETOR_PAJAK") {
          cumulativeUnpaidTax = Math.max(0, cumulativeUnpaidTax - kredit);
        }
        const manualRowKey = `manual:${it.id}`;
        const manualDriveLinks = sanitizeSwakelolaDriveLinks(
          config.driveLinksByRowKey?.[manualRowKey]
        );
        const manualTagMap: Record<SwakelolaManualBkuKind, string> = {
          TRANSFER_PUSAT: "TERMIN",
          BUNGA_BANK: "JASA GIRO",
          PAJAK_BUNGA: "PJK GIRO",
          TARIK_TUNAI: "KAS TUNAI",
          PERGESERAN_BANK: "MUTASI",
          SETOR_PAJAK: "SETOR PAJAK",
          LAINNYA: "MANUAL",
        };
        rows.push({
          id: `manual-${it.id}`,
          tanggal: it.tanggal || `${month.key}-01`,
          noBukti: it.noBukti || "",
          uraian: it.uraian,
          debit,
          kredit,
          saldo,
          rowKind: "MANUAL",
          sourceManualId: it.id,
          rabDisplayCode: it.kind === "TRANSFER_PUSAT" ? "FIN" : undefined,
          receiptUrls: it.receiptUrl ? [it.receiptUrl] : undefined,
          linkRowKey: manualRowKey,
          driveLinks: manualDriveLinks.length > 0 ? manualDriveLinks : undefined,
          excelTag: manualTagMap[it.kind] || "MANUAL",
        });
      } else if (ev.kind === "DEFERRED_TAX_SETOR") {
        const d = ev.item;
        saldo = saldo - d.totalTax;
        cumulativeUnpaidTax = Math.max(0, cumulativeUnpaidTax - d.totalTax);
        const pjksRowKey = `pjks:${d.exp.id}`;
        const pjksDriveLinks = sanitizeSwakelolaDriveLinks(
          config.driveLinksByRowKey?.[pjksRowKey]
        );
        rows.push({
          id: `pjks-${d.exp.id}`,
          tanggal: d.tanggalSetor,
          noBukti: d.tax.noBuktiSetor?.trim() || "PJK S",
          uraian: `Setor ${d.taxLabel} (${d.exp.noBukti !== "-" ? d.exp.noBukti : d.exp.rabDisplayCode})${d.taxNameSuffix}`,
          debit: 0,
          kredit: d.totalTax,
          saldo,
          rowKind: "PAJAK_SETOR",
          sourceExpenseId: d.exp.id,
          rabDisplayCode: d.exp.rabDisplayCode,
          linkRowKey: pjksRowKey,
          driveLinks: pjksDriveLinks.length > 0 ? pjksDriveLinks : undefined,
          excelTag: "SETOR PAJAK",
          excelNote: d.tax.noBuktiSetor?.trim() ? `NTPN: ${d.tax.noBuktiSetor.trim()}` : "Disetor",
        });
      } else {
        const exp = ev.item;
        const kredit = Math.max(0, Number(exp.amount) || 0);
        saldo = saldo - kredit;
        bkuVoucherSeq += 1;
        const seqStr = String(bkuVoucherSeq).padStart(3, "0");
        const resolvedNoBukti =
          exp.noBukti && exp.noBukti !== "-"
            ? exp.noBukti
            : formatBkuSequentialVoucher(bkuVoucherSeq, exp.date);
        const uraianLabel = formatSwakelolaBkuDescription(exp);
        const expRowKey = `exp:${exp.id}`;
        const expDriveLinks = sanitizeSwakelolaDriveLinks(
          config.driveLinksByRowKey?.[expRowKey]
        );
        rows.push({
          id: `exp-${exp.id}`,
          tanggal: exp.date,
          noBukti: resolvedNoBukti,
          uraian: uraianLabel,
          debit: 0,
          kredit,
          saldo,
          rowKind: "BELANJA",
          sourceExpenseId: exp.id,
          rabDisplayCode: exp.rabDisplayCode,
          realizationType: exp.realizationType,
          receiptUrls: exp.receiptUrls,
          linkRowKey: expRowKey,
          driveLinks: expDriveLinks.length > 0 ? expDriveLinks : undefined,
          excelTag: "BELANJA",
        });

        const tax = resolveEffectiveSwakelolaTaxEntry(exp, config);
        const totalTax = sumTaxEntry(tax);
        if (includeTaxInBku && tax && totalTax > 0) {
          // Potong Pajak masuk di sisi Debit (PJK P) persis Format Buku Kas Umum.xlsx
          saldo = saldo + totalTax;
          cumulativeUnpaidTax += totalTax;
          const taxLabel = describeTaxPieces(tax);
          const taxTag =
            Number(tax.pph21) > 0 && Number(tax.pph23) === 0 && Number(tax.ppn) === 0
              ? "POT PPh21"
              : Number(tax.pph23) > 0 && Number(tax.pph21) === 0 && Number(tax.ppn) === 0
                ? "POT PPh23"
                : Number(tax.ppn) > 0 && Number(tax.pph21) === 0 && Number(tax.pph23) === 0
                  ? "POT PPN"
                  : "POT PAJAK";
          const taxNameSuffix = tax.namaOverride?.trim()
            ? ` - ${tax.namaOverride.trim()}`
            : exp.penerima?.trim()
              ? ` (${exp.penerima.trim()})`
              : "";
          const pjkpRowKey = `pjkp:${exp.id}`;
          const pjkpDriveLinks = sanitizeSwakelolaDriveLinks(
            config.driveLinksByRowKey?.[pjkpRowKey]
          );
          rows.push({
            id: `pjkp-${exp.id}`,
            tanggal: exp.date,
            noBukti: isMaleoVersion ? `PJK-P/${seqStr}` : "PJK P",
            uraian: `Potong ${taxLabel} untuk ${resolvedNoBukti ? `Bukti ${resolvedNoBukti}` : exp.rabDisplayCode}${taxNameSuffix}`,
            debit: totalTax,
            kredit: 0,
            saldo,
            rowKind: "PAJAK_POTONG",
            sourceExpenseId: exp.id,
            rabDisplayCode: exp.rabDisplayCode,
            linkRowKey: pjkpRowKey,
            driveLinks: pjkpDriveLinks.length > 0 ? pjkpDriveLinks : undefined,
            excelTag: taxTag,
            excelNote: tax.sudahDisetor ? "Sudah disetor" : "Belum disetor",
          });

          if (tax.sudahDisetor) {
            const setorDate = tax.tanggalSetor?.trim() || exp.date;
            const setorMonthKey = /^\d{4}-\d{2}/.test(setorDate) ? setorDate.slice(0, 7) : month.key;
            if (setorMonthKey > month.key && activeMonthKeys.has(setorMonthKey)) {
              const bucket = deferredTaxSetorByMonth.get(setorMonthKey) || [];
              bucket.push({
                exp,
                tax,
                totalTax,
                taxLabel,
                taxNameSuffix,
                tanggalSetor: setorDate,
              });
              deferredTaxSetorByMonth.set(setorMonthKey, bucket);
            } else {
              saldo = saldo - totalTax;
              cumulativeUnpaidTax = Math.max(0, cumulativeUnpaidTax - totalTax);
              const pjksRowKey = `pjks:${exp.id}`;
              const pjksDriveLinks = sanitizeSwakelolaDriveLinks(
                config.driveLinksByRowKey?.[pjksRowKey]
              );
              rows.push({
                id: `pjks-${exp.id}`,
                tanggal: setorDate,
                noBukti: tax.noBuktiSetor?.trim() || "PJK S",
                uraian: `Setor ${taxLabel} (${exp.noBukti !== "-" ? exp.noBukti : exp.rabDisplayCode})${taxNameSuffix}`,
                debit: 0,
                kredit: totalTax,
                saldo,
                rowKind: "PAJAK_SETOR",
                sourceExpenseId: exp.id,
                rabDisplayCode: exp.rabDisplayCode,
                linkRowKey: pjksRowKey,
                driveLinks: pjksDriveLinks.length > 0 ? pjksDriveLinks : undefined,
                excelTag: "SETOR PAJAK",
                excelNote: tax.noBuktiSetor?.trim() ? `NTPN: ${tax.noBuktiSetor.trim()}` : "Disetor",
              });
            }
          }
        }
      }
    }

    const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
    const totalKredit = rows.reduce((s, r) => s + r.kredit, 0);
    const saldoAkhir = totalDebit - totalKredit;
    runningCarryOver = saldoAkhir;

    const savedClosing = config.closingByMonth[month.key];
    const isManualOverride = Boolean(savedClosing?.isManualOverride);
    const kasTunai = isManualOverride ? Number(savedClosing?.kasTunai) || 0 : 0;
    const pajakBelumDisetor = !includeTaxInBku
      ? 0
      : isManualOverride
        ? Number(savedClosing?.pajakBelumDisetor) || 0
        : cumulativeUnpaidTax;
    const bungaBank = isManualOverride
      ? Number(savedClosing?.bungaBank) || 0
      : cumulativeBankInterest;
    const uangPembukaanRekening = isManualOverride
      ? Number(savedClosing?.uangPembukaanRekening) || 0
      : 0;
    const kasBank = isManualOverride && includeTaxInBku
      ? Number(savedClosing?.kasBank) || 0
      : Math.max(0, saldoAkhir - kasTunai - pajakBelumDisetor - bungaBank - uangPembukaanRekening);
    const totalPenutupan =
      kasTunai + pajakBelumDisetor + kasBank + bungaBank + uangPembukaanRekening;

    sheets.push({
      month,
      bkuTaxMode,
      saldoAwal,
      rows,
      totalDebit,
      totalKredit,
      saldoAkhir,
      closing: {
        tanggalPenutupanText:
          savedClosing?.tanggalPenutupanText?.trim() ||
          `Pada hari ini tanggal akhir bulan ${month.fullLabel} Buku Kas Umum ditutup dengan keadaan/posisi buku sebagai berikut :`,
        kasTunai,
        pajakBelumDisetor,
        kasBank,
        bungaBank,
        uangPembukaanRekening,
        totalPenutupan,
        isManualOverride,
      },
    });
  }

  return sheets;
}

/**
 * Membangun 3 sheet Rekapitulasi Realisasi Anggaran Swakelola Tipe III:
 * - Tahap 1 (70% · Sep–Nov, opsional Agt)
 * - Tahap 2 (30% · Des)
 * - Total (100% · Sep–Des, opsional Agt–Des)
 */
export function buildSwakelolaRealisasiBundle(
  expenses: NormalizedSwakelolaExpense[],
  budgetByCode: Record<string, number>,
  officialPaguTotal: number,
  config: SwakelolaReportConfig
): SwakelolaRealisasiBundle {
  const isMaleoVersion = config.bkuVersion === "MALEO_W2";
  const catalogItems = isMaleoVersion
    ? RAB_POS_CATALOG.filter((m) => isWilayah2ExclusiveRabCode(m.code))
    : RAB_POS_CATALOG;
  const scopedExpenses = isMaleoVersion
    ? expenses.filter((e) => isWilayah2ExclusiveRabCode(e.rabCode))
    : expenses;
  const effectiveOfficialPagu = isMaleoVersion
    ? catalogItems.reduce((s, m) => s + (budgetByCode[m.code.toLowerCase()] ?? m.rabBudget), 0)
    : officialPaguTotal;

  const realisasiTaxMode: SwakelolaBkuTaxMode = config.realisasiTaxMode || "WITH_TAX";
  const activeMonths = getEffectiveSwakelolaMonths(
    config.includeAugust,
    scopedExpenses,
    config.manualBkuEntries || []
  );
  // Tahap 1 mencakup September sampai Desember (opsional Agustus) agar kolom Desember langsung tampil
  const tahap1Months = activeMonths;
  const tahap2Months = activeMonths.filter((m) => m.tahap === 2);

  const paguTotal =
    Number(config.customPaguTotal) > 0 ? Number(config.customPaguTotal) : effectiveOfficialPagu;
  const termin1Transfer =
    Number(config.customTermin1Amount) > 0
      ? Number(config.customTermin1Amount)
      : Math.round((paguTotal * (Number(config.termin1Percent) || 70)) / 100);
  const termin2Transfer =
    Number(config.customTermin2Amount) > 0
      ? Number(config.customTermin2Amount)
      : Math.round((paguTotal * (Number(config.termin2Percent) || 30)) / 100);

  const buildSheet = (
    key: "tahap1" | "tahap2" | "total",
    sheetName: "Tahap 1" | "Tahap 2" | "Total",
    titleLine2: string,
    months: SwakelolaMonthDef[],
    danaDitransfer: number,
    saldoAwalLabel: string,
    transferSummaryLabel: string,
    realisasiSummaryLabel: string,
    tidakTerserapLabel: string
  ): SwakelolaRealisasiSheetModel => {
    const monthSet = new Set(months.map((m) => m.key));
    const totalByMonthAmount: Record<string, number> = {};
    const totalByMonthPph21: Record<string, number> = {};
    for (const m of months) {
      totalByMonthAmount[m.key] = 0;
      totalByMonthPph21[m.key] = 0;
    }

    let runningSaldoTransfer = danaDitransfer;
    const rows: SwakelolaRealisasiRow[] = catalogItems.map((meta, idx) => {
      const codeKey = meta.code.toLowerCase();
      const pagu = budgetByCode[codeKey] ?? meta.rabBudget;
      const byMonthAmount: Record<string, number> = {};
      const byMonthPph21: Record<string, number> = {};
      for (const m of months) {
        byMonthAmount[m.key] = 0;
        byMonthPph21[m.key] = 0;
      }

      const posReceipts: string[] = [];
      for (const exp of scopedExpenses) {
        if (exp.rabCode.toLowerCase() !== codeKey) continue;
        if (!monthSet.has(exp.monthKey)) continue;
        byMonthAmount[exp.monthKey] += exp.amount;
        totalByMonthAmount[exp.monthKey] += exp.amount;
        if (exp.receiptUrls.length > 0) {
          posReceipts.push(...exp.receiptUrls);
        }
        const effTax = resolveEffectiveSwakelolaTaxEntry(exp, config);
        const pph21 = Number(effTax?.pph21) || 0;
        if (pph21 > 0) {
          byMonthPph21[exp.monthKey] += pph21;
          totalByMonthPph21[exp.monthKey] += pph21;
        }
      }

      const jumlahRealisasi = Object.values(byMonthAmount).reduce((s, v) => s + v, 0);
      runningSaldoTransfer = runningSaldoTransfer - jumlahRealisasi;
      const sisaPagu = pagu - jumlahRealisasi;

      return {
        no: idx + 1,
        code: meta.code,
        displayCode: meta.displayCode,
        group: meta.group,
        name: `${meta.displayCode} — ${meta.shortTitle}`,
        pagu,
        byMonthAmount,
        byMonthPph21,
        jumlahRealisasi,
        saldoDanaDitransfer: runningSaldoTransfer,
        sisaPagu,
        receiptUrls: normalizeReceiptUrlList(posReceipts),
      };
    });

    const totalRealisasi = rows.reduce((s, r) => s + r.jumlahRealisasi, 0);
    const totalPagu = rows.reduce((s, r) => s + r.pagu, 0);
    const totalSisaPagu = rows.reduce((s, r) => s + r.sisaPagu, 0);
    const tidakTerserap = danaDitransfer - totalRealisasi;
    const serapanPct = paguTotal > 0 ? (totalRealisasi / paguTotal) * 100 : 0;

    return {
      key,
      sheetName,
      realisasiTaxMode,
      titleLine1:
        key === "total"
          ? "REKAPITULASI REALISASI ANGGARAN SWAKELOLA TIPE II/III"
          : "REKAPITULASI REALISASI ANGGARAN SWAKELOLA TIPE III",
      titleLine2,
      saldoAwalLabel,
      transferSummaryLabel,
      realisasiSummaryLabel,
      tidakTerserapLabel,
      months,
      paguTotal,
      danaDitransfer,
      rows,
      totalByMonthAmount,
      totalByMonthPph21,
      totalRealisasi,
      totalPagu,
      saldoAkhirTransfer: runningSaldoTransfer,
      totalSisaPagu,
      tidakTerserap,
      serapanPct,
    };
  };

  return {
    tahap1: buildSheet(
      "tahap1",
      "Tahap 1",
      "TAHAP I",
      tahap1Months,
      termin1Transfer,
      `Saldo Awal (${config.termin1Percent || 70}%)`,
      `Transfer ${config.termin1Percent || 70}% Pagu Awal`,
      "Realisasi Termin 1",
      "Termin 1 yang tidak terserap"
    ),
    tahap2: buildSheet(
      "tahap2",
      "Tahap 2",
      "TERMIN II",
      tahap2Months,
      termin2Transfer,
      `Transfer Termin II (${config.termin2Percent || 30}%)`,
      `Transfer ${config.termin2Percent || 30}%`,
      "Realisasi Termin 2",
      "Termin 2 yang tidak terserap"
    ),
    total: buildSheet(
      "total",
      "Total",
      "TOTAL TAHAP 1 DAN TAHAP 2",
      activeMonths,
      termin1Transfer + termin2Transfer,
      "Total Dana Ditransfer (Tahap 1 + Tahap 2)",
      "Total Transfer Termin 1 + 2",
      "Total Realisasi Kumulatif",
      "Dana yang tidak terserap"
    ),
  };
}

/**
 * Membangun Rekapitulasi Pajak (PPN, PPh 21, PPh 22, PPh 23, SSPB) sesuai filter periode.
 * `periodFilter`: "ALL" | "TAHAP_1" | "TAHAP_2" | "2026-08" .. "2026-12"
 */
export function buildSwakelolaRekapPajak(
  expenses: NormalizedSwakelolaExpense[],
  config: SwakelolaReportConfig,
  periodFilter: string = "ALL",
  includeZeroTaxExpenses = false
): SwakelolaRekapPajakModel {
  const isMaleoVersion = config.bkuVersion === "MALEO_W2";
  const scopedExpenses = isMaleoVersion
    ? expenses.filter((e) => isWilayah2ExclusiveRabCode(e.rabCode))
    : expenses;
  const activeMonths = getActiveSwakelolaMonths(config.includeAugust);
  const tahap1Set = new Set(activeMonths.filter((m) => m.tahap === 1).map((m) => m.key));
  const tahap2Set = new Set(activeMonths.filter((m) => m.tahap === 2).map((m) => m.key));

  const matchesPeriod = (monthKey: string): boolean => {
    if (periodFilter === "ALL") return true;
    if (periodFilter === "TAHAP_1") return tahap1Set.has(monthKey);
    if (periodFilter === "TAHAP_2") return tahap2Set.has(monthKey);
    return monthKey === periodFilter;
  };

  let periodLabel = `TOTAL TAHAP I & II TAHUN ANGGARAN ${config.metadata.tahunAnggaran}`;
  if (periodFilter === "TAHAP_1") {
    periodLabel = `TERMIN I (${tahap1Set.has("2026-08") ? "AGUSTUS" : "SEPTEMBER"} – NOVEMBER) TAHUN ANGGARAN ${config.metadata.tahunAnggaran}`;
  } else if (periodFilter === "TAHAP_2") {
    periodLabel = `TERMIN II (DESEMBER) TAHUN ANGGARAN ${config.metadata.tahunAnggaran}`;
  } else {
    const foundMonth = SWAKELOLA_ALL_MONTHS.find((m) => m.key === periodFilter);
    if (foundMonth) {
      periodLabel = `${foundMonth.tahap === 1 ? "TERMIN I" : "TERMIN II"} (BULAN ${foundMonth.label.toUpperCase()}) TAHUN ANGGARAN ${config.metadata.tahunAnggaran}`;
    }
  }

  const rows: SwakelolaTaxRowComputed[] = [];

  for (const exp of scopedExpenses) {
    if (!matchesPeriod(exp.monthKey)) continue;
    const t = resolveEffectiveSwakelolaTaxEntry(exp, config);
    const jumlahPajak = sumTaxEntry(t);
    if (!includeZeroTaxExpenses && jumlahPajak <= 0) continue;

    rows.push({
      no: rows.length + 1,
      id: `exp-tax-${exp.id}`,
      monthKey: exp.monthKey,
      tanggal: exp.date,
      nama: t?.namaOverride?.trim() || exp.penerima || exp.rabName,
      uraian: formatSwakelolaBkuDescription(exp),
      jumlahDana: exp.amount,
      golongan: t?.golongan?.trim() || "-",
      ppn: Number(t?.ppn) || 0,
      pph21: Number(t?.pph21) || 0,
      pph22: Number(t?.pph22) || 0,
      pph23: Number(t?.pph23) || 0,
      sspb: Number(t?.sspb) || 0,
      jumlahPajak,
      sudahDisetor: Boolean(t?.sudahDisetor),
      source: "EXPENSE",
      expenseId: exp.id,
      rabDisplayCode: exp.rabDisplayCode,
    });
  }

  for (const mRow of config.manualTaxRows || []) {
    const mKey = mRow.monthKey || (mRow.tanggal ? mRow.tanggal.slice(0, 7) : "");
    if (!matchesPeriod(mKey)) continue;
    const jumlahPajak = sumTaxEntry(mRow);
    rows.push({
      no: rows.length + 1,
      id: `manual-tax-${mRow.id}`,
      monthKey: mKey,
      tanggal: mRow.tanggal || "",
      nama: mRow.nama || "-",
      uraian: mRow.uraian || "-",
      jumlahDana: Number(mRow.jumlahDana) || 0,
      golongan: mRow.golongan?.trim() || "-",
      ppn: Number(mRow.ppn) || 0,
      pph21: Number(mRow.pph21) || 0,
      pph22: Number(mRow.pph22) || 0,
      pph23: Number(mRow.pph23) || 0,
      sspb: Number(mRow.sspb) || 0,
      jumlahPajak,
      sudahDisetor: Boolean(mRow.sudahDisetor),
      source: "MANUAL",
    });
  }

  rows.sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  rows.forEach((r, idx) => {
    r.no = idx + 1;
  });

  const totalDana = rows.reduce((s, r) => s + r.jumlahDana, 0);
  const totalPpn = rows.reduce((s, r) => s + r.ppn, 0);
  const totalPph21 = rows.reduce((s, r) => s + r.pph21, 0);
  const totalPph22 = rows.reduce((s, r) => s + r.pph22, 0);
  const totalPph23 = rows.reduce((s, r) => s + r.pph23, 0);
  const totalSspb = rows.reduce((s, r) => s + r.sspb, 0);
  const totalPajak = rows.reduce((s, r) => s + r.jumlahPajak, 0);
  const totalBelumDisetor = rows
    .filter((r) => !r.sudahDisetor)
    .reduce((s, r) => s + r.jumlahPajak, 0);

  return {
    periodLabel,
    rows,
    totalDana,
    totalPpn,
    totalPph21,
    totalPph22,
    totalPph23,
    totalSspb,
    totalPajak,
    totalBelumDisetor,
  };
}
