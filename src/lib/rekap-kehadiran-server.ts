import { GoogleGenAI } from "@google/genai";
import {
  formatIsoDateShortId,
  parseAttendanceTableFromTabLines,
  ParsedAttendancePdfResult,
  ParsedPdfFacilitatorAttendance,
  parseIndonesianDateToIso,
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
  buffer: Buffer
): Promise<ParsedAttendancePdfResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { bulan: null, lokasiHint: null, facilitators: [] };
  }

  const ai = new GoogleGenAI({ apiKey });
  const pdfBase64 = buffer.toString("base64");
  const prompt = `Ekstrak data kehadiran pembelajaran fasilitator per tanggal dari PDF Rekap Kehadiran ini.
Kembalikan JSON dengan struktur:
{
  "bulan": "YYYY-MM atau null",
  "lokasiHint": "nama lokasi SNT atau null",
  "facilitators": [
    {
      "namaPdf": "Nama Fasilitator sesuai PDF",
      "days": [
        {
          "tanggal": "YYYY-MM-DD",
          "kelas": ["Kelas 7A", "Kelas 7B"],
          "jumlahSesi": 2,
          "program": ["Intrakurikuler (KKA)"]
        }
      ]
    }
  ]
}
Hanya masukkan tanggal ketika fasilitator berstatus Hadir.`;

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
              return {
                namaPdf: String(f?.namaPdf || "").trim(),
                totalSesi: days.reduce((s, d) => s + d.jumlahSesi, 0),
                days,
              };
            })
            .filter((f: ParsedPdfFacilitatorAttendance) => f.namaPdf && f.days.length > 0)
        : [];

      return {
        bulan: typeof parsed?.bulan === "string" ? parsed.bulan : null,
        lokasiHint: typeof parsed?.lokasiHint === "string" ? parsed.lokasiHint : null,
        facilitators,
      };
    } catch (err) {
      console.warn(`[Kehadiran AI] ${model} failed:`, err);
    }
  }

  return { bulan: null, lokasiHint: null, facilitators: [] };
}

export async function parseAttendancePdfBuffer(
  buffer: Buffer
): Promise<ParsedAttendancePdfResult> {
  try {
    const tabLines = await extractTabLinesFromPdfBuffer(buffer);
    const deterministic = parseAttendanceTableFromTabLines(tabLines);
    if (deterministic.facilitators.length > 0) {
      return deterministic;
    }
  } catch (err) {
    console.warn("[Kehadiran PDF] Deterministic parse failed, falling back to Gemini:", err);
  }

  return parseAttendancePdfWithGeminiFallback(buffer);
}
