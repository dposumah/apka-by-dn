"use client";

import { sanitizePdfFileName } from "./snt-rab-scope";
import { appendBulkExpenseReceipts } from "@/app/actions/snt-reports";
import type { DriveSyncMetadata } from "./google-drive-bridge";

export interface GeneratedEvidencePdfResult {
  success: boolean;
  url?: string;
  fileName?: string;
  updatedCount?: number;
  error?: string;
  driveUrl?: string;
  driveSubfolder?: string;
  driveSheetMatched?: boolean;
  driveSheetName?: string;
  driveSheetRow?: number;
  driveSheetColumn?: string;
  driveQueued?: boolean;
  driveQueueCount?: number;
  driveSkipped?: boolean;
  driveError?: string;
}

export function formatEvidenceSaveBanner(res: GeneratedEvidencePdfResult): string {
  const base = `PDF "${res.fileName}" tersimpan ke bukti transaksi aplikasi`;
  if (res.driveUrl) {
    const folderNote = res.driveSubfolder ? ` (folder ${res.driveSubfolder})` : "";
    const sheetNote = res.driveSheetName
      ? res.driveSheetMatched
        ? ` + link terisi di Spreadsheet (${res.driveSheetName} ${res.driveSheetColumn || ""}${res.driveSheetRow || ""})`
        : ` + tercatat di tab ${res.driveSheetName} baris ${res.driveSheetRow || ""}`
      : "";
    return `${base} + terunggah ke Google Drive${folderNote}${sheetNote} & BKU Sendiri.`;
  }
  if (res.driveQueued) {
    return `${base}. Karena offline/jaringan belum tersambung, file masuk antrean Google Drive (${res.driveQueueCount || 1} antrean).`;
  }
  if (res.driveError) {
    return `${base}. Catatan Google Drive: ${res.driveError}`;
  }
  return `${base} tanpa menghapus nota lama.`;
}

function waitForImages(doc: Document, timeoutMs = 6000): Promise<void> {
  const imgs = Array.from(doc.querySelectorAll("img"));
  if (imgs.length === 0) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    const timer = window.setTimeout(finish, timeoutMs);
    let remaining = imgs.length;
    const onDone = () => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearTimeout(timer);
        finish();
      }
    };
    for (const img of imgs) {
      if (img.complete) {
        onDone();
      } else {
        img.addEventListener("load", onDone, { once: true });
        img.addEventListener("error", onDone, { once: true });
      }
    }
  });
}

type PdfJsLibLike = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: {
    url?: string;
    data?: Uint8Array;
    withCredentials?: boolean;
    disableWorker?: boolean;
  }) => {
    promise: Promise<{
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number };
        render: (opts: {
          canvasContext: CanvasRenderingContext2D | null;
          viewport: { width: number; height: number };
        }) => { promise: Promise<void> };
      }>;
    }>;
  };
};

let pdfJsLoadPromise: Promise<PdfJsLibLike | null> | null = null;

function loadExternalScript(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = false;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

function ensurePdfJsLoaded(): Promise<PdfJsLibLike | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const w = window as unknown as { pdfjsLib?: PdfJsLibLike; pdfjsWorker?: unknown };
  const workerAbsUrl = `${window.location.origin}/vendor/pdfjs/pdf.worker.min.js`;
  if (w.pdfjsLib && w.pdfjsWorker) {
    w.pdfjsLib.GlobalWorkerOptions.workerSrc = workerAbsUrl;
    return Promise.resolve(w.pdfjsLib);
  }
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = (async () => {
      if (!w.pdfjsLib) {
        await loadExternalScript(`${window.location.origin}/vendor/pdfjs/pdf.min.js`);
      }
      if (!w.pdfjsWorker) {
        await loadExternalScript(workerAbsUrl);
      }
      const lib = (window as unknown as { pdfjsLib?: PdfJsLibLike }).pdfjsLib || null;
      if (lib) {
        lib.GlobalWorkerOptions.workerSrc = workerAbsUrl;
      }
      return lib;
    })();
  }
  return pdfJsLoadPromise;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function fetchPdfBytesSafely(rawUrl: string): Promise<Uint8Array> {
  try {
    const proxyResp = await fetch(`${window.location.origin}/api/receipt-data`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: rawUrl }),
    });
    if (proxyResp.ok) {
      const payload = (await proxyResp.json()) as { ok?: boolean; base64?: string };
      if (payload?.ok && typeof payload.base64 === "string" && payload.base64.length > 0) {
        return base64ToUint8Array(payload.base64);
      }
    }
  } catch {
    // fallback ke direct fetch
  }
  const absUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : `${window.location.origin}${rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`}`;
  const isSameOrigin = rawUrl.startsWith("/") || absUrl.startsWith(window.location.origin);
  const resp = await fetch(absUrl, { credentials: isSameOrigin ? "include" : "omit" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error("Respons PDF kosong 0 byte");
  }
  return bytes;
}

async function materializePdfReceiptHosts(iframeDoc: Document): Promise<void> {
  const hosts = Array.from(iframeDoc.querySelectorAll<HTMLElement>(".pdf-receipt-host[data-pdf-url]"));
  if (hosts.length === 0) return;

  const pdfjsLib = await ensurePdfJsLoaded();
  if (!pdfjsLib) return;

  for (const host of hosts) {
    const url = host.getAttribute("data-pdf-url");
    if (!url) continue;
    const isStandaloneInvoice = host.getAttribute("data-standalone-invoice") === "true";
    try {
      const rawBytes = await fetchPdfBytesSafely(url);
      const pdf = await pdfjsLib.getDocument({ data: rawBytes }).promise;
      host.innerHTML = "";
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        const page = await pdf.getPage(pageNum);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        await page.render({ canvasContext: ctx, viewport }).promise;

        const wrap = iframeDoc.createElement("div");
        wrap.className = pageNum > 1 ? "receipt-img-wrap page-break" : "receipt-img-wrap";
        const img = iframeDoc.createElement("img");
        img.src = canvas.toDataURL("image/jpeg", 0.92);
        img.className = isStandaloneInvoice ? "receipt-img receipt-img-invoice" : "receipt-img";
        img.alt = `Lampiran PDF Halaman ${pageNum}`;
        wrap.appendChild(img);
        host.appendChild(wrap);
      }
    } catch (err) {
      console.error("Gagal merender lampiran PDF untuk gabungan bukti:", url, err);
    }
  }
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Merender dokumen HTML cetak (Tanda Terima, Slip Honor, Kwitansi, Invoice, BAST)
 * menjadi berkas PDF nyata di browser menggunakan html2pdf.js (dengan TTD digital terpasang),
 * mengunggahnya ke Supabase Storage via /api/upload, dan opsional mengunduh otomatis
 * dengan nama file persis deskripsi BKU.
 */
export async function renderHtmlToPdfBlob(
  fullHtml: string,
  options?: { orientation?: "portrait" | "landscape" }
): Promise<Blob> {
  const html2pdfModule = await import("html2pdf.js");
  const html2pdfFn =
    (html2pdfModule as { default?: unknown }).default || html2pdfModule;
  if (typeof html2pdfFn !== "function") {
    throw new Error("Engine pembuat PDF (html2pdf.js) tidak tersedia.");
  }

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.left = "-10000px";
  iframe.style.top = "0";
  iframe.style.width = options?.orientation === "landscape" ? "1123px" : "794px";
  iframe.style.height = "1123px";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error("Gagal menginisialisasi frame render PDF.");
    }

    iframeDoc.open();
    iframeDoc.write(fullHtml);
    iframeDoc.close();

    // Hapus toolbar cetak & tombol interaktif agar tidak ikut masuk ke PDF
    const removeSelectors = [
      ".print-toolbar",
      ".toolbar",
      ".no-print",
      "script",
    ];
    for (const sel of removeSelectors) {
      iframeDoc.querySelectorAll(sel).forEach((el) => el.remove());
    }

    // Pastikan latar belakang putih bersih & padding halaman konsisten
    if (iframeDoc.body) {
      iframeDoc.body.style.background = "#ffffff";
      iframeDoc.body.style.margin = "0";
      iframeDoc.body.style.padding = "0";
    }
    iframeDoc.querySelectorAll<HTMLElement>(".sheet, .doc-container").forEach((el) => {
      el.style.margin = "0 auto";
      el.style.padding = "0";
      el.style.boxShadow = "none";
      el.style.background = "#ffffff";
    });

    await materializePdfReceiptHosts(iframeDoc);
    await waitForImages(iframeDoc);

    const targetEl = iframeDoc.body;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const worker = (html2pdfFn as any)()
      .set({
        margin: [10, 10, 10, 10],
        image: { type: "jpeg", quality: 0.94 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          backgroundColor: "#ffffff",
          logging: false,
        },
        jsPDF: {
          unit: "mm",
          format: "a4",
          orientation: options?.orientation || "portrait",
        },
        pagebreak: {
          mode: ["css", "legacy"],
          before: ".page-break",
          avoid: ["tr", "img"],
        },
      })
      .from(targetEl);

    const pdfBlob: Blob = await worker.outputPdf("blob");
    if (!pdfBlob || pdfBlob.size < 100) {
      throw new Error("Berkas PDF gagal dirender.");
    }
    return pdfBlob;
  } finally {
    document.body.removeChild(iframe);
  }
}

/**
 * Mengonversi HTML dokumen cetak menjadi PDF bertanda tangan, mengunggahnya ke Supabase Storage,
 * dan langsung melampirkannya ke daftar bukti (receiptUrls) pada ExpenseRequest terkait
 * TANPA menghapus foto nota/transfer yang sudah ada.
 */
export async function generateAndAttachEvidencePdf(params: {
  html: string;
  fileNameBase: string;
  expenseIds: string[];
  downloadCopy?: boolean;
  orientation?: "portrait" | "landscape";
  driveMetadata?: DriveSyncMetadata;
}): Promise<GeneratedEvidencePdfResult> {
  const uniqueIds = Array.from(
    new Set((params.expenseIds || []).map((id) => String(id || "").trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) {
    return {
      success: false,
      error: "Tidak ada transaksi pengeluaran di database yang terhubung dengan baris ini.",
    };
  }

  try {
    const cleanBase = sanitizePdfFileName(params.fileNameBase, 140);
    const pdfFileName = `${cleanBase}.pdf`;
    const pdfBlob = await renderHtmlToPdfBlob(params.html, {
      orientation: params.orientation,
    });

    if (params.downloadCopy) {
      triggerBlobDownload(pdfBlob, pdfFileName);
    }

    const pdfFile = new File([pdfBlob], pdfFileName, {
      type: "application/pdf",
      lastModified: Date.now(),
    });
    const formData = new FormData();
    formData.append("file", pdfFile);

    const uploadRes = await fetch("/api/upload", {
      method: "POST",
      body: formData,
    });
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      url?: string;
      error?: string;
    };
    if (!uploadRes.ok || !uploadJson.url) {
      return {
        success: false,
        error: uploadJson.error || "Gagal mengunggah berkas PDF bukti ke penyimpanan.",
      };
    }

    const attachRes = await appendBulkExpenseReceipts(uniqueIds, [uploadJson.url]);
    if (!attachRes.success) {
      return {
        success: false,
        error: attachRes.error || "PDF berhasil diunggah tetapi gagal ditautkan ke transaksi.",
      };
    }

    // Kirim otomatis ke Google Drive + Google Sheets + BKU Sendiri bila aktif (atau masukkan antrean jika offline)
    const driveExtras: Partial<GeneratedEvidencePdfResult> = {};
    try {
      const driveForm = new FormData();
      driveForm.append("file", pdfFile);
      driveForm.append("fileName", pdfFileName);
      driveForm.append("sourceFileUrl", uploadJson.url);
      driveForm.append("expenseIds", JSON.stringify(uniqueIds));
      driveForm.append("metadata", JSON.stringify(params.driveMetadata || {}));

      const driveRes = await fetch("/api/google-drive-sync", {
        method: "POST",
        body: driveForm,
      });
      const driveJson = (await driveRes.json().catch(() => ({}))) as {
        ok?: boolean;
        skipped?: boolean;
        queued?: boolean;
        queueCount?: number;
        driveUrl?: string;
        subfolder?: string;
        sheetMatched?: boolean;
        sheetName?: string;
        sheetRow?: number;
        sheetColumn?: string;
        error?: string;
      };
      if (driveJson.skipped) {
        driveExtras.driveSkipped = true;
      } else if (driveJson.driveUrl) {
        driveExtras.driveUrl = driveJson.driveUrl;
        driveExtras.driveSubfolder = driveJson.subfolder;
        driveExtras.driveSheetMatched = Boolean(driveJson.sheetMatched);
        driveExtras.driveSheetName = driveJson.sheetName;
        driveExtras.driveSheetRow = driveJson.sheetRow;
        driveExtras.driveSheetColumn = driveJson.sheetColumn;
      } else if (driveJson.queued) {
        driveExtras.driveQueued = true;
        driveExtras.driveQueueCount = driveJson.queueCount;
      } else if (driveJson.error) {
        driveExtras.driveError = driveJson.error;
      }
    } catch (driveErr) {
      driveExtras.driveError =
        driveErr instanceof Error ? driveErr.message : "Sinkron Google Drive gagal.";
    }

    return {
      success: true,
      url: uploadJson.url,
      fileName: pdfFileName,
      updatedCount: attachRes.updatedCount,
      ...driveExtras,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal membuat dan menyimpan PDF bukti.",
    };
  }
}
