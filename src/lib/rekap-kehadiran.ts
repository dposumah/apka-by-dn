export interface RekapAttendanceDay {
  tanggal: string; // ISO YYYY-MM-DD
  labelTanggal: string; // e.g. "6 Nov 2026"
  kelas: string[]; // e.g. ["Kelas 7A", "Kelas 7B"]
  jumlahSesi: number;
  program?: string[];
}

export interface RekapAbsentDay {
  tanggal: string; // ISO YYYY-MM-DD
  labelTanggal: string;
  status: string; // e.g. "Tidak Hadir (izin)"
  kelas: string[];
}

export interface ParsedPdfFacilitatorAttendance {
  namaPdf: string;
  totalSesi: number;
  days: RekapAttendanceDay[];
  absentDays?: RekapAbsentDay[];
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
  septenmber: 9,
  septemher: 9,
  okt: 10,
  oktober: 10,
  oktoher: 10,
  oct: 10,
  nov: 11,
  november: 11,
  novenmber: 11,
  des: 12,
  desember: 12,
  desenmber: 12,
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

  // "6 Nov 2026" / "13 November 2026" (termasuk koreksi minor OCR seperti "1|" -> "11", "1S" -> "15")
  const textMatch = clean.match(/^([0-9|IlS]{1,2})\s+([A-Za-z]+)\s+(\d{4})$/);
  if (textMatch) {
    const normalizedDayStr = textMatch[1]
      .replace(/[|Il]/g, "1")
      .replace(/S/g, "5");
    const day = parseInt(normalizedDayStr, 10);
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
 * Menyaring hasil parsing kehadiran ke satu bulan target (YYYY-MM) bila diberikan.
 * Berguna untuk PDF rekap resmi sekolah yang merangkum beberapa bulan sekaligus (Sep-Des).
 */
export function filterParsedAttendanceByBulan(
  result: ParsedAttendancePdfResult,
  targetBulan?: string | null
): ParsedAttendancePdfResult {
  const cleanBulan = String(targetBulan || "").trim();
  if (!/^\d{4}-\d{2}$/.test(cleanBulan)) {
    return result;
  }
  const prefix = `${cleanBulan}-`;
  const filteredFacilitators: ParsedPdfFacilitatorAttendance[] = result.facilitators
    .map((f) => {
      const days = f.days.filter((d) => d.tanggal.startsWith(prefix));
      const absentDays = (f.absentDays || []).filter((d) =>
        d.tanggal.startsWith(prefix)
      );
      const totalSesi = days.reduce((s, d) => s + (Number(d.jumlahSesi) || 1), 0);
      return {
        ...f,
        totalSesi,
        days,
        ...(absentDays.length > 0 ? { absentDays } : {}),
      };
    })
    .filter((f) => f.days.length > 0 || (f.absentDays && f.absentDays.length > 0));

  return {
    bulan: cleanBulan,
    lokasiHint: result.lokasiHint,
    facilitators: filteredFacilitators,
  };
}

function inferProgramsFromActivityText(activity: string): string[] {
  const lower = activity.toLowerCase();
  const programs: string[] = [];
  if (/\bkka\b|intrakurikuler|kelas\s*(vii|viii|ix|x|xi|xii|\d)/i.test(lower)) {
    programs.push("Intrakurikuler (KKA)");
  }
  if (/ekskul|ekstrakurikuler|robotik/i.test(lower)) {
    programs.push("Ekstrakurikuler Robotik");
  }
  return programs;
}

/**
 * Parser deterministik untuk PDF format resmi sekolah per-fasilitator multi-bulan
 * ("REKAPITULASI KEHADIRAN MENGAJAR" yang ditandatangani Kepala SNT).
 * Membaca baris-per-baris (mengabaikan kotak ringkasan bawah yang rawan salah hitung)
 * dan memisahkan baris Hadir vs Tidak Hadir / Izin / Sakit / Alpa.
 */
export function parseSchoolRecapFromTabLines(
  lines: string[],
  targetBulan?: string | null
): ParsedAttendancePdfResult {
  const fullText = lines.join("\n");
  if (!/REKAPITULASI[\s\t]+KEHADIRAN[\s\t]+MENGAJAR/i.test(fullText)) {
    return { bulan: null, lokasiHint: null, facilitators: [] };
  }

  // Deteksi lokasi SNT (mis. "SNT 04 MINAHASA UTARA")
  let lokasiHint: string | null = null;
  for (const line of lines.slice(0, 8)) {
    const normalized = line.replace(/\t+/g, " ").replace(/\s+/g, " ").trim();
    const locMatch = normalized.match(/\bSNT\s*\d+\s+[A-Za-z\s]+/i);
    if (locMatch) {
      lokasiHint = locMatch[0].trim();
      break;
    }
  }

  // Ekstrak Nama Guru / Fasilitator dari header
  let namaGuru = "";
  for (const line of lines.slice(0, 12)) {
    const flat = line.replace(/\t+/g, " ").replace(/\s+/g, " ").trim();
    const m = flat.match(
      /Nama\s*(?:Guru|Fasilitator)\s*:?\s*(.+?)(?:\s+Hari\s+Tugas\b|\s+Periode\b|$)/i
    );
    if (m && m[1]) {
      namaGuru = m[1].replace(/^[:\s]+/, "").trim();
      if (namaGuru.length >= 3) break;
    }
  }

  if (!namaGuru) {
    return { bulan: null, lokasiHint, facilitators: [] };
  }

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
  const absentDays: RekapAbsentDay[] = [];

  const rowDateRegex =
    /(?:Senin|Selasa|Rabu|Kamis|Jumat|Jum'at|Sabtu|Minggu)\s+([0-9|IlS]{1,2}\s+[A-Za-z]+\s+\d{4})/i;

  for (let i = 0; i < lines.length; i++) {
    const flat = lines[i].replace(/\t+/g, " ").replace(/\s+/g, " ").trim();
    if (!flat) continue;
    if (/^RINGKASAN\s+KEHADIRAN/i.test(flat)) break;

    const dm = flat.match(rowDateRegex);
    if (!dm) continue;

    const parsedDate = parseIndonesianDateToIso(dm[1]);
    if (!parsedDate) continue;

    const afterDate = flat.slice((dm.index || 0) + dm[0].length).trim();

    // Cek status kehadiran pada baris ini (dan baris sebelum/sesudah jika OCR memecah "izin")
    const prevFlat = i > 0 ? lines[i - 1].replace(/\t+/g, " ").trim() : "";
    const nextFlat = i + 1 < lines.length ? lines[i + 1].replace(/\t+/g, " ").trim() : "";

    const absentMatch = afterDate.match(
      /\b(Tidak\s+Hadir|Izin|Sakit|Alpa|Alpha)\b/i
    );
    const hadirMatch = !absentMatch
      ? afterDate.match(/\b(Hadir|Iladir|Hadiir)\b/i)
      : null;

    let activity = afterDate;
    if (absentMatch && absentMatch.index !== undefined) {
      activity = afterDate.slice(0, absentMatch.index).trim();
    } else if (hadirMatch && hadirMatch.index !== undefined) {
      activity = afterDate.slice(0, hadirMatch.index).trim();
    }
    activity = activity.replace(/\bVIl\b/g, "VII").replace(/\blRobotik\b/gi, "Robotik").trim();

    if (absentMatch) {
      const reasonFromSame = afterDate
        .slice((absentMatch.index || 0) + absentMatch[0].length)
        .trim();
      const reasonExtra =
        reasonFromSame ||
        (/^(izin|sakit|alpa|alpha)$/i.test(prevFlat) ? prevFlat : "") ||
        (/^(izin|sakit|alpa|alpha)$/i.test(nextFlat) ? nextFlat : "");
      const statusLabel = reasonExtra
        ? `${absentMatch[1]} (${reasonExtra.toLowerCase()})`
        : absentMatch[1];

      absentDays.push({
        tanggal: parsedDate.iso,
        labelTanggal: parsedDate.label,
        status: statusLabel,
        kelas: activity ? [activity] : [],
      });
      continue;
    }

    if (!hadirMatch) {
      continue;
    }

    const programs = inferProgramsFromActivityText(activity);
    const existing = byDate.get(parsedDate.iso);
    if (existing) {
      if (activity && !existing.kelas.includes(activity)) {
        existing.kelas.push(activity);
      }
      existing.jumlahSesi += 1;
      for (const p of programs) existing.programSet.add(p);
    } else {
      byDate.set(parsedDate.iso, {
        tanggal: parsedDate.iso,
        labelTanggal: parsedDate.label,
        kelas: activity ? [activity] : [],
        jumlahSesi: 1,
        programSet: new Set(programs),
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

  absentDays.sort((a, b) => a.tanggal.localeCompare(b.tanggal));

  if (days.length === 0 && absentDays.length === 0) {
    return { bulan: null, lokasiHint, facilitators: [] };
  }

  // Untuk PDF multi-bulan tanpa bulan target, pilih bulan terakhir yang muncul jika semua tanggal dalam 1 bulan
  const distinctMonths = new Set([
    ...days.map((d) => d.tanggal.slice(0, 7)),
    ...absentDays.map((d) => d.tanggal.slice(0, 7)),
  ]);
  const inferredBulan =
    distinctMonths.size === 1 ? Array.from(distinctMonths)[0] : null;

  const rawResult: ParsedAttendancePdfResult = {
    bulan: inferredBulan,
    lokasiHint,
    facilitators: [
      {
        namaPdf: namaGuru,
        totalSesi: days.reduce((s, d) => s + d.jumlahSesi, 0),
        days,
        ...(absentDays.length > 0 ? { absentDays } : {}),
      },
    ],
  };

  return filterParsedAttendanceByBulan(rawResult, targetBulan);
}

/**
 * Parser deterministik untuk baris tab-separated hasil ekstraksi PDF
 * "REKAP KEHADIRAN FASILITATOR" (bagian "Kehadiran per Tanggal") maupun
 * "REKAPITULASI KEHADIRAN MENGAJAR" (format resmi bertanda tangan Kepala SNT).
 */
export function parseAttendanceTableFromTabLines(
  lines: string[],
  targetBulan?: string | null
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
    return parseSchoolRecapFromTabLines(lines, targetBulan);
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

  return filterParsedAttendanceByBulan(
    {
      bulan,
      lokasiHint,
      facilitators: facilitators.filter((f) => f.days.length > 0),
    },
    targetBulan
  );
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
