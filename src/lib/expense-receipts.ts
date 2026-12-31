export interface ExpenseWithReceipts {
  receiptUrl?: string | null;
  receiptUrls?: string[] | null;
  paymentReceiptUrl?: string | null;
}

/**
 * Membersihkan daftar URL bukti (trim, hapus string kosong, dan deduplikasi
 * sambil mempertahankan urutan asli).
 */
export function normalizeReceiptUrlList(urls: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of urls) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

/**
 * Mengambil seluruh URL bukti pengeluaran (mendukung multi-file `receiptUrls`
 * serta menjaga kompatibilitas data lama `receiptUrl` dan `paymentReceiptUrl`).
 */
export function getExpenseReceiptUrls(expense?: ExpenseWithReceipts | null): string[] {
  if (!expense) return [];
  return normalizeReceiptUrlList([
    ...(Array.isArray(expense.receiptUrls) ? expense.receiptUrls : []),
    expense.receiptUrl,
    expense.paymentReceiptUrl,
  ]);
}

/**
 * Mengambil URL bukti nota yang bisa diedit (prioritas `receiptUrls` + `receiptUrl`,
 * atau fallback ke `paymentReceiptUrl` bila hanya itu yang tersimpan pada data lama).
 */
export function getEditableExpenseNotaUrls(expense?: ExpenseWithReceipts | null): string[] {
  if (!expense) return [];
  const notaUrls = normalizeReceiptUrlList([
    ...(Array.isArray(expense.receiptUrls) ? expense.receiptUrls : []),
    expense.receiptUrl,
  ]);
  if (notaUrls.length > 0) return notaUrls;
  return normalizeReceiptUrlList([expense.paymentReceiptUrl]);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function extractUrlFilename(url: string): string {
  const clean = url.split("?")[0].split("#")[0];
  const lastSlash = clean.lastIndexOf("/");
  const rawName = lastSlash >= 0 ? clean.slice(lastSlash + 1) : clean;
  try {
    return decodeURIComponent(rawName);
  } catch {
    return rawName;
  }
}

export function isPdfReceiptUrl(url: string): boolean {
  return url.toLowerCase().split("?")[0].split("#")[0].endsWith(".pdf");
}

/**
 * Mengenali berkas gambar halaman hasil konversi PDF dengan konvensi nama:
 * `<pdfStem>__page-01.jpg` atau `<pdfStem>__page-01-<uniqueTag>.jpg`.
 */
export function parsePdfPagePreviewInfo(
  url: string
): { pdfStem: string; pageNumber: number } | null {
  const name = extractUrlFilename(url);
  const match = name.match(/^(.+?)__page-(\d+)(?:-[a-z0-9-]+)?\.(?:jpe?g|png|webp)$/i);
  if (!match) return null;
  const pdfStem = match[1].toLowerCase();
  const pageNumber = Number(match[2]);
  if (!pdfStem || !Number.isFinite(pageNumber) || pageNumber <= 0) return null;
  return { pdfStem, pageNumber };
}

/**
 * Menyiapkan daftar URL lampiran khusus untuk dicetak / diekspor PDF:
 * - Jika suatu file `.pdf` sudah memiliki pasangan gambar halaman (`__page-01.jpg`, dst.)
 *   di dalam daftar URL yang sama, file `.pdf` digantikan oleh gambar-gambar halamannya
 *   secara berurutan agar cetak langsung tajam tanpa link fallback dan tanpa duplikasi.
 * - File `.pdf` asli tetap utuh di database / UI untuk kebutuhan audit & unduh.
 */
export function resolvePrintableReceiptUrls(urls: Array<string | null | undefined>): string[] {
  const cleanUrls = normalizeReceiptUrlList(urls);
  if (cleanUrls.length === 0) return [];

  const previewsByStem = new Map<string, Array<{ url: string; pageNumber: number }>>();
  const previewUrlSet = new Set<string>();

  for (const url of cleanUrls) {
    const info = parsePdfPagePreviewInfo(url);
    if (!info) continue;
    previewUrlSet.add(url);
    const list = previewsByStem.get(info.pdfStem) || [];
    list.push({ url, pageNumber: info.pageNumber });
    previewsByStem.set(info.pdfStem, list);
  }

  for (const list of previewsByStem.values()) {
    list.sort((a, b) => a.pageNumber - b.pageNumber);
  }

  const findMatchingPreviews = (pdfUrl: string): Array<{ url: string; pageNumber: number }> | null => {
    const pdfName = extractUrlFilename(pdfUrl).replace(/\.pdf$/i, "").toLowerCase();
    if (!pdfName) return null;
    const exact = previewsByStem.get(pdfName);
    if (exact && exact.length > 0) return exact;
    for (const [stem, list] of previewsByStem.entries()) {
      if (stem.length >= 10 && pdfName.startsWith(stem)) {
        return list;
      }
    }
    return null;
  };

  const consumedPreviews = new Set<string>();
  const resolved: string[] = [];

  for (const url of cleanUrls) {
    if (previewUrlSet.has(url)) continue;
    if (isPdfReceiptUrl(url)) {
      const matched = findMatchingPreviews(url);
      if (matched && matched.length > 0) {
        for (const item of matched) {
          consumedPreviews.add(item.url);
          resolved.push(item.url);
        }
        continue;
      }
    }
    resolved.push(url);
  }

  // Sertakan gambar halaman yatim (jika PDF aslinya sudah dihapus user) secara terurut
  for (const url of cleanUrls) {
    if (previewUrlSet.has(url) && !consumedPreviews.has(url)) {
      resolved.push(url);
    }
  }

  return normalizeReceiptUrlList(resolved);
}

/**
 * Menghasilkan halaman HTML cetak untuk seluruh lampiran bukti (1 halaman per file).
 */
export function renderReceiptAttachmentPagesHtml(urls: string[]): string {
  const cleanUrls = resolvePrintableReceiptUrls(urls);
  if (cleanUrls.length === 0) return "";

  return cleanUrls
    .map((url, idx) => {
      const safeUrl = escapeHtmlAttr(url);
      const isPdf = isPdfReceiptUrl(url);
      const label =
        cleanUrls.length > 1
          ? `Lampiran Bukti Pengeluaran (${idx + 1} dari ${cleanUrls.length})`
          : "Lampiran Bukti Pengeluaran";

      return `
        <div style="page-break-before: always; padding: 40px; font-family: sans-serif; box-sizing: border-box; width: 100%; text-align: center;">
          <h3 style="margin-bottom: 20px;">${label}</h3>
          ${
            isPdf
              ? `<div style="padding: 20px; border: 1px solid #ccc; background-color: #f9f9f9;">
                   <p>Lampiran ini berformat PDF dan tidak dapat dicetak langsung di halaman ini.</p>
                   <a href="${safeUrl}" target="_blank" style="color: blue; text-decoration: underline;">Klik di sini untuk melihat PDF Bukti ${idx + 1}</a>
                 </div>`
              : `<img src="${safeUrl}" style="max-width: 100%; max-height: 900px; object-fit: contain; border: 1px solid #ccc; padding: 10px;" alt="Bukti Nota ${idx + 1}" />`
          }
        </div>
      `;
    })
    .join("");
}
