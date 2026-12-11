import { GoogleGenAI } from "@google/genai";
import {
  filterParsedAttendanceByBulan,
  formatIsoDateShortId,
  parseAttendanceTableFromTabLines,
  ParsedAttendancePdfResult,
  ParsedPdfFacilitatorAttendance,
  parseIndonesianDateToIso,
  RekapAbsentDay,
  RekapAttendanceDay,
} from "./rekap-kehadiran";

interface PdfJsTextItem {
  str: string;
  transform: number[];
}

interface PdfJsPage {
  getTextContent: (options?: Record<string, boolean>) => Promise<{
    items: PdfJsTextItem[];
  }>;
}

/**
 * Mengekstrak baris-baris tab-separated dari setiap halaman PDF berdasarkan koordinat (x, y)
 * menggunakan pdf.js di dalam `pdf-parse`, sehingga kolom tabel tetap terpisah rapi dengan `\t`.
 */
export async function extractTabLinesFromPdfBuffer(
  buffer: Buffer
): Promise<string[]> {
  // Import internal file langsung untuk menghindari bug test-file pada entry default pdf-parse v1.1.1
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
    dataBuffer: Buffer,
    options?: {
      pagerender?: (pageData: PdfJsPage) => Promise<string>;
    }
  ) => Promise<{ text: string }>;

  const allLines: string[] = [];

  await pdfParse(buffer, {
    pagerender: async (pageData: PdfJsPage) => {
      const textContent = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });

      const items = (textContent.items || [])
        .map((it) => ({
          str: String(it.str || "").trim(),
          x: Number(it.transform?.[4]) || 0,
          y: Number(it.transform?.[5]) || 0,
        }))
        .filter((it) => it.str.length > 0);

      // Kelompokkan item pada baris y yang sama (toleransi 3pt), urut atas -> bawah
      const rowBuckets: Array<{ y: number; cells: Array<{ x: number; str: string }> }> = [];
      for (const it of items) {
        const bucket = rowBuckets.find((b) => Math.abs(b.y - it.y) <= 3);
        if (bucket) {
          bucket.cells.push({ x: it.x, str: it.str });
        } else {
          rowBuckets.push({ y: it.y, cells: [{ x: it.x, str: it.str }] });
        }
      }

      rowBuckets.sort((a, b) => b.y - a.y);

      const pageLines: string[] = [];
      for (const bucket of rowBuckets) {
        bucket.cells.sort((a, b) => a.x - b.x);
        // Gabungkan teks yang sangat berdekatan di satu kolom; pisahkan kolom dengan \t
        const cols: string[] = [];
        let lastX = -999;
        for (const cell of bucket.cells) {
          if (cols.length === 0) {
            cols.push(cell.str);
          } else if (cell.x - lastX < 6) {
            cols[cols.length - 1] = `${cols[cols.length - 1]} ${cell.str}`;
          } else {
            cols.push(cell.str);
          }
          lastX = cell.x + cell.str.length * 4;
        }
        const line = cols.join("\t").trim();
        if (line) {
          pageLines.push(line);
          allLines.push(line);
        }
      }

      return pageLines.join("\n");
    },
  });

  return allLines;
}

async function parseAttendancePdfWithGeminiFallback(
  buffer: Buffer,
  targetBulan?: string | null
): Promise<ParsedAttendancePdfResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { bulan: null, lokasiHint: null, facilitators: [] };
  }

  const ai = new GoogleGenAI({ apiKey });
  const pdfBase64 = buffer.toString("base64");
  const bulanHint =
    targetBulan && /^\d{4}-\d{2}$/.test(targetBulan)
      ? `Fokuskan ekstraksi pada bulan ${targetBulan} (tetapi tetap baca tanggal akurat YYYY-MM-DD per baris).`
      : "Jika PDF mencakup beberapa bulan (mis. Sep-Des 2026), ekstrak semua baris tabel dengan tanggal YYYY-MM-DD yang tepat dan set bulan ke null.";
  const prompt = `Ekstrak data kehadiran pembelajaran fasilitator per tanggal dari PDF Rekap Kehadiran / Rekapitulasi Kehadiran Mengajar ini.
PENTING:
- Baca langsung baris demi baris di tabel kehadiran (JANGAN mengandalkan kotak Ringkasan Kehadiran di bagian bawah karena kadang salah rumus).
- Masukkan baris yang berstatus Hadir ke array "days".
- Masukkan baris yang berstatus Tidak Hadir / Izin / Sakit / Alpa ke array "absentDays" (JANGAN masukkan ke "days").
- ${bulanHint}

Kembalikan JSON dengan struktur:
{
  "bulan": "YYYY-MM atau null",
  "lokasiHint": "nama lokasi SNT atau null",
  "facilitators": [
    {
      "namaPdf": "Nama Fasilitator / Nama Guru sesuai PDF",
      "days": [
        {
          "tanggal": "YYYY-MM-DD",
          "kelas": ["KKA Kelas X & Ekskul Robotik"],
          "jumlahSesi": 1,
          "program": ["Intrakurikuler (KKA)", "Ekstrakurikuler Robotik"]
        }
      ],
      "absentDays": [
        {
          "tanggal": "YYYY-MM-DD",
          "status": "Tidak Hadir (izin)",
          "kelas": ["KKA Kelas VII (SMP)"]
        }
      ]
    }
  ]
}`;

  for (const model of ["gemini-flash-lite-latest", "gemini-flash-latest", "gemini-2.5-flash"]) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: "application/pdf", data: pdfBase64 } },
              { text: prompt },
            ],
          },
        ],
        config: { responseMimeType: "application/json" },
      });
      if (!response?.text) continue;
      const parsed = JSON.parse(response.text) as {
        bulan?: unknown;
        lokasiHint?: unknown;
        facilitators?: Array<{
          namaPdf?: unknown;
          days?: Array<{
            tanggal?: unknown;
            kelas?: unknown;
            jumlahSesi?: unknown;
            program?: unknown;
          }>;
          absentDays?: Array<{
            tanggal?: unknown;
            status?: unknown;
            kelas?: unknown;
          }>;
        }>;
      };
      const facilitators: ParsedPdfFacilitatorAttendance[] = Array.isArray(parsed?.facilitators)
        ? parsed.facilitators
            .map((f) => {
              const days: RekapAttendanceDay[] = Array.isArray(f?.days)
                ? f.days
                    .map((d): RekapAttendanceDay | null => {
                      const pDate = parseIndonesianDateToIso(String(d?.tanggal || ""));
                      if (!pDate) return null;
                      const kelas = Array.isArray(d?.kelas)
                        ? d.kelas.map((k: unknown) => String(k).trim()).filter(Boolean)
                        : [];
                      return {
                        tanggal: pDate.iso,
                        labelTanggal: formatIsoDateShortId(pDate.iso),
                        kelas,
                        jumlahSesi: Number(d?.jumlahSesi) || kelas.length || 1,
                        program: Array.isArray(d?.program)
                          ? d.program.map((p: unknown) => String(p).trim()).filter(Boolean)
                          : undefined,
                      };
                    })
                    .filter((d): d is RekapAttendanceDay => d !== null)
                    .sort((a: RekapAttendanceDay, b: RekapAttendanceDay) =>
                      a.tanggal.localeCompare(b.tanggal)
                    )
                : [];
              const absentDays: RekapAbsentDay[] = Array.isArray(f?.absentDays)
                ? f.absentDays
                    .map((d): RekapAbsentDay | null => {
                      const pDate = parseIndonesianDateToIso(String(d?.tanggal || ""));
                      if (!pDate) return null;
                      const kelas = Array.isArray(d?.kelas)
                        ? d.kelas.map((k: unknown) => String(k).trim()).filter(Boolean)
                        : [];
                      return {
                        tanggal: pDate.iso,
                        labelTanggal: formatIsoDateShortId(pDate.iso),
                        status: String(d?.status || "Tidak Hadir").trim(),
                        kelas,
                      };
                    })
                    .filter((d): d is RekapAbsentDay => d !== null)
                    .sort((a: RekapAbsentDay, b: RekapAbsentDay) =>
                      a.tanggal.localeCompare(b.tanggal)
                    )
                : [];
              return {
                namaPdf: String(f?.namaPdf || "").trim(),
                totalSesi: days.reduce((s, d) => s + d.jumlahSesi, 0),
                days,
                ...(absentDays.length > 0 ? { absentDays } : {}),
              };
            })
            .filter(
              (f: ParsedPdfFacilitatorAttendance) =>
                Boolean(f.namaPdf) && (f.days.length > 0 || (f.absentDays?.length ?? 0) > 0)
            )
        : [];

      const rawResult: ParsedAttendancePdfResult = {
        bulan: typeof parsed?.bulan === "string" ? parsed.bulan : null,
        lokasiHint: typeof parsed?.lokasiHint === "string" ? parsed.lokasiHint : null,
        facilitators,
      };
      return filterParsedAttendanceByBulan(rawResult, targetBulan);
    } catch (err) {
      console.warn(`[Kehadiran AI] ${model} failed:`, err);
    }
  }

  return { bulan: null, lokasiHint: null, facilitators: [] };
}

export async function parseAttendancePdfBuffer(
  buffer: Buffer,
  targetBulan?: string | null
): Promise<ParsedAttendancePdfResult> {
  try {
    const tabLines = await extractTabLinesFromPdfBuffer(buffer);
    const deterministic = parseAttendanceTableFromTabLines(tabLines, targetBulan);
    if (deterministic.facilitators.length > 0) {
      return deterministic;
    }
  } catch (err) {
    console.warn("[Kehadiran PDF] Deterministic parse failed, falling back to Gemini:", err);
  }

  return parseAttendancePdfWithGeminiFallback(buffer, targetBulan);
}
