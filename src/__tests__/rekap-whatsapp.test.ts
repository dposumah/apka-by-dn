import { describe, it, expect } from 'vitest';
import {
  normalizeWhatsAppNumber,
  formatBulanRekap,
  buildRekapWhatsAppMessage,
} from '@/lib/rekap-whatsapp';
import {
  formatAttendanceLinesPlain,
  matchFacilitatorFromPdfName,
  parseAttendanceTableFromTabLines,
  resolveRekapAttendanceDays,
} from '@/lib/rekap-kehadiran';

describe('WhatsApp rekap notification helpers', () => {
  it('normalizes Indonesian phone formats into 628... format', () => {
    expect(normalizeWhatsAppNumber('0813-3478-9107')).toBe('6281334789107');
    expect(normalizeWhatsAppNumber('+62 857-1390-2667')).toBe('6285713902667');
    expect(normalizeWhatsAppNumber('82292384728')).toBe('6282292384728');
    expect(normalizeWhatsAppNumber('6208123456789')).toBe('628123456789');
    expect(normalizeWhatsAppNumber('12345')).toBe('');
    expect(normalizeWhatsAppNumber(null)).toBe('');
  });

  it('formats YYYY-MM strings into Indonesian month labels', () => {
    expect(formatBulanRekap('2026-10')).toBe('Oktober 2026');
    expect(formatBulanRekap('2026-02')).toBe('Februari 2026');
    expect(formatBulanRekap(null)).toBe('-');
  });

  it('combines honor & transport link when both share the same receipt URL', () => {
    const sharedUrl = 'https://www.roboticexplorer.site/b/rk_1/h?k=abcdef123456';
    const message = buildRekapWhatsAppMessage(
      {
        bulan: '2026-10',
        totalJP: 24,
        totalJPIntra: 16,
        totalJPEkstra: 8,
        totalHonor: 1560000,
        totalTransport: 200000,
        buktiPembayaranHonor: 'https://example.supabase.co/receipt.png',
        buktiPembayaranTransport: 'https://example.supabase.co/receipt.png',
        fasilitator: {
          namaLengkap: 'Budi Santoso',
          lokasiSNT: 'Kupang',
          bankName: 'BCA',
          bankAccount: '1234567890',
        },
      },
      {
        urlHonor: sharedUrl,
        urlTransport: sharedUrl,
      }
    );

    expect(message).toContain('Bukti Transfer (Honor & Transport):');
    expect(message).not.toContain('Bukti Transportasi:');
    expect(message).toContain('Rp 1.760.000');
  });

  it('parses PDF attendance tables and renders attendance dates in plain text and WhatsApp messages', () => {
    const tabLines = [
      'REKAP KEHADIRAN FASILITATOR',
      'SNT 16 Tebo · Periode November 2026 · Tahun Ajaran 2026/2027',
      '4. Kehadiran per Tanggal',
      'No\tTanggal\tJam\tProgram\tKelas / Kegiatan\tMateri / Topik\tCahyana Putra Pratama\tNico Indra Cahyono',
      '1\t6 Nov 2026\t08:00\tIntrakurikuler (KKA)\tKelas 7A\tModul 9\t–\tHadir',
      '2\t6 Nov 2026\t10:00\tIntrakurikuler (KKA)\tKelas 7B\tModul 9\t–\tHadir',
      '3\t6 Nov 2026\t14:00\tEkstrakurikuler Robotik\tEkskul Robotik\tProyek mini\tHadir\t–',
      '4\t13 Nov 2026\t08:00\tIntrakurikuler (KKA)\tKelas 7A\tModul 10',
      'Lanjutan materi\tHadir\t–',
    ];

    const parsed = parseAttendanceTableFromTabLines(tabLines);
    expect(parsed.bulan).toBe('2026-11');
    expect(parsed.facilitators).toHaveLength(2);

    const nico = parsed.facilitators.find((f) => f.namaPdf.includes('Nico'));
    expect(nico?.totalSesi).toBe(2);
    expect(nico?.days).toHaveLength(1);
    expect(nico?.days[0].tanggal).toBe('2026-11-06');
    expect(nico?.days[0].kelas).toEqual(['Kelas 7A', 'Kelas 7B']);

    const cahyana = parsed.facilitators.find((f) => f.namaPdf.includes('Cahyana'));
    expect(cahyana?.totalSesi).toBe(2);
    expect(cahyana?.days.map((d) => d.tanggal)).toEqual(['2026-11-06', '2026-11-13']);

    // Name matcher handles abbreviated & titled names
    const dbFasils = [
      { id: 'f1', namaLengkap: 'Muh. Hanifudin H, S.Pd' },
      { id: 'f2', namaLengkap: 'Nico Indra Cahyono, M.Kom.' },
    ];
    expect(matchFacilitatorFromPdfName('Muhammad Hanifudin Hammam', dbFasils)?.id).toBe('f1');
    expect(matchFacilitatorFromPdfName('Nico Indra Cahyono', dbFasils)?.id).toBe('f2');

    // Plain text & WhatsApp output include attendance dates
    const plainLines = formatAttendanceLinesPlain(nico!.days);
    expect(plainLines[0]).toContain('Detail Kehadiran Pembelajaran (1 hari hadir, 2 sesi):');
    expect(plainLines[1]).toBe('- 6 Nov 2026: Kelas 7A, Kelas 7B (2 sesi)');

    const waText = buildRekapWhatsAppMessage({
      bulan: '2026-11',
      totalJP: 8,
      totalHonor: 520000,
      totalTransport: 0,
      detailKehadiran: nico!.days,
      fasilitator: {
        namaLengkap: 'Nico Indra Cahyono, M.Kom.',
        lokasiSNT: 'Jambi - Kab. Tebo',
        bankName: 'BCA',
        bankAccount: '123456',
      },
    });
    expect(waText).toContain('Detail Kehadiran Pembelajaran (1 hari hadir, 2 sesi):');
    expect(waText).toContain('• 6 Nov 2026: Kelas 7A, Kelas 7B (2 sesi)');

    // Fallback to linked laporan dates when detailKehadiran is null
    const fallbackDays = resolveRekapAttendanceDays({
      laporan: [
        { date: '2026-10-02T00:00:00.000Z', tingkatSekolah: 'SMP', metodePelaksanaan: 'DARING', jumlahJPIntra: 8, jumlahJPEkstra: 0 },
      ],
    });
    expect(fallbackDays).toHaveLength(1);
    expect(fallbackDays[0].labelTanggal).toBe('2 Okt 2026');
  });
});
