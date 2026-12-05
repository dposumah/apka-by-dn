"use client";

import { sanitizePdfFileName } from "./snt-rab-scope";
import { appendBulkExpenseReceipts } from "@/app/actions/snt-reports";

export interface GeneratedEvidencePdfResult {
  success: boolean;
  url?: string;
  fileName?: string;
  updatedCount?: number;
  error?: string;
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

    return {
      success: true,
      url: uploadJson.url,
      fileName: pdfFileName,
      updatedCount: attachRes.updatedCount,
    };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal membuat dan menyimpan PDF bukti.",
    };
  }
}
