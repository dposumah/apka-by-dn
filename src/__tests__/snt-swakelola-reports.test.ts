import { describe, it, expect } from "vitest";
import {
  buildSwakelolaBkuMonths,
  buildSwakelolaRealisasiBundle,
  buildSwakelolaRekapPajak,
  extractSwakelolaExpenses,
  getDefaultSwakelolaConfig,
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

    // Oktober carries over 589.740.000, - 24.268.320 + 2.404.969 (PJK P) - 2.404.969 (PJK S) = 565.471.680
    expect(bkuMonths[1].saldoAwal).toBe(589740000);
    expect(bkuMonths[1].saldoAkhir).toBe(565471680);
    expect(bkuMonths[1].rows.some((r) => r.noBukti === "NTPN-001")).toBe(true);

    // Realisasi Anggaran 3 sheets (Tahap 1 = Sep-Nov, Tahap 2 = Des, Total = Sep-Des)
    const realisasi = buildSwakelolaRealisasiBundle(
      expenses,
      budgetByCode,
      officialPaguTotal,
      config
    );
    expect(realisasi.tahap1.rows).toHaveLength(23);
    expect(realisasi.tahap1.totalRealisasi).toBe(10800000 + 24268320);
    expect(realisasi.tahap1.totalByMonthPph21["2026-09"]).toBe(540000);
    expect(realisasi.tahap2.totalRealisasi).toBe(5400000);
    expect(realisasi.total.totalRealisasi).toBe(10800000 + 24268320 + 5400000);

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
  });
});
