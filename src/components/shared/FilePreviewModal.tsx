"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X,
  ExternalLink,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Loader2,
  AlertCircle,
  FileText,
} from "lucide-react";

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  url?: string | null;
}

type PdfJsPageLike = {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: {
    canvasContext: CanvasRenderingContext2D | null;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void> };
};

type PdfJsDocLike = {
  numPages: number;
  getPage: (n: number) => Promise<PdfJsPageLike>;
  destroy?: () => Promise<void> | void;
};

type PdfJsLibLike = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: {
    url?: string;
    data?: Uint8Array;
    withCredentials?: boolean;
    disableWorker?: boolean;
  }) => { promise: Promise<PdfJsDocLike> };
};

let pdfJsLoadPromise: Promise<PdfJsLibLike | null> | null = null;

function loadScriptOnce(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const existing = Array.from(document.querySelectorAll("script")).find(
      (s) => s.src === src
    );
    if (existing) {
      resolve(true);
      return;
    }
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
  if (w.pdfjsLib) {
    w.pdfjsLib.GlobalWorkerOptions.workerSrc = workerAbsUrl;
    return Promise.resolve(w.pdfjsLib);
  }
  if (!pdfJsLoadPromise) {
    pdfJsLoadPromise = (async () => {
      await loadScriptOnce(`${window.location.origin}/vendor/pdfjs/pdf.min.js`);
      if (!w.pdfjsWorker) {
        await loadScriptOnce(workerAbsUrl);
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

async function fetchPdfBytes(rawUrl: string): Promise<Uint8Array> {
  // 1. Coba lewat /api/receipt-data (POST JSON -> base64) agar tidak diintersep download manager/CORS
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

  // 2. Fallback direct fetch (same-origin dengan cookies sesi)
  const absUrl = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : `${window.location.origin}${rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`}`;
  const isSameOrigin = rawUrl.startsWith("/") || absUrl.startsWith(window.location.origin);
  const resp = await fetch(absUrl, { credentials: isSameOrigin ? "include" : "omit" });
  if (!resp.ok) {
    throw new Error(`Berkas tidak dapat dimuat (HTTP ${resp.status})`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length === 0) {
    throw new Error("Berkas PDF kosong (0 byte)");
  }
  return bytes;
}

export function FilePreviewModal({ isOpen, onClose, title, url }: FilePreviewModalProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [pdfLoading, setPdfLoading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string>("");
  const [pdfPageCount, setPdfPageCount] = useState<number>(0);
  const [imgError, setImgError] = useState<boolean>(false);
  const pdfContainerRef = useRef<HTMLDivElement | null>(null);
  const pdfBytesCacheRef = useRef<{ url: string; bytes: Uint8Array } | null>(null);

  const cleanUrl = (url || "").split("?")[0].toLowerCase();
  const isPdf =
    cleanUrl.endsWith(".pdf") ||
    (url || "").toLowerCase().startsWith("data:application/pdf");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Reset state saat URL berubah atau modal dibuka
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setPdfError("");
      setImgError(false);
      setPdfPageCount(0);
    }
  }, [isOpen, url]);

  // Render PDF langsung ke canvas memakai bundled /vendor/pdfjs (tanpa iframe & tanpa download)
  useEffect(() => {
    if (!isOpen || !url || !isPdf) return;

    let cancelled = false;
    let activePdfDoc: PdfJsDocLike | null = null;

    async function renderPdf() {
      setPdfLoading(true);
      setPdfError("");

      try {
        const pdfjsLib = await ensurePdfJsLoaded();
        if (!pdfjsLib) {
          throw new Error("Komponen penampil PDF lokal tidak tersedia.");
        }

        let bytes: Uint8Array;
        const cached = pdfBytesCacheRef.current;
        if (cached && cached.url === url) {
          bytes = cached.bytes;
        } else {
          bytes = await fetchPdfBytes(url!);
          pdfBytesCacheRef.current = { url: url!, bytes };
        }

        if (cancelled) return;

        // Salin Uint8Array karena pdf.js dapat men-transfer buffer ke worker
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(bytes) }).promise;
        activePdfDoc = doc;
        if (cancelled) return;

        setPdfPageCount(doc.numPages);

        const container = pdfContainerRef.current;
        if (!container) return;
        container.innerHTML = "";

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const baseWidth = Math.min(760, Math.max(300, container.clientWidth - 24));

        for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
          if (cancelled) return;
          const page = await doc.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = baseWidth / unscaledViewport.width;
          const displayScale = fitScale * zoom;
          const renderViewport = page.getViewport({ scale: displayScale * dpr });

          const wrapper = document.createElement("div");
          wrapper.className = "flex flex-col items-center gap-1.5 w-full";

          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(renderViewport.width);
          canvas.height = Math.ceil(renderViewport.height);
          canvas.style.width = `${Math.round(unscaledViewport.width * displayScale)}px`;
          canvas.style.height = `${Math.round(unscaledViewport.height * displayScale)}px`;
          canvas.className = "bg-white rounded-lg shadow-sm border border-slate-200 max-w-none";

          const ctx = canvas.getContext("2d");
          await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

          if (cancelled) return;
          wrapper.appendChild(canvas);

          if (doc.numPages > 1) {
            const pageTag = document.createElement("span");
            pageTag.className = "text-[11px] text-slate-500 tabular-nums";
            pageTag.textContent = `Halaman ${pageNum} dari ${doc.numPages}`;
            wrapper.appendChild(pageTag);
          }

          container.appendChild(wrapper);
        }
      } catch (err: any) {
        if (!cancelled) {
          setPdfError(err?.message || "Gagal memuat pratinjau PDF.");
        }
      } finally {
        if (!cancelled) {
          setPdfLoading(false);
        }
      }
    }

    renderPdf();

    return () => {
      cancelled = true;
      try {
        activePdfDoc?.destroy?.();
      } catch {
        // ignore cleanup error
      }
    };
  }, [isOpen, url, isPdf, zoom]);

  if (!isOpen || !url) return null;

  return (
    <div className="file-preview-modal fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="fixed inset-0" onClick={onClose} />
      <div
        className="relative z-10 bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-white gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {isPdf && <FileText className="w-4 h-4 text-teal-700 shrink-0" />}
            <h3 className="font-semibold text-slate-900 text-sm sm:text-base truncate">
              {title}
            </h3>
            {isPdf && pdfPageCount > 0 && (
              <span className="shrink-0 text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 tabular-nums">
                {pdfPageCount} hal
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Zoom Controls */}
            <div className="hidden sm:flex items-center gap-0.5 mr-2 bg-slate-100 rounded-md p-0.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))))}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition-colors cursor-pointer"
                title="Perkecil"
                aria-label="Perkecil"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 text-[11px] font-medium text-slate-700 tabular-nums min-w-[40px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
                className="p-1 text-slate-600 hover:text-slate-900 hover:bg-white rounded transition-colors cursor-pointer"
                title="Perbesar"
                aria-label="Perbesar"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoom !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoom(1)}
                  className="p-1 text-slate-500 hover:text-slate-900 hover:bg-white rounded transition-colors cursor-pointer"
                  title="Reset zoom"
                  aria-label="Reset zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 transition-colors"
              data-no-preview="true"
              title="Buka di tab baru"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
              title="Tutup (Esc)"
              aria-label="Tutup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-slate-100/80 min-h-[380px] max-h-[72vh]">
          {isPdf ? (
            <div className="w-full flex flex-col items-center">
              {pdfLoading && (
                <div className="flex flex-col items-center justify-center py-16 text-slate-500 gap-2.5">
                  <Loader2 className="w-6 h-6 animate-spin text-teal-700" />
                  <span className="text-xs font-medium">Memuat pratinjau PDF...</span>
                </div>
              )}

              {pdfError && !pdfLoading && (
                <div className="max-w-md w-full my-10 bg-white border border-rose-200 rounded-xl p-5 text-center space-y-3">
                  <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    Pratinjau PDF tidak dapat ditampilkan
                  </div>
                  <p className="text-xs text-slate-600">{pdfError}</p>
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    data-no-preview="true"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Buka di Tab Baru
                  </a>
                </div>
              )}

              <div
                ref={pdfContainerRef}
                className={`w-full flex flex-col items-center gap-4 ${
                  pdfLoading || pdfError ? "hidden" : "flex"
                }`}
              />
            </div>
          ) : (
            <div className="w-full min-h-[340px] flex items-center justify-center">
              {imgError ? (
                <div className="max-w-md w-full bg-white border border-rose-200 rounded-xl p-5 text-center space-y-2.5">
                  <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
                  <div className="text-sm font-semibold text-slate-900">
                    Gambar nota tidak ditemukan
                  </div>
                  <p className="text-xs text-slate-600">
                    Pastikan file nota tersimpan dengan benar atau coba buka di tab baru.
                  </p>
                </div>
              ) : (
                <img
                  src={url}
                  alt={title}
                  onError={() => setImgError(true)}
                  style={{
                    transform: zoom === 1 ? undefined : `scale(${zoom})`,
                    transformOrigin: "center top",
                  }}
                  className="max-h-[66vh] w-auto max-w-full object-contain rounded-lg shadow-sm border border-slate-200 bg-white transition-transform duration-150"
                />
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-t border-slate-200 bg-white text-xs">
          <span className="text-slate-500 truncate mr-2">
            Pratinjau Dokumen / Bukti Transfer
          </span>
          <div className="flex items-center gap-2">
            <a
              href={url}
              download
              data-no-preview="true"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 text-slate-700 bg-white hover:bg-slate-50 font-medium transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Unduh
            </a>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 font-medium transition-colors cursor-pointer"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
