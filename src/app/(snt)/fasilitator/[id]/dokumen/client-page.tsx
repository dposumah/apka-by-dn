"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  FileCheck2,
  Loader2,
  Printer,
  Save,
  UserCheck,
} from "lucide-react";
import { saveFasilitatorDokumenConfig } from "@/app/actions/fasilitator-dokumen";
import { useModal } from "@/components/modal-provider";
import { KOP_OPTIONS_LIST } from "@/lib/snt-brand-kop";
import {
  applySignaturePresetMode,
  buildDefaultFacilitatorDokumenConfig,
  composePaktaLokasiPenempatan,
  composeSpkLokasiTugas,
  renderPaktaIntegritasHtml,
  renderSpkDocumentHtml,
  resolveSignaturePresetMode,
  type FacilitatorDokumenConfig,
  type FacilitatorDokumenKind,
  type FacilitatorProfileForDoc,
} from "@/lib/snt-fasilitator-dokumen";
import type { KopSuratOption, SntReportProfile } from "@/lib/snt-report-templates";

const INPUT_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-1 focus:ring-slate-900";
const LABEL_CLASS = "block text-xs font-semibold text-slate-700 mb-1";

export function FasilitatorDokumenClient({
  fasilitator,
  reportProfile,
}: {
  fasilitator: FacilitatorProfileForDoc;
  reportProfile: SntReportProfile;
}) {
  const { alert } = useModal();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const [activeDoc, setActiveDoc] = useState<FacilitatorDokumenKind>("SPK");
  const [config, setConfig] = useState<FacilitatorDokumenConfig>(() =>
    buildDefaultFacilitatorDokumenConfig(fasilitator, reportProfile)
  );
  const [saving, setSaving] = useState(false);

  const originPrefix =
    typeof window !== "undefined" ? window.location.origin : "";

  const previewHtml = useMemo(() => {
    if (activeDoc === "SPK") {
      return renderSpkDocumentHtml(fasilitator, config, reportProfile, originPrefix);
    }
    return renderPaktaIntegritasHtml(fasilitator, config, reportProfile, originPrefix);
  }, [activeDoc, fasilitator, config, reportProfile, originPrefix]);

  const updateField = <K extends keyof FacilitatorDokumenConfig>(
    key: K,
    val: FacilitatorDokumenConfig[K]
  ) => {
    setConfig((prev) => ({ ...prev, [key]: val }));
  };

  const updatePlacementField = (
    patch: Partial<
      Pick<
        FacilitatorDokumenConfig,
        "sntNomor" | "desa" | "kecamatan" | "kabKota" | "provinsi"
      >
    >
  ) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      return {
        ...next,
        spkLokasiTugas: composeSpkLokasiTugas(
          next.sntNomor,
          next.kabKota,
          next.provinsi,
          fasilitator.lokasiSNT
        ),
        paktaLokasiPenempatan: composePaktaLokasiPenempatan(
          next.sntNomor,
          next.desa,
          next.kecamatan
        ),
      };
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveFasilitatorDokumenConfig(fasilitator.id, config);
      if (res?.error) {
        await alert(res.error);
      } else {
        await alert("Draf SPK dan Pakta Integritas berhasil disimpan.");
      }
    } catch (err: unknown) {
      await alert(err instanceof Error ? err.message : "Gagal menyimpan draf.");
    } finally {
      setSaving(false);
    }
  };

  const signatureMode = resolveSignaturePresetMode(config, activeDoc);

  const handleSignaturePreset = (mode: "DENGAN_TTD" | "TANPA_TTD") => {
    setConfig((prev) => applySignaturePresetMode(prev, mode));
  };

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
      return;
    }
    const popup = window.open("", "_blank", "width=900,height=1100");
    if (!popup) return;
    popup.document.open();
    popup.document.write(previewHtml);
    popup.document.close();
    popup.focus();
    setTimeout(() => popup.print(), 300);
  };

  const displayNik =
    fasilitator.nik ||
    (fasilitator.npwpNik && fasilitator.npwpNik.length === 16
      ? fasilitator.npwpNik
      : "") ||
    "-";
  const displayNpwp = fasilitator.npwp || fasilitator.npwpNik || "-";

  return (
    <div className="p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <Link
            href={`/fasilitator/${fasilitator.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Profil Fasilitator</span>
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Surat Perintah Kerja dan Pakta Integritas
          </h1>
          <p className="text-sm text-slate-600">
            {fasilitator.namaLengkap} · {fasilitator.lokasiSNT || "Lokasi SNT belum diatur"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>{saving ? "Menyimpan..." : "Simpan Draf"}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F2942] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#173B5E] cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak / Simpan PDF</span>
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-950">
        Menggunakan format resmi SPK dan Pakta Integritas Fasilitator SNT Tahun Ajaran 2026/2027 Semester Genap (PT Jully Tjindrawan Robotik / Robotic Explorer). Lengkapi kolom Desa dan Kecamatan di panel kiri sebelum mencetak.
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Panel Kiri: Pengaturan Dokumen */}
        <div className="lg:col-span-5 space-y-5">
          {/* Segmented switcher SPK vs Pakta Integritas */}
          <div
            role="tablist"
            aria-label="Pilih jenis dokumen"
            className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeDoc === "SPK"}
              onClick={() => setActiveDoc("SPK")}
              className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                activeDoc === "SPK"
                  ? "bg-white text-[#0F2942] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Surat Perintah Kerja
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeDoc === "PAKTA"}
              onClick={() => setActiveDoc("PAKTA")}
              className={`rounded-md px-3 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                activeDoc === "PAKTA"
                  ? "bg-white text-[#0F2942] shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Pakta Integritas
            </button>
          </div>

          {/* Ringkasan data inti fasilitator */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserCheck className="h-4 w-4 text-emerald-700" />
                <span>Data Inti Fasilitator</span>
              </div>
              <Link
                href={`/fasilitator/${fasilitator.id}/edit`}
                className="text-xs font-medium text-blue-700 hover:underline"
              >
                Edit Profil
              </Link>
            </div>
            <div className="flex gap-3 items-start text-xs text-slate-700">
              {fasilitator.pasFotoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fasilitator.pasFotoUrl}
                  alt="Pas Foto"
                  className="h-20 w-16 rounded border border-slate-200 object-cover shrink-0"
                />
              )}
              <div className="space-y-1 flex-1 min-w-0">
                <div>
                  <span className="text-slate-500">NIK: </span>
                  <span className="font-semibold tabular-nums">{displayNik}</span>
                </div>
                <div>
                  <span className="text-slate-500">NPWP: </span>
                  <span className="font-semibold tabular-nums">{displayNpwp}</span>
                </div>
                <div>
                  <span className="text-slate-500">WhatsApp: </span>
                  <span className="font-medium tabular-nums">{fasilitator.kontak || "-"}</span>
                </div>
                <div>
                  <span className="text-slate-500">Rekening: </span>
                  <span className="font-medium tabular-nums">
                    {fasilitator.bankName || "-"} {fasilitator.bankAccount || "-"} (a.n.{" "}
                    {fasilitator.namaRekening || fasilitator.namaLengkap})
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Form Pengaturan Kop & Penandatangan */}
          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
              <FileCheck2 className="h-4 w-4 text-[#0F2942]" />
              <span>
                {activeDoc === "SPK"
                  ? "Pengaturan Surat Perintah Kerja"
                  : "Pengaturan Pakta Integritas"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={LABEL_CLASS}>Kop Surat Lembaga</label>
                <select
                  value={config.kopSurat}
                  onChange={(e) =>
                    updateField("kopSurat", e.target.value as KopSuratOption)
                  }
                  className={INPUT_CLASS}
                >
                  {KOP_OPTIONS_LIST.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={LABEL_CLASS}>Kota Pengesahan</label>
                <input
                  type="text"
                  value={config.kotaPengesahan}
                  onChange={(e) => updateField("kotaPengesahan", e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Data Penempatan SNT
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Nomor SNT</label>
                  <input
                    type="text"
                    value={config.sntNomor}
                    onChange={(e) =>
                      updatePlacementField({ sntNomor: e.target.value })
                    }
                    placeholder="Contoh: SNT 4"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Provinsi</label>
                  <input
                    type="text"
                    value={config.provinsi}
                    onChange={(e) =>
                      updatePlacementField({ provinsi: e.target.value })
                    }
                    placeholder="Contoh: Sulawesi Utara"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Kabupaten / Kota</label>
                <input
                  type="text"
                  value={config.kabKota}
                  onChange={(e) =>
                    updatePlacementField({ kabKota: e.target.value })
                  }
                  placeholder="Contoh: Kabupaten Minahasa Utara"
                  className={INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Desa / Kelurahan (Pakta)</label>
                  <input
                    type="text"
                    value={config.desa}
                    onChange={(e) =>
                      updatePlacementField({ desa: e.target.value })
                    }
                    placeholder="Contoh: Desa Sukur"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Kecamatan (Pakta)</label>
                  <input
                    type="text"
                    value={config.kecamatan}
                    onChange={(e) =>
                      updatePlacementField({ kecamatan: e.target.value })
                    }
                    placeholder="Contoh: Airmadidi"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {activeDoc === "SPK" ? (
              <>
                <div className="border-t border-slate-100 pt-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Nomor SPK</label>
                      <input
                        type="text"
                        value={config.spkNomor}
                        onChange={(e) => updateField("spkNomor", e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Tanggal Penandatanganan</label>
                      <input
                        type="date"
                        value={config.spkTanggal}
                        onChange={(e) => updateField("spkTanggal", e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Tanggal Mulai Tugas</label>
                      <input
                        type="date"
                        value={config.spkMasaMulai}
                        onChange={(e) => updateField("spkMasaMulai", e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Tanggal Selesai Tugas</label>
                      <input
                        type="date"
                        value={config.spkMasaSelesai}
                        onChange={(e) => updateField("spkMasaSelesai", e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLASS}>Honorarium / Bulan (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={config.honorariumNominal}
                        onChange={(e) =>
                          updateField(
                            "honorariumNominal",
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLASS}>Maks. Tunj. Akomodasi (Rp)</label>
                      <input
                        type="number"
                        min={0}
                        step={50000}
                        value={config.tunjanganAkomodasiNominal}
                        onChange={(e) =>
                          updateField(
                            "tunjanganAkomodasiNominal",
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Jabatan / Penugasan</label>
                    <input
                      type="text"
                      value={config.spkPeranTugas}
                      onChange={(e) => updateField("spkPeranTugas", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Sekolah / Lokasi Penempatan (SPK)</label>
                    <input
                      type="text"
                      value={config.spkLokasiTugas}
                      onChange={(e) => updateField("spkLokasiTugas", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Klausul Tambahan Pasal 7 (Opsional)</label>
                    <textarea
                      rows={2}
                      value={config.spkKlausulTambahan}
                      onChange={(e) =>
                        updateField("spkKlausulTambahan", e.target.value)
                      }
                      placeholder="Tambahkan ayat tambahan jika diperlukan"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="border-t border-slate-100 pt-3 space-y-3">
                  <div>
                    <label className={LABEL_CLASS}>Tanggal Pernyataan</label>
                    <input
                      type="date"
                      value={config.paktaTanggal}
                      onChange={(e) => updateField("paktaTanggal", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Jabatan</label>
                    <input
                      type="text"
                      value={config.spkPeranTugas}
                      onChange={(e) => updateField("spkPeranTugas", e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Lokasi Penempatan (Pakta)</label>
                    <input
                      type="text"
                      value={config.paktaLokasiPenempatan}
                      onChange={(e) =>
                        updateField("paktaLokasiPenempatan", e.target.value)
                      }
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLASS}>Poin Tambahan Pakta (Opsional)</label>
                    <textarea
                      rows={2}
                      value={config.paktaCatatanTambahan}
                      onChange={(e) =>
                        updateField("paktaCatatanTambahan", e.target.value)
                      }
                      placeholder="Tambahkan poin komitmen khusus jika diperlukan"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                Pihak Pemberi Tugas (PT JTR)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={LABEL_CLASS}>Nama Penandatangan</label>
                  <input
                    type="text"
                    value={config.pihakPertamaNama}
                    onChange={(e) =>
                      updateField("pihakPertamaNama", e.target.value)
                    }
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className={LABEL_CLASS}>Jabatan</label>
                  <input
                    type="text"
                    value={config.pihakPertamaJabatan}
                    onChange={(e) =>
                      updateField("pihakPertamaJabatan", e.target.value)
                    }
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
              <div>
                <label className={LABEL_CLASS}>Perusahaan / Instansi</label>
                <input
                  type="text"
                  value={config.pihakPertamaInstansi}
                  onChange={(e) =>
                    updateField("pihakPertamaInstansi", e.target.value)
                  }
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Mode Tanda Tangan &amp; Lampiran
                </span>
                <span className="text-[11px] font-medium text-slate-500">
                  {signatureMode === "DENGAN_TTD"
                    ? "Dengan TTD"
                    : signatureMode === "TANPA_TTD"
                    ? "Tanpa TTD"
                    : "Kustom"}
                </span>
              </div>

              <div
                role="group"
                aria-label="Pilih mode tanda tangan"
                className="grid grid-cols-2 rounded-lg border border-slate-200 bg-slate-100 p-1"
              >
                <button
                  type="button"
                  onClick={() => handleSignaturePreset("DENGAN_TTD")}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    signatureMode === "DENGAN_TTD"
                      ? "bg-white text-[#0F2942] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Dengan TTD
                </button>
                <button
                  type="button"
                  onClick={() => handleSignaturePreset("TANPA_TTD")}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    signatureMode === "TANPA_TTD"
                      ? "bg-white text-[#0F2942] shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tanpa TTD
                </button>
              </div>

              {signatureMode === "DENGAN_TTD" && !fasilitator.ttdUrl && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  TTD digital fasilitator belum tersedia di profil ini. Pada SPK hanya TTD &amp; Stempel PT JTR yang tampil, atau pilih Tanpa TTD untuk tanda tangan basah.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sertakanMateraiBox}
                    onChange={(e) =>
                      updateField("sertakanMateraiBox", e.target.checked)
                    }
                  />
                  <span>Kotak Materai Rp10.000</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sertakanTtdPihakPertama}
                    onChange={(e) =>
                      updateField("sertakanTtdPihakPertama", e.target.checked)
                    }
                  />
                  <span>TTD &amp; Stempel PT JTR</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sertakanTtdFasilitator}
                    onChange={(e) =>
                      updateField("sertakanTtdFasilitator", e.target.checked)
                    }
                  />
                  <span>Sertakan TTD Fasilitator</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sertakanPasFoto}
                    onChange={(e) => updateField("sertakanPasFoto", e.target.checked)}
                  />
                  <span>Sertakan Pas Foto</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sertakanRekening}
                    onChange={(e) =>
                      updateField("sertakanRekening", e.target.checked)
                    }
                  />
                  <span>Sertakan Rekening di SPK</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Panel Kanan: Pratinjau Dokumen A4 */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
            <div className="text-xs font-semibold text-slate-700">
              Pratinjau {activeDoc === "SPK" ? "SPK" : "Pakta Integritas"}
              <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                {signatureMode === "DENGAN_TTD"
                  ? "Dengan TTD"
                  : signatureMode === "TANPA_TTD"
                  ? "Tanpa TTD"
                  : "TTD Kustom"}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label="Mode tanda tangan pratinjau"
                className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => handleSignaturePreset("DENGAN_TTD")}
                  className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                    signatureMode === "DENGAN_TTD"
                      ? "bg-[#0F2942] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Dengan TTD
                </button>
                <button
                  type="button"
                  onClick={() => handleSignaturePreset("TANPA_TTD")}
                  className={`rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                    signatureMode === "TANPA_TTD"
                      ? "bg-[#0F2942] text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Tanpa TTD
                </button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.sertakanMateraiBox}
                  onChange={(e) =>
                    updateField("sertakanMateraiBox", e.target.checked)
                  }
                />
                <span>Materai</span>
              </label>
            </div>
          </div>
          <div className="rounded-xl border border-slate-300 bg-slate-200/80 p-3 sm:p-5">
            <iframe
              ref={iframeRef}
              title={
                activeDoc === "SPK"
                  ? "Pratinjau Surat Perintah Kerja"
                  : "Pratinjau Pakta Integritas"
              }
              srcDoc={previewHtml}
              className="w-full h-[840px] rounded bg-white shadow-md border border-slate-200"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
