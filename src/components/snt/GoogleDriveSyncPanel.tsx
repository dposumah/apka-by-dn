"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CloudUpload,
  CheckCircle2,
  Copy,
  Loader2,
  RefreshCw,
  Save,
  ExternalLink,
  X,
  AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildGoogleAppsScriptCode,
  getDefaultGoogleDriveSyncConfig,
  GoogleDriveSyncConfig,
  PendingDriveSyncItem,
} from "@/lib/google-drive-bridge";

interface GoogleDriveSyncPanelProps {
  onClose?: () => void;
  onStatusChange?: (status: { enabled: boolean; configured: boolean; queueCount: number }) => void;
}

export function GoogleDriveSyncPanel({ onClose, onStatusChange }: GoogleDriveSyncPanelProps) {
  const [config, setConfig] = useState<GoogleDriveSyncConfig>(getDefaultGoogleDriveSyncConfig);
  const [queue, setQueue] = useState<PendingDriveSyncItem[]>([]);
  const [unsyncedExistingCount, setUnsyncedExistingCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isFlushing, setIsFlushing] = useState(false);
  const [bulkSyncProgress, setBulkSyncProgress] = useState<{
    done: number;
    total: number;
    ok: number;
    sheetMatched: number;
    fail: number;
    currentFile: string;
  } | null>(null);
  const cancelBulkRef = useRef(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/google-drive-sync", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            config?: GoogleDriveSyncConfig;
            queue?: PendingDriveSyncItem[];
            unsyncedExistingCount?: number;
          } | null
        ) => {
          if (!active || !data) return;
          if (data.config) {
            setConfig(data.config);
            onStatusChange?.({
              enabled: data.config.enabled,
              configured: Boolean(data.config.webAppUrl),
              queueCount: data.queue?.length || 0,
            });
          }
          if (Array.isArray(data.queue)) {
            setQueue(data.queue);
          }
          if (typeof data.unsyncedExistingCount === "number") {
            setUnsyncedExistingCount(data.unsyncedExistingCount);
          }
        }
      )
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onStatusChange]);

  const handleSave = async () => {
    setIsSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/google-drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save-config", config }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        config?: GoogleDriveSyncConfig;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg({ type: "err", text: data.error || "Gagal menyimpan pengaturan." });
        return;
      }
      if (data.config) {
        setConfig(data.config);
        onStatusChange?.({
          enabled: data.config.enabled,
          configured: Boolean(data.config.webAppUrl),
          queueCount: queue.length,
        });
      }
      setStatusMsg({
        type: "ok",
        text: "Pengaturan sinkron Google Drive & Google Sheets berhasil disimpan.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async () => {
    setIsTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/google-drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test", config }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        folderName?: string;
        spreadsheetName?: string;
        sheetNames?: string[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg({ type: "err", text: data.error || "Tes koneksi gagal." });
        return;
      }
      setStatusMsg({
        type: "ok",
        text: `Koneksi berhasil! Folder Drive: "${data.folderName || "-"}" · Spreadsheet: "${data.spreadsheetName || "-"}" (${(data.sheetNames || []).length} tab).`,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleFlushQueue = async () => {
    setIsFlushing(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/google-drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "flush-queue" }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        syncedCount?: number;
        remainingCount?: number;
        queue?: PendingDriveSyncItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setStatusMsg({ type: "err", text: data.error || "Gagal mengirim antrean." });
        return;
      }
      const nextQueue = Array.isArray(data.queue) ? data.queue : [];
      setQueue(nextQueue);
      onStatusChange?.({
        enabled: config.enabled,
        configured: Boolean(config.webAppUrl),
        queueCount: nextQueue.length,
      });
      setStatusMsg({
        type: nextQueue.length === 0 ? "ok" : "err",
        text:
          nextQueue.length === 0
            ? `Semua ${data.syncedCount || 0} berkas antrean berhasil diunggah ke Google Drive & diisi ke Spreadsheet!`
            : `Berhasil kirim ${data.syncedCount || 0} berkas, tersisa ${nextQueue.length} berkas gagal (periksa koneksi internet).`,
      });
    } finally {
      setIsFlushing(false);
    }
  };

  const handleBulkSyncAllExisting = async () => {
    if (!config.webAppUrl.trim()) {
      setStatusMsg({
        type: "err",
        text: "Isi dan simpan URL Web App Google Apps Script terlebih dahulu.",
      });
      return;
    }
    setStatusMsg(null);
    cancelBulkRef.current = false;
    try {
      const listRes = await fetch("/api/google-drive-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list-sync-candidates" }),
      });
      const listData = (await listRes.json()) as {
        ok?: boolean;
        candidates?: Array<{
          expenseId: string;
          rabCode: string;
          tanggal: string;
          uraian: string;
          penerima: string;
          nominal: number;
          noKwitansi?: string;
          fileUrl: string;
          fileName: string;
          docType: string;
        }>;
        error?: string;
      };
      if (!listRes.ok || !listData.ok || !Array.isArray(listData.candidates)) {
        setStatusMsg({
          type: "err",
          text: listData.error || "Gagal mengambil daftar bukti tersimpan.",
        });
        return;
      }

      const candidates = listData.candidates;
      if (candidates.length === 0) {
        setUnsyncedExistingCount(0);
        setStatusMsg({
          type: "ok",
          text: "Semua berkas bukti dan nota yang sudah tersimpan di database sudah terunggah ke Google Drive & BKU Sendiri.",
        });
        return;
      }

      let ok = 0;
      let sheetMatched = 0;
      let fail = 0;
      setBulkSyncProgress({
        done: 0,
        total: candidates.length,
        ok: 0,
        sheetMatched: 0,
        fail: 0,
        currentFile: candidates[0].fileName,
      });

      for (let i = 0; i < candidates.length; i++) {
        if (cancelBulkRef.current) break;
        const cand = candidates[i];
        setBulkSyncProgress({
          done: i,
          total: candidates.length,
          ok,
          sheetMatched,
          fail,
          currentFile: cand.fileName,
        });
        try {
          const res = await fetch("/api/google-drive-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "sync-existing-one", candidate: cand }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            ok?: boolean;
            sheetMatched?: boolean;
          };
          if (res.ok && data.ok) {
            ok += 1;
            if (data.sheetMatched) sheetMatched += 1;
          } else {
            fail += 1;
          }
        } catch {
          fail += 1;
        }
        setBulkSyncProgress({
          done: i + 1,
          total: candidates.length,
          ok,
          sheetMatched,
          fail,
          currentFile: cand.fileName,
        });
      }

      const remaining = Math.max(0, candidates.length - ok);
      setUnsyncedExistingCount(remaining);
      setStatusMsg({
        type: fail === 0 ? "ok" : "err",
        text: cancelBulkRef.current
          ? `Dihentikan sementara: ${ok} berkas terkirim ke Google Drive (${sheetMatched} baris cocok di Spreadsheet), tersisa ${remaining} berkas.`
          : fail === 0
            ? `Selesai! Semua ${ok} berkas bukti berhasil dikirim ke Google Drive (${sheetMatched} baris langsung terisi di Spreadsheet) & BKU Sendiri.`
            : `Terkirim ${ok} berkas ke Google Drive (${sheetMatched} cocok di Spreadsheet), ${fail} gagal.`,
      });
    } finally {
      setBulkSyncProgress(null);
    }
  };

  const scriptCode = buildGoogleAppsScriptCode(config);

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      setShowScriptCode(true);
    }
  };

  return (
    <Card className="border-emerald-200 bg-emerald-50/30">
      <CardHeader className="py-3 px-4 border-b border-emerald-200/80 flex flex-row items-center justify-between gap-2 space-y-0">
        <div className="flex items-center gap-2">
          <CloudUpload className="w-4 h-4 text-emerald-700" />
          <CardTitle className="text-sm font-bold text-emerald-950">
            Integrasi Otomatis Google Drive &amp; Google Sheets (Tombol Simpan Bukti)
          </CardTitle>
        </div>
        {onClose && (
          <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-7 w-7 p-0">
            <X className="w-4 h-4" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="p-4 space-y-4 text-xs">
        {isLoading ? (
          <div className="flex items-center gap-2 text-slate-600 py-3">
            <Loader2 className="w-4 h-4 animate-spin" /> Memuat pengaturan Google Drive...
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white p-3">
              <div className="space-y-1">
                <label className="inline-flex items-center gap-2 font-bold text-slate-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.enabled}
                    onChange={(e) => setConfig((p) => ({ ...p, enabled: e.target.checked }))}
                    className="rounded border-emerald-400 text-emerald-700"
                  />
                  Aktifkan unggah otomatis ke Google Drive &amp; isi link Spreadsheet saat klik tombol Bukti
                </label>
                <div className="pl-5">
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.syncToBkuSendiri}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, syncToBkuSendiri: e.target.checked }))
                      }
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    Otomatis catat link Google Drive ke kolom Link Bukti pada BKU Sendiri di aplikasi
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`https://drive.google.com/drive/folders/${config.folderId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ExternalLink className="w-3 h-3" /> Buka Folder Drive
                </a>
                <a
                  href={`https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ExternalLink className="w-3 h-3" /> Buka Spreadsheet
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  URL Web App Google Apps Script (dari Deploy -&gt; Web app)
                </label>
                <Input
                  value={config.webAppUrl}
                  onChange={(e) => setConfig((p) => ({ ...p, webAppUrl: e.target.value }))}
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Token Rahasia (harus sama dengan DEFAULT_SECRET di Code.gs)
                </label>
                <Input
                  value={config.secretToken}
                  onChange={(e) => setConfig((p) => ({ ...p, secretToken: e.target.value }))}
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  ID / URL Folder Google Drive Tujuan
                </label>
                <Input
                  value={config.folderId}
                  onChange={(e) => setConfig((p) => ({ ...p, folderId: e.target.value }))}
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  ID / URL Google Spreadsheet Tujuan
                </label>
                <Input
                  value={config.spreadsheetId}
                  onChange={(e) => setConfig((p) => ({ ...p, spreadsheetId: e.target.value }))}
                  className="h-8 text-xs bg-white font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={handleSave}
                disabled={isSaving}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs gap-1.5"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Simpan Pengaturan
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleTest}
                disabled={isTesting || !config.webAppUrl.trim()}
                className="bg-white text-xs gap-1.5"
              >
                {isTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                Tes Koneksi Drive &amp; Sheet
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleCopyScript}
                className="bg-white text-xs gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedCode ? "Kode Code.gs Tersalin!" : "Salin Kode Google Apps Script (Code.gs)"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowScriptCode((v) => !v)}
                className="text-xs text-emerald-900"
              >
                {showScriptCode ? "Sembunyikan Panduan & Kode" : "Lihat Panduan 2 Menit"}
              </Button>
            </div>

            {statusMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                  statusMsg.type === "ok"
                    ? "bg-emerald-100/70 border-emerald-300 text-emerald-950"
                    : "bg-red-50 border-red-200 text-red-800"
                }`}
              >
                {statusMsg.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                )}
                <span>{statusMsg.text}</span>
              </div>
            )}

            <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-blue-950">
                  Kirim Massal Semua Bukti &amp; Nota Tersimpan (Semua Pos RAB)
                </div>
                <div className="text-[11px] text-blue-800">
                  {bulkSyncProgress
                    ? `Mengirim ${bulkSyncProgress.done}/${bulkSyncProgress.total} · Berhasil: ${bulkSyncProgress.ok} · Sheet cocok: ${bulkSyncProgress.sheetMatched} · Sedang proses: ${bulkSyncProgress.currentFile}`
                    : unsyncedExistingCount > 0
                      ? `Terdapat ${unsyncedExistingCount} file bukti/nota yang sudah tersimpan di aplikasi dan belum dikirim ke Google Drive & Spreadsheet.`
                      : "Seluruh file bukti/nota yang tersimpan di aplikasi sudah tersinkron ke Google Drive."}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {bulkSyncProgress ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      cancelBulkRef.current = true;
                    }}
                    className="bg-white border-red-300 text-red-700 hover:bg-red-50 text-xs"
                  >
                    Hentikan ({bulkSyncProgress.done}/{bulkSyncProgress.total})
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!config.webAppUrl.trim() || unsyncedExistingCount === 0}
                    onClick={handleBulkSyncAllExisting}
                    className="bg-blue-700 hover:bg-blue-800 text-white text-xs gap-1.5"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Kirim Semua ke Drive &amp; Sheet ({unsyncedExistingCount})
                  </Button>
                )}
              </div>
            </div>

            {queue.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-amber-950">
                    Antrean Offline Google Drive: {queue.length} file menunggu dikirim
                  </div>
                  <div className="text-[11px] text-amber-800">
                    File berikut sudah tersimpan di aplikasi lokal saat offline. Klik tombol di samping saat internet tersambung untuk langsung mengunggah ke Drive &amp; mengisi Spreadsheet.
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={isFlushing || !config.webAppUrl.trim()}
                  onClick={handleFlushQueue}
                  className="bg-amber-700 hover:bg-amber-800 text-white text-xs gap-1.5"
                >
                  {isFlushing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Kirim Antrean ke Google Drive ({queue.length})
                </Button>
              </div>
            )}

            {showScriptCode && (
              <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
                <div className="font-bold text-slate-900">
                  Panduan Pasang 1 Kali (2 Menit) di Google Apps Script:
                </div>
                <ol className="list-decimal pl-5 space-y-1 text-[11px] text-slate-700">
                  <li>
                    Buka{" "}
                    <a
                      href="https://script.google.com/home/start"
                      target="_blank"
                      rel="noreferrer"
                      className="text-blue-700 underline font-semibold"
                    >
                      https://script.google.com
                    </a>{" "}
                    dengan akun Google pemilik Drive &amp; Spreadsheet, lalu klik <strong>New project</strong>.
                  </li>
                  <li>
                    Hapus isi file <code>Code.gs</code>, lalu tempel kode dari tombol <strong>Salin Kode Google Apps Script</strong> di atas dan klik <strong>Save</strong>.
                  </li>
                  <li>
                    Klik <strong>Deploy -&gt; New deployment -&gt; Select type: Web app</strong>. Pilih <strong>Execute as: Me</strong> dan <strong>Who has access: Anyone</strong>, lalu klik <strong>Deploy</strong> dan setujui izin Drive + Sheets.
                  </li>
                  <li>
                    Salin <strong>Web app URL</strong> (akhiran <code>/exec</code>), tempel ke kolom URL di atas, centang <strong>Aktifkan</strong>, klik <strong>Simpan Pengaturan</strong>, lalu klik <strong>Tes Koneksi</strong>.
                  </li>
                </ol>
                <pre className="max-h-56 overflow-auto rounded bg-slate-900 text-slate-100 p-3 text-[10px] leading-relaxed">
                  {scriptCode}
                </pre>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
