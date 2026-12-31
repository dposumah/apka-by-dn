import { describe, it, expect } from "vitest";
import { formatBkuAlignedUraian } from "../lib/snt-rab-scope";
import {
  BLANK_SIGNATURE_LINE,
  buildDraftFromDriveMockupPreset,
  buildMonthlyFacilitatorHonorReceipt,
  buildMonthlyKorwilSlipHonorariumInputs,
  buildMonthlyPersonnelDraft,
  buildMonthlyRabUnitHonorReceipt,
  buildMonthlyTenagaAdminSlipHonorariumInputs,
  buildSntLocationGroupTitle,
  computeTarget80Strategy,
  detectItemMonthKey,
  DRIVE_MOCKUP_PRESETS,
  expandDraftIntoMonthlySlices,
  extractRecipientFromUraian,
  getDefaultBastHddDraft,
  getDefaultGenericEvidenceDraft,
  getDefaultSewaRumahDraft,
  getHonorTimPresetByRabCode,
  groupEvidenceItemsBySntLocation,
  groupPerjadinItemsByExecutionDate,
  isPerjadinKorwilPos,
  isSntLocationGroupedPos,
  matchGenericSpjRecordedExpenses,
  pickPrimaryWilayah2Facilitator,
  resolveEvidenceItemLocation,
  resolveRecipientDisplay,
  SNT_RAB_HONOR_FASIL_UNIT_PRICE,
  SNT_RAB_TENAGA_ADMIN_UNIT_PRICE,
} from "../lib/snt-evidence-docs";
import {
  computeKwitansiTaxBreakdown,
  renderMaleoTandaTerimaHtml,
  renderModernInvoiceHtml,
  renderModernKuitansiHtml,
  renderSlipHonorariumPdfDocumentHtml,
  resolveMaleoBkuTaxRule,
} from "../lib/snt-brand-kop";
import { renderStandaloneKwitansiPdfHtml } from "../lib/snt-report-pdf";
import {
  buildBastHddPagesHtml,
  buildSewaRumahContractPageHtml,
  getRoboticPackageKeyForRabCode,
  RE_PACKAGE_INVOICE_PRESETS,
  renderBastHddPdfHtml,
  renderGenericEvidencePdfHtml,
  renderMonthlyFacilitatorHonorPdfHtml,
  renderRoboticPackageInvoicePdfHtml,
  renderSewaRumahPdfHtml,
  resolveDigitalSignatureUrl,
} from "../lib/snt-evidence-pdf";
import {
  buildBkuPelaporanLineItems,
  buildDefaultRabPosDraft,
  buildRealExpenseLineItems,
  buildTahap1RabPosDraft,
  isActualTicketTransportPos,
  isKorwilRealExpensePos,
  normalizeRabPosCode,
  RAB_POS_CATALOG,
} from "../lib/snt-rab-pos-catalog";
import {
  computeRabRealizationSummary,
  getDefaultSntReportProfile,
  SntFasilitatorRecord,
  SntRabCategoryRecord,
  SntRekapRecord,
} from "../lib/snt-report-templates";

describe("snt-evidence-docs & target > 80% strategy", () => {
  it("computes monthly facilitator honor receipts using actual unit rate per JP", () => {
    const rekaps: SntRekapRecord[] = [
      {
        id: "r1",
        bulan: "2026-10",
        status: "APPROVED",
        totalHonor: 3120000,
        totalTransport: 800000,
        totalJP: 48,
        totalJPIntra: 32,
        totalJPEkstra: 16,
        jumlahSesi: 4,
        fasilitatorId: "f1",
        fasilitator: { namaLengkap: "Dr. Ir. Almido H. Ginting", lokasiSNT: "NTT - Kab. Kupang" },
      },
      {
        id: "r2",
        bulan: "2026-10",
        status: "APPROVED",
        totalHonor: 6796741,
        totalTransport: 0,
        totalJP: 48,
        totalJPIntra: 32,
        totalJPEkstra: 16,
        jumlahSesi: 4,
        fasilitatorId: "f2",
        fasilitator: { namaLengkap: "Muh. Hanifudin H, S.Pd", lokasiSNT: "Maluku Utara - Tidore" },
      },
      {
        id: "r3",
        bulan: "2026-09",
        status: "APPROVED",
        totalHonor: 1560000,
        totalTransport: 360000,
        totalJP: 24,
        totalJPIntra: 24,
        totalJPEkstra: 0,
        jumlahSesi: 3,
        fasilitatorId: "f3",
        fasilitator: { namaLengkap: "Chindra Saputra", lokasiSNT: "Jambi - Tanjabtim" },
      },
    ];

    const oct = buildMonthlyFacilitatorHonorReceipt(rekaps, "2026-10");
    expect(oct.rows).toHaveLength(2);
    expect(oct.totalHonor).toBe(9916741);
    expect(oct.totalTransport).toBe(800000);
    expect(oct.rows.find((r) => r.id === "r1")?.hargaSatuanReal).toBe(65000);
    expect(oct.rows.find((r) => r.id === "r2")?.hargaSatuanReal).toBe(141599);

    const html = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: oct,
      profile: getDefaultSntReportProfile(),
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeIndividualKwitansi: true,
    });
    expect(html).toContain("TANDA TERIMA");
    expect(html).toContain("Kepada Yth.");
    expect(html).toContain("Diterima Oleh,");
    expect(html).toContain("Dr. Ir. Almido H. Ginting");
    expect(html).toMatch(/Rp\s+65\.000/);
    expect(html).not.toContain("Info Transport");
  });

  it("renders blank recipient lines by default and supports manual override on Kontrak Sewa & Kwitansi Bulanan", () => {
    expect(resolveRecipientDisplay("BLANK", "Budi")).toBe(BLANK_SIGNATURE_LINE);
    expect(resolveRecipientDisplay("MANUAL", "Pak Hendra")).toBe("Pak Hendra");
    expect(resolveRecipientDisplay("MANUAL", "")).toBe(BLANK_SIGNATURE_LINE);

    const sewa = getDefaultSewaRumahDraft();
    const blankHtml = renderSewaRumahPdfHtml({
      draft: sewa,
      profile: getDefaultSntReportProfile(),
      includeMonthlyKwitansi: true,
    });
    expect(blankHtml).toContain("SURAT PERJANJIAN SEWA MENYEWA RUMAH / KOST");
    expect(blankHtml).toContain(BLANK_SIGNATURE_LINE);
    expect(blankHtml).toContain("Periode September 2026");
    expect(blankHtml).toContain("Periode Desember 2026");

    const manualHtml = renderSewaRumahPdfHtml({
      draft: { ...sewa, recipientMode: "MANUAL", namaPemilik: "H. Abdullah", namaFasilitator: "Muliyadi" },
      profile: getDefaultSntReportProfile(),
      includeMonthlyKwitansi: false,
    });
    expect(manualHtml).toContain("H. Abdullah");
    expect(manualHtml).toContain("Muliyadi");
  });

  it("computes >80% RAB strategy gap and renders generic evidence PDF with kwitansi slips", () => {
    const cats: SntRabCategoryRecord[] = [
      {
        id: "a",
        name: "A. BIAYA PERSONEL",
        items: [
          { id: "i2", code: "2", name: "Tim Program Koding KA Robotika", totalBudget: 133333334, expenses: [] },
          {
            id: "i4",
            code: "4",
            name: "Fasilitator Koding & KA",
            totalBudget: 137517024,
            expenses: [{ id: "e1", rabItemId: "i4", amount: 36436741, description: "Honor", date: "2026-10-31", status: "APPROVED" }],
          },
        ],
      },
      {
        id: "b",
        name: "B. BIAYA NONPERSONEL",
        items: [
          { id: "i6a", code: "6a", name: "Pembinaan Kompetisi Coding & Robotika", totalBudget: 126000000, expenses: [] },
          { id: "i6b", code: "6b", name: "Biaya Transport Lokal Kompetisi", totalBudget: 27000000, expenses: [] },
        ],
      },
    ];

    const summary = computeRabRealizationSummary(cats, { includePpn11: false });
    const strategy = computeTarget80Strategy(summary);

    expect(strategy.target80Amount).toBe(Math.ceil(summary.subtotalOfficialBudget * 0.8));
    expect(strategy.gapTo80).toBeGreaterThan(0);
    expect(strategy.recommendedPct).toBeGreaterThan(80);
    expect(strategy.internalDeliverablePotential).toBe(133333334 + 126000000);

    const draft = getDefaultGenericEvidenceDraft("PEMBINAAN_KOMPETISI", "Yayasan Maleo Talenta Cendekia");
    const html = renderGenericEvidencePdfHtml({
      type: "PEMBINAAN_KOMPETISI",
      draft,
      profile: getDefaultSntReportProfile(),
      includeKwitansiSlips: true,
    });
    expect(html).toContain("Pembinaan Kompetisi Coding");
    expect(html).toContain("KWITANSI");
    expect(html).toContain(BLANK_SIGNATURE_LINE);
  });

  it("builds RAB unit rate Rp5.729.876/location for facilitators (blank on 2-fasil locations, selectable per row) and Tenaga Administrasi A.5", () => {
    const fasilitators: SntFasilitatorRecord[] = [
      { id: "f1", namaLengkap: "Muliyadi, S.Kom., M.Cs.", lokasiSNT: "Sulawesi Tenggara - Kab. Buton Tengah", npwpNik: "7404010101880001", bankName: "BRI", bankAccount: "111222333" },
      { id: "f2", namaLengkap: "Rando, S.Kom., M.Eng.", lokasiSNT: "Sulawesi Tenggara - Kab. Buton Tengah", npwpNik: "7404010101890002", bankName: "Mandiri", bankAccount: "444555666" },
      { id: "f3", namaLengkap: "Muh. Hanifudin H, S.Pd", lokasiSNT: "Maluku Utara - Kota Tidore Kepulauan", npwpNik: "8201010101900003", bankName: "BNI", bankAccount: "777888999" },
    ];
    const rekaps: SntRekapRecord[] = [
      {
        id: "rk-tidore",
        bulan: "2026-10",
        status: "APPROVED",
        totalHonor: 6796741,
        totalTransport: 0,
        totalJP: 48,
        totalJPIntra: 32,
        totalJPEkstra: 16,
        jumlahSesi: 4,
        fasilitatorId: "f3",
        fasilitator: { namaLengkap: "Muh. Hanifudin H, S.Pd", lokasiSNT: "Maluku Utara - Kota Tidore Kepulauan" },
      },
    ];

    const sheet = buildMonthlyRabUnitHonorReceipt("2026-10", rekaps, fasilitators);
    expect(sheet.pricingMode).toBe("RAB_SATUAN");
    expect(sheet.rows).toHaveLength(6);
    expect(sheet.totalHonor).toBe(SNT_RAB_HONOR_FASIL_UNIT_PRICE * 6);
    expect(sheet.totalHonor).toBe(34379256);

    // 5 lokasi multi-fasil kosong default; Tidore 1 fasil terisi dari rekap
    const buton = sheet.rows.find((r) => r.locationId === "buton-tengah");
    const tidore = sheet.rows.find((r) => r.locationId === "tidore");
    expect(buton?.nama).toBe("");
    expect(buton?.hargaSatuanReal).toBe(5729876);
    expect(tidore?.nama).toBe("Muh. Hanifudin H, S.Pd");

    // Simulasi user memilih 1 nama fasil untuk Buton Tengah dari dropdown, sementara Kupang tetap kosong
    const customSheet = {
      ...sheet,
      rows: sheet.rows.map((r) =>
        r.locationId === "buton-tengah" ? { ...r, nama: "Rando, S.Kom., M.Eng." } : r
      ),
    };
    const html = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: customSheet,
      profile: getDefaultSntReportProfile(),
      fasilitators,
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeIndividualKwitansi: true,
    });
    expect(html).toMatch(/Rp\s+5\.729\.876/);
    expect(html).toContain("Rando, S.Kom., M.Eng.");
    expect(html).toContain("Muh. Hanifudin H, S.Pd");
    expect(html).toContain(BLANK_SIGNATURE_LINE); // Kupang, Tebo, Tanjabtim, Minahasa Utara tetap kosong
    expect(html).not.toContain("POS RAB A.4");
    expect(html).not.toContain("TEMPLATE 13 BUKTI WAJIB");
    expect(html).not.toContain("Harga Satuan RAB");
    expect(html).not.toContain("Pos RAB A.4");
    expect(html).not.toContain("Fasilitator Penerima");
    expect(html).toContain("SLIP HONORARIUM");
    expect(html).toContain("7404010101890002"); // NPWP/NIK Rando dari profil fasil
    expect(html).not.toContain("Mandiri — 444555666"); // Nomor rekening dikosongkan pada Slip Honorarium
    expect(html).toContain("8201010101900003"); // NPWP/NIK Hanif dari profil fasil
    expect(html).toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
    expect(html).toContain("Fasilitator KKA — Lokasi SNT Kab. Buton Tengah");
    expect(html).toContain("KKA Sekolah Nasional Terintegrasi Tahun 2026");

    // Preset Tenaga Administrasi Pos A.5 = 3,5 bulan × Rp5.729.876 = Rp20.054.566 (Sep–Nov 1 bln, Des 0,5 bln)
    const adminPreset = getHonorTimPresetByRabCode("5");
    expect(adminPreset).toHaveLength(4);
    expect(adminPreset.every((it) => it.hargaSatuan === SNT_RAB_TENAGA_ADMIN_UNIT_PRICE)).toBe(true);
    expect(adminPreset[3].volume).toBe(0.5);
    expect(adminPreset[3].nominal).toBe(2864938);
    expect(adminPreset.reduce((s, it) => s + it.nominal, 0)).toBe(20054566);
  });

  it("separates REAL vs PELAPORAN_SMART vs PELAPORAN_ONLY without double counting and computes variance", () => {
    const cats: SntRabCategoryRecord[] = [
      {
        id: "a",
        name: "A. BIAYA PERSONEL",
        items: [
          {
            id: "a4",
            code: "4",
            name: "Fasilitator Koding & KA",
            totalBudget: 137517024,
            expenses: [
              { id: "r-1", rabItemId: "a4", amount: 22396741, description: "Real 2 fasil/lokasi", date: "2026-10-31", status: "APPROVED", realizationType: "REAL" },
              { id: "p-1", rabItemId: "a4", amount: 34379256, description: "Pelaporan 6x5.729.876", date: "2026-10-31", status: "APPROVED", realizationType: "PELAPORAN" },
            ],
          },
        ],
      },
      {
        id: "b",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "b4b",
            code: "4b",
            name: "Sertifikasi STEM.org",
            totalBudget: 24000000,
            expenses: [
              { id: "r-2", rabItemId: "b4b", amount: 22000000, description: "Invoice STEM.org", date: "2026-10-15", status: "APPROVED", realizationType: "REAL" },
            ],
          },
        ],
      },
    ];

    const realSummary = computeRabRealizationSummary(cats, { includePpn11: false, basis: "REAL" });
    expect(realSummary.subtotalOfficialRealizedTotal).toBe(22396741 + 22000000);
    expect(realSummary.realTxCount).toBe(2);
    expect(realSummary.pelaporanTxCount).toBe(1);

    // PELAPORAN_SMART: pakai PELAPORAN pada A.4 (34.379.256, bukan dobel!), fallback ke REAL pada B.4b (22.000.000)
    const smartSummary = computeRabRealizationSummary(cats, { includePpn11: false, basis: "PELAPORAN_SMART" });
    expect(smartSummary.subtotalOfficialRealizedTotal).toBe(34379256 + 22000000);
    expect(smartSummary.subtotalOfficialRealizedReal).toBe(22396741 + 22000000);
    expect(smartSummary.subtotalOfficialRealizedTemplate).toBe(34379256 + 22000000);
    expect(smartSummary.varianceOfficialRealVsTemplate).toBe(34379256 - 22396741);

    const pelaporanOnly = computeRabRealizationSummary(cats, { includePpn11: false, basis: "PELAPORAN_ONLY" });
    expect(pelaporanOnly.subtotalOfficialRealizedTotal).toBe(34379256);

    // Khusus Pos B.3b (Bantuan Sewa Rumah): tidak pernah fallback ke REAL maupun menggabungkan REAL + PELAPORAN
    const catsB3bRealOnly: SntRabCategoryRecord[] = [
      {
        id: "b",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "b3b",
            code: "3b",
            name: "Bantuan Sewa Rumah Fasilitator",
            totalBudget: 48000000,
            expenses: [
              { id: "r-3b", rabItemId: "b3b", amount: 6402940, description: "Kas riil kost", date: "2026-09-15", status: "APPROVED", realizationType: "REAL" },
            ],
          },
        ],
      },
    ];
    const b3bSmartWithoutPelaporan = computeRabRealizationSummary(catsB3bRealOnly, {
      includePpn11: false,
      basis: "PELAPORAN_SMART",
    });
    expect(b3bSmartWithoutPelaporan.subtotalOfficialRealizedTotal).toBe(0);
    expect(b3bSmartWithoutPelaporan.subtotalOfficialRealizedTemplate).toBe(0);
    expect(b3bSmartWithoutPelaporan.subtotalOfficialRealizedReal).toBe(6402940);
  });

  it("renders all 10 Tahap I / Drive mockup presets with dual-tone LPD & Robotic Explorer kop, modern Invoice, Kuitansi, and PPh honor table without MOCKUP watermark", () => {
    expect(DRIVE_MOCKUP_PRESETS).toHaveLength(10);
    const profile = getDefaultSntReportProfile();

    // Sinkronisasi angka Tabel 1 Simulasi 80%
    expect(buildDraftFromDriveMockupPreset("LPD_B1", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(3080000);
    expect(buildDraftFromDriveMockupPreset("RE_B4A", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(17600000);
    expect(buildDraftFromDriveMockupPreset("TIM_A2", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(112941177);
    expect(buildDraftFromDriveMockupPreset("MALEO_B5", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(84480000);
    expect(buildDraftFromDriveMockupPreset("B7A_ATK", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(24268320);
    expect(buildDraftFromDriveMockupPreset("B7C_HDD", profile).items.reduce((s, it) => s + it.nominal, 0)).toBe(18000000);
    expect(getDefaultGenericEvidenceDraft("TRANSPORT_KOMPETISI", "Yayasan Maleo").items.reduce((s, it) => s + it.nominal, 0)).toBe(21600000);

    // LPD 1 (A.3): Invoice + Kuitansi Kop LPD
    const lpdA3 = buildDraftFromDriveMockupPreset("LPD_A3", profile);
    const lpdHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: lpdA3,
      profile,
      includeKwitansiSlips: true,
    });
    expect(lpdHtml).toContain("/logo-lpd.png");
    expect(lpdHtml).toContain("LPD JULLY TJINDRAWAN ROBOTIK");
    expect(lpdHtml).toContain("INVOICE");
    expect(lpdHtml).toContain("SLIP HONORARIUM");
    expect(lpdHtml).toContain("Galvin Amaris Limbrawan");
    expect(lpdHtml).toContain("INV/LPD/SNT-W2/001/XI/2026");
    expect(lpdHtml).not.toContain("Tempel materai Rp10.000");
    expect(lpdHtml).not.toContain("Direktur, LPD Jully Tjindrawan Robotik");
    expect(lpdHtml).not.toContain("MOCKUP");

    // RE 3 (B.6a): Daftar Tanda Terima (dengan PPh %) + 6 Kuitansi Kop Robotic Explorer
    const reB6a = buildDraftFromDriveMockupPreset("RE_B6A", profile);
    expect(reB6a.items).toHaveLength(6);
    expect(reB6a.items.reduce((s, it) => s + it.nominal, 0)).toBe(100800000);
    const reHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: reB6a,
      profile,
      includeKwitansiSlips: true,
    });
    expect(reHtml).toContain("/logo-robotic-explorer.png");
    expect(reHtml).toContain("ROBOTIC EXPLORER");
    expect(reHtml).toContain("DAFTAR TANDA TERIMA HONORARIUM");
    expect(reHtml).toContain("Diterima (Neto)");
    expect(reHtml).toContain("SNT 17 Tanjung Jabung Timur");
    expect(reHtml).not.toContain("MOCKUP");
  });

  it("supports per-month Invoice, Daftar Tanda Terima, and Kuitansi printing for A.3, A.4, and A.5", () => {
    const profile = getDefaultSntReportProfile();

    // A.3 (3,5 bulan RAB = 12+12+12+6 = 42 jam × Rp900.000 = Rp37.800.000) & split per bulan
    const a3Draft = buildMonthlyPersonnelDraft("3", "RAB_4_BULAN", profile);
    expect(a3Draft.items).toHaveLength(4);
    expect(a3Draft.items.reduce((s, it) => s + it.nominal, 0)).toBe(37800000);
    expect(a3Draft.items[3].volume).toBe(6);
    expect(a3Draft.items[3].nominal).toBe(5400000);
    const korwilSlips = buildMonthlyKorwilSlipHonorariumInputs(profile, "maleo");
    expect(korwilSlips).toHaveLength(4);
    expect(korwilSlips.reduce((s, sl) => s + sl.components[0].pendapatan, 0)).toBe(37800000);
    expect(korwilSlips[0].kegiatan).toBe("KKA Sekolah Nasional Terintegrasi Tahun 2026");
    expect(korwilSlips[0].disiapkanOleh).toBe("Galvin Amaris Limbrawan");
    const a3Slices = expandDraftIntoMonthlySlices(a3Draft, "SPLIT_EACH_MONTH");
    expect(a3Slices).toHaveLength(4);
    expect(a3Slices[1].periodeLabel).toBe("Oktober 2026");

    const a3OctOnly = expandDraftIntoMonthlySlices(a3Draft, "2026-10");
    expect(a3OctOnly).toHaveLength(1);
    const a3OctHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: { ...a3Draft, monthlyPrintFilter: "2026-10" },
      profile,
      includeKwitansiSlips: true,
    });
    expect(a3OctHtml).toContain("INVOICE");
    expect(a3OctHtml).toContain("SLIP HONORARIUM");
    expect(a3OctHtml).toContain("Galvin Amaris Limbrawan");
    expect(a3OctHtml).toContain("Oktober 2026");
    expect(a3OctHtml).toContain("INV/LPD/SNT-W2-A3/002/X/2026");

    // A.5 (3,5 bulan RAB = Sep–Nov 1 bln @Rp5.729.876 + Des 0,5 bln Rp2.864.938 = Rp20.054.566 & 3 bulan LPD = Rp9.987.397)
    const a5Rab = buildMonthlyPersonnelDraft("5", "RAB_4_BULAN", profile);
    expect(a5Rab.items).toHaveLength(4);
    expect(a5Rab.items[3].volume).toBe(0.5);
    expect(a5Rab.items[3].nominal).toBe(2864938);
    expect(a5Rab.items.reduce((s, it) => s + it.nominal, 0)).toBe(20054566);
    const adminSlips = buildMonthlyTenagaAdminSlipHonorariumInputs(profile, "maleo");
    expect(adminSlips).toHaveLength(4);
    expect(adminSlips[3].components[0].qty).toBe("0,5 bulan");
    expect(adminSlips[3].components[0].pendapatan).toBe(2864938);
    expect(adminSlips.reduce((s, sl) => s + sl.components[0].pendapatan, 0)).toBe(20054566);
    expect(adminSlips[0].kegiatan).toBe("KKA Sekolah Nasional Terintegrasi Tahun 2026");
    expect(adminSlips[0].disiapkanOleh).toBe("Galvin Amaris Limbrawan");
    const adminWithTtHtml = renderSlipHonorariumPdfDocumentHtml(
      adminSlips,
      "Tanda Terima & Slip Tenaga Administrasi",
      { includeTandaTerima: true }
    );
    expect(adminWithTtHtml).toContain("TANDA TERIMA");
    expect(adminWithTtHtml).toContain("SLIP HONORARIUM");
    expect(adminWithTtHtml).toContain("(8 lembar)");
    expect(adminWithTtHtml).toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
    const a5Lpd = buildMonthlyPersonnelDraft("5", "LPD_3_BULAN", profile);
    expect(a5Lpd.items).toHaveLength(3);
    expect(a5Lpd.items.reduce((s, it) => s + it.nominal, 0)).toBe(9987397);

    // Filter khusus Desember saat draft hanya berisi Sep–Nov tidak boleh membocorkan baris Sep–Nov
    expect(expandDraftIntoMonthlySlices(a5Lpd, "2026-12")).toEqual([]);
    // Sedangkan draft tanpa tag bulan tetap bisa diadaptasikan ke Desember
    const untaggedDraft = {
      ...a5Lpd,
      items: [
        {
          id: "u1",
          tanggal: "",
          lokasi: "Wilayah 2",
          uraian: "Honorarium Tenaga Administrasi",
          volume: 0.5,
          satuan: "bulan",
          hargaSatuan: 5729876,
          nominal: 2864938,
          penerima: "Galvin Amaris Limbrawan",
        },
      ],
    };
    const adaptedDec = expandDraftIntoMonthlySlices(untaggedDraft, "2026-12");
    expect(adaptedDec).toHaveLength(1);
    expect(adaptedDec[0].periodeLabel).toBe("Desember 2026");

    // A.4 bulanan dengan Invoice + Daftar Tanda Terima + Slip Honorarium
    const a4Sheet = buildMonthlyRabUnitHonorReceipt("2026-10", [], []);
    const a4Html = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4Sheet,
      profile,
      kopSuratOverride: "lpd",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeIndividualKwitansi: true,
      includeInvoice: true,
    });
    expect(a4Html).toContain("INVOICE");
    expect(a4Html).toContain("TANDA TERIMA");
    expect(a4Html).toContain("SLIP HONORARIUM");
    expect(a4Html).toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
    expect(a4Html).toContain("INV/LPD/SNT-W2-A4/002/X/2026");
  });

  it("renders all 4 official Yayasan Maleo administrative formats (Invoice, Kwitansi, Tanda Terima, Slip Honorarium)", () => {
    const profile = getDefaultSntReportProfile();

    // 1. Maleo Invoice (#00ADB5, Bank Mandiri, Mutiara Hikma Mahendradatta)
    const maleoInv = renderModernInvoiceHtml({
      kopSurat: "maleo",
      profile,
      noInvoice: "INV.2026.11.27.001",
      tanggal: "2026-11-27",
      jatuhTempo: "2026-12-10",
      ditagihkanKepada: "PPK Ditjen PAUD Dikdasmen",
      items: [{ uraian: "Langganan LMS KKA & Robotika", qty: 1, satuan: "paket", hargaSatuan: 84480000, jumlah: 84480000 }],
    });
    expect(maleoInv).toContain("#00ADB5");
    expect(maleoInv).toContain("INV.2026.11.27.001");
    expect(maleoInv).toContain("BANK MANDIRI");
    expect(maleoInv).toContain("MALEO TALENTA CENDEKIA");
    expect(maleoInv).toContain("Mutiara Hikma Mahendradatta, BBA., MBA.");
    expect(maleoInv).toContain("ADDITIONAL FEE");

    // 2. Maleo Kwitansi (#009999, Subtotal, PPN 11%, Total Pembayaran, Ketua Yayasan)
    const maleoKwt = renderModernKuitansiHtml({
      kopSurat: "maleo",
      profile,
      noKwitansi: "KWT.2026.11.27.001",
      sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
      amount: 5729876,
      ppnPct: 0,
      untukPembayaran: "Honorarium Fasilitator Oktober 2026",
      kota: "Jakarta",
      tanggal: "2026-11-27",
      penerimaDisplay: "Muliyadi, S.Kom., M.Cs.",
      penerimaRole: "Fasilitator,",
    });
    expect(maleoKwt).toContain("#009999");
    expect(maleoKwt).toContain("#529495");
    expect(maleoKwt).toContain("Kwitansi No. KWT.2026.11.27.001");
    expect(maleoKwt).toContain("Total Pembayaran");
    expect(maleoKwt).toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
    expect(maleoKwt).toContain("Mutiara Hikma Mahendradatta, BBA., MBA.");

    // 3. Maleo Tanda Terima (#00ADB5, Kepada Yth., Dibayarkan oleh, Diterima Oleh)
    const maleoTt = renderMaleoTandaTerimaHtml({
      kopSurat: "maleo",
      profile,
      tanggal: "2026-11-27",
      kepadaYth: "Muliyadi, S.Kom., M.Cs.",
      items: [{ deskripsi: "Honorarium Fasilitator Oktober 2026", total: 5729876 }],
    });
    expect(maleoTt).toContain("TANDA TERIMA");
    expect(maleoTt).toContain("Kepada Yth.");
    expect(maleoTt).toContain("Dibayarkan oleh,");
    expect(maleoTt).toContain("Diterima Oleh,");

    // 4. Maleo Slip Honorarium (#0DA7A0 + #CBF5F1, HONORARIUM BERSIH DITERIMA, electronic footer)
    const slipHtml = renderSlipHonorariumPdfDocumentHtml([
      {
        kopSurat: "maleo",
        profile,
        periode: "Oktober 2026",
        namaPenerima: "Muh. Hanifudin H, S.Pd",
        nomorDokumen: "KWT.2026.10.31.001",
        peranJabatan: "Fasilitator KKA & Robotika (Kota Tidore Kepulauan)",
        kegiatan: "Program SNT 2026 — Wilayah 2",
        tanggalKegiatan: "1 – 31 Oktober 2026",
        tanggalBayar: "2026-10-31",
        npwpNik: "8201010101900001",
        rekening: "BRI — 1234567890",
        components: [
          { komponen: "Honorarium", qty: "1 Bulan", pendapatan: 5729876, potongan: 0, keterangan: "SNT Tidore" },
          { komponen: "Tambahan honorarium", qty: "-", pendapatan: 0, potongan: 0, keterangan: "-" },
          { komponen: "Pajak / potongan lainnya", qty: "-", pendapatan: 0, potongan: 0, keterangan: "-" },
        ],
      },
    ]);
    expect(slipHtml).toContain("SLIP HONORARIUM");
    expect(slipHtml).toContain("HONORARIUM BERSIH DITERIMA");
    expect(slipHtml).toContain("8201010101900001");
    expect(slipHtml).toContain("Slip gaji ini dibuat secara elektronik dan hanya digunakan untuk keperluan internal.");
  });

  it("provides 23 official RAB pos menus with independent 4-document checklists (Invoice, Tanda Terima, Slip Gaji, Kwitansi)", () => {
    expect(RAB_POS_CATALOG).toHaveLength(23);
    expect(RAB_POS_CATALOG.filter((m) => m.group === "A")).toHaveLength(5);
    expect(RAB_POS_CATALOG.filter((m) => m.group === "B")).toHaveLength(18);
    expect(normalizeRabPosCode("A.3")).toBe("3");
    expect(normalizeRabPosCode("B.6a")).toBe("6a");

    const profile = getDefaultSntReportProfile();
    const a3 = buildDefaultRabPosDraft("3", profile);
    expect(a3.items.reduce((s, it) => s + it.nominal, 0)).toBe(37800000);
    expect(a3.slipNamaPenerima).toBe("Jully Tjindrawan");
    expect(a3.slipNpwpNik).toBe("73.672.680.3-039.000 / 3173055009710007");
    expect(a3.slipRekening).toBe("");
    expect(a3.bankAccount).toBe("7040680009");
    expect(a3.bankHolder).toBe("Jully Tjindrawan");
    expect(a3.includeDaftarTandaTerima).toBe(true);
    expect(a3.includeSlipGaji).toBe(true);
    expect(a3.includeInvoice).toBe(false);
    expect(a3.includeKwitansi).toBe(false);

    // Pos A.2 (Penyusunan Modul SMP) memakai rekening Robotic Explorer, pagu Rp65.000.000 (13 modul × Rp5.000.000), PPh 23 2% (Rp1.300.000) -> Netto Rp63.700.000
    const a2 = buildDefaultRabPosDraft("2", profile);
    expect((a2.bankAccount || "").replace(/\s+/g, "")).toBe("7040827000");
    expect(a2.bankHolder).toBe("PT Jully Tjindrawan Robotik");
    expect(a2.items.reduce((s, it) => s + it.nominal, 0)).toBe(65000000);
    expect(a2.kopSurat).toBe("robotic");
    expect(a2.useRoboticPackageInvoice).toBe(true);
    expect(a2.kwitansiTaxMode).toBe("WITH_TAX");
    expect(a2.kwitansiPphType).toBe("PPH23");
    expect(a2.kwitansiPphPct).toBe(2);
    expect(getRoboticPackageKeyForRabCode("2")).toBe("A2_MODUL");
    expect(getRoboticPackageKeyForRabCode("A.2")).toBe("A2_MODUL");
    const a2Html = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: a2,
      profile,
      includeKwitansiSlips: true,
    });
    expect(a2Html).toContain("ROBOTIC EXPLORER");
    expect(a2Html).toContain("INV/RE/2026/X/001");
    expect(a2Html).toContain("23 Oktober 2026");
    expect(a2Html).toContain("30 Oktober 2026");
    expect(a2Html).toContain("13 modul");
    expect(a2Html).toContain("Dikurangi: PPh Pasal 23 (2%)");
    expect(a2Html).toContain("(1.300.000)");
    expect(a2Html).toMatch(/Rp\s+63\.700\.000/);
    expect(a2Html).toContain("Enam Puluh Tiga Juta Tujuh Ratus Ribu Rupiah");
    expect(a2Html).toContain("Disiapkan oleh,");
    expect(a2Html).toContain("Disetujui oleh,");
    expect(a2Html).toContain("/signatures/ttd-ketua-mutiara.png");
    expect(a2Html).toContain("/signatures/ttd-admin-galvin.png");
    expect(a2Html).toContain("KWITANSI");
    expect(a2Html).toContain("Potongan PPh 23 (2%)");
    // Pos lain (mis. B.7a) tetap memakai rekening Korwil sebagai tujuan rekening Invoice default
    const b7a = buildDefaultRabPosDraft("7a", profile);
    expect(b7a.bankAccount).toBe("7040680009");
    expect(b7a.bankHolder).toBe("Jully Tjindrawan");

    // Admin mencentang ke-4 dokumen sekaligus untuk Oktober 2026
    const all4Html = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: {
        ...a3,
        includeInvoice: true,
        includeDaftarTandaTerima: true,
        includeSlipGaji: true,
        includeKwitansi: true,
        monthlyPrintFilter: "2026-10",
        slipNpwpNik: "3173010101800001",
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(all4Html).toContain("INVOICE");
    expect(all4Html).toContain("TANDA TERIMA");
    expect(all4Html).toContain("SLIP HONORARIUM");
    expect(all4Html).toContain("KWITANSI");
    expect(all4Html).toContain("Kwitansi No. KWT.2026.10.31.121");
    expect(all4Html).toContain("#529495");
    expect(all4Html).toContain("3173010101800001");

    const a5 = buildDefaultRabPosDraft("5", profile);
    expect(a5.items.reduce((s, it) => s + it.nominal, 0)).toBe(20054566);
    expect(a5.slipNamaPenerima).toBe("Galvin Amaris Limbrawan");
    expect(a5.slipNpwpNik).toBe("84.747.411.1-039.000 / 3173050304000006");
    expect(a5.slipRekening).toBe("");
    expect(a5.bankAccount).toBe("7040804000");
    expect(a5.bankHolder).toBe("Galvin Amaris Limbrawan");
    expect(a5.items[0].penerima).toBe("Galvin Amaris Limbrawan");
    expect(buildTahap1RabPosDraft("2", profile)?.items.reduce((s, it) => s + it.nominal, 0)).toBe(112941177);
    expect(buildTahap1RabPosDraft("3", profile)?.items.reduce((s, it) => s + it.nominal, 0)).toBe(32018823);
    expect(buildTahap1RabPosDraft("5", profile)?.items.reduce((s, it) => s + it.nominal, 0)).toBe(9987397);

    // Custom Dibayarkan oleh pada Tanda Terima & Rekening Penerima pada Invoice
    const customTtInvHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: {
        ...a3,
        includeInvoice: true,
        includeDaftarTandaTerima: true,
        includeSlipGaji: false,
        includeKwitansi: false,
        monthlyPrintFilter: "2026-09",
        bankName: "BCA",
        bankAccount: "7040827000",
        bankHolder: "PT Jully Tjindrawan Robotik",
        tandaTerimaDibayarkanOleh: "Yayasan Maleo Talenta Cendekia",
        tandaTerimaPenerima: "Beranda Istirahat Greenville",
      },
      profile,
      includeKwitansiSlips: false,
    });
    expect(customTtInvHtml).toContain("PT Jully Tjindrawan Robotik");
    expect(customTtInvHtml).toContain("7040827000");
    expect(customTtInvHtml).toContain("Yayasan Maleo Talenta Cendekia");
    expect(customTtInvHtml).toContain("Beranda Istirahat Greenville");

    // Pos B.3b Bantuan Sewa Rumah: 6 lokasi SNT × 4 bulan = 24 baris (Rp48.000.000)
    const b3b = buildDefaultRabPosDraft("3b", profile);
    expect(b3b.items).toHaveLength(24);
    expect(b3b.items.reduce((s, it) => s + it.nominal, 0)).toBe(48000000);
    expect(b3b.items.filter((it) => it.lokasi === "Kab. Kupang")).toHaveLength(4);
    expect(b3b.items.filter((it) => it.lokasi === "Kota Tidore Kepulauan")).toHaveLength(4);

    // Pos B.2a (Tiket) & B.2c (Penginapan): data riil + lampiran receipt (PDF & Foto); B.2b (Uang Harian): RAB Rp14.400.000
    const b2b = buildDefaultRabPosDraft("2b", profile);
    expect(b2b.items).toHaveLength(6);
    expect(b2b.items.reduce((s, it) => s + it.nominal, 0)).toBe(14400000);
    expect(b2b.items[0].uraian).not.toContain("3 hari × 2 kunjungan × Rp400.000");
    expect(isKorwilRealExpensePos("2b")).toBe(true);
    expect(isKorwilRealExpensePos("3a")).toBe(true);

    const b2aRealItems = buildRealExpenseLineItems(
      [
        {
          id: "e-tiket-1",
          rabItemId: "rab-2a",
          amount: 3316331,
          description: "Perjalanan Dinas Korwil Jakarta - Makassar - Baubau",
          date: "2026-09-28",
          status: "APPROVED",
          realizationType: "REAL",
          receiptUrl: "https://example.com/tiket-baubau.pdf",
        },
        {
          id: "e-tiket-2",
          rabItemId: "rab-2a",
          amount: 182000,
          description: "Biaya Perjalanan Dinas Korwil SNT Kupang",
          date: "2026-10-17",
          status: "APPROVED",
          realizationType: "REAL",
          receiptUrl: "https://example.com/receipt-kupang.jpeg",
        },
      ],
      "Perjadin Korwil — Transportasi"
    );
    expect(b2aRealItems).toHaveLength(2);
    expect(b2aRealItems[0].lokasi).toBe("Kab. Buton Tengah");
    expect(b2aRealItems[1].lokasi).toBe("Kab. Kupang");
    expect(b2aRealItems[0].receiptUrls).toEqual(["https://example.com/tiket-baubau.pdf"]);

    const b2aHtml = renderGenericEvidencePdfHtml({
      type: "KORWIL_TRANSPORT",
      draft: {
        ...buildDefaultRabPosDraft("2a", profile),
        items: b2aRealItems,
        includeReceiptAttachments: true,
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(b2aHtml).toContain("LAMPIRAN BUKTI PENDUKUNG (1 DARI 2)");
    expect(b2aHtml).toContain("LAMPIRAN BUKTI PENDUKUNG (2 DARI 2)");
    expect(b2aHtml).toContain('data-pdf-url="https://example.com/tiket-baubau.pdf"');
    expect(b2aHtml).toContain("pdf.min.js");
    expect(b2aHtml).toContain('src="https://example.com/receipt-kupang.jpeg"');

    // Pos A.4: Slip Honorarium memakai format resmi 047-071/SH-SNT/MTC/{ROMAWI}/2026 (Okt baris 0 Buton Tengah = 056/SH-SNT/MTC/X/2026),
    // sementara Kwitansi tetap memakai Nomor Kwitansi masing-masing fasilitator.
    const a4NamedSheet = buildMonthlyRabUnitHonorReceipt("2026-10", [], []);
    a4NamedSheet.rows[0].nama = "Muliyadi, S.Kom., M.Cs.";
    const a4All4DefaultBlank = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4NamedSheet,
      profile,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeInvoice: true,
      includeTandaTerima: true,
      includeSlipGaji: true,
      includeKwitansi: true,
      kwitansiNumbersByRow: { 0: "KWT.2026.10.31.144" },
    });
    expect(a4All4DefaultBlank).toContain("INVOICE");
    expect(a4All4DefaultBlank).toContain("TANDA TERIMA");
    expect(a4All4DefaultBlank).toMatch(/Diterima Oleh,[\s\S]*?Muliyadi, S\.Kom\., M\.Cs\./);
    expect(a4All4DefaultBlank).toContain("SLIP HONORARIUM");
    expect(a4All4DefaultBlank).toContain("KWITANSI");
    // Nomor Dokumen Slip memakai format SH-SNT/MTC/X/2026 (056..061 untuk Oktober A.4), Kwitansi tetap KWT.2026.10.31.144
    expect(a4All4DefaultBlank).toMatch(/Nomor Dokumen[\s\S]*?056\/SH-SNT\/MTC\/X\/2026/);
    expect(a4All4DefaultBlank).toContain("061/SH-SNT/MTC/X/2026");
    expect(a4All4DefaultBlank).toContain("Kwitansi No. KWT.2026.10.31.144");
    expect(a4All4DefaultBlank).toMatch(/Dibuat oleh,[\s\S]*?Muliyadi, S\.Kom\., M\.Cs\./);
    // Default Disiapkan oleh kosong -> garis titik-titik
    expect(a4All4DefaultBlank).toMatch(/Disiapkan oleh,[\s\S]*?\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.[\s\S]*?Bagian Administrasi/);

    // Ketika preset Tenaga Administrasi RE (Galvin Amaris Limbrawan) dipilih
    const a4All4Galvin = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4NamedSheet,
      profile,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeSlipGaji: true,
      slipDisiapkanOleh: "Galvin Amaris Limbrawan",
      includeKwitansi: true,
    });
    expect(a4All4Galvin).toMatch(/Disiapkan oleh,[\s\S]*?Galvin Amaris Limbrawan[\s\S]*?Bagian Administrasi/);
    expect(a4All4Galvin).toMatch(/Nomor Dokumen[\s\S]*?056\/SH-SNT\/MTC\/X\/2026/);
    expect(a4All4Galvin).toContain("Kwitansi No. KWT.2026.10.31.120");

    // Verifikasi rentang 47–71 lintas Korwil (A.3), 6 Fasilitator (A.4), dan Admin (A.5) sesuai bulan slip (IX..XII)
    const korwilAllSlips = buildMonthlyKorwilSlipHonorariumInputs(profile, "maleo");
    expect(korwilAllSlips.map((s) => s.nomorDokumen)).toEqual([
      "047/SH-SNT/MTC/IX/2026",
      "055/SH-SNT/MTC/X/2026",
      "063/SH-SNT/MTC/XI/2026",
      "071/SH-SNT/MTC/XII/2026",
    ]);
    const adminAllSlips = buildMonthlyTenagaAdminSlipHonorariumInputs(profile, "maleo");
    expect(adminAllSlips.slice(0, 3).map((s) => s.nomorDokumen)).toEqual([
      "054/SH-SNT/MTC/IX/2026",
      "062/SH-SNT/MTC/X/2026",
      "070/SH-SNT/MTC/XI/2026",
    ]);
    // Slip September yang dibayar 5 Oktober tetap menggunakan Romawi IX dan nomor 054
    const a5SepPaidOctHtml = renderGenericEvidencePdfHtml({
      type: "SLIP_HONORARIUM",
      draft: {
        ...buildDefaultRabPosDraft("5", profile),
        includeInvoice: false,
        includeDaftarTandaTerima: false,
        includeSlipGaji: true,
        includeKwitansi: false,
        items: [
          {
            id: "a5-sep-paid-oct",
            tanggal: "2026-10-05",
            lokasi: "Wilayah 2",
            uraian: "Honorarium Tenaga Administrasi — SNT Wilayah 2, Bulan September 2026 (1 bulan)",
            penerima: "Galvin Amaris Limbrawan",
            volume: 1,
            satuan: "bulan",
            hargaSatuan: 2864938,
            nominal: 2864938,
            noDokumen: "KWT.2026.10.05.127",
          },
        ],
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(a5SepPaidOctHtml).toContain("054/SH-SNT/MTC/IX/2026");

    // Pos A.4 mengikuti jadwal 3,5 bulan (Sep–Nov 1 Bulan @Rp5.729.876 + Des 0,5 Bulan @Rp2.864.938 = Rp120.327.396)
    const a4DecSheet = buildMonthlyRabUnitHonorReceipt("2026-12", [], []);
    expect(a4DecSheet.rows).toHaveLength(6);
    expect(a4DecSheet.rows[0].bulanFraction).toBe(0.5);
    expect(a4DecSheet.rows[0].hargaSatuanReal).toBe(5729876);
    expect(a4DecSheet.rows[0].totalHonor).toBe(2864938);
    expect(a4DecSheet.totalHonor).toBe(17189628);
    const totalA435Months = ["2026-09", "2026-10", "2026-11", "2026-12"].reduce(
      (sum, m) => sum + buildMonthlyRabUnitHonorReceipt(m, [], []).totalHonor,
      0
    );
    expect(totalA435Months).toBe(120327396);
    const a4DecHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4DecSheet,
      profile,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-12-20",
      includeInvoice: true,
      includeTandaTerima: true,
      includeSlipGaji: true,
      includeKwitansi: true,
    });
    expect(a4DecHtml).toContain("0,5 Bulan");
    expect(a4DecHtml).toContain("2.864.938");
    expect(a4DecHtml).toContain("17.189.628");
  });

  it("supports 2 Kwitansi modes (Tanpa Pajak vs Dengan Pajak PPN Exclusive/Inclusive and PPh)", () => {
    const profile = getDefaultSntReportProfile();

    // 1. Default / Tanpa Pajak menyembunyikan baris Subtotal & PPN
    const nonTaxHtml = renderModernKuitansiHtml({
      kopSurat: "maleo",
      profile,
      noKwitansi: "KWT.2026.10.05.003",
      sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
      amount: 2864938,
      untukPembayaran: "Honorarium Fasilitator September 2026 (0,5 Bulan)",
      kota: "Jakarta",
      tanggal: "2026-10-05",
      penerimaDisplay: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
      penerimaRole: "Yang menerima,",
      dibuatOleh: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
    });
    expect(nonTaxHtml).toContain("Total Pembayaran");
    expect(nonTaxHtml).toContain("2.864.938");
    expect(nonTaxHtml).not.toContain("PPN (11%)");
    expect(nonTaxHtml).not.toContain(">Subtotal<");

    // 2. Dengan Pajak: PPh 21 (5%) memotong dari nominal Bruto
    const pphCalc = computeKwitansiTaxBreakdown(2864938, {
      taxMode: "WITH_TAX",
      pphType: "PPH21",
      pphPct: 5,
    });
    expect(pphCalc.dpp).toBe(2864938);
    expect(pphCalc.pphAmount).toBe(143247);
    expect(pphCalc.grandTotal).toBe(2721691);

    const pphHtml = renderModernKuitansiHtml({
      kopSurat: "maleo",
      profile,
      noKwitansi: "KWT.2026.10.05.004",
      sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
      amount: 2864938,
      taxMode: "WITH_TAX",
      pphType: "PPH21",
      pphPct: 5,
      untukPembayaran: "Honorarium Fasilitator September 2026 (0,5 Bulan)",
      kota: "Jakarta",
      tanggal: "2026-10-05",
      penerimaDisplay: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
      penerimaRole: "Yang menerima,",
      dibuatOleh: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
    });
    expect(pphHtml).toContain("Potongan PPh 21 (5%)");
    expect(pphHtml).toContain("143.247");
    expect(pphHtml).toContain("2.721.691");

    // 3. Dengan Pajak: PPN 11% Eksklusif vs Inklusif (DPP 100/111) + PPh 23 2%
    const ppnExcl = computeKwitansiTaxBreakdown(10000000, {
      taxMode: "WITH_TAX",
      ppnPct: 11,
      ppnBasis: "EXCLUSIVE",
      pphType: "PPH23",
      pphPct: 2,
    });
    expect(ppnExcl.dpp).toBe(10000000);
    expect(ppnExcl.ppnAmount).toBe(1100000);
    expect(ppnExcl.pphAmount).toBe(200000);
    expect(ppnExcl.grandTotal).toBe(10900000);

    const ppnIncl = computeKwitansiTaxBreakdown(11100000, {
      taxMode: "WITH_TAX",
      ppnPct: 11,
      ppnBasis: "INCLUSIVE",
    });
    expect(ppnIncl.dpp).toBe(10000000);
    expect(ppnIncl.ppnAmount).toBe(1100000);
    expect(ppnIncl.grandTotal).toBe(11100000);
  });

  it("matches Kwitansi Dibuat oleh with Tanda Terima Diterima Oleh on Pos B.3b Bantuan Sewa Rumah", () => {
    const profile = getDefaultSntReportProfile();
    const baseB3b = buildDefaultRabPosDraft("3b", profile);

    // 1. Ketika Diterima Oleh kosong (garis titik-titik untuk tanda tangan fisik)
    const blankHtml = renderGenericEvidencePdfHtml({
      type: "SEWA_RUMAH",
      draft: {
        ...baseB3b,
        kopSurat: "maleo",
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
        recipientMode: "BLANK",
        tandaTerimaDibayarkanOleh: "Yayasan Maleo Talenta Cendekia",
        tandaTerimaPenerima: "",
        items: [baseB3b.items[0]],
      },
      profile,
      includeKwitansiSlips: true,
    });
    const blankKwitansiPart = blankHtml.slice(blankHtml.indexOf("Dibuat oleh,"));
    expect(blankKwitansiPart).toContain("................................................");
    expect(blankKwitansiPart).not.toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");

    // 2. Ketika Diterima Oleh diisi nama pemilik rumah / fasilitator
    const namedHtml = renderGenericEvidencePdfHtml({
      type: "SEWA_RUMAH",
      draft: {
        ...baseB3b,
        kopSurat: "maleo",
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
        recipientMode: "MANUAL",
        tandaTerimaDibayarkanOleh: "Yayasan Maleo Talenta Cendekia",
        tandaTerimaPenerima: "H. La Ode Syamsuddin",
        items: [baseB3b.items[0]],
      },
      profile,
      includeKwitansiSlips: true,
    });
    const namedKwitansiPart = namedHtml.slice(namedHtml.indexOf("Dibuat oleh,"));
    expect(namedKwitansiPart).toContain("H. La Ode Syamsuddin");
    expect(namedKwitansiPart).not.toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
    const matches = namedHtml.match(/H\. La Ode Syamsuddin/g) || [];
    expect(matches.length).toBeGreaterThanOrEqual(3); // Kepada Yth, Diterima Oleh (Tanda Terima), Dibuat oleh (Kwitansi)
  });

  it("supports custom and blank kwitansiDibuatOleh on Pos A.5 Tenaga Administrasi", () => {
    const profile = getDefaultSntReportProfile();
    const a5 = buildDefaultRabPosDraft("5", profile);

    const withAdmin = renderGenericEvidencePdfHtml({
      type: "HONOR_TIM",
      draft: {
        ...a5,
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: false,
        includeSlipGaji: false,
        includeKwitansi: true,
        kwitansiDibuatOleh: "Galvin Amaris Limbrawan",
        monthlyPrintFilter: "2026-10",
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(withAdmin).toMatch(/Dibuat oleh,[\s\S]*?Galvin Amaris Limbrawan/);
    expect(withAdmin).not.toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");

    const withBlank = renderGenericEvidencePdfHtml({
      type: "HONOR_TIM",
      draft: {
        ...a5,
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: false,
        includeSlipGaji: false,
        includeKwitansi: true,
        kwitansiDibuatOleh: "",
        monthlyPrintFilter: "2026-10",
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(withBlank).toMatch(/Dibuat oleh,[\s\S]*?\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\.\./);
    expect(withBlank).not.toContain("PT Jully Tjindrawan Robotik (Robotic Explorer)");
  });

  it("groups Perjalanan Dinas Korwil (B.2a/2b/2c) Tanda Terima and B.2a Kwitansi per SNT while keeping receipts separate", () => {
    const profile = getDefaultSntReportProfile();
    const b2a = buildDefaultRabPosDraft("2a", profile);
    const html = renderGenericEvidencePdfHtml({
      type: "KORWIL_TRANSPORT",
      draft: {
        ...b2a,
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeSlipGaji: false,
        includeKwitansi: true,
        includeReceiptAttachments: true,
        tandaTerimaPenerima: "Jully Tjindrawan",
        items: [
          {
            id: "t1",
            tanggal: "2026-09-28",
            lokasi: "Kab. Buton Tengah",
            uraian: "Perjalanan Dinas Korwil Jakarta - Baubau",
            penerima: "Jully Tjindrawan",
            volume: 1,
            satuan: "tiket",
            hargaSatuan: 3316331,
            nominal: 3316331,
            receiptUrls: ["https://example.com/tiket-buton-1.jpg"],
          },
          {
            id: "t2",
            tanggal: "2026-09-29",
            lokasi: "Kab. Buton Tengah",
            uraian: "Perjalanan Dinas Korwil Baubau - Jakarta",
            penerima: "Jully Tjindrawan",
            volume: 1,
            satuan: "tiket",
            hargaSatuan: 4435170,
            nominal: 4435170,
            receiptUrls: ["https://example.com/tiket-buton-2.jpg"],
          },
          {
            id: "t3",
            tanggal: "2026-10-15",
            lokasi: "Kab. Kupang",
            uraian: "Transport Korwil Jakarta Kupang",
            penerima: "Jully Tjindrawan",
            volume: 1,
            satuan: "tiket",
            hargaSatuan: 3540660,
            nominal: 3540660,
            receiptUrls: ["https://example.com/tiket-kupang.jpg"],
          },
        ],
      },
      profile,
      includeKwitansiSlips: true,
    });

    // 3 lembar TANDA TERIMA & KWITANSI terpisah per tanggal (28 Sep & 29 Sep Buton Tengah, 15 Okt Kupang)
    const ttMatches = html.match(/>\s*TANDA TERIMA\s*</g) || [];
    expect(ttMatches).toHaveLength(3);
    const kwtMatches = html.match(/>\s*KWITANSI\s*</g) || [];
    expect(kwtMatches).toHaveLength(3);
    expect(html).toContain("Lokasi SNT: Kab. Buton Tengah");
    expect(html).toContain("Lokasi SNT: Kab. Kupang");
    expect(html).toContain("28 September 2026");
    expect(html).toContain("29 September 2026");
    expect(html).toContain("15 Oktober 2026");
    expect(html).toMatch(/Rp\s+3\.316\.331/);
    expect(html).toMatch(/Rp\s+4\.435\.170/);
    expect(html).toMatch(/Rp\s+3\.540\.660/);
    expect(html).not.toMatch(/Rp\s+11\.292\.161/);
    // Lampiran bukti dukung tetap sendiri-sendiri untuk ke-3 tiket
    expect(html).toContain("https://example.com/tiket-buton-1.jpg");
    expect(html).toContain("https://example.com/tiket-buton-2.jpg");
    expect(html).toContain("https://example.com/tiket-kupang.jpg");
  });

  it("renders Robotic Explorer package invoices for B.4a/4b/4c (Rp58.640.000) and B.6a/6b (Rp153.000.000 + 5-row competition table)", () => {
    const profile = getDefaultSntReportProfile();

    expect(getRoboticPackageKeyForRabCode("4a")).toBe("B4_PELATIHAN");
    expect(getRoboticPackageKeyForRabCode("B.4b")).toBe("B4_PELATIHAN");
    expect(getRoboticPackageKeyForRabCode("4c")).toBe("B4_PELATIHAN");
    expect(getRoboticPackageKeyForRabCode("6a")).toBe("B6_KOMPETISI");
    expect(getRoboticPackageKeyForRabCode("B.6b")).toBe("B6_KOMPETISI");
    expect(getRoboticPackageKeyForRabCode("3b")).toBeNull();

    // 1. Paket B.4a + B.4b + B.4c: INV/RE/2026/IX/001 (9 September 2026) — Rp 58.640.000 + tabel 6 sertifikat STEM.org + Disiapkan & Disetujui
    expect(RE_PACKAGE_INVOICE_PRESETS.B4_PELATIHAN.totalNominal).toBe(58640000);
    const b4Html = renderRoboticPackageInvoicePdfHtml("B4_PELATIHAN", { profile });
    expect(b4Html).toContain("ROBOTIC EXPLORER");
    expect(b4Html).toContain("PT Jully Tjindrawan Robotik");
    expect(b4Html).toContain("#25407B");
    expect(b4Html).toContain("#C8322E");
    expect(b4Html).toContain("INV/RE/2026/IX/001");
    expect(b4Html).toContain("9 September 2026");
    expect(b4Html).toContain("SNT Wilayah 2 (KKA &amp; Robotika)");
    expect(b4Html).toContain("Paket Pelatihan In (On Boarding) Calon Fasilitator");
    expect(b4Html).toContain("a. Pelatihan oleh Tim Program Koding, KA &amp; Robotika");
    expect(b4Html).toContain("26 Agustus – 8 September 2026 (14 hari)");
    expect(b4Html).toContain("b. Pelatihan/ToT Sertifikasi KKA &amp; Robotika");
    expect(b4Html).toContain("Biaya Sertifikasi Internasional (Master of Trainer STEM.org)");
    expect(b4Html).toContain("5 sertifikat terbit, 1 dalam proses (lihat rincian)");
    expect(b4Html).toContain("Biaya persiapan sertifikasi (pelatihan pengerjaan sertifikasi STEM.org)");
    expect(b4Html).toContain("Biaya akomodasi pelatihan (sewa tempat tinggal)");
    expect(b4Html).toContain("6 kamar × 14 hari · 26 Agustus – 8 September 2026");
    expect(b4Html).toMatch(/Rp\s+21\.200\.000/);
    expect(b4Html).toMatch(/Rp\s+16\.698\.750/);
    expect(b4Html).toMatch(/Rp\s+7\.301\.250/);
    expect(b4Html).toMatch(/Rp\s+13\.440\.000/);
    expect(b4Html).toMatch(/Rp\s+58\.640\.000/);
    expect(b4Html).toContain("Lima Puluh Delapan Juta Enam Ratus Empat Puluh Ribu Rupiah");
    expect(b4Html).toContain("Rincian Sertifikasi Master Trainer STEM.org per Fasilitator");
    expect(b4Html).toContain("Cahyana Putra Pratama");
    expect(b4Html).toContain("#900002480");
    expect(b4Html).toContain("#900002481");
    expect(b4Html).toContain("#900002482");
    expect(b4Html).toContain("#900002483");
    expect(b4Html).toContain("#900002485");
    expect(b4Html).toContain("Muliyadi");
    expect(b4Html).toContain("Dalam proses");
    expect(b4Html).toContain("https://stem.org/verify/");
    expect(b4Html).toContain("No. Rekening");
    expect(b4Html).toContain("704 082 7000");
    expect(b4Html).not.toContain("Hormat kami,");
    expect(b4Html).not.toContain("CEO, PT Jully Tjindrawan Robotik");
    expect(b4Html).toContain("Disiapkan oleh,");
    expect(b4Html).toContain("Galvin Amaris Limbrawan");
    expect(b4Html).toContain("Bagian Administrasi");
    expect(b4Html).toContain("Disetujui oleh,");
    expect(b4Html).toContain("Mutiara Hikma Mahendradatta, BBA., MBA.");
    expect(b4Html).toContain("Ketua Yayasan");

    // 1b. Pos B.4a bundle tetap mencetak Invoice RE revisi INV/RE/2026/IX/001 (9 September 2026) meski draft lama masih menyimpan XII/001 dan tanggal BKU 2026-10-09
    const b4aLegacyDraft = {
      ...buildDefaultRabPosDraft("4a", profile),
      invoiceNo: "INV/RE/2026/XII/001",
      roboticInvoiceDate: undefined,
      tanggalDokumen: "2026-10-09",
    };
    const b4aBundleHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: b4aLegacyDraft,
      profile,
      includeKwitansiSlips: false,
    });
    expect(b4aBundleHtml).toContain("INV/RE/2026/IX/001");
    expect(b4aBundleHtml).toContain("9 September 2026");
    expect(b4aBundleHtml).toContain("Rincian Sertifikasi Master Trainer STEM.org per Fasilitator");
    expect(b4aBundleHtml).toContain("Disiapkan oleh,");
    expect(b4aBundleHtml).toContain("Disetujui oleh,");

    // 2. Paket B.6a + B.6b: INV/RE/2026/XII/002 — Rp 153.000.000 + tabel 5 kompetisi
    expect(RE_PACKAGE_INVOICE_PRESETS.B6_KOMPETISI.totalNominal).toBe(153000000);
    const b6Html = renderRoboticPackageInvoicePdfHtml("B6_KOMPETISI", { profile });
    expect(b6Html).toContain("INV/RE/2026/XII/002");
    expect(b6Html).toContain("Paket Pembinaan Kompetisi Coding, AI &amp; Robotika");
    expect(b6Html).toContain("6 lokasi × 15 pertemuan × 2 lomba");
    expect(b6Html).toMatch(/Rp\s+126\.000\.000/);
    expect(b6Html).toMatch(/Rp\s+27\.000\.000/);
    expect(b6Html).toMatch(/Rp\s+153\.000\.000/);
    expect(b6Html).toContain("Seratus Lima Puluh Tiga Juta Rupiah");
    expect(b6Html).toContain("RINCIAN KOMPETISI YANG DIIKUTI — SNT WILAYAH 2");
    expect(b6Html).toContain("OTN Koding (Lomba Membuat Game)");
    expect(b6Html).toContain("Fun Robotic");
    expect(b6Html).toContain("Ideathon");
    expect(b6Html).toContain("NEXA Business Plan Competition");
    expect(b6Html).toContain("IYRC China 2026 (Shenzhen) — Creative Design");

    // 3. Cetak standar Pos B.4c & B.6b (Kop Robotic Explorer) otomatis menggunakan paket gabungan
    const b4cBundleHtml = renderGenericEvidencePdfHtml({
      type: "AKOMODASI_TOT",
      draft: buildDefaultRabPosDraft("4c", profile),
      profile,
      includeKwitansiSlips: false,
    });
    expect(b4cBundleHtml).toContain("INV/RE/2026/IX/001");
    expect(b4cBundleHtml).toMatch(/Rp\s+58\.640\.000/);

    const b6bBundleHtml = renderGenericEvidencePdfHtml({
      type: "TRANSPORT_KOMPETISI",
      draft: buildDefaultRabPosDraft("6b", profile),
      profile,
      includeKwitansiSlips: false,
    });
    expect(b6bBundleHtml).toContain("INV/RE/2026/XII/002");
    expect(b6bBundleHtml).toMatch(/Rp\s+153\.000\.000/);
    expect(b6bBundleHtml).toContain("RINCIAN KOMPETISI YANG DIIKUTI — SNT WILAYAH 2");
  });

  it("detects already-recorded SPJ rows even when DB description has suffix or pos is already 100% covered", () => {
    // Kasus B.1a: DB punya suffix "(1 salinan · LPD)" sementara editor default tanpa suffix
    const b1aRes = matchGenericSpjRecordedExpenses(
      [
        {
          id: "exp-1a",
          description: "Penyusunan & Pencetakan Laporan Pendahuluan SNT Wilayah 2 (1 salinan · LPD)",
          amount: 200000,
        },
      ],
      {
        description: "Penyusunan & pencetakan Laporan Pendahuluan SNT Wilayah 2",
        amount: 200000,
        totalDraftRows: 1,
        rabBudget: 200000,
      }
    );
    expect(b1aRes.matches).toHaveLength(1);
    expect(b1aRes.matches[0].id).toBe("exp-1a");
    expect(b1aRes.coveredByFullPosSpj).toBe(false);

    // Kasus A.3 / A.5 bulanan: bulan cocok meski nominal diubah (mis. 0,5 bulan)
    const a5Res = matchGenericSpjRecordedExpenses(
      [
        {
          id: "exp-a5-sep",
          description: "Honorarium Tenaga Administrasi — SNT Wilayah 2, Bulan September 2026 (1 bulan × Rp5.729.876)",
          amount: 2864938,
        },
      ],
      {
        description: "Honorarium Tenaga Administrasi — SNT Wilayah 2, Bulan September 2026 (1 bulan × Rp5.729.876)",
        amount: 5729876,
        totalDraftRows: 4,
        rabBudget: 20054566,
      }
    );
    expect(a5Res.matches).toHaveLength(1);
    expect(a5Res.matches[0].id).toBe("exp-a5-sep");

    // Kasus B.6b: tercatat 1 baris gabungan 100% (Rp27.000.000) sementara editor menampilkan 6 baris lokasi
    const b6bRes = matchGenericSpjRecordedExpenses(
      [
        {
          id: "exp-6b-all",
          description: "Transport Lokal Pembinaan Kompetisi Kab. Buton Tengah (15 pert × 2 lomba = 30 pert × Rp150.000)",
          amount: 27000000,
        },
      ],
      {
        description: "Transport Lokal Pembinaan Kompetisi Kab. Kupang (15 pert × 2 lomba = 30 pert × Rp150.000)",
        amount: 4500000,
        lokasi: "Kab. Kupang",
        totalDraftRows: 6,
        rabBudget: 27000000,
      }
    );
    expect(b6bRes.matches).toHaveLength(1);
    expect(b6bRes.coveredByFullPosSpj).toBe(true);

    // Baris baru (nominal Rp 0) tidak boleh dianggap Masuk SPJ meski uraian menyebut bulan yang sudah ada di DB
    const zeroNewRowRes = matchGenericSpjRecordedExpenses(
      [
        {
          id: "exp-a3-nov",
          description: "Honorarium Koordinator Wilayah 2 bulan November 2026 (12 jam x Rp900.000) — a.n. Jully Tjindrawan, MBA",
          amount: 10800000,
        },
      ],
      {
        rowId: "line-1798551700000",
        description: "Honorarium Koordinator Wilayah 2 bulan November 2026 — a.n. Jully Tjindrawan, MBA",
        amount: 0,
        totalDraftRows: 4,
        rabBudget: 37800000,
      }
    );
    expect(zeroNewRowRes.matches).toHaveLength(0);
    expect(zeroNewRowRes.coveredByFullPosSpj).toBe(false);

    // Baris baru tidak boleh mencuri transaksi DB yang sudah diklaim baris db-... lain pada tabel yang sama
    const claimedRowRes = matchGenericSpjRecordedExpenses(
      [
        {
          id: "exp-a3-nov",
          description: "Honorarium Koordinator Wilayah 2 bulan November 2026 (12 jam x Rp900.000) — a.n. Jully Tjindrawan, MBA",
          amount: 10800000,
        },
      ],
      {
        rowId: "line-1798551700001",
        description: "Honorarium Koordinator Wilayah 2 bulan November 2026 — a.n. Jully Tjindrawan, MBA",
        amount: 5400000,
        totalDraftRows: 4,
        rabBudget: 37800000,
        excludeExpenseIds: ["exp-a3-nov"],
      }
    );
    expect(claimedRowRes.matches).toHaveLength(0);
    expect(claimedRowRes.coveredByFullPosSpj).toBe(false);
  });

  it("integrates digital signatures into Pos A.4 (Kwitansi & Tanda Terima only), Pos B.3b, and profile signers while keeping Slip Honorarium unsigned", () => {
    const baseProfile = getDefaultSntReportProfile();
    const profileWithSigs = {
      ...baseProfile,
      ttdKetuaYayasanUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/ketua.png",
      ttdKorwilUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/korwil.png",
      ttdAdminUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/admin.png",
    };

    const fasilitators: SntFasilitatorRecord[] = [
      {
        id: "f-agung",
        namaLengkap: "Agung Ramadhan",
        lokasiSNT: "Kab. Buton Tengah",
        bankName: "BRI",
        bankAccount: "111",
        npwpNik: "111",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/agung.png",
      },
      {
        id: "f-hanif",
        namaLengkap: "Muh. Hanifudin H, S.Pd",
        lokasiSNT: "Kab. Buton Tengah",
        bankName: "BRI",
        bankAccount: "222",
        npwpNik: "222",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/hanif.png",
      },
      {
        id: "f-chindra",
        namaLengkap: "Chindra Saputra, S.Kom., M.S.I.",
        lokasiSNT: "Kab. Tebo",
        bankName: "BRI",
        bankAccount: "333",
        npwpNik: "333",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/chindra.png",
      },
    ];

    // 1. Resolver checks
    expect(
      resolveDigitalSignatureUrl("Agung Ramadhan", { fasilitators, profile: profileWithSigs })
    ).toBe(fasilitators[0].ttdUrl);
    expect(
      resolveDigitalSignatureUrl("Chindra Saputra", { fasilitators, profile: profileWithSigs })
    ).toBe(fasilitators[2].ttdUrl);
    expect(
      resolveDigitalSignatureUrl(BLANK_SIGNATURE_LINE, { fasilitators, profile: profileWithSigs })
    ).toBeUndefined();
    expect(
      resolveDigitalSignatureUrl("Agung Ramadhan", {
        fasilitators,
        profile: profileWithSigs,
        includeSignatures: false,
      })
    ).toBeUndefined();

    // 2. Pos A.4: Kwitansi & Tanda Terima render facilitator signatures, Slip Honorarium stays unsigned
    const a4Sheet = {
      monthKey: "2026-10",
      monthLabel: "Oktober 2026",
      pricingMode: "RAB_SATUAN" as const,
      rows: [
        {
          id: "r1",
          nama: "Agung Ramadhan",
          lokasi: "Kab. Buton Tengah",
          locationId: "buton-tengah",
          jpIntra: 0,
          jpEkstra: 0,
          totalJP: 0,
          hargaSatuanReal: SNT_RAB_HONOR_FASIL_UNIT_PRICE,
          totalHonor: SNT_RAB_HONOR_FASIL_UNIT_PRICE,
          totalTransport: 0,
          status: "RAB_SATUAN",
        },
        {
          id: "r2",
          nama: "Muh. Hanifudin H, S.Pd",
          lokasi: "Kab. Buton Tengah",
          locationId: "buton-tengah",
          jpIntra: 0,
          jpEkstra: 0,
          totalJP: 0,
          hargaSatuanReal: SNT_RAB_HONOR_FASIL_UNIT_PRICE,
          totalHonor: SNT_RAB_HONOR_FASIL_UNIT_PRICE,
          totalTransport: 0,
          status: "RAB_SATUAN",
        },
      ],
      totalJpIntra: 0,
      totalJpEkstra: 0,
      totalJP: 0,
      totalHonor: SNT_RAB_HONOR_FASIL_UNIT_PRICE * 2,
      totalTransport: 0,
    };

    const a4SignedHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4Sheet,
      profile: baseProfile,
      fasilitators,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeTandaTerima: true,
      includeSlipGaji: false,
      includeKwitansi: true,
      includeSignatures: true,
    });
    expect(a4SignedHtml).toContain(fasilitators[0].ttdUrl!);
    expect(a4SignedHtml).toContain(fasilitators[1].ttdUrl!);
    expect(a4SignedHtml).toContain('data-signature-img="true"');

    // Slip Honorarium alone MUST NOT contain any signature image
    const a4SlipOnlyHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4Sheet,
      profile: profileWithSigs,
      fasilitators,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeTandaTerima: false,
      includeSlipGaji: true,
      includeKwitansi: false,
      includeSignatures: true,
    });
    expect(a4SlipOnlyHtml).not.toContain('data-signature-img="true"');
    expect(a4SlipOnlyHtml).not.toContain(fasilitators[0].ttdUrl!);

    // Toggle OFF or BLANK mode omits all signature images
    const a4UnsignedHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4Sheet,
      profile: profileWithSigs,
      fasilitators,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-31",
      includeTandaTerima: true,
      includeSlipGaji: false,
      includeKwitansi: true,
      includeSignatures: false,
    });
    expect(a4UnsignedHtml).not.toContain('data-signature-img="true"');

    const a4BlankHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: a4Sheet,
      profile: baseProfile,
      fasilitators,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "BLANK",
      tanggalCetak: "2026-10-31",
      includeTandaTerima: true,
      includeSlipGaji: false,
      includeKwitansi: true,
      includeSignatures: true,
    });
    expect(a4BlankHtml).not.toContain(fasilitators[0].ttdUrl!);
    expect(a4BlankHtml).not.toContain(fasilitators[1].ttdUrl!);
    expect(a4BlankHtml).toContain("/signatures/ttd-ketua-mutiara.png");

    // 3. Pos B.3b: Kontrak Sewa PIHAK KEDUA + Tanda Terima + Kwitansi render facilitator signature
    const sewaDraft = {
      ...getDefaultSewaRumahDraft(),
      recipientMode: "MANUAL" as const,
      namaPemilik: "Bapak Pemilik Rumah",
      namaFasilitator: "Chindra Saputra, S.Kom., M.S.I.",
      lokasiSnt: "Kab. Tebo",
    };
    const kontrakSigned = buildSewaRumahContractPageHtml(sewaDraft, baseProfile, {
      fasilitators,
      includeSignatures: true,
    });
    expect(kontrakSigned).toContain(fasilitators[2].ttdUrl!);

    const kontrakUnsigned = buildSewaRumahContractPageHtml(sewaDraft, baseProfile, {
      fasilitators,
      includeSignatures: false,
    });
    expect(kontrakUnsigned).not.toContain('data-signature-img="true"');

    const b3bGenericDraft = {
      ...buildDefaultRabPosDraft("3b", baseProfile),
      recipientMode: "MANUAL" as const,
      tandaTerimaPenerima: "Chindra Saputra, S.Kom., M.S.I.",
      includeDaftarTandaTerima: true,
      includeKwitansi: true,
      includeSignatures: true,
      items: [
        {
          id: "sewa-tebo-1",
          tanggal: "2026-10-31",
          lokasi: "Kab. Tebo",
          uraian: "Bantuan Sewa Rumah Fasilitator SNT Kab. Tebo — Oktober 2026",
          penerima: "Chindra Saputra, S.Kom., M.S.I.",
          volume: 1,
          satuan: "bulan",
          hargaSatuan: 1200000,
          nominal: 1200000,
        },
      ],
    };
    const b3bHtml = renderGenericEvidencePdfHtml({
      type: "SEWA_RUMAH",
      draft: b3bGenericDraft,
      profile: profileWithSigs,
      includeKwitansiSlips: true,
      fasilitators,
    });
    expect(b3bHtml).toContain(fasilitators[2].ttdUrl!);
    expect(b3bHtml).toContain(profileWithSigs.ttdKetuaYayasanUrl);

    // 4. Optional profile signatures on Robotic Package Invoice & Pos A.5 Admin
    const reInvoiceB4Signed = renderRoboticPackageInvoicePdfHtml("B4_PELATIHAN", {
      profile: profileWithSigs,
      includeSignatures: true,
    });
    expect(reInvoiceB4Signed).toContain(profileWithSigs.ttdAdminUrl);
    expect(reInvoiceB4Signed).toContain(profileWithSigs.ttdKetuaYayasanUrl);
    expect(reInvoiceB4Signed).not.toContain("Hormat kami,");

    const reInvoiceB6Signed = renderRoboticPackageInvoicePdfHtml("B6_KOMPETISI", {
      profile: profileWithSigs,
      includeSignatures: true,
    });
    expect(reInvoiceB6Signed).toContain(profileWithSigs.ttdKorwilUrl);

    const a5Draft = {
      ...buildDefaultRabPosDraft("5", profileWithSigs),
      includeDaftarTandaTerima: true,
      includeKwitansi: true,
      includeSlipGaji: false,
      includeSignatures: true,
    };
    const a5SignedHtml = renderGenericEvidencePdfHtml({
      type: "SLIP_HONORARIUM",
      draft: a5Draft,
      profile: profileWithSigs,
      includeKwitansiSlips: true,
      fasilitators,
    });
    expect(a5SignedHtml).toContain(profileWithSigs.ttdAdminUrl);
    expect(a5SignedHtml).toContain(profileWithSigs.ttdKetuaYayasanUrl);
  });

  it("groups Pos B.3a (Transport Pindah Fasilitator) and Perjalanan Dinas Korwil (B.2a/2b/2c) by Lokasi SNT to match BKU reporting", () => {
    const profile = getDefaultSntReportProfile();
    const fasilitators: SntFasilitatorRecord[] = [
      {
        id: "f-hanif",
        namaLengkap: "Muh. Hanifudin H, S.Pd",
        lokasiSNT: "Kota Tidore Kepulauan",
        bankName: "BRI",
        bankAccount: "111",
        npwpNik: "111",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/hanif.png",
      },
      {
        id: "f-agung",
        namaLengkap: "Agung Ramadhan",
        lokasiSNT: "Kota Tidore Kepulauan",
        bankName: "BRI",
        bankAccount: "222",
        npwpNik: "222",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/agung.png",
      },
      {
        id: "f-muliyadi",
        namaLengkap: "Muliyadi, S.Kom., M.Cs.",
        lokasiSNT: "Kab. Buton Tengah",
        bankName: "BRI",
        bankAccount: "333",
        npwpNik: "333",
        ttdUrl: "https://example.supabase.co/storage/v1/object/public/attachments/signatures/muliyadi.png",
      },
    ];

    expect(isSntLocationGroupedPos("3a")).toBe(true);
    expect(isSntLocationGroupedPos("B.3a")).toBe(true);
    expect(isSntLocationGroupedPos("2a")).toBe(true);
    expect(isSntLocationGroupedPos("2b")).toBe(true);
    expect(isSntLocationGroupedPos("2c")).toBe(true);
    expect(isSntLocationGroupedPos("3b")).toBe(false);
    expect(isSntLocationGroupedPos("6a")).toBe(false);

    // Airport/transit fallbacks resolve into canonical Wilayah 2 locations
    expect(
      resolveEvidenceItemLocation({
        lokasi: "Wilayah 2",
        uraian: "Perjalanan Dinas Korwil Tiket CGK - TTE",
      })
    ).toMatchObject({ id: "tidore", label: "Kota Tidore Kepulauan", isCanonical: true });
    expect(
      resolveEvidenceItemLocation({
        lokasi: "Manado",
        uraian: "Tiket Jakarta Manado",
      })
    ).toMatchObject({ id: "minahasa-utara", label: "Kab. Minahasa Utara", isCanonical: true });

    const b3aItems = [
      {
        id: "real-1",
        tanggal: "2026-10-04",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Tiket Fasil Fulltimer a.n MUHAMMAD HANIFUDIN HAMMAM",
        penerima: "Muh. Hanifudin H, S.Pd",
        volume: 1,
        satuan: "paket",
        hargaSatuan: 4502560,
        nominal: 4502560,
      },
      {
        id: "real-2",
        tanggal: "2026-10-07",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Transport Fasilitator Ternate - Jakarta",
        penerima: "Agung Ramadhan",
        volume: 1,
        satuan: "paket",
        hargaSatuan: 3577600,
        nominal: 3577600,
      },
      {
        id: "real-3",
        tanggal: "2026-10-24",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Sriwijaya Air (Adult) TTE - CGK | 26 Oct 2026 Fasil Agung Ramadhan",
        penerima: "Agung Ramadhan",
        volume: 1,
        satuan: "paket",
        hargaSatuan: 3268000,
        nominal: 3268000,
      },
      {
        id: "real-4",
        tanggal: "2026-10-05",
        lokasi: "Kab. Buton Tengah",
        uraian: "Transport Lokal Fasil Bulan September",
        penerima: "Muliyadi, S.Kom., M.Cs.",
        volume: 1,
        satuan: "transaksi",
        hargaSatuan: 1965876,
        nominal: 1965876,
      },
    ];

    const groupedB3a = groupEvidenceItemsBySntLocation(b3aItems);
    expect(groupedB3a).toHaveLength(2);
    // Canonical order places Buton Tengah before Tidore
    expect(groupedB3a[0]).toMatchObject({
      locationId: "buton-tengah",
      locationLabel: "Kab. Buton Tengah",
      totalNominal: 1965876,
    });
    expect(groupedB3a[1]).toMatchObject({
      locationId: "tidore",
      locationLabel: "Kota Tidore Kepulauan",
      totalNominal: 11348160,
    });

    const b3aDraft = {
      ...buildDefaultRabPosDraft("3a", profile),
      kopSurat: "maleo" as const,
      recipientMode: "MANUAL" as const,
      includeInvoice: false,
      includeDaftarTandaTerima: true,
      includeKwitansi: true,
      includeSignatures: true,
      items: b3aItems,
    };

    const html = renderGenericEvidencePdfHtml({
      type: "PINDAH_FASIL",
      draft: b3aDraft,
      profile,
      includeKwitansiSlips: true,
      fasilitators,
    });

    // 2 lokasi SNT (Kab. Buton Tengah & Kota Tidore Kepulauan) => 2 Tanda Terima + 2 Kwitansi
    const ttMatches = html.match(/>\s*TANDA TERIMA\s*</g) || [];
    const kwtMatches = html.match(/>\s*KWITANSI\s*</g) || [];
    expect(ttMatches).toHaveLength(2);
    expect(kwtMatches).toHaveLength(2);

    // Tidore (Hanifudin + Agung) digabung menjadi 1 lokasi Rp 11.348.160 dengan 1 baris deskripsi BKU & TTD fasilitator utama Tidore (Hanifudin)
    expect(html).toContain("Lokasi SNT: Kota Tidore Kepulauan");
    expect(html).toContain("Lokasi SNT: Kab. Buton Tengah");
    expect(html).toContain("11.348.160");
    expect(html).toContain("1.965.876");
    expect(html).toContain(
      "Biaya transportasi pindah (tiket PP Jakarta - Kota Tidore Kepulauan) Fasilitator KKA &amp; Robotika Kota Tidore Kepulauan — a.n. Muh. Hanifudin H, S.Pd"
    );
    expect(html).toContain(
      "Biaya transportasi pindah (tiket PP Jakarta - Kabupaten Buton Tengah) Fasilitator KKA &amp; Robotika Kabupaten Buton Tengah — a.n. Muliyadi, S.Kom., M.Cs."
    );
    expect(html).not.toContain("Tiket Fasil Fulltimer a.n MUHAMMAD HANIFUDIN HAMMAM");
    expect(html).not.toContain("Transport Lokal Fasil Bulan September");
    expect(html).toContain(fasilitators[0].ttdUrl!);
    expect(html).toContain(fasilitators[2].ttdUrl!);
    expect(html).toMatch(/Dibuat oleh,[\s\S]*?Muh\. Hanifudin H, S\.Pd/);
    expect(html).toMatch(/Dibuat oleh,[\s\S]*?Muliyadi, S\.Kom\., M\.Cs\./);

    // Perjalanan Dinas Korwil B.2b (Uang Harian) & B.2c (Penginapan) mengelompokkan per Tanggal Pelaksanaan + Lokasi sesuai BKU
    expect(isPerjadinKorwilPos("2a")).toBe(true);
    expect(isPerjadinKorwilPos("B.2b")).toBe(true);
    expect(isPerjadinKorwilPos("2c")).toBe(true);
    expect(isPerjadinKorwilPos("3a")).toBe(false);

    const b2bItems = [
      {
        id: "uh-1",
        tanggal: "2026-09-24",
        lokasi: "Kab. Buton Tengah",
        uraian: "Uang harian kunjungan ke-1 Kab. Buton Tengah",
        penerima: "Jully Tjindrawan",
        volume: 3,
        satuan: "hari",
        hargaSatuan: 400000,
        nominal: 1200000,
      },
      {
        id: "uh-2",
        tanggal: "2026-11-12",
        lokasi: "Kab. Buton Tengah",
        uraian: "Uang harian kunjungan ke-2 Kab. Buton Tengah",
        penerima: "Jully Tjindrawan",
        volume: 3,
        satuan: "hari",
        hargaSatuan: 400000,
        nominal: 1200000,
      },
      {
        id: "uh-3",
        tanggal: "2026-10-02",
        lokasi: "Kab. Kupang",
        uraian: "Uang harian kunjungan ke-1 Kab. Kupang",
        penerima: "Jully Tjindrawan",
        volume: 3,
        satuan: "hari",
        hargaSatuan: 400000,
        nominal: 1200000,
      },
    ];
    const groupedB2b = groupPerjadinItemsByExecutionDate(b2bItems);
    expect(groupedB2b).toHaveLength(3);
    expect(groupedB2b.map((g) => g.executionDate)).toEqual([
      "2026-09-24",
      "2026-10-02",
      "2026-11-12",
    ]);
    expect(groupedB2b[0].visitLabel).toBe("Kunjungan ke-1");
    expect(groupedB2b[2].visitLabel).toBe("Kunjungan ke-2");

    const b2bHtml = renderGenericEvidencePdfHtml({
      type: "KORWIL_UANG_HARIAN",
      draft: {
        ...buildDefaultRabPosDraft("2b", profile),
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
        items: b2bItems,
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(b2bHtml.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(3);
    expect(b2bHtml.match(/>\s*KWITANSI\s*</g)).toHaveLength(3);
    expect(b2bHtml).toContain("Uang harian kunjungan ke-1 Kab. Buton Tengah");
    expect(b2bHtml).toContain("Uang harian kunjungan ke-2 Kab. Buton Tengah");
    expect(b2bHtml).toMatch(/Rp\s+1\.200\.000/);

    const b2cHtml = renderGenericEvidencePdfHtml({
      type: "KORWIL_PENGINAPAN",
      draft: {
        ...buildDefaultRabPosDraft("2c", profile),
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
        items: [
          {
            id: "inap-1",
            tanggal: "2026-09-29",
            lokasi: "Kab. Buton Tengah",
            uraian: "Zenith Premiere Hotel Baubau",
            penerima: "Jully Tjindrawan",
            volume: 1,
            satuan: "malam",
            hargaSatuan: 712340,
            nominal: 712340,
          },
          {
            id: "inap-2",
            tanggal: "2026-09-29",
            lokasi: "Kab. Buton Tengah",
            uraian: "Wisma Cendrawasih Buton Tengah",
            penerima: "Jully Tjindrawan",
            volume: 1,
            satuan: "malam",
            hargaSatuan: 200000,
            nominal: 200000,
          },
        ],
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(b2cHtml.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(1);
    expect(b2cHtml.match(/>\s*KWITANSI\s*</g)).toHaveLength(1);
    expect(b2cHtml).toContain("Biaya Penginapan Perjalanan Dinas Korwil — Kab. Buton Tengah");
    expect(b2cHtml).toMatch(/Rp\s+912\.340/);

    // Pos B.7a (ATK) memakai Tanda Terima Maleo + Invoice PDF tersendiri per lokasi SNT dalam 1 file cetak tanpa membuat invoice generik ganda
    const b7aDefault = buildDefaultRabPosDraft("7a", profile);
    expect(b7aDefault.kopSurat).toBe("maleo");
    expect(b7aDefault.includeInvoice).toBe(false);
    expect(b7aDefault.includeDaftarTandaTerima).toBe(true);
    expect(b7aDefault.includeReceiptAttachments).toBe(true);

    const b7aHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: {
        ...b7aDefault,
        items: [
          {
            id: "atk-1",
            tanggal: "2026-09-16",
            lokasi: "Kab. Kupang",
            uraian: "Pembelian ATK tahap I (50% paket) lokasi SNT Kabupaten Kupang — a.n. Bintang Cemerlang Stationery via Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
            penerima: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
            volume: 1,
            satuan: "transaksi",
            hargaSatuan: 2527950,
            nominal: 2527950,
            receiptUrls: ["/api/local-files/receipts/Invoice_BC-2180_IX_2026_SNT_10_Kupang.pdf"],
          },
          {
            id: "atk-2",
            tanggal: "2026-11-02",
            lokasi: "Kab. Kupang",
            uraian: "Pembelian ATK tahap II (50% paket) lokasi SNT Kabupaten Kupang — a.n. Bintang Cemerlang Stationery via Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
            penerima: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
            volume: 1,
            satuan: "transaksi",
            hargaSatuan: 2527950,
            nominal: 2527950,
            receiptUrls: ["/api/local-files/receipts/Invoice_BC-2180_IX_2026_SNT_10_Kupang.pdf"],
          },
          {
            id: "atk-3",
            tanggal: "2026-09-16",
            lokasi: "Kab. Buton Tengah",
            uraian: "Pembelian ATK tahap I (50% paket) lokasi SNT Kabupaten Buton Tengah — a.n. Bintang Cemerlang Stationery via Muliyadi, S.Kom., M.Cs.",
            penerima: "Muliyadi, S.Kom., M.Cs.",
            volume: 1,
            satuan: "transaksi",
            hargaSatuan: 2527950,
            nominal: 2527950,
            receiptUrls: ["/api/local-files/receipts/Invoice_BC-2181_IX_2026_SNT_15_Buton_Tengah.pdf"],
          },
        ],
      },
      profile,
      includeKwitansiSlips: false,
      fasilitators,
    });
    expect(b7aHtml.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(2);
    expect(b7aHtml.match(/data-standalone-invoice="true"/g)).toHaveLength(2);
    expect(b7aHtml).toContain("Invoice_BC-2180_IX_2026_SNT_10_Kupang.pdf");
    expect(b7aHtml).toContain("Invoice_BC-2181_IX_2026_SNT_15_Buton_Tengah.pdf");
    expect(b7aHtml).toContain("pdf.min.js");
  });

  it("picks primary W2 facilitator, extracts a.n. recipients, and renders B.3b facilitator signatures even when landlord is blank", () => {
    const profile = getDefaultSntReportProfile();
    const fasilitators = [
      { id: "f-ahmad", namaLengkap: "Ahmad", lokasiSNT: "Kab. Tanjung Jabung Timur", ttdUrl: null, isActive: true },
      {
        id: "f-chindra",
        namaLengkap: "Chindra Saputra, S.Kom., M.S.I.",
        lokasiSNT: "Kab. Tanjung Jabung Timur",
        ttdUrl: "https://example.com/ttd-chindra.png",
        isActive: true,
      },
      {
        id: "f-muliyadi",
        namaLengkap: "Muliyadi, S.Kom., M.Cs.",
        lokasiSNT: "Kab. Buton Tengah",
        ttdUrl: "https://example.com/ttd-muliyadi.png",
        isActive: true,
      },
    ];

    expect(pickPrimaryWilayah2Facilitator(fasilitators, "tanjabtim")?.namaLengkap).toBe(
      "Chindra Saputra, S.Kom., M.S.I."
    );
    expect(
      extractRecipientFromUraian("Bantuan sewa rumah bulan Okt 2026 — a.n. Muliyadi, S.Kom., M.Cs.")
    ).toBe("Muliyadi, S.Kom., M.Cs.");

    // Kontrak Sewa with BLANK landlord keeps PIHAK KEDUA facilitator name + digital signature
    const sewaBlankOwner = {
      ...getDefaultSewaRumahDraft(),
      recipientMode: "BLANK" as const,
      namaPemilik: "",
      namaFasilitator: "Chindra Saputra, S.Kom., M.S.I.",
      lokasiSnt: "Kab. Tanjung Jabung Timur",
    };
    const contractHtml = buildSewaRumahContractPageHtml(sewaBlankOwner, profile, {
      fasilitators,
      includeSignatures: true,
    });
    expect(contractHtml).toContain("Chindra Saputra, S.Kom., M.S.I.");
    expect(contractHtml).toContain("https://example.com/ttd-chindra.png");

    // Multi-facilitator Pos B.3b splits Tanda Terima per facilitator with digital signatures
    const b3bMulti = {
      ...buildDefaultRabPosDraft("3b", profile),
      kopSurat: "maleo" as const,
      recipientMode: "MANUAL" as const,
      includeDaftarTandaTerima: true,
      includeKwitansi: true,
      includeSignatures: true,
      items: [
        {
          id: "b3b-1",
          tanggal: "2026-10-01",
          lokasi: "Kab. Tanjung Jabung Timur",
          uraian: "Bantuan sewa rumah Oktober 2026",
          penerima: "Chindra Saputra, S.Kom., M.S.I.",
          volume: 1,
          satuan: "bulan",
          hargaSatuan: 2000000,
          nominal: 2000000,
        },
        {
          id: "b3b-2",
          tanggal: "2026-10-01",
          lokasi: "Kab. Buton Tengah",
          uraian: "Bantuan sewa rumah Oktober 2026",
          penerima: "Muliyadi, S.Kom., M.Cs.",
          volume: 1,
          satuan: "bulan",
          hargaSatuan: 2000000,
          nominal: 2000000,
        },
      ],
    };
    const b3bMultiHtml = renderGenericEvidencePdfHtml({
      type: "SEWA_RUMAH",
      draft: b3bMulti,
      profile,
      includeKwitansiSlips: true,
      fasilitators,
    });
    expect(b3bMultiHtml.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(2);
    expect(b3bMultiHtml).toContain("https://example.com/ttd-chindra.png");
    expect(b3bMultiHtml).toContain("https://example.com/ttd-muliyadi.png");
  });

  it("renders Pos B.7c BAST Hardisk Eksternal 1 TB in both combined procurement and per-location distribution modes", () => {
    const profile = {
      ...getDefaultSntReportProfile(),
      ttdKorwilUrl: "https://example.com/ttd-korwil.png",
      ttdKetuaYayasanUrl: "https://example.com/ttd-ketua.png",
    };
    const fasilitators = [
      {
        id: "f1",
        namaLengkap: "Muliyadi, S.Kom., M.Cs.",
        lokasiSNT: "Kab. Buton Tengah",
        ttdUrl: "https://example.com/ttd-muliyadi.png",
        isActive: true,
      },
      {
        id: "f2",
        namaLengkap: "Chindra Saputra, S.Kom., M.S.I.",
        lokasiSNT: "Kab. Tanjung Jabung Timur",
        ttdUrl: "https://example.com/ttd-chindra.png",
        isActive: true,
      },
    ];

    const bastDraft = getDefaultBastHddDraft(fasilitators);
    expect(bastDraft.items).toHaveLength(6);
    expect(bastDraft.items.reduce((s, it) => s + it.volume, 0)).toBe(6);
    expect(bastDraft.items[0].penerimaLokasi).toBe("Muliyadi, S.Kom., M.Cs.");
    expect(bastDraft.items[4].penerimaLokasi).toBe("Chindra Saputra, S.Kom., M.S.I.");

    // 1. Mode GABUNGAN_PENGADAAN (1 lembar, 6 unit)
    const combinedHtml = renderBastHddPdfHtml({
      draft: bastDraft,
      profile,
      kopSurat: "lpd",
      fasilitators,
      includeSignatures: true,
    });
    expect(combinedHtml.match(/BERITA ACARA SERAH TERIMA BARANG/g)).toHaveLength(1);
    expect(combinedHtml).toContain("POS RAB B.7c");
    expect(combinedHtml).toContain("Maleo Teknologi Indonesia");
    expect(combinedHtml).toContain("Jully Tjindrawan, MBA");
    expect(combinedHtml).toContain("Mutiara Hikma Mahendradatta, BBA., MBA");
    expect(combinedHtml).toContain("6 unit");
    expect(combinedHtml).toContain("https://example.com/ttd-korwil.png");
    expect(combinedHtml).toContain("https://example.com/ttd-ketua.png");

    // 2. Mode PER_LOKASI_FASIL (6 lembar, 1 per lokasi SNT + TTD digital fasilitator)
    const perLocHtml = renderBastHddPdfHtml({
      draft: { ...bastDraft, bastMode: "PER_LOKASI_FASIL" },
      profile,
      kopSurat: "maleo",
      fasilitators,
      includeSignatures: true,
    });
    expect(perLocHtml.match(/BERITA ACARA SERAH TERIMA BARANG/g)).toHaveLength(6);
    expect(perLocHtml).toContain("001/BAST/HDD-W2/MTC/XII/2026");
    expect(perLocHtml).toContain("006/BAST/HDD-W2/MTC/XII/2026");
    expect(perLocHtml).toContain("https://example.com/ttd-muliyadi.png");
    expect(perLocHtml).toContain("https://example.com/ttd-chindra.png");

    // 3. Bundle Pos B.7c menggabungkan Invoice/Kwitansi + BAST melalui appendPagesHtml
    const b7cDraft = { ...buildDefaultRabPosDraft("7c", profile), includeSignatures: false };
    const bundledHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: b7cDraft,
      profile,
      includeKwitansiSlips: true,
      appendPagesHtml: buildBastHddPagesHtml(bastDraft, profile, {
        kopSurat: b7cDraft.kopSurat,
        fasilitators,
        includeSignatures: false,
      }),
      fasilitators,
    });
    expect(bundledHtml).toContain("INVOICE");
    expect(bundledHtml).toContain("BERITA ACARA SERAH TERIMA BARANG");
    expect(bundledHtml).not.toContain('data-signature-img="true"');
  });

  it("aligns Tanda Terima and Kwitansi descriptions to BKU Nama Penerima dan Uraian format without duplicating a.n.", () => {
    expect(
      formatBkuAlignedUraian("Bantuan sewa rumah bulan Oktober 2026 Fasilitator Kab. Tebo", "Cahyana Putra Pratama, S.Kom.")
    ).toBe("Bantuan sewa rumah bulan Oktober 2026 Fasilitator Kab. Tebo — a.n. Cahyana Putra Pratama, S.Kom.");
    expect(
      formatBkuAlignedUraian(
        "Bantuan sewa rumah bulan Oktober 2026 — a.n. Cahyana Putra Pratama, S.Kom.",
        "Cahyana Putra Pratama, S.Kom."
      )
    ).toBe("Bantuan sewa rumah bulan Oktober 2026 — a.n. Cahyana Putra Pratama, S.Kom.");
    expect(
      formatBkuAlignedUraian("Bantuan sewa rumah bulan Oktober 2026", "................................................")
    ).toBe("Bantuan sewa rumah bulan Oktober 2026");

    const profile = getDefaultSntReportProfile();
    const ttHtml = renderMaleoTandaTerimaHtml({
      kopSurat: "maleo",
      profile,
      tanggal: "2026-10-30",
      kepadaYth: "Muliyadi, S.Kom., M.Cs.",
      diterimaOleh: "Muliyadi, S.Kom., M.Cs.",
      items: [{ deskripsi: "Honorarium Fasilitator Kab. Buton Tengah bulan Oktober 2026", total: 5729876 }],
    });
    expect(ttHtml).toContain("NAMA PENERIMA DAN URAIAN");
    expect(ttHtml).toContain(
      "Honorarium Fasilitator Kab. Buton Tengah bulan Oktober 2026 — a.n. Muliyadi, S.Kom., M.Cs."
    );

    const kwtHtml = renderModernKuitansiHtml({
      kopSurat: "maleo",
      profile,
      noKwitansi: "KWT.2026.10.30.001",
      sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
      amount: 2000000,
      untukPembayaran: "Bantuan sewa rumah bulan Oktober 2026 Fasilitator Kab. Buton Tengah",
      kota: "Jakarta",
      tanggal: "2026-10-30",
      penerimaDisplay: "Muliyadi, S.Kom., M.Cs.",
      penerimaRole: "Yang menerima,",
    });
    expect(kwtHtml).toContain(
      "Bantuan sewa rumah bulan Oktober 2026 Fasilitator Kab. Buton Tengah — a.n. Muliyadi, S.Kom., M.Cs."
    );

    const blankKwtHtml = renderModernKuitansiHtml({
      kopSurat: "maleo",
      profile,
      noKwitansi: "KWT.2026.10.30.002",
      sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
      amount: 2000000,
      untukPembayaran: "Bantuan sewa rumah bulan Oktober 2026",
      kota: "Jakarta",
      tanggal: "2026-10-30",
      penerimaDisplay: "................................................",
      penerimaRole: "Yang menerima,",
    });
    expect(blankKwtHtml).not.toContain("a.n. ......");
  });

  it("builds 18 BKU-aligned rows for Pos B.6a & B.6b (Okt 10, Nov 12, Des 4 meetings) with app facilitators and per-facilitator Tanda Terima/Kwitansi signatures", () => {
    const profile = getDefaultSntReportProfile();
    const fasilitators: SntFasilitatorRecord[] = [
      { id: "f1", namaLengkap: "Muliyadi, S.Kom., M.Cs.", lokasiSNT: "Kab. Buton Tengah", ttdUrl: "https://example.com/ttd-muliyadi.png" },
      { id: "f2", namaLengkap: "Muh. Hanifudin H, S.Pd", lokasiSNT: "Kota Tidore Kepulauan", ttdUrl: "https://example.com/ttd-hanif.png" },
      { id: "f3", namaLengkap: "Dr. Almido H. Ginting, S.T., M.Eng.", lokasiSNT: "Kab. Kupang", ttdUrl: "https://example.com/ttd-almido.png" },
      { id: "f4", namaLengkap: "Cahyana Putra Pratama, S.Kom.", lokasiSNT: "Kab. Tebo", ttdUrl: "https://example.com/ttd-cahyana.png" },
      { id: "f5", namaLengkap: "Chindra Saputra, S.Kom., M.S.I.", lokasiSNT: "Kab. Tanjung Jabung Timur", ttdUrl: "https://example.com/ttd-chindra.png" },
      { id: "f6", namaLengkap: "Rocky Rori, S.Kom.", lokasiSNT: "Kab. Minahasa Utara", ttdUrl: "https://example.com/ttd-rocky.png" },
    ];

    const b6a = buildDefaultRabPosDraft("6a", profile, fasilitators);
    expect(b6a.items).toHaveLength(18);
    expect(b6a.recipientMode).toBe("MANUAL");
    expect(b6a.monthlyPrintFilter).toBe("SPLIT_EACH_MONTH");
    expect(b6a.items.reduce((s, it) => s + it.nominal, 0)).toBe(109200000);
    expect(b6a.items.filter((it) => it.tanggal === "2026-10-30")).toHaveLength(6);
    expect(b6a.items.filter((it) => it.tanggal === "2026-11-30")).toHaveLength(6);
    expect(b6a.items.filter((it) => it.tanggal === "2026-12-05")).toHaveLength(6);
    expect(b6a.items[0].penerima).toBe("Muliyadi, S.Kom., M.Cs.");
    expect(b6a.items[0].uraian).toContain("Honor pembinaan kompetisi Coding, AI & Robotika");
    expect(b6a.items[0].uraian).toContain("a.n. Muliyadi, S.Kom., M.Cs.");

    const b6b = buildDefaultRabPosDraft("6b", profile, fasilitators);
    expect(b6b.items).toHaveLength(18);
    expect(b6b.items.reduce((s, it) => s + it.nominal, 0)).toBe(23400000);
    expect(b6b.items[0].volume).toBe(10);
    expect(b6b.items[0].nominal).toBe(1500000);
    expect(b6b.items[6].volume).toBe(12);
    expect(b6b.items[6].nominal).toBe(1800000);
    expect(b6b.items[12].volume).toBe(4);
    expect(b6b.items[12].nominal).toBe(600000);

    // Printing October slice on Maleo kop emits 6 paired Tanda Terima + 6 Kwitansi with facilitator signatures
    const b6aOktHtml = renderGenericEvidencePdfHtml({
      type: "PEMBINAAN_KOMPETISI",
      draft: {
        ...b6a,
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
        monthlyPrintFilter: "2026-10",
      },
      profile,
      includeKwitansiSlips: true,
      fasilitators,
    });
    expect(b6aOktHtml.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(6);
    expect(b6aOktHtml.match(/>\s*KWITANSI\s*</g)).toHaveLength(6);
    expect(b6aOktHtml).toContain("https://example.com/ttd-muliyadi.png");
    expect(b6aOktHtml).toContain("https://example.com/ttd-chindra.png");
    expect(b6aOktHtml).toContain("https://example.com/ttd-rocky.png");
  });

  it("enforces exact BKU Utama tax rules across all 18 Wilayah 2 Pos, actual-ticket separation (B.2a/B.3a), activity-month slicing, and PDF tax rendering", () => {
    // 1. Official BKU Utama tax rates (Petunjuk & Asumsi R21-R26)
    expect(resolveMaleoBkuTaxRule("3", 10800000)).toMatchObject({
      taxable: true,
      pphType: "PPH21",
      pphPct: 2.5,
      pph21: 270000,
      pph23: 0,
      netAmount: 10530000,
    });
    expect(resolveMaleoBkuTaxRule("4", 5729876)).toMatchObject({
      taxable: true,
      pphType: "PPH21",
      pphPct: 0.5,
      pph21: 28649,
      netAmount: 5701227,
    });
    expect(resolveMaleoBkuTaxRule("A.5", 5729876)).toMatchObject({
      taxable: true,
      pphType: "PPH21",
      pphPct: 0.5,
      pph21: 28649,
    });
    expect(resolveMaleoBkuTaxRule("1a", 200000)).toMatchObject({
      taxable: true,
      pphType: "PPH23",
      pphPct: 2,
      pph23: 4000,
      netAmount: 196000,
    });
    expect(resolveMaleoBkuTaxRule("B.1b", 1200000)).toMatchObject({
      taxable: true,
      pphType: "PPH23",
      pphPct: 2,
      pph23: 24000,
    });
    expect(resolveMaleoBkuTaxRule("1c", 200000).pph23).toBe(4000);
    expect(resolveMaleoBkuTaxRule("A.2", 65000000)).toMatchObject({
      taxable: true,
      pphType: "PPH23",
      pphPct: 2,
      pph23: 1300000,
      netAmount: 63700000,
    });
    expect(resolveMaleoBkuTaxRule("4a", 21200000)).toMatchObject({
      taxable: true,
      pphType: "PPH21",
      pphPct: 2.5,
      pph21: 530000,
    });
    expect(resolveMaleoBkuTaxRule("4b", 24000000)).toMatchObject({
      taxable: true,
      ppnPct: 11,
      ppnBasis: "INCLUSIVE",
      pphType: "PPH23",
      pphPct: 2,
      dpp: 21621622,
      pph23: 432432,
      netAmount: 23567568,
    });
    expect(resolveMaleoBkuTaxRule("6a", 7000000)).toMatchObject({
      taxable: true,
      pphType: "PPH21",
      pphPct: 2.5,
      pph21: 175000,
    });
    for (const exemptCode of ["2a", "2b", "2c", "3a", "3b", "4c", "6b", "7a", "7c"]) {
      expect(resolveMaleoBkuTaxRule(exemptCode, 5000000)).toMatchObject({
        taxable: false,
        totalTax: 0,
        netAmount: 5000000,
      });
    }

    // 2. Only B.2a and B.3a are actual-ticket transport Pos (R16/R17)
    expect(isActualTicketTransportPos("2a")).toBe(true);
    expect(isActualTicketTransportPos("B.2a")).toBe(true);
    expect(isActualTicketTransportPos("2c")).toBe(true);
    expect(isActualTicketTransportPos("B.2c")).toBe(true);
    expect(isActualTicketTransportPos("3a")).toBe(true);
    expect(isActualTicketTransportPos("B.3a")).toBe(true);
    expect(isActualTicketTransportPos("2b")).toBe(false);
    expect(isActualTicketTransportPos("6a")).toBe(false);
    expect(isActualTicketTransportPos("7a")).toBe(false);

    // 3. Activity-month slicing keeps September honorarium paid 2026-10-09 inside 2026-09
    expect(
      detectItemMonthKey({
        tanggal: "2026-10-09",
        uraian: "Honorarium Koordinator Wilayah 2 bulan September 2026",
      })
    ).toBe("2026-09");
    expect(
      detectItemMonthKey({
        tanggal: "2026-10-05",
        uraian: "Biaya penggandaan & penjilidan Laporan Bulanan ke-1 (September) - 6 lokasi",
      })
    ).toBe("2026-09");
    expect(
      detectItemMonthKey({
        tanggal: "2026-10-09",
        uraian: "Biaya Pelatihan In 1 Calon Fasilitator (26 Agust - 08 Sept)",
      })
    ).toBe("2026-10");

    // 4. buildBkuPelaporanLineItems preserves app facilitators and unit breakdown
    const fasilitators: SntFasilitatorRecord[] = [
      { id: "f1", namaLengkap: "Muliyadi, S.Kom., M.Cs.", lokasiSNT: "Kab. Buton Tengah" },
    ];
    const bkuItems = buildBkuPelaporanLineItems(
      [
        {
          id: "exp-6a-1",
          rabItemId: "rab-6a",
          amount: 7000000,
          description: "Honor pembinaan kompetisi Coding, AI & Robotika Kab. Buton Tengah, Okt (10 pertemuan x Rp700.000)",
          date: "2026-10-30",
          status: "APPROVED",
          realizationType: "PELAPORAN",
          kwitansiRecord: { id: "k1", noKwitansi: "KWT.2026.10.30.150" },
        },
      ],
      "Pembinaan Kompetisi",
      "6a",
      fasilitators
    );
    expect(bkuItems).toHaveLength(1);
    expect(bkuItems[0]).toMatchObject({
      id: "db-exp-6a-1",
      tanggal: "2026-10-30",
      lokasi: "Kab. Buton Tengah",
      penerima: "Muliyadi, S.Kom., M.Cs.",
      volume: 10,
      satuan: "pertemuan",
      hargaSatuan: 700000,
      nominal: 7000000,
      noDokumen: "KWT.2026.10.30.150",
    });

    // 5. PDF rendering shows exact PPh deduction on A.4 Slip Honorarium, Tanda Terima & Kwitansi
    const profile = getDefaultSntReportProfile();
    const a4Sheet = buildMonthlyRabUnitHonorReceipt("2026-09", [], fasilitators);
    const a4TaxHtml = renderMonthlyFacilitatorHonorPdfHtml({
      sheet: { ...a4Sheet, rows: [a4Sheet.rows[0]] },
      profile,
      kopSuratOverride: "maleo",
      includeTransportColumn: false,
      recipientMode: "MANUAL",
      tanggalCetak: "2026-10-09",
      includeTandaTerima: true,
      includeSlipGaji: true,
      includeKwitansi: true,
      kwitansiTax: {
        taxMode: "WITH_TAX",
        ppnPct: 0,
        ppnBasis: "EXCLUSIVE",
        pphType: "PPH21",
        pphPct: 0.5,
      },
    });
    expect(a4TaxHtml).toContain("Total Diterima Bersih");
    expect(a4TaxHtml).toMatch(/Rp\s*28\.649/);
    expect(a4TaxHtml).toMatch(/Rp\s*5\.701\.227/);

    // 6. B.4b Sertifikasi STEM.org (PKP) renders DPP 100/111, PPN 11%, PPh 23 Rp432.432 & net Rp23.567.568
    const b4bDraft = buildDefaultRabPosDraft("4b", profile);
    const b4bHtml = renderGenericEvidencePdfHtml({
      type: "INVOICE_KUITANSI_MITRA",
      draft: {
        ...b4bDraft,
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: true,
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(b4bHtml).toMatch(/Rp\s*21\.621\.622/);
    expect(b4bHtml).toMatch(/Rp\s*432\.432/);
    expect(b4bHtml).toMatch(/Rp\s*23\.567\.568/);

    // 7. Standalone Audit PDF with useBkuDefaultTax applies BKU tax rules automatically + activity period on Slip
    const auditPdfHtml = renderStandaloneKwitansiPdfHtml({
      items: [
        {
          noKwitansi: "047/SH-SNT/MTC/IX/2026",
          tanggal: "2026-10-09",
          sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
          perihal: "Honorarium Koordinator Wilayah 2 bulan September 2026",
          rabCode: "A.3",
          rabLabel: "A.3 - Koordinator Wilayah",
          penerima: "Jully Tjindrawan",
          amount: 10800000,
        },
        {
          noKwitansi: "KWT.2026.09.15.120",
          tanggal: "2026-09-15",
          sudahTerimaDari: "Yayasan Maleo Talenta Cendekia",
          perihal: "Biaya sertifikasi internasional master of trainer STEM.org",
          rabCode: "B.4b",
          rabLabel: "B.4b - Sertifikasi STEM.org",
          penerima: "PT Jully Tjindrawan Robotik",
          amount: 24000000,
        },
      ],
      kopSurat: "maleo",
      kotaPengesahan: "Jakarta",
      includeReceipts: false,
      profile,
      useBkuDefaultTax: true,
    });
    expect(auditPdfHtml).toContain("September 2026");
    expect(auditPdfHtml).toMatch(/Rp\s*270\.000/);
    expect(auditPdfHtml).toMatch(/Rp\s*10\.530\.000/);
    expect(auditPdfHtml).toMatch(/Rp\s*432\.432/);
    expect(auditPdfHtml).toMatch(/Rp\s*23\.567\.568/);

    // 8. Slip Honorarium uses "Periode" label (not "Tanggal Kegiatan") and resolves each item's own month even when draft.periodeLabel is stale
    const a3Base = buildDefaultRabPosDraft("3", profile);
    const a3OktSingleRowHtml = renderGenericEvidencePdfHtml({
      type: "HONOR_TIM",
      draft: {
        ...a3Base,
        kopSurat: "maleo",
        periodeLabel: "September 2026",
        monthlyPrintFilter: "ALL",
        includeInvoice: false,
        includeDaftarTandaTerima: false,
        includeSlipGaji: true,
        includeKwitansi: false,
        items: [
          {
            id: "db-a3-okt",
            tanggal: "2026-10-30",
            lokasi: "Wilayah 2",
            uraian: "Honorarium Koordinator Wilayah 2 bulan Oktober 2026 (12 jam x Rp900.000) — a.n. Jully Tjindrawan, MBA",
            penerima: "Jully Tjindrawan",
            volume: 12,
            satuan: "jam",
            hargaSatuan: 900000,
            nominal: 10800000,
          },
        ],
      },
      profile,
      includeKwitansiSlips: true,
    });
    expect(a3OktSingleRowHtml).not.toContain("Tanggal Kegiatan");
    expect(a3OktSingleRowHtml).toContain("Periode: Oktober 2026");
    expect(a3OktSingleRowHtml).toMatch(/>Periode<\/td>\s*<td[^>]*>Oktober 2026<\/td>/);
    expect(a3OktSingleRowHtml).toContain("055/SH-SNT/MTC/X/2026");
    expect(a3OktSingleRowHtml).not.toContain("September 2026");
    expect(a3OktSingleRowHtml).toMatch(/>Rekening<\/td>\s*<td[^>]*>&nbsp;<\/td>/);
    expect(a3OktSingleRowHtml).not.toContain("7040680009");
  });

  it("emits syntactically valid inline PDF.js renderer script with worker preload for PDF receipt attachments", () => {
    const profile = getDefaultSntReportProfile();
    const b2cHtml = renderGenericEvidencePdfHtml({
      type: "KORWIL_PENGINAPAN",
      draft: {
        ...buildDefaultRabPosDraft("2c", profile),
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: false,
        includeReceiptAttachments: true,
        items: [
          {
            id: "b2c-zenith",
            tanggal: "2026-09-29",
            lokasi: "Kab. Buton Tengah",
            uraian: "Uang Penginapan Korwil, Zenith Premiere Hotel Baubau",
            penerima: "Robotic Explorer",
            volume: 1,
            satuan: "transaksi",
            hargaSatuan: 712340,
            nominal: 712340,
            receiptUrls: ["/api/local-files/receipts/1790669205676-3y3gybf4sqp.pdf"],
          },
        ],
      },
      profile,
      includeKwitansiSlips: false,
    });

    expect(b2cHtml).toContain('src="/vendor/pdfjs/pdf.min.js"');
    expect(b2cHtml).toContain('src="/vendor/pdfjs/pdf.worker.min.js"');
    expect(b2cHtml).toContain("/api/receipt-data");
    expect(b2cHtml).toContain('data-pdf-url="/api/local-files/receipts/1790669205676-3y3gybf4sqp.pdf"');

    const inlineScripts = Array.from(b2cHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)).map((m) => m[1]);
    expect(inlineScripts.length).toBeGreaterThan(0);
    for (const scriptBody of inlineScripts) {
      expect(() => new Function(scriptBody)).not.toThrow();
    }
  });

  it("matches facilitator signatures across abbreviated and 1-char variant names in BAST HDD", () => {
    const profile = getDefaultSntReportProfile();
    const fasilitators = [
      {
        id: "f-hanif",
        namaLengkap: "M Hanifudin Hammam, S.Pd",
        lokasiSNT: "Maluku Utara - Kota Tidore Kepulauan",
        ttdUrl: "/api/local-files/signatures/ttd_02b_muh_hanifudin.png",
      },
      {
        id: "f-almindo",
        namaLengkap: "Dr. Almindo H. Ginting, S.T., M.Eng",
        lokasiSNT: "Nusa Tenggara Timur - Kab. Kupang",
        ttdUrl: "/api/local-files/signatures/ttd_03_almido_ginting.png",
      },
    ];
    const sigOpt = { fasilitators, profile, includeSignatures: true };

    expect(resolveDigitalSignatureUrl("Muh. Hanifudin H, S.Pd", sigOpt)).toBe(
      "/api/local-files/signatures/ttd_02b_muh_hanifudin.png"
    );
    expect(resolveDigitalSignatureUrl("Dr. Ir. Almido H. Ginting, S.T., M.Eng.", sigOpt)).toBe(
      "/api/local-files/signatures/ttd_03_almido_ginting.png"
    );

    const bastDraft = getDefaultBastHddDraft(fasilitators);
    bastDraft.bastMode = "PER_LOKASI_FASIL";
    bastDraft.items = [
      {
        id: "h1",
        namaBarang: "Hardisk Eksternal 1 TB",
        spesifikasi: "USB 3.0",
        lokasi: "Kota Tidore Kepulauan",
        penerimaLokasi: "Muh. Hanifudin H, S.Pd",
        nomorSeri: "-",
        volume: 1,
        satuan: "unit",
        kondisi: "Baik & Lengkap",
        keterangan: "Alokasi 2/6",
      },
      {
        id: "h2",
        namaBarang: "Hardisk Eksternal 1 TB",
        spesifikasi: "USB 3.0",
        lokasi: "Kab. Kupang",
        penerimaLokasi: "Dr. Ir. Almido H. Ginting, S.T., M.Eng.",
        nomorSeri: "-",
        volume: 1,
        satuan: "unit",
        kondisi: "Baik & Lengkap",
        keterangan: "Alokasi 3/6",
      },
    ];
    const pages = buildBastHddPagesHtml(bastDraft, profile, {
      fasilitators,
      includeSignatures: true,
    });
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain("ttd_02b_muh_hanifudin.png");
    expect(pages[1]).toContain("ttd_03_almido_ginting.png");
  });

  it("populates 6 Wilayah 2 Kepala Sekolah defaults in BAST HDD without auto-attaching TTD, and supports optional uploaded Kepsek TTD", () => {
    const profile = getDefaultSntReportProfile();
    const bastDraft = getDefaultBastHddDraft([]);
    bastDraft.bastMode = "PER_LOKASI_FASIL";

    expect(bastDraft.items).toHaveLength(6);
    expect(bastDraft.items[0].namaSekolah).toBe("SNT 15 Buton Tengah");
    expect(bastDraft.items[0].kepalaSekolahNama).toBe("Meijody Maxi Umboh, S.Pd.");
    expect(bastDraft.items[0].kepalaSekolahNip).toBe("197105092000121002");
    expect(bastDraft.items[0].kepalaSekolahTtdUrl).toBe("");
    expect(bastDraft.items[1].kepalaSekolahNama).toBe("Farid A. M, S.Sos., M.M.");
    expect(bastDraft.items[1].kepalaSekolahNip).toBe("");
    expect(bastDraft.items[2].kepalaSekolahNama).toBe("Fransiskus Xaverius Ivan Rahas, S.Pd., M.Hum.");
    expect(bastDraft.items[2].kepalaSekolahNip).toBe("198011012006041011");
    expect(bastDraft.items[3].kepalaSekolahNama).toBe("Tundung Memolo, S.Pd.Si., M.Sc.");
    expect(bastDraft.items[3].kepalaSekolahNip).toBe("198204082011011005");
    expect(bastDraft.items[4].kepalaSekolahNama).toBe("Catur Nurrochman Oktavian, M.Pd.");
    expect(bastDraft.items[4].kepalaSekolahNip).toBe("197310022006041006");
    expect(bastDraft.items[5].kepalaSekolahNama).toBe("Dr. Maria Ribeka Walukow, S.Pd., M.Hum");
    expect(bastDraft.items[5].kepalaSekolahNip).toBe("");

    // Default: nama & NIP muncul, tapi ruang TTD Kepsek kosong (TTD basah)
    const pagesDefault = buildBastHddPagesHtml(bastDraft, profile, {
      includeSignatures: true,
    });
    expect(pagesDefault).toHaveLength(6);
    expect(pagesDefault[0]).toContain("Kepala SNT 15 Buton Tengah");
    expect(pagesDefault[0]).toContain("Meijody Maxi Umboh, S.Pd.");
    expect(pagesDefault[0]).toContain("NIP. 197105092000121002");
    expect(pagesDefault[0]).toContain('<div class="sign-space"></div>');
    expect(pagesDefault[1]).toContain("Kepala SNT 05 Tidore Kepulauan");
    expect(pagesDefault[1]).toContain("Farid A. M, S.Sos., M.M.");
    expect(pagesDefault[1]).not.toContain("NIP.");

    // Opsional: jika user mengunggah TTD Kepsek resmi, tampil saat includeSignatures=true dan sembunyi saat false
    bastDraft.items[0].kepalaSekolahTtdUrl = "/api/local-files/signatures/ttd_kepsek_buton.png";
    const pagesWithUpload = buildBastHddPagesHtml(bastDraft, profile, {
      includeSignatures: true,
    });
    expect(pagesWithUpload[0]).toContain("/api/local-files/signatures/ttd_kepsek_buton.png");

    const pagesNoSig = buildBastHddPagesHtml(bastDraft, profile, {
      includeSignatures: false,
    });
    expect(pagesNoSig[0]).not.toContain("/api/local-files/signatures/ttd_kepsek_buton.png");
  });

  it("splits Perjadin Korwil Tanda Terima per exact transaction date when same location has multiple dates", () => {
    const profile = getDefaultSntReportProfile();
    const tidoreItems = [
      {
        id: "t1",
        tanggal: "2026-12-03",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Perjalanan Dinas Korwil Transportasi Tiket",
        penerima: "Robotic Explorer",
        volume: 1,
        satuan: "transaksi",
        hargaSatuan: 621100,
        nominal: 621100,
      },
      {
        id: "t2",
        tanggal: "2026-12-03",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Perjalanan Dinas Korwil Transportasi Tiket Ternate Jakarta",
        penerima: "Robotic Explorer",
        volume: 1,
        satuan: "transaksi",
        hargaSatuan: 3874987,
        nominal: 3874987,
      },
      {
        id: "t3",
        tanggal: "2026-12-05",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Perjalanan Dinas Korwil Transportasi",
        penerima: "Robotic Explorer",
        volume: 1,
        satuan: "transaksi",
        hargaSatuan: 4993600,
        nominal: 4993600,
      },
      {
        id: "t4",
        tanggal: "2026-12-08",
        lokasi: "Kota Tidore Kepulauan",
        uraian: "Transportasi Darat Monev Korwil",
        penerima: "Jully Tjindrawan",
        volume: 1,
        satuan: "transaksi",
        hargaSatuan: 3250000,
        nominal: 3250000,
      },
    ];

    const grouped = groupPerjadinItemsByExecutionDate(tidoreItems);
    expect(grouped).toHaveLength(3);
    expect(grouped.map((g) => g.executionDate)).toEqual([
      "2026-12-03",
      "2026-12-05",
      "2026-12-08",
    ]);
    expect(grouped[0].items).toHaveLength(2);
    expect(grouped[0].totalNominal).toBe(4496087);
    expect(grouped[1].items).toHaveLength(1);
    expect(grouped[1].totalNominal).toBe(4993600);
    expect(grouped[2].items).toHaveLength(1);
    expect(grouped[2].totalNominal).toBe(3250000);

    const html = renderGenericEvidencePdfHtml({
      type: "KORWIL_TRANSPORT",
      draft: {
        ...buildDefaultRabPosDraft("2a", profile),
        kopSurat: "maleo",
        includeInvoice: false,
        includeDaftarTandaTerima: true,
        includeKwitansi: false,
        items: tidoreItems,
      },
      profile,
      includeKwitansiSlips: false,
    });
    expect(html.match(/>\s*TANDA TERIMA\s*</g)).toHaveLength(3);
    expect(html).toContain("03 Desember 2026");
    expect(html).toContain("05 Desember 2026");
    expect(html).toContain("08 Desember 2026");
  });
});
