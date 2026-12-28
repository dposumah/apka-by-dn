import { describe, it, expect } from "vitest";
import {
  buildMaleoBkuTaxMapForExpenses,
  buildSwakelolaBkuMonths,
  buildSwakelolaRealisasiBundle,
  buildSwakelolaRekapPajak,
  buildSwakelolaTaxEntryFromKwitansi,
  extractSwakelolaExpenses,
  getDefaultSwakelolaConfig,
  mergeSwakelolaConfig,
  sanitizeSwakelolaDriveLinks,
} from "../lib/snt-swakelola-reports";
import {
  buildBkuWorkbook,
  buildRealisasiWorkbook,
  buildRekapPajakWorkbook,
} from "../lib/snt-swakelola-xlsx";
import {
  renderSwakelolaBkuPdfHtml,
  renderSwakelolaRealisasiPdfHtml,
  renderSwakelolaRekapPajakPdfHtml,
} from "../lib/snt-swakelola-pdf";
import { SntRabCategoryRecord } from "../lib/snt-report-templates";

const sampleCategories: SntRabCategoryRecord[] = [
  {
    id: "cat-a",
    name: "A. BIAYA PERSONEL",
    items: [
      {
        id: "item-a3",
        code: "3",
        name: "Koordinator Wilayah",
        totalBudget: 37800000,
        expenses: [
          {
            id: "exp-a3-sep",
            rabItemId: "item-a3",
            amount: 10800000,
            description: "Honorarium Korwil September 2026",
            date: "2026-09-30",
            status: "APPROVED",
            realizationType: "PELAPORAN",
            kwitansiRecord: { id: "k1", noKwitansi: "KWT.2026.09.30.001" },
          },
          {
            id: "exp-a3-des",
            rabItemId: "item-a3",
            amount: 5400000,
            description: "Honorarium Korwil Desember 2026",
            date: "2026-12-20",
            status: "APPROVED",
            realizationType: "PELAPORAN",
            kwitansiRecord: { id: "k2", noKwitansi: "KWT.2026.12.20.001" },
          },
        ],
      },
    ],
  },
  {
    id: "cat-b",
    name: "B. BIAYA NONPERSONEL",
    items: [
      {
        id: "item-b7a",
        code: "7a",
        name: "ATK & Cetak",
        totalBudget: 30335400,
        expenses: [
          {
            id: "exp-b7a-okt",
            rabItemId: "item-b7a",
            amount: 24268320,
            description: "Pengadaan ATK & Cetak Modul",
            date: "2026-10-15",
            status: "APPROVED",
            realizationType: "PELAPORAN",
            receiptUrl: "https://example.com/spj-atk.pdf",
            kwitansiRecord: { id: "k3", noKwitansi: "KWT.2026.10.15.001" },
          },
          {
            id: "exp-b7a-real",
            rabItemId: "item-b7a",
            amount: 1500000,
            description: "Belanja ATK Riil",
            date: "2026-10-10",
            status: "APPROVED",
            realizationType: "REAL",
            receiptUrl: "https://example.com/real-atk.jpg",
          },
        ],
      },
    ],
  },
];

describe("snt-swakelola-reports (BKU, Realisasi Anggaran, Rekap Pajak)", () => {
  it("builds synchronized BKU across months with carry-over Saldo Awal, PJK P/S, and Excel formulas", () => {
    const { expenses, budgetByCode, officialPaguTotal } = extractSwakelolaExpenses(
      sampleCategories,
      "PELAPORAN_ONLY"
    );
    expect(expenses).toHaveLength(3); // REAL expense excluded in PELAPORAN_ONLY

    const config = getDefaultSwakelolaConfig();
    config.manualBkuEntries = [
      {
        id: "m1",
        monthKey: "2026-09",
        kind: "TRANSFER_PUSAT",
        tanggal: "2026-09-05",
        noBukti: "SP2D-001",
        uraian: "Terima Transfer Dana Pusat Termin I (70%)",
        debit: 600000000,
        kredit: 0,
      },
    ];
    config.taxByExpenseId["exp-a3-sep"] = {
      golongan: "-",
      ppn: 0,
      pph21: 540000,
      pph22: 0,
      pph23: 0,
      sspb: 0,
      sudahDisetor: false,
    };
    config.taxByExpenseId["exp-b7a-okt"] = {
      golongan: "-",
      ppn: 2404969,
      pph21: 0,
      pph22: 0,
      pph23: 0,
      sspb: 0,
      sudahDisetor: true,
      tanggalSetor: "2026-10-20",
      noBuktiSetor: "NTPN-001",
    };

    const bkuMonths = buildSwakelolaBkuMonths(expenses, config);
    expect(bkuMonths.map((m) => m.month.sheetName)).toEqual([
      "BKU Sept",
      "BKU Okt",
      "BKU Nov",
      "BKU Des",
    ]);

    // September: +600.000.000 - 10.800.000 + 540.000 (PJK P) = 589.740.000
    expect(bkuMonths[0].saldoAkhir).toBe(589740000);
    expect(bkuMonths[0].rows.some((r) => r.noBukti === "PJK P")).toBe(true);
    expect(bkuMonths[0].closing.pajakBelumDisetor).toBe(540000);
    const sepBelanja = bkuMonths[0].rows.find((r) => r.rowKind === "BELANJA");
    expect(sepBelanja?.uraian).toBe("Honorarium Korwil September 2026 (A.3)");
    expect(sepBelanja?.uraian).not.toContain("Admin");

    // Oktober carries over 589.740.000, - 24.268.320 + 2.404.969 (PJK P) - 2.404.969 (PJK S) = 565.471.680
    expect(bkuMonths[1].saldoAwal).toBe(589740000);
    expect(bkuMonths[1].saldoAkhir).toBe(565471680);
    expect(bkuMonths[1].rows.some((r) => r.noBukti === "NTPN-001")).toBe(true);

    // Realisasi Anggaran 3 sheets (Tahap 1 mencakup Sep-Des agar kolom Desember tampil, Tahap 2 = Des, Total = Sep-Des)
    const realisasi = buildSwakelolaRealisasiBundle(
      expenses,
      budgetByCode,
      officialPaguTotal,
      config
    );
    expect(realisasi.tahap1.rows).toHaveLength(23);
    expect(realisasi.tahap1.months.map((m) => m.label)).toEqual([
      "September",
      "Oktober",
      "November",
      "Desember",
    ]);
    expect(realisasi.tahap1.totalRealisasi).toBe(10800000 + 24268320 + 5400000);
    expect(realisasi.tahap1.totalByMonthPph21["2026-09"]).toBe(540000);
    expect(realisasi.tahap2.totalRealisasi).toBe(5400000);
    expect(realisasi.total.totalRealisasi).toBe(10800000 + 24268320 + 5400000);

    // Format Realisasi Tanpa Pajak menyembunyikan kolom PPh 21 pada PDF dan Excel
    const configNoTaxRealisasi = { ...config, realisasiTaxMode: "NON_TAX" as const };
    const realisasiNoTax = buildSwakelolaRealisasiBundle(
      expenses,
      budgetByCode,
      officialPaguTotal,
      configNoTaxRealisasi
    );
    const realNoTaxHtml = renderSwakelolaRealisasiPdfHtml(
      [realisasiNoTax.tahap1],
      configNoTaxRealisasi
    );
    expect(realNoTaxHtml).toContain("(TANPA PAJAK)");
    expect(realNoTaxHtml).toContain("<th>Desember</th>");
    expect(realNoTaxHtml).not.toContain("PPh 21 September");
    expect(realNoTaxHtml).not.toContain("PPh 21 Desember");
    const realNoTaxWb = buildRealisasiWorkbook(realisasiNoTax, configNoTaxRealisasi);
    const t1NoTaxSheet = realNoTaxWb.Sheets["Tahap 1"];
    expect(t1NoTaxSheet["E6"]?.v).toBe("Realisasi Per Bulan");
    expect(t1NoTaxSheet["H7"]?.v).toBe("Desember");
    expect(t1NoTaxSheet["I6"]?.v).toBe("Jumlah Realisasi");

    // Rekap Pajak
    const pajakAll = buildSwakelolaRekapPajak(expenses, config, "ALL", false);
    expect(pajakAll.rows).toHaveLength(2);
    expect(pajakAll.totalPph21).toBe(540000);
    expect(pajakAll.totalPpn).toBe(2404969);
    expect(pajakAll.totalPajak).toBe(2944969);
    expect(pajakAll.totalBelumDisetor).toBe(540000);

    // Excel Workbooks & Formulas
    const bkuWb = buildBkuWorkbook(bkuMonths, config);
    expect(bkuWb.SheetNames).toEqual(["BKU Sept", "BKU Okt", "BKU Nov", "BKU Des"]);
    const oktSheet = bkuWb.Sheets["BKU Okt"];
    expect(oktSheet["E18"]?.f).toContain("'BKU Sept'!G");

    const realWb = buildRealisasiWorkbook(realisasi, config);
    expect(realWb.SheetNames).toEqual(["Tahap 1", "Tahap 2", "Total"]);

    const pajakWb = buildRekapPajakWorkbook(pajakAll, config, "Rekap Pajak");
    expect(pajakWb.SheetNames).toEqual(["Rekap Pajak"]);
    expect(pajakWb.Sheets["Rekap Pajak"]["K15"]?.f).toBe("SUM(F15:J15)");

    // PDF HTML outputs
    const bkuHtml = renderSwakelolaBkuPdfHtml(bkuMonths, config);
    expect(bkuHtml).toContain("BUKU KAS UMUM");
    expect(bkuHtml).toContain("Saldo Buku Kas Umum");

    const realHtml = renderSwakelolaRealisasiPdfHtml([realisasi.tahap1], config);
    expect(realHtml).toContain("REKAPITULASI REALISASI ANGGARAN SWAKELOLA TIPE III");
    expect(realHtml).toContain("PPh 21 September");

    const pajakHtml = renderSwakelolaRekapPajakPdfHtml(pajakAll, config);
    expect(pajakHtml).toContain("REKAPITULASI PAJAK");
    expect(pajakHtml).toContain("TOTAL PAJAK");

    // PELAPORAN_SMART memilih per Pos (PELAPORAN jika ada, fallback ke REAL hanya jika Pos belum punya PELAPORAN)
    const categoriesWithFallbackPos: SntRabCategoryRecord[] = [
      ...sampleCategories,
      {
        id: "cat-b-extra",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "item-b3a",
            code: "3a",
            name: "Biaya Perjalanan Pindah Fasilitator",
            totalBudget: 45000000,
            expenses: [
              {
                id: "exp-b3a-real",
                rabItemId: "item-b3a",
                amount: 3500000,
                description: "Tiket Pindah Fasilitator",
                date: "2026-10-08",
                status: "APPROVED",
                realizationType: "REAL",
                receiptUrl: "https://example.com/tiket-real.jpg",
              },
            ],
          },
        ],
      },
    ];
    const smart = extractSwakelolaExpenses(categoriesWithFallbackPos, "PELAPORAN_SMART");
    expect(smart.expenses).toHaveLength(4); // 3 PELAPORAN (A.3 + B.7a) + 1 REAL fallback (B.3a), B.7a tidak double-count
    expect(smart.expenses.filter((e) => e.realizationType === "PELAPORAN")).toHaveLength(3);
    expect(smart.expenses.filter((e) => e.realizationType === "REAL")).toHaveLength(1);
    const smartBku = buildSwakelolaBkuMonths(smart.expenses, config);
    const oktRows = smartBku[1].rows;
    expect(oktRows.some((r) => r.realizationType === "REAL" && r.receiptUrls?.includes("https://example.com/tiket-real.jpg"))).toBe(true);
    expect(oktRows.some((r) => r.realizationType === "PELAPORAN" && r.receiptUrls?.includes("https://example.com/spj-atk.pdf"))).toBe(true);

    // Format BKU Tanpa Pajak menyembunyikan PJK P, PJK S, dan Setor Pajak manual tanpa menghapus data pajak
    const configWithManualTaxSetor = {
      ...config,
      bkuTaxMode: "NON_TAX" as const,
      manualBkuEntries: [
        ...config.manualBkuEntries,
        {
          id: "m-setor-1",
          monthKey: "2026-09",
          kind: "SETOR_PAJAK" as const,
          tanggal: "2026-09-30",
          noBukti: "PJK S",
          uraian: "Setor PPh 21 Manual",
          debit: 0,
          kredit: 540000,
        },
      ],
    };
    const bkuNoTax = buildSwakelolaBkuMonths(expenses, configWithManualTaxSetor);
    expect(bkuNoTax[0].bkuTaxMode).toBe("NON_TAX");
    // September tanpa pajak: +600.000.000 - 10.800.000 = 589.200.000 (tanpa PJK P +540.000 & tanpa Setor Pajak manual)
    expect(bkuNoTax[0].saldoAkhir).toBe(589200000);
    expect(bkuNoTax[0].rows.some((r) => r.rowKind === "PAJAK_POTONG" || r.rowKind === "PAJAK_SETOR")).toBe(false);
    expect(bkuNoTax[0].rows.some((r) => r.noBukti === "PJK S")).toBe(false);
    expect(bkuNoTax[0].closing.pajakBelumDisetor).toBe(0);
    // Oktober tanpa pajak: carries 589.200.000 - 24.268.320 = 564.931.680
    expect(bkuNoTax[1].saldoAwal).toBe(589200000);
    expect(bkuNoTax[1].saldoAkhir).toBe(564931680);
    expect(bkuNoTax[1].rows.some((r) => r.noBukti === "NTPN-001")).toBe(false);

    // PDF & Excel BKU Tanpa Pajak menyembunyikan baris Pajak yang belum disetor
    const bkuNoTaxHtml = renderSwakelolaBkuPdfHtml(bkuNoTax, configWithManualTaxSetor);
    expect(bkuNoTaxHtml).toContain("(TANPA PAJAK)");
    expect(bkuNoTaxHtml).not.toContain("Pajak yang belum disetor");
    const bkuNoTaxWb = buildBkuWorkbook(bkuNoTax, configWithManualTaxSetor);
    expect(bkuNoTaxWb.SheetNames).toEqual(["BKU Sept", "BKU Okt", "BKU Nov", "BKU Des"]);

    // Auto-sinkron pajak Kwitansi (mis. PPN 11% Inklusif / Eksklusif & PPh 21) ke BKU (PJK P)
    expect(buildSwakelolaTaxEntryFromKwitansi(10000000, { taxMode: "NON_TAX", ppnPct: 11 })).toBeNull();
    const autoPpnIncl = buildSwakelolaTaxEntryFromKwitansi(11100000, {
      taxMode: "WITH_TAX",
      ppnPct: 11,
      ppnBasis: "INCLUSIVE",
    });
    expect(autoPpnIncl?.ppn).toBe(1100000);
    expect(autoPpnIncl?.pph21).toBe(0);

    const autoPpnAndPph21 = buildSwakelolaTaxEntryFromKwitansi(10000000, {
      taxMode: "WITH_TAX",
      ppnPct: 11,
      ppnBasis: "EXCLUSIVE",
      pphType: "PPH21",
      pphPct: 5,
    });
    expect(autoPpnAndPph21?.ppn).toBe(1100000);
    expect(autoPpnAndPph21?.pph21).toBe(500000);
  });

  it("uses PELAPORAN only (never merges REAL) for Pos B.3b Bantuan Sewa Rumah in PELAPORAN_SMART", () => {
    const categoriesWithB3b: SntRabCategoryRecord[] = [
      ...sampleCategories,
      {
        id: "cat-b-sewa",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "item-b3b",
            code: "3b",
            name: "Bantuan Sewa Rumah Fasilitator",
            totalBudget: 48000000,
            expenses: [
              {
                id: "exp-3b-pel-1",
                rabItemId: "item-b3b",
                amount: 2000000,
                description: "Bantuan Sewa Rumah Buton Tengah Sep 2026",
                date: "2026-09-30",
                status: "APPROVED",
                realizationType: "PELAPORAN",
                kwitansiRecord: { id: "k-3b-1", noKwitansi: "KWT.2026.09.30.120" },
              },
              {
                id: "exp-3b-real-1",
                rabItemId: "item-b3b",
                amount: 850000,
                description: "Sewa Kost Riil Kas Buton Tengah",
                date: "2026-09-15",
                status: "APPROVED",
                realizationType: "REAL",
              },
            ],
          },
        ],
      },
    ];

    const smart = extractSwakelolaExpenses(categoriesWithB3b, "PELAPORAN_SMART");
    const b3bSmart = smart.expenses.filter((e) => e.rabCode.toLowerCase() === "3b");
    expect(b3bSmart).toHaveLength(1);
    expect(b3bSmart[0].id).toBe("exp-3b-pel-1");
    expect(b3bSmart[0].realizationType).toBe("PELAPORAN");
    expect(b3bSmart[0].amount).toBe(2000000);

    const config = getDefaultSwakelolaConfig();
    const realisasi = buildSwakelolaRealisasiBundle(
      smart.expenses,
      smart.budgetByCode,
      smart.officialPaguTotal,
      config
    );
    const b3bRow = realisasi.total.rows.find((r) => r.code.toLowerCase() === "3b");
    expect(b3bRow?.jumlahRealisasi).toBe(2000000);

    // Mode REAL kas tetap menampilkan data REAL untuk rekonsiliasi kas internal
    const realOnly = extractSwakelolaExpenses(categoriesWithB3b, "REAL");
    const b3bReal = realOnly.expenses.filter((e) => e.rabCode.toLowerCase() === "3b");
    expect(b3bReal).toHaveLength(1);
    expect(b3bReal[0].amount).toBe(850000);
  });

  it("supports Versi BKU Maleo (19 Pos W2 incl. A.2), sequential voucher fallback, a.n. descriptions, and Maleo signatories", () => {
    const categoriesMixed: SntRabCategoryRecord[] = [
      {
        id: "cat-a",
        name: "A. BIAYA PERSONEL",
        items: [
          {
            id: "i-a1",
            code: "1",
            name: "Ketua Tim Pelaksana",
            totalBudget: 15000000,
            expenses: [
              {
                id: "exp-a1-pusat",
                rabItemId: "i-a1",
                amount: 3600000,
                description: "Honorarium Ketua Tim — a.n. Mutiara",
                date: "2026-10-09",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
          {
            id: "i-a4",
            code: "4",
            name: "Fasilitator",
            totalBudget: 120327396,
            expenses: [
              {
                id: "exp-a4-1",
                rabItemId: "i-a4",
                amount: 5729876,
                description: "Honorarium Fasilitator Kab. Buton Tengah bulan Oktober 2026",
                date: "2026-10-30",
                status: "APPROVED",
                realizationType: "PELAPORAN",
                fasilitator: { id: "f1", namaLengkap: "Muliyadi, S.Kom., M.Cs.", lokasiSNT: "Kab. Buton Tengah" },
              },
            ],
          },
        ],
      },
      {
        id: "cat-b",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "i-b4b",
            code: "4b",
            name: "Sertifikasi Master of Trainer",
            totalBudget: 24000000,
            expenses: [
              {
                id: "exp-b4b-1",
                rabItemId: "i-b4b",
                amount: 24000000,
                description: "Biaya sertifikasi STEM.org — a.n. STEM.org",
                date: "2026-09-15",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
        ],
      },
    ];

    const extracted = extractSwakelolaExpenses(categoriesMixed, "PELAPORAN_ONLY");
    const cfgMaleo = getDefaultSwakelolaConfig();
    cfgMaleo.bkuVersion = "MALEO_W2";
    cfgMaleo.taxByExpenseId["exp-a4-1"] = {
      golongan: "-",
      ppn: 0,
      pph21: 28649,
      pph22: 0,
      pph23: 0,
      sspb: 0,
      sudahDisetor: false,
    };

    const bku = buildSwakelolaBkuMonths(extracted.expenses, cfgMaleo);
    const sepRows = bku[0].rows;
    const oktRows = bku[1].rows;

    // A.1 excluded in MALEO_W2 mode; B.4b in Sep uses sequential voucher & avoids duplicate a.n.
    expect(oktRows.some((r) => r.sourceExpenseId === "exp-a1-pusat")).toBe(false);
    expect(sepRows[0].noBukti).toBe("001/BKU-SNT/MTC/IX/2026");
    expect(sepRows[0].uraian).toBe("Biaya sertifikasi STEM.org — a.n. STEM.org (B.4b)");

    // A.4 in Okt appends — a.n. Muliyadi and emits PJK-P/002
    const a4Row = oktRows.find((r) => r.sourceExpenseId === "exp-a4-1");
    expect(a4Row?.noBukti).toBe("002/BKU-SNT/MTC/X/2026");
    expect(a4Row?.uraian).toBe(
      "Honorarium Fasilitator Kab. Buton Tengah bulan Oktober 2026 — a.n. Muliyadi, S.Kom., M.Cs. (A.4)"
    );
    expect(oktRows.some((r) => r.noBukti === "PJK-P/002")).toBe(true);

    // Realisasi Anggaran scopes to 19 Wilayah 2 pos (including Pos A.2) in MALEO_W2 mode
    const realisasiMaleo = buildSwakelolaRealisasiBundle(
      extracted.expenses,
      extracted.budgetByCode,
      extracted.officialPaguTotal,
      cfgMaleo
    );
    expect(realisasiMaleo.total.rows).toHaveLength(19);
    expect(realisasiMaleo.total.rows.some((r) => r.code === "1")).toBe(false);

    // PDF output reflects Maleo signatories in MALEO_W2 mode vs Wilayah 2 in WILAYAH_2 mode
    const maleoPdf = renderSwakelolaBkuPdfHtml(bku, cfgMaleo);
    expect(maleoPdf).toContain("Mutiara Hikma Mahendradatta, BBA., MBA");
    expect(maleoPdf).toContain("Rika Anggia, S.Ak., M.Ak.");

    const cfgW2 = { ...cfgMaleo, bkuVersion: "WILAYAH_2" as const };
    const w2Pdf = renderSwakelolaBkuPdfHtml(buildSwakelolaBkuMonths(extracted.expenses, cfgW2), cfgW2);
    expect(w2Pdf).toContain("Jully Tjindrawan, MBA");
    expect(w2Pdf).toContain("Galvin Amaris Limbrawan");
  });

  it("attaches multiple Google Drive links per BKU row, sanitizes unsafe URLs, exports Excel hyperlinks (K..L), and toggles PDF Link Bukti", () => {
    const sanitized = sanitizeSwakelolaDriveLinks([
      {
        id: "l1",
        label: "Kwitansi Korwil Sept.pdf",
        url: "https://drive.google.com/file/d/abc123/view?usp=sharing",
        docType: "Kwitansi",
      },
      {
        id: "l-bad",
        label: "Unsafe Link",
        url: "javascript:alert(1)",
        docType: "Lainnya",
      },
      {
        id: "l2",
        label: "Slip Honor Korwil Sept.pdf",
        url: "https://drive.google.com/file/d/def456/view?usp=sharing",
        docType: "Slip Honor",
      },
    ]);
    expect(sanitized).toHaveLength(2);
    expect(sanitized.map((l) => l.id)).toEqual(["l1", "l2"]);

    const { expenses } = extractSwakelolaExpenses(sampleCategories, "PELAPORAN_ONLY");
    const mergedCfg = mergeSwakelolaConfig({
      manualBkuEntries: [
        {
          id: "m-rtgs",
          monthKey: "2026-09",
          kind: "TRANSFER_PUSAT",
          tanggal: "2026-09-05",
          noBukti: "SP2D-001",
          uraian: "Terima Transfer Dana Pusat Termin I (70%)",
          debit: 600000000,
          kredit: 0,
        },
      ],
      driveLinksByRowKey: {
        "exp:exp-a3-sep": [
          {
            id: "g1",
            label: "Kwitansi_Korwil_Sept.pdf",
            url: "https://drive.google.com/file/d/kwt-sep/view?usp=sharing",
            docType: "Kwitansi",
          },
          {
            id: "g2",
            label: "Slip_Honor_Korwil_Sept.pdf",
            url: "https://drive.google.com/file/d/slip-sep/view?usp=sharing",
            docType: "Slip Honor",
          },
        ],
        "manual:m-rtgs": [
          {
            id: "g3",
            label: "Bukti_RTGS_Termin1.pdf",
            url: "https://drive.google.com/file/d/rtgs-1/view?usp=sharing",
            docType: "Bukti Transfer",
          },
        ],
      },
    });

    const bkuMonths = buildSwakelolaBkuMonths(expenses, mergedCfg);
    const sepSheetData = bkuMonths[0];
    const rtgsRow = sepSheetData.rows.find((r) => r.linkRowKey === "manual:m-rtgs");
    const sepBelanjaRow = sepSheetData.rows.find((r) => r.linkRowKey === "exp:exp-a3-sep");

    expect(rtgsRow?.driveLinks).toHaveLength(1);
    expect(rtgsRow?.driveLinks?.[0].label).toBe("Bukti_RTGS_Termin1.pdf");
    expect(sepBelanjaRow?.driveLinks).toHaveLength(2);
    expect(sepBelanjaRow?.driveLinks?.[1].url).toBe(
      "https://drive.google.com/file/d/slip-sep/view?usp=sharing"
    );

    // Excel workbook preserves formulas in A..G and emits helper columns H..L with active SheetJS hyperlinks
    const wb = buildBkuWorkbook(bkuMonths, mergedCfg);
    const sepWs = wb.Sheets["BKU Sept"];
    const oktWs = wb.Sheets["BKU Okt"];
    expect(oktWs["E18"]?.f).toContain("'BKU Sept'!G");

    // Header row is row 13 (0-indexed r=12, merged across rows 13-15)
    expect(sepWs["H13"]?.v).toBe("Kode RAB");
    expect(sepWs["I13"]?.v).toBe("Jenis / Tag");
    expect(sepWs["J13"]?.v).toBe("Keterangan");
    expect(sepWs["K13"]?.v).toBe("Link Bukti 1");
    expect(sepWs["L13"]?.v).toBe("Link Bukti 2");

    // Row 18 = RTGS manual entry, Row 19 = exp-a3-sep
    expect(sepWs["K18"]?.v).toBe("Bukti_RTGS_Termin1.pdf");
    expect(sepWs["K18"]?.l?.Target).toBe("https://drive.google.com/file/d/rtgs-1/view?usp=sharing");
    expect(sepWs["H19"]?.v).toBe("A.3");
    expect(sepWs["K19"]?.v).toBe("Kwitansi_Korwil_Sept.pdf");
    expect(sepWs["K19"]?.l?.Target).toBe("https://drive.google.com/file/d/kwt-sep/view?usp=sharing");
    expect(sepWs["L19"]?.v).toBe("Slip_Honor_Korwil_Sept.pdf");
    expect(sepWs["L19"]?.l?.Target).toBe("https://drive.google.com/file/d/slip-sep/view?usp=sharing");

    // Oktober sheet has 0 multi-links, so column K header is "Link Bukti" without column L
    expect(oktWs["K13"]?.v).toBe("Link Bukti");
    expect(oktWs["L13"]).toBeUndefined();

    // PDF toggle: includeDriveLinks=true shows landscape & clickable <a> links; false hides them
    const pdfWithLinks = renderSwakelolaBkuPdfHtml([sepSheetData], mergedCfg, {
      includeDriveLinks: true,
    });
    expect(pdfWithLinks).toContain("size: A4 landscape");
    expect(pdfWithLinks).toContain("Link Bukti");
    expect(pdfWithLinks).toContain('href="https://drive.google.com/file/d/kwt-sep/view?usp=sharing"');
    expect(pdfWithLinks).toContain("Slip_Honor_Korwil_Sept.pdf");

    const pdfWithoutLinks = renderSwakelolaBkuPdfHtml([sepSheetData], mergedCfg, {
      includeDriveLinks: false,
    });
    expect(pdfWithoutLinks).toContain("size: A4 portrait");
    expect(pdfWithoutLinks).not.toContain("Link Bukti");
    expect(pdfWithoutLinks).not.toContain("Kwitansi_Korwil_Sept.pdf");
  });

  it("auto-applies BKU Utama tax rules (PPh 21 & PPh 23) with R26 cross-month remittance across BKU, Realisasi Anggaran, and Rekap Pajak", () => {
    const categoriesWithBkuTaxPos: SntRabCategoryRecord[] = [
      {
        id: "cat-a",
        name: "A. BIAYA PERSONEL",
        items: [
          {
            id: "item-a3",
            code: "3",
            name: "Koordinator Wilayah",
            totalBudget: 37800000,
            expenses: [
              {
                id: "e-a3-okt",
                rabItemId: "item-a3",
                amount: 10800000,
                description: "Honorarium Korwil September 2026",
                date: "2026-10-09",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
              {
                id: "e-a3-nov",
                rabItemId: "item-a3",
                amount: 10800000,
                description: "Honorarium Korwil November 2026",
                date: "2026-11-30",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
          {
            id: "item-a4",
            code: "4",
            name: "Fasilitator KKA & Robotika",
            totalBudget: 120327396,
            expenses: [
              {
                id: "e-a4-okt",
                rabItemId: "item-a4",
                amount: 5729876,
                description: "Honorarium Fasilitator September 2026",
                date: "2026-10-09",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
        ],
      },
      {
        id: "cat-b",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "item-b4b",
            code: "4b",
            name: "Sertifikasi STEM.org",
            totalBudget: 24000000,
            expenses: [
              {
                id: "e-b4b-sep",
                rabItemId: "item-b4b",
                amount: 24000000,
                description: "Biaya sertifikasi internasional STEM.org",
                date: "2026-09-15",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
          {
            id: "item-b2a",
            code: "2a",
            name: "Perjadin Korwil - Transportasi",
            totalBudget: 90000000,
            expenses: [
              {
                id: "e-b2a-sep",
                rabItemId: "item-b2a",
                amount: 6000000,
                description: "Tiket PP Korwil aktual",
                date: "2026-09-24",
                status: "APPROVED",
                realizationType: "PELAPORAN",
              },
            ],
          },
        ],
      },
    ];

    const { expenses, budgetByCode, officialPaguTotal } = extractSwakelolaExpenses(
      categoriesWithBkuTaxPos,
      "PELAPORAN_ONLY"
    );
    const config = getDefaultSwakelolaConfig();
    config.autoApplyMaleoBkuTax = true;
    config.manualBkuEntries = [
      {
        id: "t1",
        monthKey: "2026-09",
        kind: "TRANSFER_PUSAT",
        tanggal: "2026-09-08",
        noBukti: "SP2D-001",
        uraian: "Transfer Termin I",
        debit: 100000000,
        kredit: 0,
      },
    ];

    const bkuMonths = buildSwakelolaBkuMonths(expenses, config);
    const sepBku = bkuMonths[0];
    const oktBku = bkuMonths[1];
    const novBku = bkuMonths[2];

    // September: B.4b PPh 23 = Rp432.432 withheld in Sept (NOT yet remitted in Sept -> pajakBelumDisetor = 432432); B.2a exempt (0)
    expect(sepBku.rows.some((r) => r.rowKind === "PAJAK_POTONG" && r.debit === 432432)).toBe(true);
    expect(sepBku.rows.some((r) => r.rowKind === "PAJAK_SETOR")).toBe(false);
    expect(sepBku.closing.pajakBelumDisetor).toBe(432432);

    // Oktober: Sept B.4b tax remitted on 2026-10-14 (PJK-S/IX), while Oct A.3 (270000) + A.4 (28649) = 298649 withheld & unpaid at end of Oct
    expect(oktBku.rows.some((r) => r.rowKind === "PAJAK_SETOR" && r.tanggal === "2026-10-14" && r.kredit === 432432)).toBe(true);
    expect(oktBku.closing.pajakBelumDisetor).toBe(270000 + 28649);

    // November: Oct taxes (270000 + 28649) remitted on 2026-11-13 (PJK-S/X), while Nov A.3 (270000) remains unpaid
    expect(
      novBku.rows
        .filter((r) => r.rowKind === "PAJAK_SETOR" && r.tanggal === "2026-11-13")
        .reduce((s, r) => s + r.kredit, 0)
    ).toBe(270000 + 28649);
    expect(novBku.closing.pajakBelumDisetor).toBe(270000);

    // Realisasi Anggaran reflects PPh 21 monthly columns automatically
    const realisasi = buildSwakelolaRealisasiBundle(expenses, budgetByCode, officialPaguTotal, config);
    expect(realisasi.tahap1.totalByMonthPph21["2026-10"]).toBe(270000 + 28649);
    expect(realisasi.tahap1.totalByMonthPph21["2026-11"]).toBe(270000);

    // Rekap Pajak summarizes both PPh 21 and PPh 23 + unpaid Nov tax
    const rekap = buildSwakelolaRekapPajak(expenses, config, "ALL", false);
    expect(rekap.rows).toHaveLength(4);
    expect(rekap.totalPph21).toBe(270000 + 28649 + 270000);
    expect(rekap.totalPph23).toBe(432432);
    expect(rekap.totalBelumDisetor).toBe(270000);

    // Bulk helper builds exact taxByExpenseId map for taxable expenses only
    const builtMap = buildMaleoBkuTaxMapForExpenses(expenses, {}, true);
    expect(Object.keys(builtMap).sort()).toEqual(["e-a3-nov", "e-a3-okt", "e-a4-okt", "e-b4b-sep"]);
    expect(builtMap["e-b2a-sep"]).toBeUndefined();
  });

  it("isolates REAL mode strictly from PELAPORAN and includes extra months dynamically", () => {
    const extraCategories: SntRabCategoryRecord[] = [
      ...sampleCategories,
      {
        id: "cat-b-jan",
        name: "B. BIAYA NONPERSONEL",
        items: [
          {
            id: "item-b3a-jan",
            code: "3a",
            name: "Biaya Perjalanan Pindah Fasilitator (Transport PP)",
            totalBudget: 45000000,
            expenses: [
              {
                id: "exp-b3a-jan",
                rabItemId: "item-b3a-jan",
                amount: 1200000,
                description: "Transportasi Fasil Tambahan Jan 2027",
                date: "2027-01-10",
                status: "APPROVED",
                realizationType: "REAL",
              },
            ],
          },
        ],
      },
    ];

    const { expenses, budgetByCode, officialPaguTotal } = extractSwakelolaExpenses(
      extraCategories,
      "REAL"
    );
    expect(expenses).toHaveLength(2);
    expect(expenses.every((e) => e.realizationType === "REAL")).toBe(true);

    const config = getDefaultSwakelolaConfig();
    const bkuMonths = buildSwakelolaBkuMonths(expenses, config);
    expect(bkuMonths.map((m) => m.month.key)).toContain("2027-01");

    const realisasi = buildSwakelolaRealisasiBundle(
      expenses,
      budgetByCode,
      officialPaguTotal,
      config
    );
    expect(realisasi.total.totalRealisasi).toBe(2700000);
    expect(realisasi.total.totalSisaPagu).toBe(realisasi.total.totalPagu - 2700000);
  });
});
