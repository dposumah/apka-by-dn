import { formatCurrency } from "./format";
import { KopSuratOption } from "./snt-report-templates";

export type SntEntityCode = "MTC" | "LPD" | "RE";
export type SntDocKind = "KW" | "INV";

export interface KwitansiBookingRange {
  start: number;
  end: number;
}

export interface KwitansiRangeUsage {
  start: number;
  end: number;
  capacity: number;
  usedCount: number;
  remainingCount: number;
  usedNumbers: number[];
  nextSeq: number | null;
  isExhausted: boolean;
}

export const DEFAULT_KWITANSI_BOOKING_RANGE: KwitansiBookingRange = {
  start: 120,
  end: 180,
};

export const KWITANSI_BOOKING_START_KEY = "kwitansi_booking_start";
export const KWITANSI_BOOKING_END_KEY = "kwitansi_booking_end";

export function normalizeKwitansiBookingRange(
  startInput?: number | string | null,
  endInput?: number | string | null
): KwitansiBookingRange {
  const parsedStart = Number.parseInt(String(startInput ?? ""), 10);
  const parsedEnd = Number.parseInt(String(endInput ?? ""), 10);
  const start =
    Number.isFinite(parsedStart) && parsedStart >= 1 && parsedStart <= 99999
      ? parsedStart
      : DEFAULT_KWITANSI_BOOKING_RANGE.start;
  const end =
    Number.isFinite(parsedEnd) && parsedEnd >= start && parsedEnd <= 99999
      ? parsedEnd
      : Math.max(start, DEFAULT_KWITANSI_BOOKING_RANGE.end);
  return { start, end };
}

export const SNT_ENTITY_OPTIONS: Array<{
  code: SntEntityCode;
  kopSurat: KopSuratOption;
  shortLabel: string;
  fullName: string;
  badgeClass: string;
}> = [
  {
    code: "MTC",
    kopSurat: "maleo",
    shortLabel: "MTC · Yayasan Maleo",
    fullName: "Yayasan Maleo Talenta Cendekia",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  {
    code: "LPD",
    kopSurat: "lpd",
    shortLabel: "LPD · Jully Tjindrawan Robotik",
    fullName: "LPD Jully Tjindrawan Robotik",
    badgeClass: "bg-slate-900 text-white border-slate-900",
  },
  {
    code: "RE",
    kopSurat: "robotic",
    shortLabel: "RE · Robotic Explorer",
    fullName: "Robotic Explorer (PT Jully Tjindrawan Robotik)",
    badgeClass: "bg-sky-100 text-sky-800 border-sky-200",
  },
];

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

export function getRomanMonth(month1To12: number): string {
  const idx = Math.max(1, Math.min(12, Math.floor(month1To12))) - 1;
  return ROMAN_MONTHS[idx] || "I";
}

export function normalizeEntityCode(val?: string | null): SntEntityCode {
  const upper = String(val || "").trim().toUpperCase();
  if (upper === "LPD") return "LPD";
  if (upper === "RE" || upper === "REX" || upper === "ROBOTIC") return "RE";
  return "MTC";
}

export function resolveEntityCodeFromKop(kop?: KopSuratOption | string | null): SntEntityCode {
  const k = String(kop || "").trim().toLowerCase();
  if (k === "lpd") return "LPD";
  if (k === "robotic" || k === "re") return "RE";
  return "MTC";
}

export function resolveKopFromEntityCode(entity: SntEntityCode): KopSuratOption {
  if (entity === "LPD") return "lpd";
  if (entity === "RE") return "robotic";
  return "maleo";
}

export function resolveEntityCodeFromOwner(owner?: string | null): SntEntityCode {
  const s = String(owner || "").toLowerCase();
  if (s.includes("lpd")) return "LPD";
  if (s.includes("robotic") || s.includes("pt jully")) return "RE";
  return "MTC";
}

export function resolveOwnerNameFromEntity(entity: SntEntityCode): string {
  const found = SNT_ENTITY_OPTIONS.find((e) => e.code === entity);
  return found ? found.fullName : "Yayasan Maleo Talenta Cendekia";
}

/**
 * Rekomendasi entitas penerbit default berdasarkan kode Pos RAB (sesuai Tabel 1 Simulasi 80%):
 * - A.3, A.5, B.1a, B.1b, B.1c, B.7a, B.7c -> LPD
 * - A.2, B.4a, B.4b, B.6a -> RE (Robotic Explorer)
 * - Lainnya (A.4, B.2a-c, B.3a-b, B.4c, B.5, B.6b, B.7b, B.7d) -> MTC (Yayasan Maleo)
 */
export function suggestEntityCodeForRabCode(rabCode?: string | null): SntEntityCode {
  const c = String(rabCode || "").trim().toLowerCase();
  if (["3", "5", "1a", "1b", "1c", "7a", "7c"].includes(c)) return "LPD";
  if (["2", "4a", "4b", "6a"].includes(c)) return "RE";
  return "MTC";
}

function parseDatePartsSafe(dateInput?: Date | string | null): {
  yyyy: number;
  mm: string;
  dd: string;
  monthNum: number;
} {
  if (typeof dateInput === "string") {
    const trimmed = dateInput.trim();
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      return {
        yyyy: Number(isoMatch[1]),
        mm: isoMatch[2],
        dd: isoMatch[3],
        monthNum: Number(isoMatch[2]),
      };
    }
  }
  const d = dateInput instanceof Date ? dateInput : dateInput ? new Date(dateInput) : new Date();
  const safeDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const monthNum = safeDate.getMonth() + 1;
  return {
    yyyy: safeDate.getFullYear(),
    mm: String(monthNum).padStart(2, "0"),
    dd: String(safeDate.getDate()).padStart(2, "0"),
    monthNum,
  };
}

/**
 * Format standar resmi Nomor Kwitansi:
 * `KWT.Tahun.Bulan.Tanggal.Nomor` (contoh: `KWT.2026.10.31.001`).
 */
export function formatKwitansiNumber(
  dateInput?: Date | string | null,
  seq = 1
): string {
  const { yyyy, mm, dd } = parseDatePartsSafe(dateInput);
  const nnn = String(Math.max(1, Math.floor(seq))).padStart(3, "0");
  return `KWT.${yyyy}.${mm}.${dd}.${nnn}`;
}

/**
 * Menyelesaikan nomor kwitansi per baris agar selalu mengikuti format `KWT.YYYY.MM.DD.NNN`:
 * - Jika `explicitOrPrefix` sudah berbentuk `KWT.YYYY.MM.DD.NNN`, baris berikutnya menaikkan nomor urut.
 * - Jika berbentuk `KWT.YYYY.MM.DD`, melengkapi `.NNN` mulai dari `baseStartSeq` (default 120 sesuai rentang booking).
 * - Jika kosong atau memakai format garis miring lama (`KW/...` / `KWT/...`), otomatis membentuk `KWT.YYYY.MM.DD.NNN` mulai dari `baseStartSeq`.
 */
export function resolveKwitansiNumberForRow(
  explicitOrPrefix?: string | null,
  dateInput?: Date | string | null,
  rowIndex = 0,
  baseStartSeq = DEFAULT_KWITANSI_BOOKING_RANGE.start
): string {
  const raw = String(explicitOrPrefix || "").trim();
  const safeIdx = Math.max(0, Math.floor(rowIndex));
  const safeStart = Math.max(1, Math.floor(Number(baseStartSeq) || DEFAULT_KWITANSI_BOOKING_RANGE.start));

  if (!raw || /^KWT?\//i.test(raw)) {
    return formatKwitansiNumber(dateInput, safeStart + safeIdx);
  }

  const fullDotMatch = raw.match(/^KWT\.(\d{4})\.(\d{2})\.(\d{2})\.(\d{1,5})$/i);
  if (fullDotMatch) {
    const baseSeq = Number.parseInt(fullDotMatch[4], 10) || safeStart;
    const nextSeq = String(baseSeq + safeIdx).padStart(3, "0");
    return `KWT.${fullDotMatch[1]}.${fullDotMatch[2]}.${fullDotMatch[3]}.${nextSeq}`;
  }

  const dateOnlyDotMatch = raw.match(/^KWT\.(\d{4})\.(\d{2})\.(\d{2})$/i);
  if (dateOnlyDotMatch) {
    const nextSeq = String(safeStart + safeIdx).padStart(3, "0");
    return `KWT.${dateOnlyDotMatch[1]}.${dateOnlyDotMatch[2]}.${dateOnlyDotMatch[3]}.${nextSeq}`;
  }

  return safeIdx === 0 ? raw : `${raw}.${String(safeStart + safeIdx).padStart(3, "0")}`;
}

/**
 * Format resmi standar per Jenis & Entitas:
 * - Kwitansi (semua entitas MTC / LPD / RE):
 *   - `KWT.YYYY.MM.DD.NNN` (contoh: `KWT.2026.11.27.001`)
 * - Invoice:
 *   - Yayasan Maleo (MTC): `INV.YYYY.MM.DD.NNN` (contoh: `INV.2026.11.27.001`)
 *   - LPD & Robotic Explorer (LPD / RE): `INV/{LPD|RE}/SNT-W2/{NNN}/{ROMAWI}/{YYYY}`
 */
export function formatSntDocumentNumber(
  kind: SntDocKind,
  entity: SntEntityCode,
  seq: number,
  dateInput: Date | string = new Date()
): string {
  if (kind === "KW") {
    return formatKwitansiNumber(dateInput, seq);
  }

  const { yyyy, mm, dd, monthNum } = parseDatePartsSafe(dateInput);
  const nnn = String(Math.max(1, Math.floor(seq))).padStart(3, "0");

  if (entity === "MTC") {
    return `INV.${yyyy}.${mm}.${dd}.${nnn}`;
  }

  const roman = getRomanMonth(monthNum);
  return `INV/${entity}/SNT-W2/${nnn}/${roman}/${yyyy}`;
}

/**
 * Mengekstrak nomor urut {NNN} dari nomor dokumen berformat standar:
 * - Kwitansi (semua entitas): `KWT.2026.11.27.004` -> 4
 * - Invoice MTC: `INV.2026.11.27.001` -> 1
 * - Invoice LPD / RE: `INV/LPD/SNT-W2/001/XI/2026` -> 1
 * Mengembalikan 0 jika nomor memakai format lama (mis. KWC/MTC/2026.10.09.001 atau KW/...)
 * agar seri format baru mulai rapi dari 001 tanpa mengganggu nomor lama.
 */
export function extractSeqFromSntDocNumber(
  docNo: string,
  kind: SntDocKind,
  entity: SntEntityCode
): number {
  const raw = String(docNo || "").trim().toUpperCase();
  if (kind === "KW") {
    if (!raw.startsWith("KWT.")) return 0;
    const match = raw.match(/^KWT\.\d{4}\.\d{2}\.\d{2}\.(\d{1,5})$/);
    if (!match) return 0;
    const n = Number.parseInt(match[1], 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  if (entity === "MTC") {
    if (!raw.startsWith("INV.")) return 0;
    const match = raw.match(/^INV\.\d{4}\.\d{2}\.\d{2}\.(\d{1,5})$/);
    if (!match) return 0;
    const n = Number.parseInt(match[1], 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  const prefix = `INV/${entity}/SNT-W2`;
  if (!raw.startsWith(prefix)) return 0;
  const match = raw.match(/\/SNT-W2(?:-[A-Z0-9]+)?\/(\d{1,5})\//);
  if (!match) return 0;
  const n = Number.parseInt(match[1], 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Menghitung pemakaian dan nomor kosong terkecil pada rentang booking kwitansi (mis. 120–180).
 * Nomor di luar rentang (mis. kwitansi lama 020–086) diabaikan agar tidak mengganggu kuota booking.
 * Nomor dalam rentang yang dibatalkan/dihapus otomatis tersedia kembali agar tidak membuang slot.
 */
export function computeKwitansiRangeUsage(
  existingNumbers: string[],
  range: KwitansiBookingRange = DEFAULT_KWITANSI_BOOKING_RANGE
): KwitansiRangeUsage {
  const normalized = normalizeKwitansiBookingRange(range.start, range.end);
  const usedSet = new Set<number>();

  for (const no of existingNumbers) {
    const parsed = extractSeqFromSntDocNumber(no, "KW", "MTC");
    if (parsed >= normalized.start && parsed <= normalized.end) {
      usedSet.add(parsed);
    }
  }

  let nextSeq: number | null = null;
  for (let n = normalized.start; n <= normalized.end; n++) {
    if (!usedSet.has(n)) {
      nextSeq = n;
      break;
    }
  }

  const capacity = normalized.end - normalized.start + 1;
  const usedCount = usedSet.size;
  return {
    start: normalized.start,
    end: normalized.end,
    capacity,
    usedCount,
    remainingCount: Math.max(0, capacity - usedCount),
    usedNumbers: Array.from(usedSet).sort((a, b) => a - b),
    nextSeq,
    isExhausted: nextSeq === null,
  };
}

export interface KwitansiRenumberCandidate {
  id: string;
  noKwitansi: string;
  tanggal: Date | string;
  createdAt?: Date | string | null;
  perihal?: string | null;
}

export interface KwitansiRenumberChange {
  id: string;
  oldNoKwitansi: string;
  newNoKwitansi: string;
  oldSeq: number;
  newSeq: number;
  tanggal: string;
  perihal: string;
}

export interface KwitansiRenumberPlan {
  range: KwitansiBookingRange;
  totalInRange: number;
  changes: KwitansiRenumberChange[];
  alreadyOrdered: boolean;
}

function toIsoDateKey(dateInput?: Date | string | null): string {
  const { yyyy, mm, dd } = parseDatePartsSafe(dateInput);
  return `${yyyy}-${mm}-${dd}`;
}

function toTimestampSafe(dateInput?: Date | string | null): number {
  if (!dateInput) return 0;
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

/**
 * Menyusun rencana penomoran ulang kwitansi secara kronologis (tanggal transaksi terawal -> terakhir)
 * KHUSUS untuk kwitansi berformat KWT.YYYY.MM.DD.NNN yang berada di dalam rentang booking aktif.
 * Kwitansi lama di luar rentang (mis. 020–086 atau KWC/...) tidak pernah diubah.
 */
export function planChronologicalKwitansiRenumber(
  records: KwitansiRenumberCandidate[],
  range: KwitansiBookingRange = DEFAULT_KWITANSI_BOOKING_RANGE
): KwitansiRenumberPlan {
  const normalized = normalizeKwitansiBookingRange(range.start, range.end);

  const inRange = records
    .map((rec) => {
      const oldSeq = extractSeqFromSntDocNumber(rec.noKwitansi, "KW", "MTC");
      return {
        ...rec,
        oldSeq,
        isoDate: toIsoDateKey(rec.tanggal),
        createdTs: toTimestampSafe(rec.createdAt),
      };
    })
    .filter((rec) => rec.oldSeq >= normalized.start && rec.oldSeq <= normalized.end);

  inRange.sort((a, b) => {
    const byDate = a.isoDate.localeCompare(b.isoDate);
    if (byDate !== 0) return byDate;
    if (a.createdTs !== b.createdTs) return a.createdTs - b.createdTs;
    if (a.oldSeq !== b.oldSeq) return a.oldSeq - b.oldSeq;
    return a.id.localeCompare(b.id);
  });

  const changes: KwitansiRenumberChange[] = [];
  inRange.forEach((rec, idx) => {
    const newSeq = normalized.start + idx;
    const newNoKwitansi = formatKwitansiNumber(rec.isoDate, newSeq);
    if (rec.noKwitansi !== newNoKwitansi) {
      changes.push({
        id: rec.id,
        oldNoKwitansi: rec.noKwitansi,
        newNoKwitansi,
        oldSeq: rec.oldSeq,
        newSeq,
        tanggal: rec.isoDate,
        perihal: String(rec.perihal || "-"),
      });
    }
  });

  return {
    range: normalized,
    totalInRange: inRange.length,
    changes,
    alreadyOrdered: changes.length === 0,
  };
}

/**
 * Menghitung nomor urut berikutnya untuk pasangan (Jenis Dokumen × Entitas)
 * berdasarkan daftar nomor yang sudah tersimpan di database.
 * Bila `kwRange` diberikan untuk jenis KW, akan menghitung nomor kosong berikutnya dalam rentang booking
 * (mengembalikan `0` bila kuota rentang sudah penuh).
 */
export function computeNextSeqForEntity(
  existingNumbers: string[],
  kind: SntDocKind,
  entity: SntEntityCode,
  kwRange?: KwitansiBookingRange
): number {
  if (kind === "KW" && kwRange) {
    const usage = computeKwitansiRangeUsage(existingNumbers, kwRange);
    return usage.nextSeq ?? 0;
  }

  let maxSeq = 0;
  for (const no of existingNumbers) {
    const parsed = extractSeqFromSntDocNumber(no, kind, entity);
    if (parsed > maxSeq) maxSeq = parsed;
  }
  return maxSeq + 1;
}

export interface DocumentRegisterEntry {
  id: string;
  kind: "KW" | "INV" | "NOTA";
  docNumber: string;
  entityCode: SntEntityCode;
  tanggal: string;
  rabCode: string;
  rabName: string;
  realizationType: "REAL" | "PELAPORAN";
  perihal: string;
  penerimaOrOwner: string;
  vendorReceiptNo: string | null;
  nominal: number;
  expenseId?: string | null;
  recordId?: string | null;
  source?: "TRANSAKSI" | "REKAP" | "STANDALONE";
}

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildDocumentRegisterCsv(entries: DocumentRegisterEntry[]): string {
  const header = [
    "No",
    "Jenis",
    "Entitas",
    "Nomor Dokumen",
    "No. Nota/Faktur Vendor",
    "Tanggal",
    "Kode RAB",
    "Pos RAB",
    "Tipe Realisasi",
    "Perihal / Uraian",
    "Penerbit / Penerima",
    "Nominal (Rp)",
  ];
  const rows = entries.map((e, idx) =>
    [
      idx + 1,
      e.kind === "KW" ? "Kuitansi" : e.kind === "INV" ? "Invoice" : "Nota Vendor",
      e.entityCode,
      e.docNumber,
      e.vendorReceiptNo || "-",
      e.tanggal,
      e.rabCode,
      e.rabName,
      e.realizationType,
      e.perihal,
      e.penerimaOrOwner,
      e.nominal,
    ]
      .map(csvCell)
      .join(",")
  );
  return "\uFEFF" + [header.map(csvCell).join(","), ...rows].join("\r\n");
}

function escHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderDocumentRegisterPdfHtml(input: {
  title: string;
  subtitle: string;
  entries: DocumentRegisterEntry[];
  printedAt?: string;
}): string {
  const totalNominal = input.entries.reduce((s, e) => s + (Number(e.nominal) || 0), 0);
  const rowsHtml = input.entries
    .map(
      (e, idx) => `
      <tr>
        <td class="ctr">${idx + 1}</td>
        <td class="ctr"><strong>${escHtml(e.kind === "KW" ? "Kuitansi" : e.kind === "INV" ? "Invoice" : "Nota")}</strong></td>
        <td class="ctr">${escHtml(e.entityCode)}</td>
        <td class="mono">${escHtml(e.docNumber)}</td>
        <td class="mono">${escHtml(e.vendorReceiptNo || "-")}</td>
        <td class="ctr">${escHtml(e.tanggal)}</td>
        <td class="ctr">${escHtml(e.rabCode)}</td>
        <td class="ctr">${escHtml(e.realizationType)}</td>
        <td>${escHtml(e.perihal)}</td>
        <td class="num">${escHtml(formatCurrency(e.nominal))}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escHtml(input.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 10px; margin: 0; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; background: #0f172a; color: #fff; padding: 10px 16px; margin-bottom: 14px; }
    .toolbar button { background: #10b981; color: #fff; border: none; padding: 6px 14px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 12px; }
    @media print { .toolbar { display: none; } }
    h1 { font-size: 15px; margin: 0 0 4px 0; text-transform: uppercase; letter-spacing: 0.3px; }
    .sub { font-size: 11px; color: #475569; margin: 0 0 12px 0; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 5px 6px; vertical-align: top; }
    th { background: #1e293b; color: #fff; font-size: 9.5px; text-align: left; }
    .ctr { text-align: center; }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-family: Consolas, monospace; font-size: 9.5px; white-space: nowrap; }
    .total-row td { background: #f1f5f9; font-weight: 700; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>${escHtml(input.title)}</strong> — ${input.entries.length} dokumen</div>
    <button onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <h1>${escHtml(input.title)}</h1>
  <p class="sub">${escHtml(input.subtitle)}${input.printedAt ? ` · Dicetak: ${escHtml(input.printedAt)}` : ""}</p>
  <table>
    <thead>
      <tr>
        <th class="ctr" style="width:26px;">No</th>
        <th class="ctr" style="width:58px;">Jenis</th>
        <th class="ctr" style="width:45px;">Entitas</th>
        <th>Nomor Dokumen</th>
        <th>No. Nota Vendor</th>
        <th class="ctr" style="width:72px;">Tanggal</th>
        <th class="ctr" style="width:45px;">RAB</th>
        <th class="ctr" style="width:68px;">Tipe</th>
        <th>Uraian / Perihal</th>
        <th class="num" style="width:95px;">Nominal</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="10" class="ctr">Belum ada data pada filter ini.</td></tr>`}
      <tr class="total-row">
        <td colspan="9">TOTAL (${input.entries.length} DOKUMEN)</td>
        <td class="num">${escHtml(formatCurrency(totalNominal))}</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;
}
