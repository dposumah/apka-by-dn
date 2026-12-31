"use client";

export interface PdfJsRenderLib {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: { data: Uint8Array; disableWorker?: boolean }) => {
    promise: Promise<{
      numPages: number;
      getPage: (pageNumber: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number };
        render: (opts: {
          canvasContext: CanvasRenderingContext2D | null;
          viewport: { width: number; height: number };
        }) => { promise: Promise<void> };
      }>;
      destroy?: () => Promise<void> | void;
    }>;
  };
}

let cachedPdfJsPromise: Promise<PdfJsRenderLib | null> | null = null;

function loadScriptOnce(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const existing = Array.from(document.querySelectorAll("script")).find(
      (el) => el.getAttribute("src") === src
    );
    if (existing && (existing.dataset.loaded === "true")) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve(true);
    };
    script.onerror = () => {
      script.remove();
      resolve(false);
    };
    document.head.appendChild(script);
  });
}

/**
 * Memuat vendored PDF.js (public/vendor/pdfjs/) sekali per sesi tab.
 * Jika pemuatan gagal (mis. jaringan sementara terputus), cache promise di-reset
 * agar percobaan berikutnya tetap bisa berhasil.
 */
export async function ensureVendoredPdfJs(): Promise<PdfJsRenderLib | null> {
  if (typeof window === "undefined") return null;

  const w = window as unknown as { pdfjsLib?: PdfJsRenderLib; pdfjsWorker?: unknown };
  const origin = window.location.origin;
  const libUrl = `${origin}/vendor/pdfjs/pdf.min.js`;
  const workerUrl = `${origin}/vendor/pdfjs/pdf.worker.min.js`;

  if (w.pdfjsLib && w.pdfjsWorker) {
    w.pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;
    return w.pdfjsLib;
  }

  if (!cachedPdfJsPromise) {
    cachedPdfJsPromise = (async () => {
      if (!w.pdfjsLib) {
        await loadScriptOnce(libUrl);
      }
      if (!w.pdfjsWorker) {
        await loadScriptOnce(workerUrl);
      }
      const loaded = (window as unknown as { pdfjsLib?: PdfJsRenderLib }).pdfjsLib || null;
      if (loaded) {
        loaded.GlobalWorkerOptions.workerSrc = workerUrl;
        return loaded;
      }
      cachedPdfJsPromise = null;
      return null;
    })().catch(() => {
      cachedPdfJsPromise = null;
      return null;
    });
  }

  return cachedPdfJsPromise;
}

export interface ConvertPdfToJpgOptions {
  /** Base stem dari file PDF yang sudah terunggah agar tautan pasangan cetak 100% cocok */
  baseStem: string;
  /** Skala render PDF.js (2.0 ≈ 144 DPI, tajam untuk cetak A4 & QR e-ticket) */
  scale?: number;
  /** Kualitas JPEG 0..1 */
  quality?: number;
  /** Batas aman maksimum halaman per PDF agar tidak menghabiskan memori browser */
  maxPages?: number;
}

/**
 * Mengonversi berkas PDF menjadi kumpulan File gambar JPG per halaman di sisi browser
 * menggunakan vendored PDF.js (berjalan penuh di mode offline Windows maupun online Vercel).
 */
export async function convertPdfFileToJpgPages(
  pdfFile: File,
  options: ConvertPdfToJpgOptions
): Promise<File[]> {
  if (typeof window === "undefined") return [];

  const pdfjsLib = await ensureVendoredPdfJs();
  if (!pdfjsLib) return [];

  const scale = options.scale ?? 2.0;
  const quality = options.quality ?? 0.88;
  const maxPages = Math.max(1, options.maxPages ?? 10);
  const safeStem =
    options.baseStem
      .replace(/\.pdf$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 55) || `pdf_${Date.now()}`;

  const rawBytes = new Uint8Array(await pdfFile.arrayBuffer());
  if (rawBytes.length === 0) return [];

  const pdf = await pdfjsLib.getDocument({ data: rawBytes }).promise;
  const totalPages = Math.min(pdf.numPages, maxPages);
  const outputFiles: File[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      await page.render({ canvasContext: ctx, viewport }).promise;

      // Lewati halaman nyaris kosong (mis. halaman spacer kosong pada e-ticket Trip.com) bila PDF > 1 halaman
      let isMostlyBlank = false;
      if (totalPages > 1 && ctx && canvas.width > 10 && canvas.height > 10) {
        try {
          const step = 12;
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let sampled = 0;
          let nonWhite = 0;
          for (let y = 0; y < canvas.height; y += step) {
            for (let x = 0; x < canvas.width; x += step) {
              const idx = (y * canvas.width + x) * 4;
              sampled += 1;
              if (imgData[idx] < 245 || imgData[idx + 1] < 245 || imgData[idx + 2] < 245) {
                nonWhite += 1;
              }
            }
          }
          if (sampled > 0 && nonWhite / sampled < 0.002) {
            isMostlyBlank = true;
          }
        } catch {
          // Abaikan bila getImageData diblokir
        }
      }

      const blob = isMostlyBlank
        ? null
        : await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
          );

      // Bebaskan memori canvas segera setelah setiap halaman selesai
      canvas.width = 0;
      canvas.height = 0;

      if (blob && blob.size > 0) {
        const pageStr = String(pageNum).padStart(2, "0");
        outputFiles.push(
          new File([blob], `${safeStem}__page-${pageStr}.jpg`, {
            type: "image/jpeg",
            lastModified: Date.now(),
          })
        );
      }
    }
  } finally {
    try {
      await pdf.destroy?.();
    } catch {
      // Abaikan error cleanup PDF.js
    }
  }

  return outputFiles;
}
