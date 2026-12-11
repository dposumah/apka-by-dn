"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ClipboardCheck,
  Save,
  Loader2,
  SlidersHorizontal,
  FolderCheck,
  FileSpreadsheet,
  CloudUpload,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/format";
import { uploadFileClient } from "@/lib/upload-client";
import { saveSntReportDraft } from "@/app/actions/snt-reports";
import {
  computeKwitansiAuditSummary,
  computeRabRealizationSummary,
  KopSuratOption,
  RealizationBasisMode,
  SntFasilitatorRecord,
  SntLaporanKegiatanRecord,
  SntRabCategoryRecord,
  SntRekapRecord,
  SntReportProfile,
} from "@/lib/snt-report-templates";
import { KwitansiAuditTab } from "./KwitansiAuditTab";
import { EvidenceDocsTab } from "./EvidenceDocsTab";
import { GoogleDriveSyncPanel } from "@/components/snt/GoogleDriveSyncPanel";
import { RabPosCode } from "@/lib/snt-rab-pos-catalog";
import type { KwitansiBookingRange, KwitansiRangeUsage } from "@/lib/snt-doc-numbering";

interface DraftRecordItem {
  id: string;
  templateCode: string;
  periodKey: string;
  title: string;
  content: Record<string, unknown>;
  updatedAt: string;
}

interface WorkspaceInitialData {
  rabProject: {
    id: string;
    name: string;
    totalBudget: number;
    categories: SntRabCategoryRecord[];
  } | null;
  fasilitators: SntFasilitatorRecord[];
  laporanKegiatan: SntLaporanKegiatanRecord[];
  rekaps: SntRekapRecord[];
  profile: SntReportProfile;
  drafts: DraftRecordItem[];
  kwitansiBookingRange?: KwitansiBookingRange;
  kwitansiRangeUsage?: KwitansiRangeUsage;
  slipHonorariumRange?: KwitansiBookingRange;
  slipRangeUsage?: KwitansiRangeUsage;
}

export function PaketLaporanClientPage({ initialData }: { initialData: WorkspaceInitialData }) {
  const [activeTab, setActiveTab] = useState<"evidence" | "kwitansi">("evidence");
  const [selectedRabPosCode, setSelectedRabPosCode] = useState<RabPosCode>("3");
  const [realizationBasis, setRealizationBasis] = useState<RealizationBasisMode>("PELAPORAN_ONLY");
  const [showProfilePanel, setShowProfilePanel] = useState<boolean>(false);
  const [showDrivePanel, setShowDrivePanel] = useState<boolean>(false);
  const [driveStatus, setDriveStatus] = useState<{
    enabled: boolean;
    configured: boolean;
    queueCount: number;
  }>({ enabled: false, configured: false, queueCount: 0 });

  useEffect(() => {
    let active = true;
    fetch("/api/google-drive-sync", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.config) return;
        setDriveStatus({
          enabled: Boolean(data.config.enabled),
          configured: Boolean(data.config.webAppUrl),
          queueCount: Number(data.queueCount) || 0,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const [profile, setProfile] = useState<SntReportProfile>(initialData.profile);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [uploadingSigKey, setUploadingSigKey] = useState<
    "ttdKetuaYayasanUrl" | "ttdKorwilUrl" | "ttdAdminUrl" | null
  >(null);

  const [draftRecords, setDraftRecords] = useState<DraftRecordItem[]>(initialData.drafts || []);

  const categories = useMemo(
    () => initialData.rabProject?.categories || [],
    [initialData.rabProject]
  );

  const rabSummary = useMemo(
    () =>
      computeRabRealizationSummary(categories, {
        includePpn11: false,
        termin1Persen: profile.termin1Persen,
        termin2Persen: profile.termin2Persen,
        customPaguKontrak: profile.customPaguKontrak,
        basis: realizationBasis,
      }),
    [
      categories,
      profile.termin1Persen,
      profile.termin2Persen,
      profile.customPaguKontrak,
      realizationBasis,
    ]
  );

  const officialAudit = useMemo(
    () => computeKwitansiAuditSummary(categories, true, realizationBasis),
    [categories, realizationBasis]
  );

  const evidenceDraftsMap = useMemo(() => {
    const map: Record<string, Record<string, unknown>> = {};
    for (const d of draftRecords) {
      if (d.templateCode.startsWith("EVIDENCE_") && d.content && typeof d.content === "object") {
        map[d.templateCode] = d.content;
      }
    }
    return map;
  }, [draftRecords]);

  const handleEvidenceDraftSaved = (
    templateCode: string,
    targetPeriod: string,
    content: Record<string, unknown>
  ) => {
    setDraftRecords((prev) => {
      const idx = prev.findIndex(
        (d) => d.templateCode === templateCode && d.periodKey === targetPeriod
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], content, updatedAt: new Date().toISOString() };
        return next;
      }
      return [
        ...prev,
        {
          id: `local-${templateCode}-${targetPeriod}`,
          templateCode,
          periodKey: targetPeriod,
          title: templateCode,
          content,
          updatedAt: new Date().toISOString(),
        },
      ];
    });
  };

  const handleSaveProfile = async (overrideProfile?: SntReportProfile) => {
    const nextProfile = overrideProfile || profile;
    setIsSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await saveSntReportDraft({
        templateCode: "PROFILE",
        periodKey: "GLOBAL",
        title: "Profil Global Paket Laporan SNT Wilayah 2",
        content: nextProfile as unknown as Record<string, unknown>,
      });
      if (!res.success) {
        setProfileMsg(`Gagal menyimpan profil: ${res.error}`);
        return;
      }
      setProfileMsg("Profil laporan & tanda tangan digital berhasil disimpan ke database.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header Utama */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full mb-2">
            KKA SNT 2026 · Wilayah 2 (6 Lokasi)
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
            Dokumen Bukti &amp; Audit Kelengkapan SNT
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Fokus pelaporan keuangan: cetak bukti per bulan atau satuan per pos RAB dengan nama file sesuai BKU, lengkapi TTD digital, dan simpan otomatis ke kelengkapan dokumen.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/pelaporan-swakelola">
            <Button type="button" variant="outline" size="sm" className="bg-white text-xs gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Buka Pelaporan Swakelola (BKU)
            </Button>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowDrivePanel((v) => !v)}
            className={`text-xs gap-1.5 ${
              showDrivePanel
                ? "bg-emerald-800 text-white border-emerald-900 hover:bg-emerald-900"
                : driveStatus.queueCount > 0
                  ? "bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100"
                  : driveStatus.enabled && driveStatus.configured
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100"
                    : "bg-white"
            }`}
          >
            <CloudUpload className="w-3.5 h-3.5" />
            {driveStatus.queueCount > 0
              ? `Google Drive (${driveStatus.queueCount} Antrean)`
              : driveStatus.enabled && driveStatus.configured
                ? "Google Drive & Sheet (Aktif)"
                : "Sinkron Google Drive & Sheet"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowProfilePanel((v) => !v)}
            className={`text-xs gap-1.5 ${
              showProfilePanel
                ? "bg-slate-900 text-white border-slate-900 hover:bg-slate-800"
                : "bg-white"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showProfilePanel ? "Tutup Profil & TTD" : "Profil Laporan & TTD"}
          </Button>
        </div>
      </div>

      {showDrivePanel && (
        <GoogleDriveSyncPanel
          onClose={() => setShowDrivePanel(false)}
          onStatusChange={setDriveStatus}
        />
      )}

      {/* Sakelar Basis Sumber Angka Laporan: Pelaporan Template vs Realisasi Real */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5">
        <div>
          <div className="text-xs font-bold text-slate-900">
            Basis Sumber Angka Laporan Keuangan
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5">
            Real Kas:{" "}
            <strong className="text-emerald-700">
              {formatCurrency(rabSummary.subtotalOfficialRealizedReal)}
            </strong>{" "}
            ({rabSummary.realTxCount} tx) · Pelaporan SPJ:{" "}
            <strong className="text-blue-700">
              {formatCurrency(rabSummary.subtotalOfficialRealizedTemplate)}
            </strong>{" "}
            ({rabSummary.pelaporanTxCount} entri) · Selisih:{" "}
            <strong className="text-amber-800">
              {rabSummary.varianceOfficialRealVsTemplate >= 0 ? "+" : ""}
              {formatCurrency(rabSummary.varianceOfficialRealVsTemplate)}
            </strong>
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 shrink-0">
          {(
            [
              { key: "PELAPORAN_ONLY" as const, label: "Hanya Entri PELAPORAN (BKU SPJ)" },
              { key: "PELAPORAN_SMART" as const, label: "Pelaporan Smart (Fallback Real)" },
              { key: "REAL" as const, label: "Khusus Realisasi Real (Kas)" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setRealizationBasis(opt.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                realizationBasis === opt.key
                  ? opt.key === "REAL"
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-blue-700 text-white border-blue-700"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Ringkasan KPI Live Wilayah 2 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="text-xs text-slate-500">Pagu RAB Wilayah 2 (A + B)</div>
            <div className="text-xl font-bold text-slate-900 mt-1">
              {formatCurrency(rabSummary.grandTotalBudget)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Basis 23 Pos RAB resmi Wilayah 2
            </div>
          </CardContent>
        </Card>
        <Card className="border-blue-200 bg-blue-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-blue-700 font-medium">
              Realisasi Kumulatif (
              {realizationBasis === "REAL"
                ? "Basis Real Kas"
                : realizationBasis === "PELAPORAN_ONLY"
                  ? "Entri BKU SPJ"
                  : "Basis Pelaporan Smart"}
              )
            </div>
            <div className="text-xl font-bold text-blue-800 mt-1">
              {formatCurrency(rabSummary.grandTotalRealizedTotal)}
            </div>
            <div className="text-[11px] text-blue-600 mt-0.5">
              Serapan Total: {rabSummary.overallSerapanPct.toFixed(1)}% · Termin I:{" "}
              {rabSummary.serapanTerhadapTermin1Pct.toFixed(1)}%
            </div>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-amber-800 font-medium">
              Status Bukti &amp; Kwitansi (A + B)
            </div>
            <div className="text-xl font-bold text-amber-900 mt-1">
              {officialAudit.withKwitansiCount}/{officialAudit.totalTx} Kwt ·{" "}
              {officialAudit.withReceiptCount}/{officialAudit.totalTx} Nota
            </div>
            <div className="text-[11px] text-amber-700 mt-0.5">
              {officialAudit.missingKwitansiCount} belum berkwitansi ·{" "}
              {officialAudit.missingReceiptCount} belum ada nota
            </div>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4">
            <div className="text-xs text-emerald-800 font-medium">Kesiapan TTD Digital</div>
            <div className="text-xl font-bold text-emerald-900 mt-1">
              {initialData.fasilitators.filter((f) => Boolean(f.ttdUrl)).length}/
              {initialData.fasilitators.length} Fasil · Korwil &amp; Admin
            </div>
            <div className="text-[11px] text-emerald-700 mt-0.5">
              TTD Korwil &amp; Admin aktif otomatis di PDF
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Panel Pengaturan Profil & TTD Digital (Toggle dari Header) */}
      {showProfilePanel && (
        <Card className="border-indigo-200 shadow-sm">
          <CardHeader className="bg-slate-50 border-b py-3.5 px-5 flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Profil Laporan, Rekening &amp; Tanda Tangan Digital
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Dipakai otomatis pada seluruh dokumen bukti (Kwitansi, Tanda Terima, Slip Honorarium, Invoice, BAST).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={isSavingProfile}
                onClick={() => handleSaveProfile()}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs gap-1.5"
              >
                {isSavingProfile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Simpan Profil
              </Button>
              <button
                type="button"
                onClick={() => setShowProfilePanel(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-200"
                title="Tutup panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-5 space-y-3">
            {profileMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 px-3 py-2 text-xs font-medium">
                {profileMsg}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pilihan Kop Surat PDF
                  </label>
                  <select
                    value={profile.kopSurat}
                    onChange={(e) =>
                      setProfile({ ...profile, kopSurat: e.target.value as KopSuratOption })
                    }
                    className="w-full h-9 px-3 rounded-md border border-slate-200 bg-white text-xs font-medium"
                  >
                    <option value="maleo">Yayasan Maleo Talenta Cendekia</option>
                    <option value="lpd">LPD Jully Tjindrawan Robotik</option>
                    <option value="robotic">Robotic Explorer — PT Jully Tjindrawan Robotik</option>
                    <option value="none">Tanpa Kop Surat</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Koordinator Wilayah 2
                    </label>
                    <Input
                      value={profile.koordinatorWilayah}
                      onChange={(e) =>
                        setProfile({ ...profile, koordinatorWilayah: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Staff Administrasi
                    </label>
                    <Input
                      value={profile.bagianAdministrasi}
                      onChange={(e) =>
                        setProfile({ ...profile, bagianAdministrasi: e.target.value })
                      }
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Ketua Yayasan Maleo
                    </label>
                    <Input
                      value={profile.ketuaYayasanMaleo || ""}
                      onChange={(e) =>
                        setProfile({ ...profile, ketuaYayasanMaleo: e.target.value })
                      }
                      placeholder="Mutiara Hikma Mahendradatta, BBA., MBA."
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kota Pengesahan
                    </label>
                    <Input
                      value={profile.kotaPengesahan}
                      onChange={(e) => setProfile({ ...profile, kotaPengesahan: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                      Bank RE
                    </label>
                    <Input
                      value={profile.reBankName || ""}
                      onChange={(e) => setProfile({ ...profile, reBankName: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                      No. Rekening RE
                    </label>
                    <Input
                      value={profile.reBankAccount || ""}
                      onChange={(e) => setProfile({ ...profile, reBankAccount: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                      Atas Nama RE
                    </label>
                    <Input
                      value={profile.reBankHolder || ""}
                      onChange={(e) => setProfile({ ...profile, reBankHolder: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                  Tanda Tangan Digital (Korwil, Admin &amp; Ketua Yayasan)
                </div>
                <p className="text-[11px] text-slate-500">
                  TTD Korwil (Jully Tjindrawan) dan Admin (Galvin Amaris) sudah terpasang otomatis sebagai bawaan sistem. Anda tetap dapat mengganti dengan PNG transparan baru kapan saja.
                </p>
                <div className="space-y-2">
                  {(
                    [
                      {
                        key: "ttdKorwilUrl" as const,
                        label: `Koordinator Wilayah / PT JTR (${profile.koordinatorWilayah || "Jully Tjindrawan, MBA"})`,
                      },
                      {
                        key: "ttdAdminUrl" as const,
                        label: `Staff Administrasi (${profile.bagianAdministrasi || "Galvin Amaris Limbrawan"})`,
                      },
                      {
                        key: "ttdKetuaYayasanUrl" as const,
                        label: `Ketua Yayasan (${profile.ketuaYayasanMaleo || "Mutiara Hikma Mahendradatta, BBA., MBA."})`,
                      },
                    ] as const
                  ).map((slot) => {
                    const url = profile[slot.key] || "";
                    const isUploading = uploadingSigKey === slot.key;
                    return (
                      <div
                        key={slot.key}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-semibold text-slate-800 truncate">
                            {slot.label}
                          </div>
                          {url ? (
                            <div className="mt-1 bg-white border border-slate-200 rounded px-2 py-1 inline-flex items-center justify-center h-[48px] min-w-[110px]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={url}
                                alt={slot.label}
                                className="max-h-[40px] max-w-[140px] object-contain"
                              />
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400">
                              Belum ada TTD terunggah
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="inline-flex items-center px-2.5 py-1 rounded-md border border-teal-300 bg-white hover:bg-teal-50 text-[11px] font-semibold text-teal-900 cursor-pointer">
                            {isUploading ? "Mengunggah..." : url ? "Ganti" : "Unggah TTD"}
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              disabled={isUploading}
                              className="hidden"
                              onChange={async (e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (!file) return;
                                setUploadingSigKey(slot.key);
                                try {
                                  const uploadedUrl = await uploadFileClient(file, "signatures");
                                  const updated = { ...profile, [slot.key]: uploadedUrl };
                                  setProfile(updated);
                                  await handleSaveProfile(updated);
                                } catch (err: unknown) {
                                  setProfileMsg(
                                    err instanceof Error ? err.message : "Gagal mengunggah TTD."
                                  );
                                } finally {
                                  setUploadingSigKey(null);
                                }
                              }}
                            />
                          </label>
                          {url && slot.key === "ttdKetuaYayasanUrl" && (
                            <button
                              type="button"
                              onClick={async () => {
                                const updated = { ...profile, [slot.key]: "" };
                                setProfile(updated);
                                await handleSaveProfile(updated);
                              }}
                              className="px-2 py-1 rounded-md border border-rose-200 bg-white hover:bg-rose-50 text-[11px] font-semibold text-rose-700"
                            >
                              Hapus
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tab Navigation (Fokus 2 Tab Pelaporan Keuangan) */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("evidence")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === "evidence"
              ? "bg-slate-900 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <FolderCheck className="w-4 h-4" />
          1. Dokumen Bukti per Pos RAB (23 Pos)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("kwitansi")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${
            activeTab === "kwitansi"
              ? "bg-slate-900 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          2. Audit &amp; Kelengkapan Dokumen
          {(officialAudit.missingKwitansiCount > 0 || officialAudit.missingReceiptCount > 0) && (
            <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-500 text-white">
              {officialAudit.missingKwitansiCount + officialAudit.missingReceiptCount}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: DOKUMEN BUKTI PELAPORAN PER POS RAB (23 POS RESMI) */}
      {activeTab === "evidence" && (
        <EvidenceDocsTab
          activeRabCode={selectedRabPosCode}
          onSelectRabCode={setSelectedRabPosCode}
          profile={profile}
          categories={categories}
          rekaps={initialData.rekaps || []}
          fasilitators={initialData.fasilitators || []}
          evidenceDrafts={evidenceDraftsMap}
          kwitansiRangeUsage={initialData.kwitansiRangeUsage}
          slipHonorariumRange={initialData.slipHonorariumRange}
          onDraftSaved={handleEvidenceDraftSaved}
        />
      )}

      {/* TAB 2: AUDIT & KELENGKAPAN DOKUMEN */}
      {activeTab === "kwitansi" && (
        <KwitansiAuditTab
          categories={categories}
          rabSummary={rabSummary}
          profile={profile}
          fasilitators={initialData.fasilitators || []}
          realizationBasis={realizationBasis}
          initialKwitansiRange={initialData.kwitansiBookingRange}
          initialKwitansiUsage={initialData.kwitansiRangeUsage}
          initialSlipRange={initialData.slipHonorariumRange}
          initialSlipUsage={initialData.slipRangeUsage}
        />
      )}
    </div>
  );
}
