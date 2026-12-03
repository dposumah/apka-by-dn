import { describe, it, expect } from 'vitest';
import {
  classifyRabCategory,
  detectSntLocationLabel,
  isPrimaryRabCategory,
  isUnbudgetedRabCategory,
  isIotRabCategory,
} from '@/lib/snt-rab-scope';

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
});
