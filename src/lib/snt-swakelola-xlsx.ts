import * as XLSX from "xlsx";
import {
  resolveEffectiveSwakelolaConfig,
  SwakelolaBkuMonthSheet,
  SwakelolaRealisasiBundle,
  SwakelolaRealisasiSheetModel,
  SwakelolaRekapPajakModel,
  SwakelolaReportConfig,
} from "./snt-swakelola-reports";

const NUM_FMT = "#,##0";

function setCell(
  ws: XLSX.WorkSheet,
  r0: number,
  c0: number,
  val: string | number,
  opts?: { formula?: string; numFmt?: string; hyperlink?: { Target: string; Tooltip?: string } }
) {
  const addr = XLSX.utils.encode_cell({ r: r0, c: c0 });
  if (opts?.formula) {
    ws[addr] = {
      t: "n",
      v: typeof val === "number" ? val : 0,
      f: opts.formula,
      z: opts.numFmt || NUM_FMT,
    };
  } else if (typeof val === "number") {
    ws[addr] = {
      t: "n",
      v: val,
      z: opts?.numFmt || NUM_FMT,
    };
  } else {
    ws[addr] = {
      t: "s",
      v: val,
      ...(opts?.hyperlink ? { l: opts.hyperlink } : {}),
    };
  }
}

function finalizeSheetRange(ws: XLSX.WorkSheet, maxRow0: number, maxCol0: number) {
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: maxRow0, c: maxCol0 },
  });
}

function formatDateExcelDisplay(isoDate: string): string {
  if (!isoDate) return "";
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agt",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${m[3]} ${monthNames[idx]} ${m[1]}`;
}

/**
 * Membangun Workbook Excel (.xlsx) untuk Format Buku Kas Umum (BKU)
 * — 1 sheet per bulan (BKU Sept, BKU Okt, BKU Nov, BKU Des, opsional BKU Agt)
 * lengkap dengan rumus running saldo, SUBTOTAL, link saldo awal antar-sheet,
 * dan Berita Acara Penutupan Kas.
 */
export function buildBkuWorkbook(
  months: SwakelolaBkuMonthSheet[],
  config: SwakelolaReportConfig
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;
  const prevSheetTotalRowMap = new Map<number, { sheetName: string; totalRow1: number }>();

  months.forEach((sheetData, mIdx) => {
    const ws: XLSX.WorkSheet = {};
    const merges: XLSX.Range[] = [];

    // Header resmi Kemendikdasmen (persis Format Buku Kas Umum.xlsx)
    setCell(ws, 1, 0, `BUKU KAS UMUM ${meta.namaLembaga.toUpperCase()}`);
    merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 6 } });

    setCell(ws, 2, 0, `Periode : BULAN ${sheetData.month.fullLabel.toUpperCase()}`);
    merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: 6 } });

    const headerMetaRows: Array<[string, string]> = [
      ["Kementerian/Lembaga", `: ${meta.kementerian}`],
      ["Unit Organisasi", `: ${meta.unitOrganisasi}`],
      ["Lokasi", `: ${meta.lokasi}`],
      ["Satuan Kerja", `: ${meta.satuanKerja}`],
      ["Tahun Anggaran", `: ${meta.tahunAnggaran}`],
      ["KPPN", `: ${meta.kppn}`],
    ];
    headerMetaRows.forEach(([k, v], i) => {
      const r = 4 + i;
      setCell(ws, r, 0, k);
      merges.push({ s: { r, c: 0 }, e: { r, c: 1 } });
      setCell(ws, r, 3, v);
      merges.push({ s: { r, c: 3 }, e: { r, c: 6 } });
    });

    // Header Tabel (Row 13-15 -> 0-indexed 12-14)
    const maxLinksOnSheet = Math.max(
      1,
      ...sheetData.rows.map((r) => r.driveLinks?.length || 0)
    );
    setCell(ws, 12, 0, "Tanggal");
    merges.push({ s: { r: 12, c: 0 }, e: { r: 14, c: 0 } });
    setCell(ws, 12, 1, "Nomor Bukti Pembukuan");
    merges.push({ s: { r: 12, c: 1 }, e: { r: 14, c: 1 } });
    setCell(ws, 12, 2, "Nama Penerima dan Uraian");
    merges.push({ s: { r: 12, c: 2 }, e: { r: 14, c: 3 } });
    setCell(ws, 12, 4, "Debit");
    merges.push({ s: { r: 12, c: 4 }, e: { r: 14, c: 4 } });
    setCell(ws, 12, 5, "Kredit");
    merges.push({ s: { r: 12, c: 5 }, e: { r: 14, c: 5 } });
    setCell(ws, 12, 6, "Saldo");
    merges.push({ s: { r: 12, c: 6 }, e: { r: 14, c: 6 } });
    // Kolom bantu sesuai format BKU Yayasan Maleo: H=Kode RAB, I=Tag, J=Keterangan, K+=Link Bukti (Hyperlink aktif)
    setCell(ws, 12, 7, "Kode RAB");
    merges.push({ s: { r: 12, c: 7 }, e: { r: 14, c: 7 } });
    setCell(ws, 12, 8, "Jenis / Tag");
    merges.push({ s: { r: 12, c: 8 }, e: { r: 14, c: 8 } });
    setCell(ws, 12, 9, "Keterangan");
    merges.push({ s: { r: 12, c: 9 }, e: { r: 14, c: 9 } });
    for (let li = 0; li < maxLinksOnSheet; li++) {
      const colIdx = 10 + li;
      setCell(ws, 12, colIdx, maxLinksOnSheet > 1 ? `Link Bukti ${li + 1}` : "Link Bukti");
      merges.push({ s: { r: 12, c: colIdx }, e: { r: 14, c: colIdx } });
    }

    // Baris nomor kolom (Row 16 -> 0-indexed 15)
    setCell(ws, 15, 0, "1");
    setCell(ws, 15, 1, "2");
    setCell(ws, 15, 2, "3");
    merges.push({ s: { r: 15, c: 2 }, e: { r: 15, c: 3 } });
    setCell(ws, 15, 4, "4");
    setCell(ws, 15, 5, "5");
    setCell(ws, 15, 6, "6");

    // Data rows dimulai pada Row 18 (0-indexed 17)
    const startRow0 = 17;
    const dataRows = sheetData.rows;

    if (dataRows.length === 0) {
      setCell(ws, startRow0, 0, formatDateExcelDisplay(`${sheetData.month.key}-01`));
      setCell(ws, startRow0, 2, "Belum ada transaksi pada bulan ini");
      merges.push({ s: { r: startRow0, c: 2 }, e: { r: startRow0, c: 3 } });
      setCell(ws, startRow0, 4, 0);
      setCell(ws, startRow0, 5, 0);
      setCell(ws, startRow0, 6, 0, { formula: `E${startRow0 + 1}-F${startRow0 + 1}` });
    } else {
      dataRows.forEach((row, idx) => {
        const r0 = startRow0 + idx;
        const r1 = r0 + 1; // 1-based Excel row
        setCell(ws, r0, 0, formatDateExcelDisplay(row.tanggal));
        setCell(ws, r0, 1, row.noBukti || "");
        setCell(ws, r0, 2, row.uraian);
        merges.push({ s: { r: r0, c: 2 }, e: { r: r0, c: 3 } });

        const prevSheet = prevSheetTotalRowMap.get(mIdx - 1);
        if (idx === 0 && row.rowKind === "SALDO_AWAL" && prevSheet) {
          const refFormula = `'${prevSheet.sheetName}'!G${prevSheet.totalRow1}`;
          setCell(ws, r0, 4, row.debit, { formula: refFormula });
          setCell(ws, r0, 5, 0);
          setCell(ws, r0, 6, row.saldo, { formula: refFormula });
        } else {
          setCell(ws, r0, 4, row.debit);
          setCell(ws, r0, 5, row.kredit);
          const saldoFormula =
            idx === 0
              ? `E${r1}-F${r1}`
              : `G${r1 - 1}+E${r1}-F${r1}`;
          setCell(ws, r0, 6, row.saldo, { formula: saldoFormula });
        }

        // Kolom bantu H, I, J & K+ (Hyperlink aktif Google Drive)
        if (row.rabDisplayCode) setCell(ws, r0, 7, row.rabDisplayCode);
        if (row.excelTag) setCell(ws, r0, 8, row.excelTag);
        if (row.excelNote) setCell(ws, r0, 9, row.excelNote);
        if (row.driveLinks && row.driveLinks.length > 0) {
          row.driveLinks.forEach((lk, li) => {
            setCell(ws, r0, 10 + li, lk.label, {
              hyperlink: {
                Target: lk.url,
                Tooltip: `${lk.label} (${lk.url})`,
              },
            });
          });
        }
      });
    }

    const lastDataRow0 = startRow0 + Math.max(1, dataRows.length) - 1;
    const totalRow0 = lastDataRow0 + 2;
    const totalRow1 = totalRow0 + 1;
    prevSheetTotalRowMap.set(mIdx, { sheetName: sheetData.month.sheetName, totalRow1 });

    setCell(ws, totalRow0, 0, "Jumlah");
    merges.push({ s: { r: totalRow0, c: 0 }, e: { r: totalRow0, c: 3 } });
    setCell(ws, totalRow0, 4, sheetData.totalDebit, {
      formula: `SUBTOTAL(9,E${startRow0 + 1}:E${lastDataRow0 + 1})`,
    });
    setCell(ws, totalRow0, 5, sheetData.totalKredit, {
      formula: `SUBTOTAL(9,F${startRow0 + 1}:F${lastDataRow0 + 1})`,
    });
    setCell(ws, totalRow0, 6, sheetData.saldoAkhir, {
      formula: `E${totalRow1}-F${totalRow1}`,
    });

    // Berita Acara Penutupan Kas Akhir Bulan
    const closeStart0 = totalRow0 + 2;
    setCell(ws, closeStart0, 0, sheetData.closing.tanggalPenutupanText);
    merges.push({ s: { r: closeStart0, c: 0 }, e: { r: closeStart0, c: 6 } });

    const saldoHead0 = closeStart0 + 2;
    setCell(ws, saldoHead0, 0, "Saldo Buku Kas Umum");
    const closingItems: Array<[string, number]> = [
      ["Saldo Kas Tunai", sheetData.closing.kasTunai],
      ...(sheetData.bkuTaxMode === "NON_TAX"
        ? []
        : ([["Pajak yang belum disetor", sheetData.closing.pajakBelumDisetor]] as Array<[string, number]>)),
      ["Saldo Kas Bank", sheetData.closing.kasBank],
      ["Bunga Bank", sheetData.closing.bungaBank],
      ["Uang Pembukaan Rekening", sheetData.closing.uangPembukaanRekening],
    ];
    closingItems.forEach(([label, val], idx) => {
      const r0 = saldoHead0 + 1 + idx;
      setCell(ws, r0, 0, label);
      merges.push({ s: { r: r0, c: 0 }, e: { r: r0, c: 1 } });
      setCell(ws, r0, 2, ":");
      setCell(ws, r0, 3, val, { numFmt: "#,##0.00" });
    });

    const closeSumRow0 = saldoHead0 + 1 + closingItems.length;
    setCell(ws, closeSumRow0, 0, "Jumlah");
    merges.push({ s: { r: closeSumRow0, c: 0 }, e: { r: closeSumRow0, c: 1 } });
    setCell(ws, closeSumRow0, 2, ":");
    setCell(ws, closeSumRow0, 3, sheetData.closing.totalPenutupan, {
      formula: `SUM(D${saldoHead0 + 2}:D${closeSumRow0})`,
      numFmt: "#,##0.00",
    });

    // Blok Tanda Tangan
    const sigStart0 = closeSumRow0 + 2;
    setCell(ws, sigStart0, 0, "Mengetahui,");
    setCell(ws, sigStart0, 4, `${meta.kotaPengesahan}, ${sheetData.month.fullLabel}`);
    merges.push({ s: { r: sigStart0, c: 4 }, e: { r: sigStart0, c: 6 } });

    setCell(ws, sigStart0 + 1, 0, meta.jabatanMengetahui?.trim() || "Koordinator Wilayah 2");
    setCell(ws, sigStart0 + 1, 4, "Tenaga Administrasi");
    setCell(ws, sigStart0 + 2, 0, meta.namaLembaga);
    setCell(ws, sigStart0 + 2, 4, meta.namaLembaga);

    setCell(ws, sigStart0 + 6, 0, meta.ketuaTimPelaksana);
    merges.push({ s: { r: sigStart0 + 6, c: 0 }, e: { r: sigStart0 + 6, c: 2 } });
    setCell(ws, sigStart0 + 6, 4, meta.tenagaAdministrasi);
    merges.push({ s: { r: sigStart0 + 6, c: 4 }, e: { r: sigStart0 + 6, c: 6 } });

    if (meta.nipKetua && meta.nipKetua.trim() !== "-") {
      setCell(ws, sigStart0 + 7, 0, `NIK. ${meta.nipKetua}`);
    }
    if (meta.nipAdmin && meta.nipAdmin.trim() !== "-") {
      setCell(ws, sigStart0 + 7, 4, `NIK. ${meta.nipAdmin}`);
    }

    ws["!merges"] = merges;
    ws["!cols"] = [
      { wch: 15 },
      { wch: 24 },
      { wch: 30 },
      { wch: 26 },
      { wch: 18 },
      { wch: 18 },
      { wch: 20 },
      { wch: 10 },
      { wch: 14 },
      { wch: 22 },
      ...Array.from({ length: maxLinksOnSheet }, () => ({ wch: 42 })),
    ];
    finalizeSheetRange(ws, sigStart0 + 8, 9 + maxLinksOnSheet);
    XLSX.utils.book_append_sheet(wb, ws, sheetData.month.sheetName);
  });

  return wb;
}

function buildSingleRealisasiSheet(
  sheet: SwakelolaRealisasiSheetModel,
  config: SwakelolaReportConfig
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;
  const includeTax =
    (sheet.realisasiTaxMode || config.realisasiTaxMode || "WITH_TAX") === "WITH_TAX";
  const colsPerMonth = includeTax ? 2 : 1;

  // Layout kolom dinamis mengikuti jumlah bulan & mode pajak:
  // Col 0 (A): spacer
  // Col 1 (B): No
  // Col 2-3 (C-D): Nama Kegiatan (merged)
  // Col 4 .. 4 + months.length*colsPerMonth - 1: [Bulan] (dan [PPh 21 Bulan] bila includeTax)
  // Next 4 cols: Jumlah Realisasi, Pagu, Saldo Dana Yang Ditransfer, Sisa Pagu
  const monthStartCol = 4;
  const realisasiCol = monthStartCol + sheet.months.length * colsPerMonth;
  const paguCol = realisasiCol + 1;
  const saldoCol = realisasiCol + 2;
  const sisaCol = realisasiCol + 3;

  const colLetter = (c0: number) => XLSX.utils.encode_col(c0);

  // Title (Rows 2-4 -> 0-indexed 1-3)
  setCell(ws, 1, 1, `${sheet.titleLine1}${includeTax ? "" : " (TANPA PAJAK)"}`);
  merges.push({ s: { r: 1, c: 1 }, e: { r: 1, c: sisaCol } });
  setCell(ws, 2, 1, sheet.titleLine2);
  merges.push({ s: { r: 2, c: 1 }, e: { r: 2, c: sisaCol } });
  setCell(ws, 3, 1, `${meta.namaLembaga.toUpperCase()} TAHUN ${meta.tahunAnggaran}`);
  merges.push({ s: { r: 3, c: 1 }, e: { r: 3, c: sisaCol } });

  // Table Headers (Rows 6-7 -> 0-indexed 5-6)
  setCell(ws, 5, 1, "No");
  merges.push({ s: { r: 5, c: 1 }, e: { r: 6, c: 1 } });
  setCell(ws, 5, 2, "Nama Kegiatan");
  merges.push({ s: { r: 5, c: 2 }, e: { r: 6, c: 3 } });

  if (sheet.months.length > 0) {
    setCell(
      ws,
      5,
      monthStartCol,
      includeTax ? "Realisasi & Potongan PPh 21 Per Bulan" : "Realisasi Per Bulan"
    );
    if (realisasiCol - 1 > monthStartCol) {
      merges.push({
        s: { r: 5, c: monthStartCol },
        e: { r: 5, c: realisasiCol - 1 },
      });
    }
    sheet.months.forEach((m, idx) => {
      const cAmt = monthStartCol + idx * colsPerMonth;
      setCell(ws, 6, cAmt, m.label);
      if (includeTax) {
        setCell(ws, 6, cAmt + 1, `PPh 21 ${m.label}`);
      }
    });
  }

  setCell(ws, 5, realisasiCol, "Jumlah Realisasi");
  merges.push({ s: { r: 5, c: realisasiCol }, e: { r: 6, c: realisasiCol } });
  setCell(ws, 5, paguCol, "Pagu");
  merges.push({ s: { r: 5, c: paguCol }, e: { r: 6, c: paguCol } });
  setCell(ws, 5, saldoCol, "Saldo Dana Yang Ditransfer");
  merges.push({ s: { r: 5, c: saldoCol }, e: { r: 6, c: saldoCol } });
  setCell(ws, 5, sisaCol, "Sisa Pagu");
  merges.push({ s: { r: 5, c: sisaCol }, e: { r: 6, c: sisaCol } });

  // Row 8 (0-indexed 7): A. Pagu Total
  setCell(ws, 7, 1, "A");
  setCell(ws, 7, 2, "Pagu Total");
  merges.push({ s: { r: 7, c: 2 }, e: { r: 7, c: 3 } });
  setCell(ws, 7, paguCol, sheet.paguTotal);

  // Row 9 (0-indexed 8): B. Saldo Awal (70%) / Transfer 30%
  setCell(ws, 8, 1, "B");
  setCell(ws, 8, 2, sheet.saldoAwalLabel);
  merges.push({ s: { r: 8, c: 2 }, e: { r: 8, c: 3 } });
  setCell(ws, 8, saldoCol, sheet.danaDitransfer);

  // Row 10 (0-indexed 9): C. Kegiatan (Sesuai RAB)
  setCell(ws, 9, 1, "C");
  setCell(ws, 9, 2, "Kegiatan (Sesuai RAB)");
  merges.push({ s: { r: 9, c: 2 }, e: { r: 9, c: 3 } });

  // 23 Baris RAB mulai Row 11 (0-indexed 10)
  const firstItemRow0 = 10;
  sheet.rows.forEach((row, idx) => {
    const r0 = firstItemRow0 + idx;
    const r1 = r0 + 1;
    setCell(ws, r0, 1, row.no);
    setCell(ws, r0, 2, row.name);
    merges.push({ s: { r: r0, c: 2 }, e: { r: r0, c: 3 } });

    const amountCellRefs: string[] = [];
    sheet.months.forEach((m, mIdx) => {
      const cAmt = monthStartCol + mIdx * colsPerMonth;
      const amt = row.byMonthAmount[m.key] || 0;
      setCell(ws, r0, cAmt, amt);
      if (includeTax) {
        const pph = row.byMonthPph21[m.key] || 0;
        setCell(ws, r0, cAmt + 1, pph);
      }
      amountCellRefs.push(`${colLetter(cAmt)}${r1}`);
    });

    const realFormula =
      amountCellRefs.length > 0 ? `SUM(${amountCellRefs.join(",")})` : "0";
    setCell(ws, r0, realisasiCol, row.jumlahRealisasi, { formula: realFormula });
    setCell(ws, r0, paguCol, row.pagu);

    const prevSaldoRef =
      idx === 0 ? `${colLetter(saldoCol)}9` : `${colLetter(saldoCol)}${r1 - 1}`;
    setCell(ws, r0, saldoCol, row.saldoDanaDitransfer, {
      formula: `${prevSaldoRef}-${colLetter(realisasiCol)}${r1}`,
    });
    setCell(ws, r0, sisaCol, row.sisaPagu, {
      formula: `${colLetter(paguCol)}${r1}-${colLetter(realisasiCol)}${r1}`,
    });
  });

  const lastItemRow0 = firstItemRow0 + sheet.rows.length - 1;
  const totalRow0 = lastItemRow0 + 1;
  const totalRow1 = totalRow0 + 1;

  setCell(ws, totalRow0, 1, "");
  setCell(ws, totalRow0, 2, "Jumlah");
  merges.push({ s: { r: totalRow0, c: 2 }, e: { r: totalRow0, c: 3 } });

  sheet.months.forEach((m, mIdx) => {
    const cAmt = monthStartCol + mIdx * colsPerMonth;
    setCell(ws, totalRow0, cAmt, sheet.totalByMonthAmount[m.key] || 0, {
      formula: `SUM(${colLetter(cAmt)}${firstItemRow0 + 1}:${colLetter(cAmt)}${lastItemRow0 + 1})`,
    });
    if (includeTax) {
      const cPph = cAmt + 1;
      setCell(ws, totalRow0, cPph, sheet.totalByMonthPph21[m.key] || 0, {
        formula: `SUM(${colLetter(cPph)}${firstItemRow0 + 1}:${colLetter(cPph)}${lastItemRow0 + 1})`,
      });
    }
  });

  setCell(ws, totalRow0, realisasiCol, sheet.totalRealisasi, {
    formula: `SUM(${colLetter(realisasiCol)}${firstItemRow0 + 1}:${colLetter(realisasiCol)}${lastItemRow0 + 1})`,
  });
  setCell(ws, totalRow0, paguCol, sheet.totalPagu, {
    formula: `SUM(${colLetter(paguCol)}${firstItemRow0 + 1}:${colLetter(paguCol)}${lastItemRow0 + 1})`,
  });
  setCell(ws, totalRow0, saldoCol, sheet.saldoAkhirTransfer, {
    formula: `${colLetter(saldoCol)}${lastItemRow0 + 1}`,
  });
  setCell(ws, totalRow0, sisaCol, sheet.totalSisaPagu, {
    formula: `SUM(${colLetter(sisaCol)}${firstItemRow0 + 1}:${colLetter(sisaCol)}${lastItemRow0 + 1})`,
  });

  // Ringkasan Kanan Bawah (persis Format Realisasi Anggaran.xlsx R50-R53)
  const sumStart0 = totalRow0 + 2;
  const labelCol = Math.max(2, realisasiCol - 1);
  setCell(ws, sumStart0, labelCol, "Pagu Total");
  merges.push({ s: { r: sumStart0, c: labelCol }, e: { r: sumStart0, c: paguCol } });
  setCell(ws, sumStart0, saldoCol, ":");
  setCell(ws, sumStart0, sisaCol, sheet.paguTotal, { formula: `${colLetter(paguCol)}8` });

  setCell(ws, sumStart0 + 1, labelCol, sheet.transferSummaryLabel);
  merges.push({ s: { r: sumStart0 + 1, c: labelCol }, e: { r: sumStart0 + 1, c: paguCol } });
  setCell(ws, sumStart0 + 1, saldoCol, ":");
  setCell(ws, sumStart0 + 1, sisaCol, sheet.danaDitransfer, { formula: `${colLetter(saldoCol)}9` });

  setCell(ws, sumStart0 + 2, labelCol, sheet.realisasiSummaryLabel);
  merges.push({ s: { r: sumStart0 + 2, c: labelCol }, e: { r: sumStart0 + 2, c: paguCol } });
  setCell(ws, sumStart0 + 2, saldoCol, ":");
  setCell(ws, sumStart0 + 2, sisaCol, sheet.totalRealisasi, {
    formula: `${colLetter(realisasiCol)}${totalRow1}`,
  });

  setCell(ws, sumStart0 + 3, labelCol, sheet.tidakTerserapLabel);
  merges.push({ s: { r: sumStart0 + 3, c: labelCol }, e: { r: sumStart0 + 3, c: paguCol } });
  setCell(ws, sumStart0 + 3, saldoCol, ":");
  setCell(ws, sumStart0 + 3, sisaCol, sheet.tidakTerserap, {
    formula: `${colLetter(sisaCol)}${sumStart0 + 2}-${colLetter(sisaCol)}${sumStart0 + 3}`,
  });

  const cols: XLSX.ColInfo[] = [
    { wch: 3 },
    { wch: 6 },
    { wch: 24 },
    { wch: 24 },
  ];
  sheet.months.forEach(() => {
    if (includeTax) {
      cols.push({ wch: 16 }, { wch: 14 });
    } else {
      cols.push({ wch: 16 });
    }
  });
  cols.push({ wch: 18 }, { wch: 18 }, { wch: 22 }, { wch: 18 });

  ws["!merges"] = merges;
  ws["!cols"] = cols;
  finalizeSheetRange(ws, sumStart0 + 5, sisaCol);
  return ws;
}

/**
 * Membangun Workbook Excel (.xlsx) untuk Format Realisasi Anggaran Swakelola Tipe III
 * — 3 sheet: Tahap 1, Tahap 2, dan Total.
 */
export function buildRealisasiWorkbook(
  bundle: SwakelolaRealisasiBundle,
  config: SwakelolaReportConfig
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, buildSingleRealisasiSheet(bundle.tahap1, config), "Tahap 1");
  XLSX.utils.book_append_sheet(wb, buildSingleRealisasiSheet(bundle.tahap2, config), "Tahap 2");
  XLSX.utils.book_append_sheet(wb, buildSingleRealisasiSheet(bundle.total, config), "Total");
  return wb;
}

/**
 * Membangun Workbook Excel (.xlsx) untuk Format Rekap Pajak (Kemendikdasmen)
 * dengan kolom PPN, PPh Ps. 21, PPh Ps. 22, PPh Ps. 23, SSPB, Jumlah Pajak, dan TOTAL PAJAK.
 */
export function buildRekapPajakWorkbook(
  model: SwakelolaRekapPajakModel,
  config: SwakelolaReportConfig,
  sheetName = "Rekap Pajak"
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;

  setCell(ws, 0, 0, `REKAPITULASI PAJAK ${meta.judulKegiatanPajak}`);
  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 10 } });

  setCell(ws, 1, 0, model.periodLabel);
  merges.push({ s: { r: 1, c: 0 }, e: { r: 1, c: 10 } });

  const metaRows: Array<[string, string]> = [
    ["Kementerian/Lembaga", `: ${meta.kementerian}`],
    ["Unit/Organisasi", `: ${meta.unitOrganisasi}`],
    ["Provinsi/Kab/Kota", `: ${meta.lokasi}`],
    ["Satuan Kerja", `: ${meta.satuanKerja}`],
    ["Tgl dan No. SP DIPA", `: ${meta.spDipa || "-"}`],
    ["Tahun Anggaran", `: ${meta.tahunAnggaran}`],
    ["KPPN", `: ${meta.kppn}`],
    ["MAK", `: ${meta.mak || "522191"}`],
  ];
  metaRows.forEach(([k, v], i) => {
    const r0 = 3 + i;
    setCell(ws, r0, 0, k);
    merges.push({ s: { r: r0, c: 0 }, e: { r: r0, c: 1 } });
    setCell(ws, r0, 2, v);
    merges.push({ s: { r: r0, c: 2 }, e: { r: r0, c: 10 } });
  });

  // Table Headers (Rows 13-14 -> 0-indexed 12-13)
  setCell(ws, 12, 0, "No.");
  merges.push({ s: { r: 12, c: 0 }, e: { r: 13, c: 0 } });
  setCell(ws, 12, 1, "Nama");
  merges.push({ s: { r: 12, c: 1 }, e: { r: 13, c: 1 } });
  setCell(ws, 12, 2, "Uraian");
  merges.push({ s: { r: 12, c: 2 }, e: { r: 13, c: 2 } });
  setCell(ws, 12, 3, "Jumlah Dana");
  merges.push({ s: { r: 12, c: 3 }, e: { r: 13, c: 3 } });
  setCell(ws, 12, 4, "Gol.");
  merges.push({ s: { r: 12, c: 4 }, e: { r: 13, c: 4 } });
  setCell(ws, 12, 5, "Jumlah Potongan");
  merges.push({ s: { r: 12, c: 5 }, e: { r: 12, c: 9 } });
  setCell(ws, 12, 10, "Jumlah Pajak");
  merges.push({ s: { r: 12, c: 10 }, e: { r: 13, c: 10 } });

  setCell(ws, 13, 5, "PPN");
  setCell(ws, 13, 6, "PPh Ps. 21");
  setCell(ws, 13, 7, "PPh Ps. 22");
  setCell(ws, 13, 8, "PPh Ps. 23");
  setCell(ws, 13, 9, "SSPB");

  // Data rows mulai Row 15 (0-indexed 14)
  const startRow0 = 14;
  if (model.rows.length === 0) {
    setCell(ws, startRow0, 0, 1);
    setCell(ws, startRow0, 1, "-");
    setCell(ws, startRow0, 2, "Belum ada potongan pajak tercatat pada periode ini");
    setCell(ws, startRow0, 3, 0);
    setCell(ws, startRow0, 4, "-");
    for (let c = 5; c <= 9; c++) setCell(ws, startRow0, c, 0);
    setCell(ws, startRow0, 10, 0, { formula: `SUM(F${startRow0 + 1}:J${startRow0 + 1})` });
  } else {
    model.rows.forEach((row, idx) => {
      const r0 = startRow0 + idx;
      const r1 = r0 + 1;
      setCell(ws, r0, 0, row.no);
      setCell(ws, r0, 1, row.nama);
      setCell(ws, r0, 2, row.uraian);
      setCell(ws, r0, 3, row.jumlahDana);
      setCell(ws, r0, 4, row.golongan || "-");
      setCell(ws, r0, 5, row.ppn);
      setCell(ws, r0, 6, row.pph21);
      setCell(ws, r0, 7, row.pph22);
      setCell(ws, r0, 8, row.pph23);
      setCell(ws, r0, 9, row.sspb);
      setCell(ws, r0, 10, row.jumlahPajak, { formula: `SUM(F${r1}:J${r1})` });
    });
  }

  const lastRow0 = startRow0 + Math.max(1, model.rows.length) - 1;
  const totalRow0 = lastRow0 + 1;

  setCell(ws, totalRow0, 0, "TOTAL PAJAK");
  merges.push({ s: { r: totalRow0, c: 0 }, e: { r: totalRow0, c: 2 } });
  setCell(ws, totalRow0, 3, model.totalDana, {
    formula: `SUM(D${startRow0 + 1}:D${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 5, model.totalPpn, {
    formula: `SUM(F${startRow0 + 1}:F${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 6, model.totalPph21, {
    formula: `SUM(G${startRow0 + 1}:G${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 7, model.totalPph22, {
    formula: `SUM(H${startRow0 + 1}:H${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 8, model.totalPph23, {
    formula: `SUM(I${startRow0 + 1}:I${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 9, model.totalSspb, {
    formula: `SUM(J${startRow0 + 1}:J${lastRow0 + 1})`,
  });
  setCell(ws, totalRow0, 10, model.totalPajak, {
    formula: `SUM(K${startRow0 + 1}:K${lastRow0 + 1})`,
  });

  // Tanda tangan
  const sigStart0 = totalRow0 + 3;
  setCell(ws, sigStart0, 2, "Mengetahui :");
  setCell(ws, sigStart0, 7, `${meta.kotaPengesahan}, ........................ ${meta.tahunAnggaran}`);
  setCell(ws, sigStart0 + 2, 2, meta.jabatanMengetahui?.trim() || "Koordinator Wilayah 2");
  setCell(ws, sigStart0 + 2, 7, "Tenaga Administrasi");
  setCell(ws, sigStart0 + 3, 2, meta.namaLembaga);
  setCell(ws, sigStart0 + 3, 7, meta.namaLembaga);
  setCell(ws, sigStart0 + 7, 2, meta.ketuaTimPelaksana);
  setCell(ws, sigStart0 + 7, 7, meta.tenagaAdministrasi);
  if (meta.nipKetua && meta.nipKetua.trim() !== "-") {
    setCell(ws, sigStart0 + 8, 2, `NIK. ${meta.nipKetua}`);
  }
  if (meta.nipAdmin && meta.nipAdmin.trim() !== "-") {
    setCell(ws, sigStart0 + 8, 7, `NIK. ${meta.nipAdmin}`);
  }

  ws["!merges"] = merges;
  ws["!cols"] = [
    { wch: 6 },
    { wch: 24 },
    { wch: 42 },
    { wch: 16 },
    { wch: 8 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
  ];
  finalizeSheetRange(ws, sigStart0 + 9, 10);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  return wb;
}
