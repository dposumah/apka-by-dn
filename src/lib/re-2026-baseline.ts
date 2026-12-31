export interface ReSchoolDetail {
  name: string;
  day?: string;
  students?: number;
  feePerSession?: number;
  amount: number;
  isYhb?: boolean;
  note?: string;
}

export interface ReStaffDetail {
  name: string;
  category: 'CORE_TEACHING' | 'FREELANCE' | 'PKL' | 'NON_TEACHING';
  amount: number;
  note?: string;
}

export interface ReOpexItem {
  key: string;
  label: string;
  monthlyAmount: number;
}

export interface ReMonthlyRecordInput {
  year: number;
  month: number;
  ekskulYhb: number;
  ekskulReguler: number;
  markas: number;
  holiday: number;
  lainnya: number;
  activeEkskulStudents: number;
  activeMarkasStudents: number;
  salaryCoreTeaching: number;
  salaryFreelance: number;
  salaryPkl: number;
  salaryNonTeaching: number;
  nonSalaryOpex: number;
  thrAmount: number;
  schoolDetailsJson?: ReSchoolDetail[];
  staffDetailsJson?: ReStaffDetail[];
  opexDetailsJson?: ReOpexItem[];
  isEstimated: boolean;
  auditNotes?: string | null;
}

export interface ReProjectionScenarioInput {
  name: string;
  targetYear: number;
  baseYear: number;
  isDefault: boolean;
  baseEkskulStudents: number;
  addEkskulStudents: number;
  revPerEkskulStudentYr: number;
  baseMarkasStudents: number;
  addMarkasStudents: number;
  revPerMarkasStudentYr: number;
  holidayRevenueYr: number;
  otherRevenueYr: number;
  includeNonTeachingPayroll: boolean;
  useHolidayPayrollDiscount: boolean;
  monthlyFixedCorePayroll: number;
  monthlyPklPayroll: number;
  monthlyNonTeachingPayroll: number;
  monthlyFreelanceBase: number;
  activeSchoolMonths: number;
  marginalEkskulCostRate: number;
  marginalMarkasCostRate: number;
  monthlyNonSalaryOpex: number;
  opexItemsJson: ReOpexItem[];
  thrPerPerson: number;
  thrRecipientCount: number;
  notes?: string | null;
}

export const DEFAULT_OPEX_ITEMS: ReOpexItem[] = [
  { key: 'sewa_markas', label: 'Sewa / Operasional Markas', monthlyAmount: 3_500_000 },
  { key: 'utilitas', label: 'Listrik, Air & Internet', monthlyAmount: 1_500_000 },
  { key: 'transport', label: 'Transportasi & BBM Lapangan', monthlyAmount: 1_500_000 },
  { key: 'kit_maintenance', label: 'Komponen Robot & Maintenance Kit', monthlyAmount: 2_000_000 },
  { key: 'marketing_admin', label: 'Marketing, Promosi & Admin Umum', monthlyAmount: 1_500_000 },
];

export const DEFAULT_MONTHLY_OPEX_TOTAL = DEFAULT_OPEX_ITEMS.reduce(
  (sum, item) => sum + item.monthlyAmount,
  0
);

/**
 * Audited 2026 baseline extracted directly from the 6 Robotic Explorer Excel files.
 * User-confirmed rules:
 * - January Ekskul uses Rp 50.991.000 (E24 value: Rp 28.295.000 school breakdown + Rp 22.696.000 Jan adjustment)
 * - October Salary corrected +Rp 1.500.000 (Indaka +Rp 1.000.000, Ridho +Rp 500.000) -> Rp 67.646.000
 * - December Salary editable with baseline estimate Rp 53.700.000 (6 core staff + 4 PKL + non-teaching, 0 freelance)
 * - Driver (Rp 5 jt) & ART (Rp 2,5-3,5 jt) remain included in operational payroll by default
 */
export const BASELINE_2026_RECORDS: ReMonthlyRecordInput[] = [
  {
    year: 2026,
    month: 1,
    ekskulYhb: 0,
    ekskulReguler: 50_991_000, // 28.295.000 rincian sekolah + 22.696.000 penyesuaian E24 (dikonfirmasi user)
    markas: 2_700_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 231,
    activeMarkasStudents: 5,
    salaryCoreTeaching: 27_258_000,
    salaryFreelance: 8_500_000,
    salaryPkl: 0,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes:
      'Pendapatan ekskul memakai nilai sel E24 Rp 50.991.000 sesuai konfirmasi (rincian sekolah E5:E22 Rp 28.295.000 + selisih penerimaan Januari Rp 22.696.000).',
    schoolDetailsJson: [
      { name: 'Sunshine School', day: 'SENIN', students: 14, feePerSession: 50000, amount: 2_100_000 },
      { name: 'TK Kinderfield Duren Sawit', day: 'SELASA', students: 9, feePerSession: 50000, amount: 900_000 },
      { name: 'SDS Kinderfield Duren Sawit 1-2', day: 'SELASA', students: 15, feePerSession: 50000, amount: 2_250_000 },
      { name: 'SDS Kinderfield Duren Sawit 3-5', day: 'SELASA', students: 13, feePerSession: 50000, amount: 1_975_000 },
      { name: 'SDI Nizamia Andalusia 1-2', day: 'SELASA', students: 19, feePerSession: 50000, amount: 2_850_000 },
      { name: 'SDI Nizamia Andalusia 3-4', day: 'SELASA', students: 15, feePerSession: 50000, amount: 2_250_000 },
      { name: 'SDI Nizamia Andalusia 5-6', day: 'SELASA', students: 2, feePerSession: 50000, amount: 300_000 },
      { name: 'TK Asisi (Kelas A & B)', day: 'RABU', students: 14, feePerSession: 42500, amount: 1_785_000 },
      { name: 'SD Asisi', day: 'RABU', students: 8, feePerSession: 42500, amount: 1_147_500 },
      { name: 'SDS Santa Ursula 1', day: 'KAMIS', students: 28, feePerSession: 37500, amount: 3_150_000 },
      { name: 'SDS Santa Ursula 2', day: 'KAMIS', students: 40, feePerSession: 37500, amount: 4_500_000 },
      { name: 'SDS Santa Ursula 3', day: 'KAMIS', students: 25, feePerSession: 37500, amount: 2_812_500 },
      { name: 'SDS Santa Ursula 5-6', day: 'KAMIS', students: 6, feePerSession: 37500, amount: 675_000 },
      { name: 'TK Kinderfield Q Big BSD', day: 'JUMAT', students: 3, feePerSession: 50000, amount: 300_000 },
      { name: 'SD Kinderfield Q Big BSD', day: 'JUMAT', students: 13, feePerSession: 50000, amount: 1_300_000 },
      {
        name: 'Penyesuaian / Penerimaan Lain Januari (Sel E24)',
        amount: 22_696_000,
        note: 'Selisih antara nilai teks E24 (Rp 50.991.000) dan sum rincian sekolah (Rp 28.295.000)',
      },
    ],
    staffDetailsJson: [
      { name: 'Staff Pengajar & Operasional (7 orang)', category: 'CORE_TEACHING', amount: 27_258_000 },
      { name: 'Freelance Pengajar (10 orang)', category: 'FREELANCE', amount: 8_500_000 },
      { name: 'Jully Tjindrawan (CEO)', category: 'NON_TEACHING', amount: 10_000_000 },
      { name: 'Hasan (Driver)', category: 'NON_TEACHING', amount: 5_000_000 },
      { name: 'Mba Ntin (ART)', category: 'NON_TEACHING', amount: 2_500_000 },
    ],
  },
  {
    year: 2026,
    month: 2,
    ekskulYhb: 50_820_000,
    ekskulReguler: 35_295_000,
    markas: 2_700_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 462,
    activeMarkasStudents: 5,
    salaryCoreTeaching: 27_805_500,
    salaryFreelance: 9_375_000,
    salaryPkl: 2_600_000,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Pembayaran termin 1/3 Yayasan Harapan Bangsa / Tunas Bangsa Semester 1 (231 murid x Rp 220.000).',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 231, amount: 50_820_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (16 kelas)', students: 231, amount: 35_295_000 },
    ],
    staffDetailsJson: [
      { name: 'Staff Pengajar & Operasional (7 orang)', category: 'CORE_TEACHING', amount: 27_805_500 },
      { name: 'Freelance Pengajar (11 orang)', category: 'FREELANCE', amount: 9_375_000 },
      { name: 'Magang / PKL (5 orang)', category: 'PKL', amount: 2_600_000 },
      { name: 'Manajemen, Driver & ART (Jully, Hasan, Mba Ntin)', category: 'NON_TEACHING', amount: 17_500_000 },
    ],
  },
  {
    year: 2026,
    month: 3,
    ekskulYhb: 50_820_000,
    ekskulReguler: 18_025_000,
    markas: 2_200_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 352,
    activeMarkasStudents: 4,
    salaryCoreTeaching: 27_144_000,
    salaryFreelance: 4_750_000,
    salaryPkl: 2_600_000,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Libur sebagian sekolah hari Selasa (Kinderfield Duren Sawit, Lazuardi, Nizamia).',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 231, amount: 50_820_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (9 kelas aktif)', students: 121, amount: 18_025_000 },
    ],
  },
  {
    year: 2026,
    month: 4,
    ekskulYhb: 50_820_000,
    ekskulReguler: 37_050_000,
    markas: 2_200_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 462,
    activeMarkasStudents: 4,
    salaryCoreTeaching: 30_750_000,
    salaryFreelance: 13_250_000,
    salaryPkl: 250_000,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Puncak aktivitas Semester 1 seluruh 17 sekolah aktif.',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 231, amount: 50_820_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (16 kelas)', students: 231, amount: 37_050_000 },
    ],
  },
  {
    year: 2026,
    month: 5,
    ekskulYhb: 0,
    ekskulReguler: 16_892_500,
    markas: 2_200_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 132,
    activeMarkasStudents: 4,
    salaryCoreTeaching: 31_838_000,
    salaryFreelance: 7_750_000,
    salaryPkl: 125_000,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Kontrak Semester 1 YHB & Santa Ursula selesai pada April; bulan transisi menuju libur kenaikan kelas.',
  },
  {
    year: 2026,
    month: 6,
    ekskulYhb: 0,
    ekskulReguler: 1_800_000,
    markas: 2_200_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 23,
    activeMarkasStudents: 4,
    salaryCoreTeaching: 20_957_000,
    salaryFreelance: 2_250_000,
    salaryPkl: 0,
    salaryNonTeaching: 12_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Bulan libur sekolah; penyesuaian gaji core staff ~50%, Jully Rp 0, tambahan Bekti Dwi Hastuti Rp 5.000.000.',
  },
  {
    year: 2026,
    month: 7,
    ekskulYhb: 0,
    ekskulReguler: 0,
    markas: 3_245_000,
    holiday: 0,
    lainnya: 11_900_000,
    activeEkskulStudents: 0,
    activeMarkasStudents: 6,
    salaryCoreTeaching: 18_504_000,
    salaryFreelance: 2_450_000,
    salaryPkl: 0,
    salaryNonTeaching: 17_500_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes:
      'Tambahan di luar subtotal Markas: Pelatihan & pembelian Leanbot Declan Rp 10.500.000 + Paket Robotic 8x Rp 1.400.000. Fathan bayar paket 9 bln Rp 4 jt (diakrual Rp 445.000/bln).',
  },
  {
    year: 2026,
    month: 8,
    ekskulYhb: 58_250_000,
    ekskulReguler: 35_142_500,
    markas: 5_030_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 530,
    activeMarkasStudents: 9,
    salaryCoreTeaching: 24_017_000,
    salaryFreelance: 11_175_000,
    salaryPkl: 1_600_000,
    salaryNonTeaching: 20_000_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Semester 2 dimulai: YHB naik +14,6% (Rp 58,25 jt/bln), tambah TK Kinderfield Sunter, SMP Nizamia, Dharma Bangsa.',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 265, amount: 58_250_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (16 kelas aktif)', students: 265, amount: 35_142_500 },
    ],
    staffDetailsJson: [
      { name: 'Sus Tini (Staff)', category: 'CORE_TEACHING', amount: 4_500_000 },
      { name: 'Suharmin (Staff)', category: 'CORE_TEACHING', amount: 4_000_000 },
      { name: 'Lietju Susanty (Staff)', category: 'CORE_TEACHING', amount: 5_060_000 },
      { name: 'Nabil Ismatulloh (Staff + Kost)', category: 'CORE_TEACHING', amount: 5_857_000 },
      { name: 'Agung Ramadhan (Training)', category: 'CORE_TEACHING', amount: 2_500_000 },
      { name: 'Putri Febrianti (Training)', category: 'CORE_TEACHING', amount: 2_100_000 },
      { name: 'Freelance Pengajar (11 orang)', category: 'FREELANCE', amount: 11_175_000 },
      { name: 'PKL / Magang (4 orang)', category: 'PKL', amount: 1_600_000 },
      { name: 'Blessha Cherise Limbrawan', category: 'NON_TEACHING', amount: 2_500_000 },
      { name: 'Jully Tjindrawan (CEO)', category: 'NON_TEACHING', amount: 10_000_000 },
      { name: 'Hasan (Driver)', category: 'NON_TEACHING', amount: 5_000_000 },
      { name: 'Mba Ntin (ART)', category: 'NON_TEACHING', amount: 2_500_000 },
    ],
  },
  {
    year: 2026,
    month: 9,
    ekskulYhb: 58_250_000,
    ekskulReguler: 49_517_500,
    markas: 5_480_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 585,
    activeMarkasStudents: 10,
    salaryCoreTeaching: 38_283_000,
    salaryFreelance: 10_675_000,
    salaryPkl: 1_600_000,
    salaryNonTeaching: 21_000_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Puncak beban gaji (Rp 71,56 jt) karena 4 trainer penuh (Wisnu, Agung, Putri, Ananka) dan ART Mba Atik Rp 3,5 jt.',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 265, amount: 58_250_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (19 kelas aktif)', students: 320, amount: 49_517_500 },
    ],
  },
  {
    year: 2026,
    month: 10,
    ekskulYhb: 58_250_000,
    ekskulReguler: 53_830_000,
    markas: 5_480_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 590,
    activeMarkasStudents: 10,
    salaryCoreTeaching: 32_996_000,
    salaryFreelance: 12_050_000, // 10.550.000 tercatat + 1.000.000 Indaka + 500.000 Ridho
    salaryPkl: 1_600_000,
    salaryNonTeaching: 21_000_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes:
      'Gaji Oktober dikoreksi +Rp 1.500.000 dari versi transfer Excel (Rp 66.146.000 -> Rp 67.646.000): baris Indaka Ramadan 8 hari x Rp 125.000 kosong (Rp 1.000.000) dan M. Ridho salah referensi J98 bukan J100 (kurang Rp 500.000).',
    schoolDetailsJson: [
      { name: 'Yayasan Harapan Bangsa / Tunas Bangsa', students: 265, amount: 58_250_000, isYhb: true },
      { name: 'Sekolah Ekskul Reguler (18 kelas aktif)', students: 325, amount: 53_830_000 },
    ],
  },
  {
    year: 2026,
    month: 11,
    ekskulYhb: 0,
    ekskulReguler: 48_005_000,
    markas: 4_780_000,
    holiday: 0,
    lainnya: 0,
    activeEkskulStudents: 320,
    activeMarkasStudents: 9,
    salaryCoreTeaching: 31_100_000,
    salaryFreelance: 8_275_000,
    salaryPkl: 1_600_000,
    salaryNonTeaching: 21_000_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: false,
    auditNotes: 'Termin 3/3 YHB selesai di Oktober. Struktur tim steady-state: 6 staff tetap/training, 4 PKL, 4 manajemen/non-pengajar, 10 freelance.',
    staffDetailsJson: [
      { name: 'Sus Tini (Staff)', category: 'CORE_TEACHING', amount: 4_500_000 },
      { name: 'Suharmin (Staff)', category: 'CORE_TEACHING', amount: 4_000_000 },
      { name: 'Lietju Susanty (Staff)', category: 'CORE_TEACHING', amount: 5_150_000 },
      { name: 'Nabil Ismatulloh (Staff + Kost)', category: 'CORE_TEACHING', amount: 5_950_000 },
      { name: 'Wisnu Budi Prasetyo (Training)', category: 'CORE_TEACHING', amount: 5_500_000 },
      { name: 'Agung Ramadhan (Training)', category: 'CORE_TEACHING', amount: 6_000_000 },
      { name: 'Freelance Pengajar (10 orang)', category: 'FREELANCE', amount: 8_275_000 },
      { name: 'PKL / Magang (4 orang)', category: 'PKL', amount: 1_600_000 },
      { name: 'Blessha Cherise Limbrawan', category: 'NON_TEACHING', amount: 2_500_000 },
      { name: 'Jully Tjindrawan (CEO)', category: 'NON_TEACHING', amount: 10_000_000 },
      { name: 'Hasan (Driver)', category: 'NON_TEACHING', amount: 5_000_000 },
      { name: 'Mba Atik (ART)', category: 'NON_TEACHING', amount: 3_500_000 },
    ],
  },
  {
    year: 2026,
    month: 12,
    ekskulYhb: 0,
    ekskulReguler: 2_645_000,
    markas: 3_780_000,
    holiday: 4_500_000,
    lainnya: 0,
    activeEkskulStudents: 35,
    activeMarkasStudents: 7,
    salaryCoreTeaching: 31_100_000,
    salaryFreelance: 0,
    salaryPkl: 1_600_000,
    salaryNonTeaching: 21_000_000,
    nonSalaryOpex: 0,
    thrAmount: 0,
    isEstimated: true,
    auditNotes:
      'File gaji Desember 2026 belum tersedia. Default memakai estimasi base fixed Rp 53.700.000 (6 staff tetap/training + 4 PKL + manajemen/driver/ART, tanpa freelance). Klik Edit Bulan atau Impor Excel untuk memperbarui angka aktual.',
    schoolDetailsJson: [
      { name: 'Sunshine School', day: 'SENIN', amount: 1_200_000 },
      { name: 'TK Asisi (Kelas A & B)', day: 'RABU', amount: 977_500 },
      { name: 'SD Asisi 1-2', day: 'RABU', amount: 467_500 },
      { name: 'Holiday Program Desember (8 peserta)', amount: 4_500_000, note: 'GameDev, C++, Solar Robot, Coding' },
    ],
  },
];

export const DEFAULT_2027_SCENARIOS: ReProjectionScenarioInput[] = [
  {
    name: 'Konservatif (Jaga Aman)',
    targetYear: 2027,
    baseYear: 2026,
    isDefault: false,
    baseEkskulStudents: 590,
    addEkskulStudents: 60,
    revPerEkskulStudentYr: 1_250_000,
    baseMarkasStudents: 10,
    addMarkasStudents: 5,
    revPerMarkasStudentYr: 5_750_000,
    holidayRevenueYr: 9_000_000,
    otherRevenueYr: 11_900_000,
    includeNonTeachingPayroll: true,
    useHolidayPayrollDiscount: false,
    monthlyFixedCorePayroll: 31_100_000,
    monthlyPklPayroll: 1_600_000,
    monthlyNonTeachingPayroll: 21_000_000,
    monthlyFreelanceBase: 10_000_000,
    activeSchoolMonths: 9,
    marginalEkskulCostRate: 0.15,
    marginalMarkasCostRate: 0.10,
    monthlyNonSalaryOpex: DEFAULT_MONTHLY_OPEX_TOTAL,
    opexItemsJson: DEFAULT_OPEX_ITEMS,
    thrPerPerson: 1_000_000,
    thrRecipientCount: 14,
    notes: 'Pertahankan seluruh sekolah Semester 2 2026 + tambah 1-2 sekolah (+60 murid ekskul) dan +5 murid Markas.',
  },
  {
    name: 'Moderat (Rekomendasi)',
    targetYear: 2027,
    baseYear: 2026,
    isDefault: true,
    baseEkskulStudents: 590,
    addEkskulStudents: 120,
    revPerEkskulStudentYr: 1_250_000,
    baseMarkasStudents: 10,
    addMarkasStudents: 10,
    revPerMarkasStudentYr: 5_750_000,
    holidayRevenueYr: 18_000_000,
    otherRevenueYr: 11_900_000,
    includeNonTeachingPayroll: true,
    useHolidayPayrollDiscount: false,
    monthlyFixedCorePayroll: 31_100_000,
    monthlyPklPayroll: 1_600_000,
    monthlyNonTeachingPayroll: 21_000_000,
    monthlyFreelanceBase: 10_000_000,
    activeSchoolMonths: 9,
    marginalEkskulCostRate: 0.15,
    marginalMarkasCostRate: 0.10,
    monthlyNonSalaryOpex: DEFAULT_MONTHLY_OPEX_TOTAL,
    opexItemsJson: DEFAULT_OPEX_ITEMS,
    thrPerPerson: 1_000_000,
    thrRecipientCount: 14,
    notes: 'Target utama 2027: tambah 3-4 sekolah (+120 murid ekskul), gandakan Markas (10 -> 20 murid), dan optimalkan Holiday 2x/tahun.',
  },
  {
    name: 'Optimistis (Ekspansi)',
    targetYear: 2027,
    baseYear: 2026,
    isDefault: false,
    baseEkskulStudents: 590,
    addEkskulStudents: 210,
    revPerEkskulStudentYr: 1_250_000,
    baseMarkasStudents: 10,
    addMarkasStudents: 20,
    revPerMarkasStudentYr: 5_750_000,
    holidayRevenueYr: 30_000_000,
    otherRevenueYr: 15_000_000,
    includeNonTeachingPayroll: true,
    useHolidayPayrollDiscount: false,
    monthlyFixedCorePayroll: 31_100_000,
    monthlyPklPayroll: 1_600_000,
    monthlyNonTeachingPayroll: 21_000_000,
    monthlyFreelanceBase: 10_000_000,
    activeSchoolMonths: 9,
    marginalEkskulCostRate: 0.15,
    marginalMarkasCostRate: 0.10,
    monthlyNonSalaryOpex: DEFAULT_MONTHLY_OPEX_TOTAL,
    opexItemsJson: DEFAULT_OPEX_ITEMS,
    thrPerPerson: 1_000_000,
    thrRecipientCount: 24,
    notes: 'Ekspansi +6-7 sekolah baru (+210 murid ekskul), 30 murid Markas, dan THR untuk seluruh 24 personel termasuk freelance.',
  },
];
