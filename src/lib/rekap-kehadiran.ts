export interface RekapAttendanceDay {
  tanggal: string; // ISO YYYY-MM-DD
  labelTanggal: string; // e.g. "6 Nov 2026"
  kelas: string[]; // e.g. ["Kelas 7A", "Kelas 7B"]
  jumlahSesi: number;
  program?: string[];
}

export interface ParsedPdfFacilitatorAttendance {
  namaPdf: string;
  totalSesi: number;
  days: RekapAttendanceDay[];
}

export interface ParsedAttendancePdfResult {
  bulan: string | null;
  lokasiHint: string | null;
  facilitators: ParsedPdfFacilitatorAttendance[];
}

const MONTH_NAME_TO_NUM: Record<string, number> = {
  jan: 1,
  januari: 1,
  feb: 2,
  februari: 2,
  mar: 3,
  maret: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  jul: 7,
  juli: 7,
  agu: 8,
  agt: 8,
  agustus: 8,
  aug: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
};

const SHORT_MONTH_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatIsoDateShortId(iso: string): string {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const mon = SHORT_MONTH_ID[monthIdx] || m[2];
  return `${day} ${mon} ${year}`;
}

export function parseIndonesianDateToIso(
  text: string
): { iso: string; label: string } | null {
  const clean = String(text || "").trim();
  if (!clean) return null;

  // ISO format: YYYY-MM-DD
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const iso = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    return { iso, label: formatIsoDateShortId(iso) };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const slashMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const day = parseInt(slashMatch[1], 10);
    const mon = parseInt(slashMatch[2], 10);
    const year = parseInt(slashMatch[3], 10);
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
      const iso = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return { iso, label: formatIsoDateShortId(iso) };
    }
  }

  // "6 Nov 2026" / "13 November 2026"
  const textMatch = clean.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (textMatch) {
    const day = parseInt(textMatch[1], 10);
    const monKey = textMatch[2].toLowerCase();
    const mon = MONTH_NAME_TO_NUM[monKey];
    const year = parseInt(textMatch[3], 10);
    if (mon && day >= 1 && day <= 31) {
      const iso = `${year}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      return { iso, label: formatIsoDateShortId(iso) };
    }
  }

  return null;
}

function normalizeNameTokens(name: string): string[] {
  return String(name || "")
    .split(",")[0]
    .toLowerCase()
    .replace(/\b(dr|ir|h|hj|prof|drs|dra|m|s|pd|kom|eng|cs|si|msi|mpd|gr|st|sh|se)\.?\b/gi, " ")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\bmuh\b/g, "muhammad")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/**
 * Mencocokkan nama fasilitator pada PDF kehadiran (mis. "Muhammad Hanifudin Hammam",
 * "Riva Alvi Rona Rori", "Cahyana Putra Pratama") ke entri tabel Fasilitator di DB.
 */
export function matchFacilitatorFromPdfName<
  T extends { id: string; namaLengkap: string },
>(pdfName: string, fasilitators: T[]): T | null {
  const cleanPdf = String(pdfName || "").trim().toLowerCase();
  if (!cleanPdf || fasilitators.length === 0) return null;

  // 1. Exact lowercase match
  const exact = fasilitators.find(
    (f) => f.namaLengkap.trim().toLowerCase() === cleanPdf
  );
  if (exact) return exact;

  // 2. Prefix / substring match on base name (before commas/titles)
  const pdfBase = cleanPdf.split(",")[0].trim();
  const bySubstr = fasilitators.filter((f) => {
    const dbBase = f.namaLengkap.trim().toLowerCase().split(",")[0].trim();
    return (
      (pdfBase.length >= 5 && dbBase.includes(pdfBase)) ||
      (dbBase.length >= 5 && pdfBase.includes(dbBase))
    );
  });
  if (bySubstr.length === 1) return bySubstr[0];

  // 3. Token overlap scoring (handles "Muhammad Hanifudin Hammam" <-> "Muh. Hanifudin H, S.Pd")
  const pdfTokens = normalizeNameTokens(pdfName);
  if (pdfTokens.length === 0) return null;

  let best: { fasil: T; score: number } | null = null;
  let tied = false;
  for (const f of fasilitators) {
    const dbTokens = normalizeNameTokens(f.namaLengkap);
    if (dbTokens.length === 0) continue;
    let matched = 0;
    for (const pt of pdfTokens) {
      if (
        dbTokens.some(
          (dt) => dt === pt || (pt.length >= 4 && dt.startsWith(pt)) || (dt.length >= 4 && pt.startsWith(dt))
        )
      ) {
        matched += 1;
      }
    }
    const minLen = Math.min(pdfTokens.length, dbTokens.length);
    if (matched === 0) continue;
    // Require at least 2 shared tokens, or 1 exact token when one side only has 1 token (e.g. "Rando" or "Muliyadi")
    const qualifies = matched >= 2 || (minLen === 1 && matched === 1);
    if (!qualifies) continue;

    const score = matched / Math.max(pdfTokens.length, dbTokens.length) + matched * 0.5;
    if (!best || score > best.score) {
      best = { fasil: f, score };
      tied = false;
    } else if (Math.abs(score - best.score) < 0.001) {
      tied = true;
    }
  }

  return best && !tied ? best.fasil : null;
}

/**
 * Parser deterministik untuk baris tab-separated hasil ekstraksi PDF
 * "REKAP KEHADIRAN FASILITATOR" (bagian "Kehadiran per Tanggal").
 */
export function parseAttendanceTableFromTabLines(
  lines: string[]
): ParsedAttendancePdfResult {
  const fullText = lines.join("\n");

  // Deteksi periode bulan (mis. "Periode November 2026")
  let bulan: string | null = null;
  const periodeMatch = fullText.match(
    /(?:Periode|Bulan)\s+([A-Za-z]+)\s+(\d{4})/i
  );
  if (periodeMatch) {
    const mon = MONTH_NAME_TO_NUM[periodeMatch[1].toLowerCase()];
    if (mon) {
      bulan = `${periodeMatch[2]}-${String(mon).padStart(2, "0")}`;
    }
  }

  // Deteksi lokasi hint (mis. "SNT 16 Tebo")
  let lokasiHint: string | null = null;
  const locMatch = fullText.match(/SNT\s*\d+\s+[A-Za-z\s]+?(?=\s*[·—\-\n]|$)/i);
  if (locMatch) {
    lokasiHint = locMatch[0].trim();
  }

  // Cari header tabel "Kehadiran per Tanggal"
  let tableHeaderIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (/Kehadiran\s+per\s+Tanggal/i.test(lines[i])) {
      // Baris header biasanya 1-2 baris setelah judul seksi
      for (let j = i + 1; j <= Math.min(i + 4, lines.length - 1); j++) {
        if (/\bNo\b/i.test(lines[j]) && /\bTanggal\b/i.test(lines[j])) {
          tableHeaderIdx = j;
          break;
        }
      }
      if (tableHeaderIdx >= 0) break;
    }
  }

  if (tableHeaderIdx < 0) {
    return { bulan, lokasiHint, facilitators: [] };
  }

  const headerCells = lines[tableHeaderIdx]
    .split("\t")
    .map((c) => c.trim())
    .filter(Boolean);

  // Tentukan indeks kolom tetap vs kolom nama fasilitator
  const fixedColNames = new Set([
    "no",
    "tanggal",
    "jam",
    "program",
    "kelas / kegiatan",
    "kelas/kegiatan",
    "kelas",
    "materi / topik",
    "materi/topik",
    "materi",
    "topik",
  ]);

  let firstFasilColIdx = -1;
  for (let c = 0; c < headerCells.length; c++) {
    if (!fixedColNames.has(headerCells[c].toLowerCase())) {
      firstFasilColIdx = c;
      break;
    }
  }

  if (firstFasilColIdx < 0) {
    return { bulan, lokasiHint, facilitators: [] };
  }

  const fasilNames = headerCells.slice(firstFasilColIdx);
  const fasilCount = fasilNames.length;
  const hasJamCol = headerCells.some((c) => c.toLowerCase() === "jam");
  const programColIdx = headerCells.findIndex((c) => c.toLowerCase() === "program");
  const kelasColIdx = headerCells.findIndex((c) =>
    c.toLowerCase().includes("kelas")
  );

  // Kumpulkan baris data hingga "Catatan Data" / "Sumber:" / "Halaman" footer
  type RawRow = {
    tanggalIso: string;
    labelTanggal: string;
    program: string;
    kelas: string;
    statuses: string[];
  };

  const rows: RawRow[] = [];
  const isStatusToken = (val: string) =>
    /^(hadir|sakit|izin|alpha|tidak hadir|[-–—])$/i.test(val.trim());

  let pendingRow: {
    tanggalIso: string;
    labelTanggal: string;
    program: string;
    kelas: string;
    statuses: string[];
  } | null = null;

  for (let i = tableHeaderIdx + 1; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    if (/^(Catatan Data|Sumber:|Halaman\s+\d+|Rekap Kehadiran Fasilitator)/i.test(rawLine)) {
      if (/^Catatan Data|^Sumber:/i.test(rawLine)) break;
      continue;
    }

    const cells = rawLine
      .split("\t")
      .map((c) => c.trim())
      .filter(Boolean);
    if (cells.length === 0) continue;

    // Cek apakah baris ini memulai row baru: cell[0] angka urutan, cell[1] tanggal valid
    const startsWithRowNum = /^\d{1,3}$/.test(cells[0]);
    const parsedDate =
      startsWithRowNum && cells.length >= 2
        ? parseIndonesianDateToIso(cells[1])
        : null;

    if (startsWithRowNum && parsedDate) {
      // Flush pendingRow sebelumnya jika sudah lengkap
      if (pendingRow && pendingRow.statuses.length > 0) {
        rows.push(pendingRow);
      }

      // Ambil status dari kolom paling kanan yang merupakan token status
      const trailingStatuses: string[] = [];
      let scan = cells.length - 1;
      while (scan >= 2 && trailingStatuses.length < fasilCount && isStatusToken(cells[scan])) {
        trailingStatuses.unshift(cells[scan]);
        scan--;
      }

      const program =
        programColIdx >= 0 && cells[programColIdx]
          ? cells[programColIdx]
          : hasJamCol
            ? cells[3] || ""
            : cells[2] || "";
      const kelas =
        kelasColIdx >= 0 && cells[kelasColIdx]
          ? cells[kelasColIdx]
          : hasJamCol
            ? cells[4] || ""
            : cells[3] || "";

      pendingRow = {
        tanggalIso: parsedDate.iso,
        labelTanggal: parsedDate.label,
        program,
        kelas,
        statuses: trailingStatuses,
      };

      if (trailingStatuses.length >= fasilCount) {
        rows.push(pendingRow);
        pendingRow = null;
      }
      continue;
    }

    // Baris lanjutan dari row multiline (seperti kolom Materi / Topik pada SNT 16 Tebo)
    if (pendingRow) {
      const trailingStatuses: string[] = [];
      let scan = cells.length - 1;
      while (scan >= 0 && trailingStatuses.length < fasilCount && isStatusToken(cells[scan])) {
        trailingStatuses.unshift(cells[scan]);
        scan--;
      }
      if (trailingStatuses.length > 0) {
        pendingRow.statuses = [...pendingRow.statuses, ...trailingStatuses].slice(-fasilCount);
        if (pendingRow.statuses.length >= fasilCount) {
          rows.push(pendingRow);
          pendingRow = null;
        }
      }
    }
  }

  if (pendingRow && pendingRow.statuses.length > 0) {
    rows.push(pendingRow);
  }

  // Infer bulan dari tanggal baris pertama jika header tidak menyebut bulan
  if (!bulan && rows.length > 0) {
    bulan = rows[0].tanggalIso.slice(0, 7);
  }

  // Agregasikan per fasilitator & per tanggal
  const facilitators: ParsedPdfFacilitatorAttendance[] = fasilNames.map(
    (namaPdf, fIdx) => {
      const byDate = new Map<
        string,
        {
          tanggal: string;
          labelTanggal: string;
          kelas: string[];
          jumlahSesi: number;
          programSet: Set<string>;
        }
      >();
      let totalSesi = 0;

      for (const row of rows) {
        const status = (row.statuses[fIdx] || "").trim().toLowerCase();
        if (status !== "hadir") continue;
        totalSesi += 1;

        const existing = byDate.get(row.tanggalIso);
        if (existing) {
          if (row.kelas) existing.kelas.push(row.kelas);
          existing.jumlahSesi += 1;
          if (row.program) existing.programSet.add(row.program);
        } else {
          byDate.set(row.tanggalIso, {
            tanggal: row.tanggalIso,
            labelTanggal: row.labelTanggal,
            kelas: row.kelas ? [row.kelas] : [],
            jumlahSesi: 1,
            programSet: new Set(row.program ? [row.program] : []),
          });
        }
      }

      const days: RekapAttendanceDay[] = Array.from(byDate.values())
        .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
        .map((d) => ({
          tanggal: d.tanggal,
          labelTanggal: d.labelTanggal,
          kelas: d.kelas,
          jumlahSesi: d.jumlahSesi,
          program: Array.from(d.programSet),
        }));

      return { namaPdf, totalSesi, days };
    }
  );

  return {
    bulan,
    lokasiHint,
    facilitators: facilitators.filter((f) => f.days.length > 0),
  };
}

/**
 * Mengambil daftar tanggal kehadiran terstruktur dari satu RekapHonorarium:
 * 1. Prioritas utama: `rekap.detailKehadiran` (hasil ekstraksi PDF kehadiran).
 * 2. Fallback otomatis: `rekap.laporan` (LaporanKegiatan mingguan yang tertaut).
 */
interface RekapLikeAttendanceInput {
  detailKehadiran?: unknown;
  laporan?: Array<{
    date?: string | Date | null;
    tingkatSekolah?: string | null;
    metodePelaksanaan?: string | null;
    jumlahJPIntra?: number | null;
    jumlahJPEkstra?: number | null;
  }> | null;
}

export function resolveRekapAttendanceDays(
  rekap: RekapLikeAttendanceInput | null | undefined
): RekapAttendanceDay[] {
  const rawJson = rekap?.detailKehadiran;
  if (Array.isArray(rawJson) && rawJson.length > 0) {
    return rawJson
      .filter((item): item is Record<string, unknown> => {
        if (!item || typeof item !== "object") return false;
        const rec = item as Record<string, unknown>;
        return typeof rec.tanggal === "string" && rec.tanggal.trim().length > 0;
      })
      .map((item) => {
        const tanggal = String(item.tanggal).slice(0, 10);
        const kelas = Array.isArray(item.kelas)
          ? item.kelas.map((k: unknown) => String(k).trim()).filter(Boolean)
          : [];
        return {
          tanggal,
          labelTanggal:
            typeof item.labelTanggal === "string" && item.labelTanggal.trim()
              ? item.labelTanggal.trim()
              : formatIsoDateShortId(tanggal),
          kelas,
          jumlahSesi: Number(item.jumlahSesi) || kelas.length || 1,
          program: Array.isArray(item.program)
            ? item.program.map((p: unknown) => String(p).trim()).filter(Boolean)
            : undefined,
        };
      })
      .sort((a: RekapAttendanceDay, b: RekapAttendanceDay) =>
        a.tanggal.localeCompare(b.tanggal)
      );
  }

  // Fallback dari rekap.laporan (LaporanKegiatan)
  const laporanList = Array.isArray(rekap?.laporan) ? rekap.laporan : [];
  if (laporanList.length === 0) return [];

  const byDate = new Map<
    string,
    { tanggal: string; labelTanggal: string; kelas: string[]; jumlahSesi: number }
  >();

  for (const lap of laporanList) {
    if (!lap?.date) continue;
    const d = new Date(lap.date);
    if (Number.isNaN(d.getTime())) continue;
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const jpSum = (Number(lap.jumlahJPIntra) || 0) + (Number(lap.jumlahJPEkstra) || 0);
    const labelItem = [
      lap.tingkatSekolah || "",
      lap.metodePelaksanaan ? `(${lap.metodePelaksanaan})` : "",
      jpSum > 0 ? `${jpSum} JP` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const existing = byDate.get(iso);
    if (existing) {
      if (labelItem) existing.kelas.push(labelItem);
      existing.jumlahSesi += 1;
    } else {
      byDate.set(iso, {
        tanggal: iso,
        labelTanggal: formatIsoDateShortId(iso),
        kelas: labelItem ? [labelItem] : [],
        jumlahSesi: 1,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.tanggal.localeCompare(b.tanggal));
}

export function formatAttendanceLinesPlain(days: RekapAttendanceDay[]): string[] {
  if (!days || days.length === 0) return [];
  const totalSesi = days.reduce((s, d) => s + (Number(d.jumlahSesi) || 0), 0);
  const header = `Detail Kehadiran Pembelajaran (${days.length} hari hadir${totalSesi > 0 ? `, ${totalSesi} sesi` : ""}):`;
  const items = days.map((d) => {
    const kelasPart = d.kelas.length > 0 ? `: ${d.kelas.join(", ")}` : "";
    const sesiPart = d.jumlahSesi > 0 ? ` (${d.jumlahSesi} sesi)` : "";
    return `- ${d.labelTanggal}${kelasPart}${sesiPart}`;
  });
  return [header, ...items];
}

export function formatAttendanceLinesWhatsApp(days: RekapAttendanceDay[]): string[] {
  if (!days || days.length === 0) return [];
  const totalSesi = days.reduce((s, d) => s + (Number(d.jumlahSesi) || 0), 0);
  const header = `📋 *Detail Kehadiran Pembelajaran (${days.length} hari hadir${totalSesi > 0 ? `, ${totalSesi} sesi` : ""}):*`;
  const items = days.map((d) => {
    const kelasPart = d.kelas.length > 0 ? `: ${d.kelas.join(", ")}` : "";
    const sesiPart = d.jumlahSesi > 0 ? ` (${d.jumlahSesi} sesi)` : "";
    return `• ${d.labelTanggal}${kelasPart}${sesiPart}`;
  });
  return [header, ...items];
}
