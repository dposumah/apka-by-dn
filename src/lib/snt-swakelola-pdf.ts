import { formatCurrency } from "./format";
import { sanitizePdfFileName } from "./snt-rab-scope";
import { renderSignatureBoxHtml, resolveBuiltInSignatureUrl } from "./snt-brand-kop";
import {
  resolveEffectiveSwakelolaConfig,
  SwakelolaBkuMonthSheet,
  SwakelolaRealisasiSheetModel,
  SwakelolaRekapPajakModel,
  SwakelolaReportConfig,
} from "./snt-swakelola-reports";

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(val: number): string {
  if (!val || Math.abs(val) < 0.5) return "-";
  return formatCurrency(val);
}

function fmtDateShort(isoDate: string): string {
  if (!isoDate) return "-";
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function wrapSwakelolaPrintHtml(
  title: string,
  bodyHtml: string,
  orientation: "portrait" | "landscape" = "landscape"
): string {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; font-size: 9.5px; margin: 0; background: #f1f5f9; }
    .toolbar { position: sticky; top: 0; z-index: 40; display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #0f172a; color: #fff; padding: 10px 18px; }
    .toolbar button { background: #0d9488; color: #fff; border: none; padding: 7px 14px; border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 12px; }
    .sheet { background: #fff; max-width: ${orientation === "landscape" ? "1120px" : "820px"}; margin: 16px auto; padding: 20px 24px; box-shadow: 0 2px 10px rgba(15,23,42,0.08); }
    .page-break { page-break-before: always; break-before: page; margin-top: 22px; }
    @media print {
      body { background: #fff; }
      .toolbar { display: none !important; }
      .sheet { box-shadow: none; margin: 0; padding: 0; max-width: none; }
      .page-break { margin-top: 0; }
    }
    .doc-title { text-align: center; margin-bottom: 10px; }
    .doc-title h1 { margin: 0; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; }
    .doc-title h2 { margin: 2px 0 0; font-size: 11px; font-weight: 700; color: #334155; }
    table.meta-tbl { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 9.5px; }
    table.meta-tbl td { border: none; padding: 1.5px 4px; vertical-align: top; }
    table.meta-tbl td.k { width: 155px; font-weight: 600; color: #334155; }
    table.grid { width: 100%; border-collapse: collapse; font-size: 9px; }
    table.grid th, table.grid td { border: 1px solid #94a3b8; padding: 4px 5px; vertical-align: top; }
    table.grid thead th { background: #1e3a5f; color: #fff; font-weight: 700; text-align: center; }
    table.grid tr.sub-head th { background: #334155; color: #fff; font-size: 8.5px; }
    table.grid tr.num-row td { background: #f1f5f9; text-align: center; font-weight: 700; font-size: 8.5px; color: #475569; }
    table.grid tr.total-row td { background: #e2e8f0; font-weight: 800; }
    table.grid tr.sec-row td { background: #f8fafc; font-weight: 700; }
    .ctr { text-align: center; }
    .num { text-align: right; white-space: nowrap; }
    .mono { font-family: Consolas, monospace; font-size: 8.5px; }
    .closing-box { margin-top: 12px; font-size: 9.5px; }
    .closing-box p { margin: 0 0 6px; }
    table.closing-tbl { width: 420px; border-collapse: collapse; font-size: 9.5px; }
    table.closing-tbl td { padding: 2px 4px; border: none; }
    table.closing-tbl tr.sum td { border-top: 1px solid #334155; font-weight: 700; padding-top: 4px; }
    table.summary-box { margin-top: 12px; margin-left: auto; width: 380px; border-collapse: collapse; font-size: 9.5px; }
    table.summary-box td { padding: 3px 6px; border: 1px solid #cbd5e1; }
    table.summary-box td.lbl { font-weight: 600; background: #f8fafc; }
    table.sign-tbl { width: 100%; border-collapse: collapse; margin-top: 18px; font-size: 10px; }
    table.sign-tbl td { width: 50%; text-align: center; vertical-align: top; border: none; }
    .sign-space { height: 50px; }
    .sign-name { font-weight: 700; text-decoration: underline; }
  </style>
</head>
<body>
  <div class="toolbar">
    <div><strong>${esc(title)}</strong></div>
    <button onclick="window.print()">Cetak / Simpan PDF (A4)</button>
  </div>
  <div class="sheet">${bodyHtml}</div>
</body>
</html>`;
}

export function renderSwakelolaBkuPdfHtml(
  months: SwakelolaBkuMonthSheet[],
  config: SwakelolaReportConfig,
  options?: { includeDriveLinks?: boolean }
): string {
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;
  const includeDriveLinks = Boolean(options?.includeDriveLinks);
  const pages = months
    .map((m, idx) => {
      const rowsHtml =
        m.rows.length === 0
          ? `<tr><td colspan="${includeDriveLinks ? 7 : 6}" class="ctr">Belum ada transaksi pada bulan ${esc(m.month.fullLabel)}.</td></tr>`
          : m.rows
              .map((r) => {
                const linksCellHtml = includeDriveLinks
                  ? `<td style="font-size:8px; line-height:1.35;">${
                      r.driveLinks && r.driveLinks.length > 0
                        ? r.driveLinks
                            .map(
                              (lk) =>
                                `<a href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer" style="color:#0369a1; text-decoration:underline; display:block; margin-bottom:2px; word-break:break-word;">${esc(lk.label)}</a>`
                            )
                            .join("")
                        : `<span style="color:#94a3b8;">-</span>`
                    }</td>`
                  : "";
                return `
              <tr>
                <td class="ctr" style="white-space:nowrap;">${esc(fmtDateShort(r.tanggal))}</td>
                <td class="mono">${esc(r.noBukti || "-")}</td>
                <td>${esc(r.uraian)}</td>
                <td class="num">${fmtNum(r.debit)}</td>
                <td class="num">${fmtNum(r.kredit)}</td>
                <td class="num"><strong>${esc(formatCurrency(r.saldo))}</strong></td>
                ${linksCellHtml}
              </tr>`;
              })
              .join("");

      return `
      <div class="${idx > 0 ? "page-break" : ""}">
        <div class="doc-title">
          <h1>BUKU KAS UMUM ${esc(meta.namaLembaga)}</h1>
          <h2>Periode : BULAN ${esc(m.month.fullLabel.toUpperCase())}${m.bkuTaxMode === "NON_TAX" ? " (TANPA PAJAK)" : ""}</h2>
        </div>
        <table class="meta-tbl">
          <tr><td class="k">Kementerian/Lembaga</td><td>: ${esc(meta.kementerian)}</td></tr>
          <tr><td class="k">Unit Organisasi</td><td>: ${esc(meta.unitOrganisasi)}</td></tr>
          <tr><td class="k">Lokasi</td><td>: ${esc(meta.lokasi)}</td></tr>
          <tr><td class="k">Satuan Kerja</td><td>: ${esc(meta.satuanKerja)}</td></tr>
          <tr><td class="k">Tahun Anggaran</td><td>: ${esc(meta.tahunAnggaran)}</td></tr>
          <tr><td class="k">KPPN</td><td>: ${esc(meta.kppn)}</td></tr>
        </table>

        <table class="grid">
          <thead>
            <tr>
              <th style="width:74px;">Tanggal</th>
              <th style="width:120px;">Nomor Bukti Pembukuan</th>
              <th>Nama Penerima dan Uraian</th>
              <th style="width:95px;">Debit</th>
              <th style="width:95px;">Kredit</th>
              <th style="width:100px;">Saldo</th>
              ${includeDriveLinks ? `<th style="width:165px;">Link Bukti</th>` : ""}
            </tr>
            <tr class="num-row">
              <td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td>${includeDriveLinks ? `<td>7</td>` : ""}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr class="total-row">
              <td colspan="3" class="ctr">Jumlah</td>
              <td class="num">${esc(formatCurrency(m.totalDebit))}</td>
              <td class="num">${esc(formatCurrency(m.totalKredit))}</td>
              <td class="num">${esc(formatCurrency(m.saldoAkhir))}</td>
              ${includeDriveLinks ? `<td></td>` : ""}
            </tr>
          </tbody>
        </table>

        <div class="closing-box">
          <p>${esc(m.closing.tanggalPenutupanText)}</p>
          <div><strong>Saldo Buku Kas Umum</strong></div>
          <table class="closing-tbl">
            <tr><td>Saldo Kas Tunai</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.kasTunai))}</td></tr>
            ${m.bkuTaxMode !== "NON_TAX" ? `<tr><td>Pajak yang belum disetor</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.pajakBelumDisetor))}</td></tr>` : ""}
            <tr><td>Saldo Kas Bank</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.kasBank))}</td></tr>
            <tr><td>Bunga Bank</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.bungaBank))}</td></tr>
            <tr><td>Uang Pembukaan Rekening</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.uangPembukaanRekening))}</td></tr>
            <tr class="sum"><td>Jumlah</td><td>:</td><td class="num">${esc(formatCurrency(m.closing.totalPenutupan))}</td></tr>
          </table>
        </div>

        <table class="sign-tbl">
          <tr>
            <td>
              <div>Mengetahui,</div>
              <div>${esc(meta.jabatanMengetahui?.trim() || "Koordinator Wilayah 2")}</div>
              <div>${esc(meta.namaLembaga)}</div>
              ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.ketuaTimPelaksana), 54)}
              <div class="sign-name">${esc(meta.ketuaTimPelaksana)}</div>
              ${meta.nipKetua && meta.nipKetua.trim() !== "-" ? `<div>NIK. ${esc(meta.nipKetua)}</div>` : ""}
            </td>
            <td>
              <div>${esc(meta.kotaPengesahan)}, ${esc(m.month.fullLabel)}</div>
              <div>Tenaga Administrasi</div>
              <div>${esc(meta.namaLembaga)}</div>
              ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.tenagaAdministrasi), 54)}
              <div class="sign-name">${esc(meta.tenagaAdministrasi)}</div>
              ${meta.nipAdmin && meta.nipAdmin.trim() !== "-" ? `<div>NIK. ${esc(meta.nipAdmin)}</div>` : ""}
            </td>
          </tr>
        </table>
      </div>`;
    })
    .join("\n");

  const bkuTitle =
    months.length === 1
      ? `Buku Kas Umum bulan ${months[0].month.fullLabel} - ${meta.namaLembaga}`
      : `Buku Kas Umum (${months.length} Bulan) - ${meta.namaLembaga}`;

  return wrapSwakelolaPrintHtml(
    sanitizePdfFileName(bkuTitle),
    pages,
    includeDriveLinks ? "landscape" : "portrait"
  );
}

export function renderSwakelolaRealisasiPdfHtml(
  sheets: SwakelolaRealisasiSheetModel[],
  config: SwakelolaReportConfig
): string {
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;
  const pages = sheets
    .map((sheet, idx) => {
      const includeTax =
        (sheet.realisasiTaxMode || config.realisasiTaxMode || "WITH_TAX") === "WITH_TAX";
      const colsPerMonth = includeTax ? 2 : 1;
      const monthHeaders = sheet.months
        .map((m) =>
          includeTax
            ? `<th>${esc(m.label)}</th><th>PPh 21 ${esc(m.label)}</th>`
            : `<th>${esc(m.label)}</th>`
        )
        .join("");

      const bodyRows = sheet.rows
        .map((r) => {
          const monthCells = sheet.months
            .map((m) =>
              includeTax
                ? `<td class="num">${fmtNum(r.byMonthAmount[m.key] || 0)}</td><td class="num">${fmtNum(r.byMonthPph21[m.key] || 0)}</td>`
                : `<td class="num">${fmtNum(r.byMonthAmount[m.key] || 0)}</td>`
            )
            .join("");
          return `
            <tr>
              <td class="ctr">${r.no}</td>
              <td>${esc(r.name)}</td>
              ${monthCells}
              <td class="num"><strong>${fmtNum(r.jumlahRealisasi)}</strong></td>
              <td class="num">${esc(formatCurrency(r.pagu))}</td>
              <td class="num">${esc(formatCurrency(r.saldoDanaDitransfer))}</td>
              <td class="num">${esc(formatCurrency(r.sisaPagu))}</td>
            </tr>`;
        })
        .join("");

      const totalMonthCells = sheet.months
        .map((m) =>
          includeTax
            ? `<td class="num">${esc(formatCurrency(sheet.totalByMonthAmount[m.key] || 0))}</td><td class="num">${esc(formatCurrency(sheet.totalByMonthPph21[m.key] || 0))}</td>`
            : `<td class="num">${esc(formatCurrency(sheet.totalByMonthAmount[m.key] || 0))}</td>`
        )
        .join("");

      const emptyMonthCells = sheet.months
        .map(() => (includeTax ? "<td></td><td></td>" : "<td></td>"))
        .join("");

      return `
      <div class="${idx > 0 ? "page-break" : ""}">
        <div class="doc-title">
          <h1>${esc(sheet.titleLine1)}${includeTax ? "" : " (TANPA PAJAK)"}</h1>
          <h2>${esc(sheet.titleLine2)} — ${esc(meta.namaLembaga.toUpperCase())} TAHUN ${esc(meta.tahunAnggaran)}</h2>
        </div>

        <table class="grid">
          <thead>
            <tr>
              <th rowspan="2" style="width:28px;">No</th>
              <th rowspan="2">Nama Kegiatan (Sesuai RAB)</th>
              <th colspan="${sheet.months.length * colsPerMonth}">${includeTax ? "Realisasi &amp; PPh 21 Per Bulan" : "Realisasi Per Bulan"}</th>
              <th rowspan="2">Jumlah Realisasi</th>
              <th rowspan="2">Pagu</th>
              <th rowspan="2">Saldo Dana Yang Ditransfer</th>
              <th rowspan="2">Sisa Pagu</th>
            </tr>
            <tr class="sub-head">${monthHeaders}</tr>
          </thead>
          <tbody>
            <tr class="sec-row">
              <td class="ctr">A</td>
              <td>Pagu Total</td>
              ${emptyMonthCells}
              <td></td>
              <td class="num">${esc(formatCurrency(sheet.paguTotal))}</td>
              <td></td>
              <td></td>
            </tr>
            <tr class="sec-row">
              <td class="ctr">B</td>
              <td>${esc(sheet.saldoAwalLabel)}</td>
              ${emptyMonthCells}
              <td></td>
              <td></td>
              <td class="num">${esc(formatCurrency(sheet.danaDitransfer))}</td>
              <td></td>
            </tr>
            <tr class="sec-row">
              <td class="ctr">C</td>
              <td colspan="${sheet.months.length * colsPerMonth + 5}">Kegiatan (Sesuai RAB)</td>
            </tr>
            ${bodyRows}
            <tr class="total-row">
              <td colspan="2" class="ctr">Jumlah</td>
              ${totalMonthCells}
              <td class="num">${esc(formatCurrency(sheet.totalRealisasi))}</td>
              <td class="num">${esc(formatCurrency(sheet.totalPagu))}</td>
              <td class="num">${esc(formatCurrency(sheet.saldoAkhirTransfer))}</td>
              <td class="num">${esc(formatCurrency(sheet.totalSisaPagu))}</td>
            </tr>
          </tbody>
        </table>

        <table class="summary-box">
          <tr><td class="lbl">Pagu Total</td><td class="num">${esc(formatCurrency(sheet.paguTotal))}</td></tr>
          <tr><td class="lbl">${esc(sheet.transferSummaryLabel)}</td><td class="num">${esc(formatCurrency(sheet.danaDitransfer))}</td></tr>
          <tr><td class="lbl">${esc(sheet.realisasiSummaryLabel)} (${sheet.serapanPct.toFixed(1)}%)</td><td class="num"><strong>${esc(formatCurrency(sheet.totalRealisasi))}</strong></td></tr>
          <tr><td class="lbl">${esc(sheet.tidakTerserapLabel)}</td><td class="num"><strong>${esc(formatCurrency(sheet.tidakTerserap))}</strong></td></tr>
        </table>

        <table class="sign-tbl">
          <tr>
            <td>
              <div>Mengetahui,</div>
              <div>${esc(meta.jabatanMengetahui?.trim() || "Koordinator Wilayah 2")}</div>
              <div>${esc(meta.namaLembaga)}</div>
              ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.ketuaTimPelaksana), 54)}
              <div class="sign-name">${esc(meta.ketuaTimPelaksana)}</div>
              ${meta.nipKetua && meta.nipKetua.trim() !== "-" ? `<div>NIK. ${esc(meta.nipKetua)}</div>` : ""}
            </td>
            <td>
              <div>${esc(meta.kotaPengesahan)}, ........................ ${esc(meta.tahunAnggaran)}</div>
              <div>Tenaga Administrasi</div>
              <div>${esc(meta.namaLembaga)}</div>
              ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.tenagaAdministrasi), 54)}
              <div class="sign-name">${esc(meta.tenagaAdministrasi)}</div>
              ${meta.nipAdmin && meta.nipAdmin.trim() !== "-" ? `<div>NIK. ${esc(meta.nipAdmin)}</div>` : ""}
            </td>
          </tr>
        </table>
      </div>`;
    })
    .join("\n");

  const realTitle =
    sheets.length === 1
      ? `Rekapitulasi Realisasi Anggaran ${sheets[0].sheetName} - ${meta.namaLembaga}`
      : `Rekapitulasi Realisasi Anggaran (${sheets.length} Lembar) - ${meta.namaLembaga}`;

  return wrapSwakelolaPrintHtml(
    sanitizePdfFileName(realTitle),
    pages,
    "landscape"
  );
}

export function renderSwakelolaRekapPajakPdfHtml(
  model: SwakelolaRekapPajakModel,
  config: SwakelolaReportConfig
): string {
  const meta = resolveEffectiveSwakelolaConfig(config).metadata;
  const rowsHtml =
    model.rows.length === 0
      ? `<tr><td colspan="11" class="ctr">Belum ada potongan pajak pada periode ini.</td></tr>`
      : model.rows
          .map(
            (r) => `
          <tr>
            <td class="ctr">${r.no}</td>
            <td>${esc(r.nama)}</td>
            <td>${esc(r.uraian)}</td>
            <td class="num">${esc(formatCurrency(r.jumlahDana))}</td>
            <td class="ctr">${esc(r.golongan || "-")}</td>
            <td class="num">${fmtNum(r.ppn)}</td>
            <td class="num">${fmtNum(r.pph21)}</td>
            <td class="num">${fmtNum(r.pph22)}</td>
            <td class="num">${fmtNum(r.pph23)}</td>
            <td class="num">${fmtNum(r.sspb)}</td>
            <td class="num"><strong>${esc(formatCurrency(r.jumlahPajak))}</strong></td>
          </tr>`
          )
          .join("");

  const body = `
    <div class="doc-title">
      <h1>REKAPITULASI PAJAK ${esc(meta.judulKegiatanPajak)}</h1>
      <h2>${esc(model.periodLabel)}</h2>
    </div>
    <table class="meta-tbl">
      <tr><td class="k">Kementerian/Lembaga</td><td>: ${esc(meta.kementerian)}</td></tr>
      <tr><td class="k">Unit/Organisasi</td><td>: ${esc(meta.unitOrganisasi)}</td></tr>
      <tr><td class="k">Provinsi/Kab/Kota</td><td>: ${esc(meta.lokasi)}</td></tr>
      <tr><td class="k">Satuan Kerja</td><td>: ${esc(meta.satuanKerja)}</td></tr>
      <tr><td class="k">Tgl dan No. SP DIPA</td><td>: ${esc(meta.spDipa || "-")}</td></tr>
      <tr><td class="k">Tahun Anggaran</td><td>: ${esc(meta.tahunAnggaran)}</td></tr>
      <tr><td class="k">KPPN</td><td>: ${esc(meta.kppn)}</td></tr>
      <tr><td class="k">MAK</td><td>: ${esc(meta.mak || "522191")}</td></tr>
    </table>

    <table class="grid">
      <thead>
        <tr>
          <th rowspan="2" style="width:28px;">No.</th>
          <th rowspan="2">Nama</th>
          <th rowspan="2">Uraian</th>
          <th rowspan="2">Jumlah Dana</th>
          <th rowspan="2" style="width:42px;">Gol.</th>
          <th colspan="5">Jumlah Potongan</th>
          <th rowspan="2">Jumlah Pajak</th>
        </tr>
        <tr class="sub-head">
          <th>PPN</th>
          <th>PPh Ps. 21</th>
          <th>PPh Ps. 22</th>
          <th>PPh Ps. 23</th>
          <th>SSPB</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr class="total-row">
          <td colspan="3" class="ctr">TOTAL PAJAK</td>
          <td class="num">${esc(formatCurrency(model.totalDana))}</td>
          <td></td>
          <td class="num">${esc(formatCurrency(model.totalPpn))}</td>
          <td class="num">${esc(formatCurrency(model.totalPph21))}</td>
          <td class="num">${esc(formatCurrency(model.totalPph22))}</td>
          <td class="num">${esc(formatCurrency(model.totalPph23))}</td>
          <td class="num">${esc(formatCurrency(model.totalSspb))}</td>
          <td class="num">${esc(formatCurrency(model.totalPajak))}</td>
        </tr>
      </tbody>
    </table>

    <table class="sign-tbl">
      <tr>
        <td>
          <div>Mengetahui :</div>
          <div>${esc(meta.jabatanMengetahui?.trim() || "Koordinator Wilayah 2")}</div>
          <div>${esc(meta.namaLembaga)}</div>
          ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.ketuaTimPelaksana), 54)}
          <div class="sign-name">${esc(meta.ketuaTimPelaksana)}</div>
          ${meta.nipKetua && meta.nipKetua.trim() !== "-" ? `<div>NIK. ${esc(meta.nipKetua)}</div>` : ""}
        </td>
        <td>
          <div>${esc(meta.kotaPengesahan)}, ........................ ${esc(meta.tahunAnggaran)}</div>
          <div>Tenaga Administrasi</div>
          <div>${esc(meta.namaLembaga)}</div>
          ${renderSignatureBoxHtml(resolveBuiltInSignatureUrl(meta.tenagaAdministrasi), 54)}
          <div class="sign-name">${esc(meta.tenagaAdministrasi)}</div>
          ${meta.nipAdmin && meta.nipAdmin.trim() !== "-" ? `<div>NIK. ${esc(meta.nipAdmin)}</div>` : ""}
        </td>
      </tr>
    </table>
  `;

  return wrapSwakelolaPrintHtml(
    sanitizePdfFileName(`Rekapitulasi Pajak ${model.periodLabel} - ${meta.namaLembaga}`),
    body,
    "landscape"
  );
}
