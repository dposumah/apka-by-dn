import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { parseRoboticExplorerExcel } from '@/lib/re-excel-parser';

describe('Robotic Explorer Excel Parser & Formula Auditor', () => {
  it('parses AUG-DES revenue workbook accurately across months 8-12', () => {
    const wb = XLSX.utils.book_new();
    const rows: (string | number | null)[][] = [];
    rows[1] = ['LAPORAN PENDAPATAN EKSTRAKURIKULER ROBOTIC EXPLORER BULAN AGUSTUS - DESEMBER 2026'];
    rows[3] = ['HARI', 'NAMA SEKOLAH', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
    rows[4] = ['SENIN', 'Sunshine School', 1_400_000, 1_400_000, 1_400_000, 1_200_000, 1_200_000];
    rows[24] = ['', 'YAYASAN HARAPAN BANGSA/ TUNAS BANGSA', 58_250_000, 58_250_000, 58_250_000, 0, 0];
    rows[29] = ['SELASA', 'RHYS', 700_000, 700_000, 700_000, 0, 700_000];
    rows[43] = [1, 'DECLAN', 'PROGRAM C++', '', '', '', 1_500_000];

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'AUG-DES');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const result = parseRoboticExplorerExcel(buf, 'Pendapatan Agustus - Desember 2026.xlsx');
    expect(result.detectedType).toBe('REVENUE_AUG_DEC');
    expect(result.year).toBe(2026);
    expect(result.patches).toHaveLength(5);

    const aug = result.patches.find((p) => p.month === 8)!;
    expect(aug.ekskulYhb).toBe(58_250_000);
    expect(aug.ekskulReguler).toBe(1_400_000);
    expect(aug.markas).toBe(700_000);

    const dec = result.patches.find((p) => p.month === 12)!;
    expect(dec.ekskulReguler).toBe(1_200_000);
    expect(dec.markas).toBe(700_000);
    expect(dec.holiday).toBe(1_500_000);
  });

  it('parses monthly salary workbook and flags negative total & missing freelance subtotal', () => {
    const wb = XLSX.utils.book_new();
    const detailRows: (string | number | null)[][] = [];
    detailRows[1] = ['Perhitungan Salary Karyawan Robotic Explorer Desember 2026'];
    // Row 73 (index 72): rate 125,000 x 8 days, col J empty -> should trigger warning + auto-add 1,000,000
    detailRows[72] = ['', '', '', 125_000, '', 8, 'HARI', '', '', null];
    const wsDetail = XLSX.utils.aoa_to_sheet(detailRows);
    XLSX.utils.book_append_sheet(wb, wsDetail, 'DES');

    const transferRows: (string | number | null)[][] = [];
    transferRows[0] = ['Simulasi Perincian Perhitungan Gaji Karyawan Robotic Explorer Desember 2026'];
    transferRows[4] = [1, 'SUS TINI', 4_500_000, '', '', 4_500_000, 'STAFF'];
    transferRows[5] = [2, 'JULLY TJINDRAWAN', 10_000_000, '', '', 10_000_000, 'CEO'];
    transferRows[6] = [3, 'HASAN', 5_000_000, '', '', 5_000_000, 'DRIVER'];
    transferRows[7] = [4, 'MARCELINO (MAGANG)', 400_000, '', '', 400_000, 'PKL'];
    transferRows[8] = ['', 'Total', '', '', '', -19_900_000, ''];
    const wsTransfer = XLSX.utils.aoa_to_sheet(transferRows);
    XLSX.utils.book_append_sheet(wb, wsTransfer, 'yg ditransfer');

    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    const result = parseRoboticExplorerExcel(buf, 'Perhitungan Salary Staff RE Per 31 Desember 2026.xls');

    expect(result.detectedType).toBe('SALARY_MONTHLY_XLS');
    expect(result.year).toBe(2026);
    expect(result.patches).toHaveLength(1);
    const dec = result.patches[0];
    expect(dec.month).toBe(12);
    expect(dec.salaryCoreTeaching).toBe(4_500_000);
    expect(dec.salaryNonTeaching).toBe(15_000_000);
    expect(dec.salaryPkl).toBe(400_000);
    expect(dec.salaryFreelance).toBe(1_000_000);
    expect(result.warnings.length).toBeGreaterThanOrEqual(2);
  });
});
