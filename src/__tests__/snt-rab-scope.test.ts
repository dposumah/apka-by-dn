import { describe, it, expect } from 'vitest';
import {
  classifyRabCategory,
  detectSntLocationLabel,
  formatBkuMonthlyPdfTitle,
  formatBkuPdfTitle,
  isPrimaryRabCategory,
  isUnbudgetedRabCategory,
  isIotRabCategory,
  sanitizePdfFileName,
} from '@/lib/snt-rab-scope';
import {
  renderSlipHonorariumHtml,
  resolveBuiltInSignatureUrl,
} from '@/lib/snt-brand-kop';
import {
  DEFAULT_TTD_ADMIN_URL,
  DEFAULT_TTD_KORWIL_URL,
  resolveSntReportProfile,
} from '@/lib/snt-report-templates';
import { renderStandaloneKwitansiPdfHtml } from '@/lib/snt-report-pdf';

describe('snt-rab-scope category classification', () => {
  it('classifies A and B as PRIMARY_RAB', () => {
    expect(classifyRabCategory('A. BIAYA PERSONEL')).toBe('PRIMARY_RAB');
    expect(classifyRabCategory('B. BIAYA NONPERSONEL')).toBe('PRIMARY_RAB');
    expect(isPrimaryRabCategory('A. BIAYA PERSONEL')).toBe(true);
    expect(isPrimaryRabCategory('B. BIAYA NONPERSONEL')).toBe(true);
    expect(isIotRabCategory('A. BIAYA PERSONEL')).toBe(false);
    expect(isUnbudgetedRabCategory('B. BIAYA NONPERSONEL')).toBe(false);
  });

  it('classifies C unbudgeted category as UNBUDGETED and excludes it from PRIMARY_RAB and IOT', () => {
    expect(classifyRabCategory('C. PENGELUARAN LAIN-LAIN (UNBUDGETED)')).toBe('UNBUDGETED');
    expect(isUnbudgetedRabCategory('C. PENGELUARAN LAIN-LAIN (UNBUDGETED)')).toBe(true);
    expect(isPrimaryRabCategory('C. PENGELUARAN LAIN-LAIN (UNBUDGETED)')).toBe(false);
    expect(isIotRabCategory('C. PENGELUARAN LAIN-LAIN (UNBUDGETED)')).toBe(false);

    expect(classifyRabCategory('Biaya Tak Terduga di Luar RAB')).toBe('UNBUDGETED');
  });

  it('classifies D, E, F and future IoT categories as IOT', () => {
    const iotNames = [
      'D. Biaya IoT - SNT 5 Kupang',
      'E. Biaya IoT - SNT 5 Tidore Kepulauan',
      'F. Pengadaan Starter Kit IoT 100 Kit (5 Lokasi)',
      'G. Biaya IoT - SNT 6 Minahasa Utara',
      'Pengadaan Starter Kit IoT Tambahan',
      'Alat IoT/Robotic Sekolah',
    ];

    for (const name of iotNames) {
      expect(classifyRabCategory(name)).toBe('IOT');
      expect(isIotRabCategory(name)).toBe(true);
      expect(isPrimaryRabCategory(name)).toBe(false);
      expect(isUnbudgetedRabCategory(name)).toBe(false);
    }
  });

  it('handles empty or nullish category names safely', () => {
    expect(classifyRabCategory('')).toBe('PRIMARY_RAB');
    expect(classifyRabCategory(null)).toBe('PRIMARY_RAB');
    expect(classifyRabCategory(undefined)).toBe('PRIMARY_RAB');
  });

  it('detects canonical Wilayah 2 SNT locations from explicit choice, fasilitator, city keywords, and airport codes', () => {
    expect(detectSntLocationLabel({ explicitLokasi: 'Kab. Kupang', description: 'Tiket CGK - TTE' })).toBe('Kab. Kupang');
    expect(detectSntLocationLabel({ description: 'Perjalanan Dinas Korwil Tiket CGK - TTE' })).toBe('Kota Tidore Kepulauan');
    expect(detectSntLocationLabel({ description: 'Uang Penginapan Korwil, Zenith Premiere Hotel Baubau' })).toBe('Kab. Buton Tengah');
    expect(detectSntLocationLabel({ description: 'Tiket Jakarta - KOE PP' })).toBe('Kab. Kupang');
    expect(detectSntLocationLabel({ description: 'Perjalanan Dinas Monev SNT Minahasa Utara Tiket Manado Jakarta' })).toBe('Kab. Minahasa Utara');
    expect(detectSntLocationLabel({ fasilitatorLokasi: 'SNT 16 Tebo' })).toBe('Kab. Tebo');
    expect(detectSntLocationLabel({ description: 'Kunjungan Tanjabtim' })).toBe('Kab. Tanjung Jabung Timur');
    expect(detectSntLocationLabel({ description: 'Biaya ATK Kantor Pusat Jakarta' })).toBeNull();
  });

  it('builds safe BKU-aligned PDF filenames without document prefixes or forbidden characters', () => {
    expect(sanitizePdfFileName('Honorarium: Sep/Okt * "Test" <1> | OK.')).toBe(
      'Honorarium Sep Okt Test 1 OK'
    );
    expect(
      formatBkuPdfTitle({
        uraian: 'Honorarium Fasilitator Kab. Buton Tengah bulan September 2026',
        penerima: 'Muliyadi, S.Kom., M.Cs.',
        rabDisplayCode: 'A.4',
      })
    ).toBe(
      'Honorarium Fasilitator Kab. Buton Tengah bulan September 2026 - a.n. Muliyadi, S.Kom., M.Cs. (A.4)'
    );
    // Does not duplicate a.n. or (A.4)
    expect(
      formatBkuPdfTitle({
        uraian: 'Honorarium Korwil September 2026 — a.n. Jully Tjindrawan, MBA (A.3)',
        penerima: 'Jully Tjindrawan, MBA',
        rabDisplayCode: 'A.3',
      })
    ).toBe('Honorarium Korwil September 2026 - a.n. Jully Tjindrawan, MBA (A.3)');

    expect(
      formatBkuMonthlyPdfTitle({
        posName: 'Bantuan Sewa Rumah Fasilitator',
        rabDisplayCode: 'B.3b',
        monthLabel: 'September 2026',
      })
    ).toBe('Bantuan Sewa Rumah Fasilitator bulan September 2026 (B.3b)');
  });

  it('auto-resolves built-in Korwil and Admin transparent signatures and embeds them in Slip Honor & Kwitansi PDFs', () => {
    const resolvedProfile = resolveSntReportProfile({
      ttdKorwilUrl: '',
      ttdAdminUrl: '',
    });
    expect(resolvedProfile.ttdKorwilUrl).toBe(DEFAULT_TTD_KORWIL_URL);
    expect(resolvedProfile.ttdAdminUrl).toBe(DEFAULT_TTD_ADMIN_URL);

    expect(resolveBuiltInSignatureUrl('Jully Tjindrawan, MBA')).toBe(DEFAULT_TTD_KORWIL_URL);
    expect(resolveBuiltInSignatureUrl('PT Jully Tjindrawan Robotik (Robotic Explorer)')).toBe(
      DEFAULT_TTD_KORWIL_URL
    );
    expect(resolveBuiltInSignatureUrl('Galvin Amaris Limbrawan')).toBe(DEFAULT_TTD_ADMIN_URL);
    expect(resolveBuiltInSignatureUrl('Staff Administrasi')).toBe(DEFAULT_TTD_ADMIN_URL);

    const slipHtml = renderSlipHonorariumHtml({
      kopSurat: 'maleo',
      periode: 'September 2026',
      namaPenerima: 'Jully Tjindrawan, MBA',
      nomorDokumen: 'KWT.2026.09.30.151',
      peranJabatan: 'Koordinator Wilayah 2',
      kegiatan: 'KKA Sekolah Nasional Terintegrasi Tahun 2026',
      tanggalKegiatan: 'September 2026',
      tanggalBayar: '2026-09-30',
      npwpNik: '-',
      rekening: 'BCA 7040680009',
      components: [
        { komponen: 'Honorarium', qty: '12 jam', pendapatan: 10800000, potongan: 0, keterangan: 'Honorarium Korwil' },
      ],
    });
    expect(slipHtml).toContain(DEFAULT_TTD_ADMIN_URL);

    const kwtHtml = renderStandaloneKwitansiPdfHtml({
      items: [
        {
          noKwitansi: 'KWT.2026.09.30.120',
          tanggal: '2026-09-30',
          sudahTerimaDari: 'Yayasan Maleo Talenta Cendekia',
          perihal: 'Bantuan Sewa Rumah Fasilitator Kab. Buton Tengah bulan September 2026',
          rabCode: 'B.3b',
          rabLabel: 'B.3b - Bantuan Sewa Rumah Fasilitator',
          penerima: 'Muliyadi, S.Kom., M.Cs.',
          amount: 2000000,
          fasilitator: {
            namaLengkap: 'Muliyadi, S.Kom., M.Cs.',
            ttdUrl: 'https://example.com/ttd-muliyadi.png',
          },
        },
      ],
      kopSurat: 'maleo',
      kotaPengesahan: 'Jakarta',
      includeReceipts: false,
      profile: resolvedProfile,
    });
    expect(kwtHtml).toContain(
      '<title>Bantuan Sewa Rumah Fasilitator Kab. Buton Tengah bulan September 2026 - a.n. Muliyadi, S.Kom., M.Cs. (B.3b)</title>'
    );
    expect(kwtHtml).toContain('https://example.com/ttd-muliyadi.png');
  });
});
