import { getExpenseReceiptUrls, normalizeReceiptUrlList } from "./expense-receipts";
import { computeKwitansiTaxBreakdown, KwitansiTaxConfig } from "./snt-brand-kop";
import { RAB_POS_CATALOG } from "./snt-rab-pos-catalog";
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

export interface SwakelolaReportConfig {
  metadata: SwakelolaMetadata;
  includeAugust: boolean;
  bkuTaxMode?: SwakelolaBkuTaxMode;
  realisasiTaxMode?: SwakelolaBkuTaxMode;
  termin1Percent: number;
  termin2Percent: number;
  customPaguTotal?: number; // 0/undefined => auto dari RAB resmi A+B
  customTermin1Amount?: number; // 0/undefined => auto 70% pagu
  customTermin2Amount?: number; // 0/undefined => auto 30% pagu
  taxByExpenseId: Record<string, SwakelolaTaxEntry>;
  manualTaxRows: SwakelolaManualTaxRow[];
  manualBkuEntries: SwakelolaManualBkuEntry[];
  closingByMonth: Record<string, SwakelolaBkuClosing>;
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
      spDipa: profile?.nomorPks?.trim() || "-",
      mak: "522191",
      kotaPengesahan: profile?.kotaPengesahan?.trim() || "Jakarta",
      jabatanMengetahui: "Koordinator Wilayah 2",
      ketuaTimPelaksana: profile?.ketuaTimPelaksana?.trim() || "Jully Tjindrawan, MBA",
      nipKetua: "3173055009710007",
      tenagaAdministrasi: "Galvin Amaris Limbrawan",
      nipAdmin: "3173050304000006",
    },
    includeAugust: false,
    bkuTaxMode: "WITH_TAX",
    realisasiTaxMode: "WITH_TAX",
    termin1Percent: profile?.termin1Persen || 70,
    termin2Percent: profile?.termin2Persen || 30,
    customPaguTotal: profile?.customPaguKontrak || 0,
    customTermin1Amount: 0,
    customTermin2Amount: 0,
    taxByExpenseId: {},
    manualTaxRows: [],
    manualBkuEntries: [],
    closingByMonth: {},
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
        // Khusus B.3b (Bantuan Sewa Rumah): jangan gabungkan PELAPORAN dan REAL, gunakan data PELAPORAN saja
        chosen = isPelaporanOnlyPos ? pelaporanOnly : [...pelaporanOnly, ...realOnly];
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
          meta.shortTitle;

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

/**
 * Membangun Buku Kas Umum (BKU) berurutan per bulan dengan saldo awal tersambung
 * antar bulan, baris belanja RAB, baris otomatis potong/setor pajak (PJK P / PJK S),
 * entri manual non-RAB, dan Berita Acara Penutupan Kas akhir bulan.
 */
export function buildSwakelolaBkuMonths(
  expenses: NormalizedSwakelolaExpense[],
  config: SwakelolaReportConfig,
  options?: { bkuTaxMode?: SwakelolaBkuTaxMode }
): SwakelolaBkuMonthSheet[] {
  const bkuTaxMode: SwakelolaBkuTaxMode =
    options?.bkuTaxMode || config.bkuTaxMode || "WITH_TAX";
  const includeTaxInBku = bkuTaxMode === "WITH_TAX";
  const months = getActiveSwakelolaMonths(config.includeAugust);
  const sheets: SwakelolaBkuMonthSheet[] = [];
  let runningCarryOver = 0;
  let cumulativeUnpaidTax = 0;
  let cumulativeBankInterest = 0;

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

    // Gabungkan mutasi manual BKU bulan ini & belanja RAB bulan ini lalu urutkan berdasarkan tanggal
    type PendingEvent =
      | { sortDate: string; order: number; kind: "MANUAL"; item: SwakelolaManualBkuEntry }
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

    for (const exp of expenses) {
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
          receiptUrls: it.receiptUrl ? [it.receiptUrl] : undefined,
        });
      } else {
        const exp = ev.item;
        const kredit = Math.max(0, Number(exp.amount) || 0);
        saldo = saldo - kredit;
        const uraianLabel = `${exp.description} (${exp.rabDisplayCode})`;
        rows.push({
          id: `exp-${exp.id}`,
          tanggal: exp.date,
          noBukti: exp.noBukti === "-" ? "" : exp.noBukti,
          uraian: uraianLabel,
          debit: 0,
          kredit,
          saldo,
          rowKind: "BELANJA",
          sourceExpenseId: exp.id,
          rabDisplayCode: exp.rabDisplayCode,
          realizationType: exp.realizationType,
          receiptUrls: exp.receiptUrls,
        });

        const tax = config.taxByExpenseId[exp.id];
        const totalTax = sumTaxEntry(tax);
        if (includeTaxInBku && tax && totalTax > 0) {
          // Potong Pajak masuk di sisi Debit (PJK P) persis Format Buku Kas Umum.xlsx
          saldo = saldo + totalTax;
          cumulativeUnpaidTax += totalTax;
          const taxLabel = describeTaxPieces(tax);
          const taxNameSuffix = tax.namaOverride?.trim() ? ` - ${tax.namaOverride.trim()}` : "";
          rows.push({
            id: `pjkp-${exp.id}`,
            tanggal: exp.date,
            noBukti: "PJK P",
            uraian: `Potong ${taxLabel} untuk ${exp.noBukti !== "-" ? `Bukti ${exp.noBukti}` : exp.rabDisplayCode}${taxNameSuffix}`,
            debit: totalTax,
            kredit: 0,
            saldo,
            rowKind: "PAJAK_POTONG",
            sourceExpenseId: exp.id,
            rabDisplayCode: exp.rabDisplayCode,
          });

          if (tax.sudahDisetor) {
            saldo = saldo - totalTax;
            cumulativeUnpaidTax = Math.max(0, cumulativeUnpaidTax - totalTax);
            rows.push({
              id: `pjks-${exp.id}`,
              tanggal: tax.tanggalSetor || exp.date,
              noBukti: tax.noBuktiSetor?.trim() || "PJK S",
              uraian: `Setor ${taxLabel} (${exp.noBukti !== "-" ? exp.noBukti : exp.rabDisplayCode})${taxNameSuffix}`,
              debit: 0,
              kredit: totalTax,
              saldo,
              rowKind: "PAJAK_SETOR",
              sourceExpenseId: exp.id,
              rabDisplayCode: exp.rabDisplayCode,
            });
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
  const realisasiTaxMode: SwakelolaBkuTaxMode = config.realisasiTaxMode || "WITH_TAX";
  const activeMonths = getActiveSwakelolaMonths(config.includeAugust);
  // Tahap 1 mencakup September sampai Desember (opsional Agustus) agar kolom Desember langsung tampil
  const tahap1Months = activeMonths;
  const tahap2Months = activeMonths.filter((m) => m.tahap === 2);

  const paguTotal =
    Number(config.customPaguTotal) > 0 ? Number(config.customPaguTotal) : officialPaguTotal;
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
    const rows: SwakelolaRealisasiRow[] = RAB_POS_CATALOG.map((meta, idx) => {
      const codeKey = meta.code.toLowerCase();
      const pagu = budgetByCode[codeKey] ?? meta.rabBudget;
      const byMonthAmount: Record<string, number> = {};
      const byMonthPph21: Record<string, number> = {};
      for (const m of months) {
        byMonthAmount[m.key] = 0;
        byMonthPph21[m.key] = 0;
      }

      const posReceipts: string[] = [];
      for (const exp of expenses) {
        if (exp.rabCode.toLowerCase() !== codeKey) continue;
        if (!monthSet.has(exp.monthKey)) continue;
        byMonthAmount[exp.monthKey] += exp.amount;
        totalByMonthAmount[exp.monthKey] += exp.amount;
        if (exp.receiptUrls.length > 0) {
          posReceipts.push(...exp.receiptUrls);
        }
        const pph21 = Number(config.taxByExpenseId[exp.id]?.pph21) || 0;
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

  for (const exp of expenses) {
    if (!matchesPeriod(exp.monthKey)) continue;
    const t = config.taxByExpenseId[exp.id];
    const jumlahPajak = sumTaxEntry(t);
    if (!includeZeroTaxExpenses && jumlahPajak <= 0) continue;

    rows.push({
      no: rows.length + 1,
      id: `exp-tax-${exp.id}`,
      monthKey: exp.monthKey,
      tanggal: exp.date,
      nama: t?.namaOverride?.trim() || exp.penerima,
      uraian: `${exp.description} (${exp.rabDisplayCode})`,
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
