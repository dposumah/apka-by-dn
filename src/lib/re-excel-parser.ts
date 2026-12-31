import * as XLSX from 'xlsx';
import type { ReSchoolDetail, ReStaffDetail } from './re-2026-baseline';

export interface ParsedMonthlyPatch {
  year: number;
  month: number;
  ekskulYhb?: number;
  ekskulReguler?: number;
  markas?: number;
  holiday?: number;
  lainnya?: number;
  salaryCoreTeaching?: number;
  salaryFreelance?: number;
  salaryPkl?: number;
  salaryNonTeaching?: number;
  schoolDetailsJson?: ReSchoolDetail[];
  staffDetailsJson?: ReStaffDetail[];
  isEstimated?: boolean;
  auditNotes?: string;
}

export interface ParsedExcelAuditWarning {
  severity: 'warning' | 'info';
  month?: number;
  message: string;
}

export interface ParsedExcelResult {
  detectedType:
    | 'REVENUE_JAN_JUL'
    | 'REVENUE_AUG_DEC'
    | 'SALARY_JAN_JUL'
    | 'SALARY_MONTHLY_XLS'
    | 'COMBINED_JAN_JUL'
    | 'UNKNOWN';
  year: number;
  patches: ParsedMonthlyPatch[];
  warnings: ParsedExcelAuditWarning[];
}

function toNumber(cell: XLSX.CellObject | undefined): number {
  if (!cell || cell.v == null) return 0;
  if (typeof cell.v === 'number') return Number.isFinite(cell.v) ? cell.v : 0;
  const cleaned = String(cell.v).replace(/[^0-9.-]/g, '');
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toText(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v == null) return '';
  return String(cell.v).trim();
}

function detectYearFromText(text: string, fallback = 2026): number {
  const m = text.match(/20(2[4-9]|3[0-5])/);
  return m ? Number(m[0]) : fallback;
}

const MONTH_NAME_MAP: Record<string, number> = {
  JANUARI: 1,
  JAN: 1,
  FEBRUARI: 2,
  FEB: 2,
  MARET: 3,
  MAR: 3,
  APRIL: 4,
  APR: 4,
  MEI: 5,
  JUNI: 6,
  JUN: 6,
  JULI: 7,
  JUL: 7,
  AGUSTUS: 8,
  AGU: 8,
  AUG: 8,
  SEPTEMBER: 9,
  SEPT: 9,
  SEP: 9,
  OKTOBER: 10,
  OKT: 10,
  OCT: 10,
  NOVEMBER: 11,
  NOPEMBER: 11,
  NOV: 11,
  DESEMBER: 12,
  DES: 12,
  DEC: 12,
};

function classifyStaffCategory(
  name: string,
  roleHint = ''
): 'CORE_TEACHING' | 'FREELANCE' | 'PKL' | 'NON_TEACHING' {
  const upper = `${name} ${roleHint}`.toUpperCase();
  if (
    upper.includes('CEO') ||
    upper.includes('JULLY') ||
    upper.includes('DRIVER') ||
    upper.includes('HASAN') ||
    upper.includes('ART') ||
    upper.includes('MBA NTIN') ||
    upper.includes('MBA ATIK') ||
    upper.includes('BLESSHA') ||
    upper.includes('BEKTI')
  ) {
    return 'NON_TEACHING';
  }
  if (upper.includes('MAGANG') || upper.includes('PKL')) {
    return 'PKL';
  }
  if (upper.includes('FREELANCE')) {
    return 'FREELANCE';
  }
  return 'CORE_TEACHING';
}

export function parseRoboticExplorerExcel(
  buffer: ArrayBuffer | Buffer,
  fileName = ''
): ParsedExcelResult {
  const wb = XLSX.read(buffer, { type: 'buffer', cellFormula: true });
  const sheetNames = wb.SheetNames;
  const warnings: ParsedExcelAuditWarning[] = [];
  const patchMap = new Map<string, ParsedMonthlyPatch>();

  const getOrCreatePatch = (year: number, month: number): ParsedMonthlyPatch => {
    const key = `${year}-${month}`;
    let existing = patchMap.get(key);
    if (!existing) {
      existing = { year, month, isEstimated: false };
      patchMap.set(key, existing);
    }
    return existing;
  };

  let detectedType: ParsedExcelResult['detectedType'] = 'UNKNOWN';
  let year = detectYearFromText(fileName, 2026);

  const hasRevJanJun = sheetNames.some((s) => s.toUpperCase().includes('PENDAPATAN JAN'));
  const hasSalJanJul = sheetNames.some((s) => s.toUpperCase().includes('SALARY JAN'));
  const hasAugDes = sheetNames.some((s) => s.toUpperCase().includes('AUG-DES'));
  const hasTransfer = sheetNames.some((s) => s.toLowerCase().includes('ditransfer'));

  if (hasRevJanJun && hasSalJanJul) detectedType = 'COMBINED_JAN_JUL';
  else if (hasRevJanJun) detectedType = 'REVENUE_JAN_JUL';
  else if (hasSalJanJul) detectedType = 'SALARY_JAN_JUL';
  else if (hasAugDes) detectedType = 'REVENUE_AUG_DEC';
  else if (hasTransfer) detectedType = 'SALARY_MONTHLY_XLS';

  // 1. Parse PENDAPATAN JAN-JUNI (Jan..Jul)
  if (hasRevJanJun) {
    const sName = sheetNames.find((s) => s.toUpperCase().includes('PENDAPATAN JAN'))!;
    const ws = wb.Sheets[sName];
    year = detectYearFromText(toText(ws['A2']), year);
    const cols = ['E', 'F', 'G', 'H', 'I', 'J', 'K'];
    cols.forEach((col, idx) => {
      const m = idx + 1;
      let yhb = 0;
      let reg = 0;
      const schools: ReSchoolDetail[] = [];
      for (let r = 5; r <= 23; r++) {
        const schoolName = toText(ws[`B${r}`]);
        if (!schoolName) continue;
        const amt = toNumber(ws[`${col}${r}`]);
        const isYhb = schoolName.toUpperCase().includes('YAYASAN') || schoolName.toUpperCase().includes('TUNAS BANGSA');
        if (isYhb) yhb += amt;
        else reg += amt;
        if (amt > 0) {
          schools.push({
            name: schoolName,
            students: toNumber(ws[`C${r}`]) || undefined,
            feePerSession: toNumber(ws[`D${r}`]) || undefined,
            amount: amt,
            isYhb,
          });
        }
      }
      const reportedCell = ws[`${col}24`];
      const reportedVal = toNumber(reportedCell);
      const calcEkskul = yhb + reg;
      if (reportedVal > 0 && Math.abs(reportedVal - calcEkskul) > 1000) {
        const diff = reportedVal - calcEkskul;
        warnings.push({
          severity: 'warning',
          month: m,
          message: `Bulan ${m}: sel jumlah ${col}24 tertulis Rp ${reportedVal.toLocaleString('id-ID')} (teks/manual) sedangkan penjumlahan rincian sekolah Rp ${calcEkskul.toLocaleString('id-ID')} (selisih Rp ${diff.toLocaleString('id-ID')}).`,
        });
        // Preserve user preference: include adjustment line so reported E24 total is reconciled
        if (diff > 0) {
          reg += diff;
          schools.push({
            name: `Penyesuaian selisih sel ${col}24`,
            amount: diff,
            note: 'Selisih antara nilai baris Jumlah dan rincian sekolah',
          });
        }
      }

      let markas = 0;
      for (let r = 28; r <= 36; r++) {
        markas += toNumber(ws[`${col}${r}`]);
      }

      let lainnya = 0;
      if (m === 7) {
        const extra1 = toNumber(ws['K40']);
        const extra2 = toNumber(ws['K41']);
        lainnya = extra1 + extra2;
        if (lainnya > 0) {
          warnings.push({
            severity: 'info',
            month: 7,
            message: `Terdeteksi pendapatan tambahan Juli di luar subtotal: Rp ${lainnya.toLocaleString('id-ID')} (baris 40-41).`,
          });
        }
      }

      const patch = getOrCreatePatch(year, m);
      patch.ekskulYhb = yhb;
      patch.ekskulReguler = reg;
      patch.markas = markas;
      patch.lainnya = lainnya;
      patch.schoolDetailsJson = schools;
    });
  }

  // 2. Parse SALARY JAN-JULI
  if (hasSalJanJul) {
    const sName = sheetNames.find((s) => s.toUpperCase().includes('SALARY JAN'))!;
    const ws = wb.Sheets[sName];
    year = detectYearFromText(toText(ws['A2']), year);
    const cols = ['C', 'D', 'E', 'F', 'G', 'H', 'I'];
    cols.forEach((col, idx) => {
      const m = idx + 1;
      let core = 0;
      let freelance = 0;
      let pkl = 0;
      let nonTeaching = 0;
      const staff: ReStaffDetail[] = [];

      for (let r = 5; r <= 38; r++) {
        const name = toText(ws[`B${r}`]);
        if (!name) continue;
        const amt = toNumber(ws[`${col}${r}`]);
        if (amt <= 0) continue;
        const cat =
          r >= 35
            ? 'NON_TEACHING'
            : r >= 14 && !name.toUpperCase().includes('MAGANG')
            ? 'FREELANCE'
            : classifyStaffCategory(name);
        if (cat === 'CORE_TEACHING') core += amt;
        else if (cat === 'FREELANCE') freelance += amt;
        else if (cat === 'PKL') pkl += amt;
        else nonTeaching += amt;
        staff.push({ name, category: cat, amount: amt });
      }

      const patch = getOrCreatePatch(year, m);
      patch.salaryCoreTeaching = core;
      patch.salaryFreelance = freelance;
      patch.salaryPkl = pkl;
      patch.salaryNonTeaching = nonTeaching;
      patch.staffDetailsJson = staff;
    });
  }

  // 3. Parse AUG-DES Revenue
  if (hasAugDes) {
    const sName = sheetNames.find((s) => s.toUpperCase().includes('AUG-DES'))!;
    const ws = wb.Sheets[sName];
    year = detectYearFromText(toText(ws['A2']), year);
    const cols = ['C', 'D', 'E', 'F', 'G'];
    cols.forEach((col, idx) => {
      const m = 8 + idx;
      let yhb = 0;
      let reg = 0;
      const schools: ReSchoolDetail[] = [];
      for (let r = 5; r <= 25; r++) {
        const name = toText(ws[`B${r}`]);
        if (!name) continue;
        const amt = toNumber(ws[`${col}${r}`]);
        const isYhb = name.toUpperCase().includes('YAYASAN') || name.toUpperCase().includes('TUNAS BANGSA');
        if (isYhb) yhb += amt;
        else reg += amt;
        if (amt > 0) schools.push({ name, amount: amt, isYhb });
      }
      let markas = 0;
      for (let r = 30; r <= 39; r++) {
        markas += toNumber(ws[`${col}${r}`]);
      }
      let holiday = 0;
      for (let r = 44; r <= 51; r++) {
        holiday += toNumber(ws[`${col}${r}`]);
      }

      const patch = getOrCreatePatch(year, m);
      patch.ekskulYhb = yhb;
      patch.ekskulReguler = reg;
      patch.markas = markas;
      patch.holiday = holiday;
      patch.schoolDetailsJson = schools;
    });
  }

  // 4. Parse Monthly Salary .xls (Sheet 1 detail + Sheet 2 "yg ditransfer")
  if (hasTransfer) {
    const transferName = sheetNames.find((s) => s.toLowerCase().includes('ditransfer'))!;
    const detailName = sheetNames.find((s) => s !== transferName);
    const wsTransfer = wb.Sheets[transferName];
    const headerTitle = `${toText(wsTransfer['A1'])} ${detailName || ''} ${fileName}`.toUpperCase();
    year = detectYearFromText(headerTitle, year);

    let detectedMonth = 0;
    for (const [token, mNum] of Object.entries(MONTH_NAME_MAP)) {
      if (headerTitle.includes(token)) {
        detectedMonth = mNum;
        break;
      }
    }
    if (!detectedMonth) {
      warnings.push({
        severity: 'warning',
        message: 'Bulan tidak terdeteksi dari judul sheet gaji; default ke bulan 12 (Desember).',
      });
      detectedMonth = 12;
    }

    let core = 0;
    let freelance = 0;
    let pkl = 0;
    let nonTeaching = 0;
    const staff: ReStaffDetail[] = [];
    let reportedTotal = 0;

    const range = XLSX.utils.decode_range(wsTransfer['!ref'] || 'A1:G45');
    for (let r = 5; r <= range.e.r + 1; r++) {
      const name = toText(wsTransfer[`B${r}`]);
      if (!name) continue;
      if (name.toLowerCase() === 'total') {
        reportedTotal = toNumber(wsTransfer[`F${r}`]);
        if (reportedTotal < 0) {
          warnings.push({
            severity: 'warning',
            month: detectedMonth,
            message: `Baris Total sheet "yg ditransfer" bernilai negatif (${reportedTotal.toLocaleString('id-ID')}) karena typo tanda minus pada formula SUM.`,
          });
        }
        break;
      }
      const amt = Math.abs(toNumber(wsTransfer[`F${r}`]));
      const ket = toText(wsTransfer[`G${r}`]);
      const cat = classifyStaffCategory(name, ket);
      if (cat === 'CORE_TEACHING') core += amt;
      else if (cat === 'FREELANCE') freelance += amt;
      else if (cat === 'PKL') pkl += amt;
      else nonTeaching += amt;
      staff.push({ name, category: cat, amount: amt, note: ket || undefined });
    }

    // Cross-check detail sheet for missing freelance lines (like Indaka row 73 or Ridho J98 vs J100 in Oct)
    if (detailName) {
      const wsDetail = wb.Sheets[detailName];
      const dRange = XLSX.utils.decode_range(wsDetail['!ref'] || 'A1:J140');
      let missingSubtotalAmount = 0;
      for (let r = 40; r <= dRange.e.r + 1; r++) {
        const rate = toNumber(wsDetail[`D${r}`]);
        const days = toNumber(wsDetail[`F${r}`]);
        const colJ = toNumber(wsDetail[`J${r}`]);
        if (rate >= 50_000 && days >= 1 && days <= 31 && colJ === 0) {
          const expected = rate * days;
          missingSubtotalAmount += expected;
          warnings.push({
            severity: 'warning',
            month: detectedMonth,
            message: `Sheet ${detailName} baris ${r}: tarif Rp ${rate.toLocaleString('id-ID')} x ${days} hari = Rp ${expected.toLocaleString('id-ID')} kosong di kolom J (belum masuk total). Nilai ditambahkan otomatis ke pos Freelance.`,
          });
        }
      }
      if (missingSubtotalAmount > 0) {
        freelance += missingSubtotalAmount;
        staff.push({
          name: 'Koreksi Audit Baris Freelance Kosong',
          category: 'FREELANCE',
          amount: missingSubtotalAmount,
          note: 'Terdeteksi otomatis oleh audit formula APKA',
        });
      }
    }

    const patch = getOrCreatePatch(year, detectedMonth);
    patch.salaryCoreTeaching = core;
    patch.salaryFreelance = freelance;
    patch.salaryPkl = pkl;
    patch.salaryNonTeaching = nonTeaching;
    patch.staffDetailsJson = staff;
    patch.isEstimated = false;
    if (warnings.length > 0) {
      patch.auditNotes = warnings.map((w) => w.message).join(' ');
    }
  }

  return {
    detectedType,
    year,
    patches: Array.from(patchMap.values()).sort((a, b) => a.month - b.month),
    warnings,
  };
}
