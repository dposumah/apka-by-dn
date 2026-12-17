"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  PenTool,
  Upload,
} from "lucide-react";
import {
  COMMON_INDONESIAN_BANKS,
  SNT_LOCATIONS_OPTIONS,
  validatePublicFacilitatorInput,
} from "@/lib/snt-fasilitator-dokumen";

interface SubmittedSummary {
  id: string;
  namaLengkap: string;
  nik: string;
  npwp: string;
  email: string;
  kontak: string;
  bankName: string;
  bankAccount: string;
  namaRekening: string;
  lokasiSNT?: string | null;
  pasFotoPreviewUrl?: string | null;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[15px] text-[#0F2942] placeholder:text-[#94A3B8] transition-colors focus:border-[#0F2942] focus:outline-none focus:ring-2 focus:ring-[#0F2942]/15";

const LABEL_CLASS =
  "block text-[14px] font-semibold text-[#1E293B] mb-1.5";

const HELPER_CLASS = "text-[13px] text-[#475569] mt-1.5 leading-snug";

export function PendataanFasilitatorClient({
  initialLokasi = "",
}: {
  initialLokasi?: string;
}) {
  const [namaLengkap, setNamaLengkap] = useState("");
  const [nik, setNik] = useState("");
  const [npwp, setNpwp] = useState("");
  const [sameNpwpAsNik, setSameNpwpAsNik] = useState(false);
  const [alamat, setAlamat] = useState("");
  const [propinsi, setPropinsi] = useState("");
  const [kabKota, setKabKota] = useState("");
  const [lokasiSNT, setLokasiSNT] = useState(initialLokasi);
  const [instansi, setInstansi] = useState("");
  const [jabatan, setJabatan] = useState("");
  const [email, setEmail] = useState("");
  const [kontak, setKontak] = useState("");

  const [bankChoice, setBankChoice] = useState("BCA");
  const [customBankName, setCustomBankName] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [namaRekening, setNamaRekening] = useState("");
  const [sameAccountName, setSameAccountName] = useState(false);

  const [ktpFile, setKtpFile] = useState<File | null>(null);
  const [ktpPreview, setKtpPreview] = useState<string | null>(null);
  const [pasFotoFile, setPasFotoFile] = useState<File | null>(null);
  const [pasFotoPreview, setPasFotoPreview] = useState<string | null>(null);
  const [ttdFile, setTtdFile] = useState<File | null>(null);
  const [ttdPreview, setTtdPreview] = useState<string | null>(null);

  const [honeypot, setHoneypot] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SubmittedSummary | null>(null);

  useEffect(() => {
    if (sameNpwpAsNik) {
      setNpwp(nik.replace(/\D/g, ""));
    }
  }, [sameNpwpAsNik, nik]);

  useEffect(() => {
    if (sameAccountName) {
      setNamaRekening(namaLengkap);
    }
  }, [sameAccountName, namaLengkap]);

  useEffect(() => {
    return () => {
      if (ktpPreview && ktpPreview.startsWith("blob:")) URL.revokeObjectURL(ktpPreview);
      if (pasFotoPreview && pasFotoPreview.startsWith("blob:")) URL.revokeObjectURL(pasFotoPreview);
      if (ttdPreview && ttdPreview.startsWith("blob:")) URL.revokeObjectURL(ttdPreview);
    };
  }, [ktpPreview, pasFotoPreview, ttdPreview]);

  const resolvedBankName =
    bankChoice === "__OTHER__" ? customBankName.trim() : bankChoice;

  const handleSelectKtp = (file: File | null) => {
    if (ktpPreview && ktpPreview.startsWith("blob:")) URL.revokeObjectURL(ktpPreview);
    setKtpFile(file);
    if (file && file.type.startsWith("image/")) {
      setKtpPreview(URL.createObjectURL(file));
    } else {
      setKtpPreview(null);
    }
  };

  const handleSelectPasFoto = (file: File | null) => {
    if (pasFotoPreview && pasFotoPreview.startsWith("blob:")) {
      URL.revokeObjectURL(pasFotoPreview);
    }
    setPasFotoFile(file);
    if (file && file.type.startsWith("image/")) {
      setPasFotoPreview(URL.createObjectURL(file));
    } else {
      setPasFotoPreview(null);
    }
  };

  const handleSelectTtd = (file: File | null) => {
    if (ttdPreview && ttdPreview.startsWith("blob:")) URL.revokeObjectURL(ttdPreview);
    setTtdFile(file);
    if (file && file.type.startsWith("image/")) {
      setTtdPreview(URL.createObjectURL(file));
    } else {
      setTtdPreview(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!ktpFile) {
      setErrorMsg("Unggah foto atau scan KTP terlebih dahulu.");
      return;
    }
    if (!pasFotoFile) {
      setErrorMsg("Unggah pas foto formal terlebih dahulu.");
      return;
    }

    const clientCheck = validatePublicFacilitatorInput({
      namaLengkap,
      nik,
      npwp: sameNpwpAsNik ? nik : npwp,
      alamat,
      propinsi,
      kabKota,
      lokasiSNT,
      instansi,
      jabatan,
      email,
      kontak,
      bankName: resolvedBankName,
      bankAccount,
      namaRekening,
      ktpUrl: ktpFile.name,
      pasFotoUrl: pasFotoFile.name,
    });

    if (!clientCheck.ok) {
      setErrorMsg(clientCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("namaLengkap", namaLengkap.trim());
      fd.append("nik", nik.replace(/\D/g, ""));
      fd.append("npwp", (sameNpwpAsNik ? nik : npwp).replace(/\D/g, ""));
      fd.append("alamat", alamat.trim());
      fd.append("propinsi", propinsi.trim());
      fd.append("kabKota", kabKota.trim());
      fd.append("lokasiSNT", lokasiSNT.trim());
      fd.append("instansi", instansi.trim());
      fd.append("jabatan", jabatan.trim());
      fd.append("email", email.trim());
      fd.append("kontak", kontak.trim());
      fd.append("bankName", resolvedBankName);
      fd.append("bankAccount", bankAccount.replace(/\D/g, ""));
      fd.append("namaRekening", namaRekening.trim());
      fd.append("website", honeypot);
      fd.append("ktpFile", ktpFile);
      fd.append("pasFotoFile", pasFotoFile);
      if (ttdFile) {
        fd.append("ttdFile", ttdFile);
      }

      const res = await fetch("/api/public/pendataan-fasilitator", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json?.error || "Gagal mengirim formulir pendataan.");
        return;
      }

      setSubmitted({
        ...json.fasilitator,
        pasFotoPreviewUrl: pasFotoPreview,
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Terjadi gangguan koneksi saat mengirim data."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setNamaLengkap("");
    setNik("");
    setNpwp("");
    setSameNpwpAsNik(false);
    setAlamat("");
    setPropinsi("");
    setKabKota("");
    setInstansi("");
    setJabatan("");
    setEmail("");
    setKontak("");
    setBankAccount("");
    setNamaRekening("");
    setSameAccountName(false);
    handleSelectKtp(null);
    handleSelectPasFoto(null);
    handleSelectTtd(null);
    setErrorMsg(null);
    setSubmitted(null);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F2942] antialiased">
      <header className="sticky top-0 z-20 border-b border-[#DCE3EC] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/login-logo.png"
              alt="Logo Robotic Explorer"
              className="h-9 w-9 rounded-md object-contain"
            />
            <span className="text-[16px] font-bold tracking-tight text-[#0F2942]">
              Robotic Explorer
            </span>
          </div>
          <span className="text-[14px] font-medium text-[#475569]">
            Program KKA Sekolah Nasional Terintegrasi
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
        {submitted ? (
          <section className="rounded-xl border border-[#DCE3EC] bg-white p-6 sm:p-10 shadow-xs">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between border-b border-[#E5EBF2] pb-6">
              <div className="space-y-2 max-w-xl">
                <div className="inline-flex items-center gap-2 text-[#0D7A5F] font-semibold text-[15px]">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Data pendataan berhasil diterima</span>
                </div>
                <h1 className="text-[clamp(1.6rem,2.8vw,2.1rem)] font-bold tracking-[-0.025em] leading-[1.15] text-[#0F2942]">
                  Terima kasih, {submitted.namaLengkap}
                </h1>
                <p className="text-[15px] text-[#334155] leading-relaxed">
                  Seluruh data inti, rekening pencairan, KTP, dan pas foto Anda telah tersimpan untuk proses verifikasi admin serta penyusunan Surat Perintah Kerja dan Pakta Integritas.
                </p>
              </div>
              {submitted.pasFotoPreviewUrl && (
                <div className="h-28 w-22 shrink-0 overflow-hidden rounded-lg border border-[#CBD5E1] bg-[#F8FAFC]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={submitted.pasFotoPreviewUrl}
                    alt="Pas Foto Terkirim"
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
            </div>

            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 py-6 sm:grid-cols-2 text-[15px]">
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">NIK</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-[#0F2942]">
                  {submitted.nik}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">NPWP</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-[#0F2942]">
                  {submitted.npwp}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">Email</dt>
                <dd className="mt-0.5 font-medium text-[#0F2942]">{submitted.email}</dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">No. WhatsApp</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-[#0F2942]">
                  {submitted.kontak}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">
                  Bank dan Nomor Rekening
                </dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-[#0F2942]">
                  {submitted.bankName} · {submitted.bankAccount}
                </dd>
              </div>
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">
                  Nama Pemilik Rekening
                </dt>
                <dd className="mt-0.5 font-semibold text-[#0F2942]">
                  {submitted.namaRekening}
                </dd>
              </div>
              {submitted.lokasiSNT && (
                <div>
                  <dt className="text-[13px] font-medium text-[#64748B]">
                    Lokasi Penugasan
                  </dt>
                  <dd className="mt-0.5 font-medium text-[#0F2942]">
                    {submitted.lokasiSNT}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[13px] font-medium text-[#64748B]">ID Registrasi</dt>
                <dd className="mt-0.5 font-medium tabular-nums text-[#334155]">
                  {submitted.id}
                </dd>
              </div>
            </dl>

            <div className="border-t border-[#E5EBF2] pt-6 flex flex-wrap items-center justify-between gap-4">
              <p className="text-[13px] text-[#475569]">
                Hubungi koordinator wilayah atau bagian administrasi jika terdapat perubahan nomor rekening.
              </p>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg bg-[#0F2942] px-5 py-2.5 text-[14px] font-semibold text-white transition-colors hover:bg-[#173B5E] cursor-pointer"
              >
                Daftarkan Fasilitator Lain
              </button>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <div className="space-y-2 max-w-2xl">
              <h1 className="text-[clamp(1.7rem,3vw,2.2rem)] font-bold tracking-[-0.025em] leading-[1.15] text-[#0F2942]">
                Pendataan Fasilitator Baru
              </h1>
              <p className="text-[15px] text-[#334155] leading-relaxed">
                Lengkapi data identitas, rekening bank pencairan honorarium, serta berkas KTP dan pas foto untuk administrasi Surat Perintah Kerja dan Pakta Integritas.
              </p>
            </div>

            <form
              onSubmit={handleSubmit}
              className="rounded-xl border border-[#DCE3EC] bg-white p-5 sm:p-8 shadow-xs space-y-8"
              noValidate
            >
              {/* Honeypot anti-spam */}
              <div className="hidden" aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-[14px] font-medium text-rose-800"
                >
                  {errorMsg}
                </div>
              )}

              {/* Bagian 1: Identitas Pribadi & Kontak */}
              <section className="space-y-5">
                <div className="space-y-1">
                  <h2 className="text-[18px] font-bold tracking-[-0.015em] text-[#0F2942]">
                    Identitas Pribadi dan Kontak
                  </h2>
                  <p className="text-[14px] text-[#475569]">
                    Pastikan ejaan nama dan gelar sesuai untuk pencetakan dokumen resmi.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="namaLengkap" className={LABEL_CLASS}>
                      Nama Lengkap Beserta Gelar *
                    </label>
                    <input
                      id="namaLengkap"
                      type="text"
                      required
                      value={namaLengkap}
                      onChange={(e) => setNamaLengkap(e.target.value)}
                      placeholder="Contoh: Rocky Smart Lumowa, S.Pd., M.Pd."
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="nik" className={LABEL_CLASS}>
                      NIK Sesuai KTP (16 Digit) *
                    </label>
                    <input
                      id="nik"
                      type="text"
                      inputMode="numeric"
                      maxLength={20}
                      required
                      value={nik}
                      onChange={(e) => setNik(e.target.value.replace(/\D/g, ""))}
                      placeholder="16 digit angka NIK"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>

                  <div>
                    <label htmlFor="npwp" className={LABEL_CLASS}>
                      NPWP *
                    </label>
                    <input
                      id="npwp"
                      type="text"
                      inputMode="numeric"
                      maxLength={22}
                      disabled={sameNpwpAsNik}
                      value={npwp}
                      onChange={(e) => setNpwp(e.target.value.replace(/[^\d.-]/g, ""))}
                      placeholder="15 atau 16 digit NPWP"
                      className={`${INPUT_CLASS} tabular-nums disabled:bg-[#F1F5F9] disabled:text-[#475569]`}
                    />
                    <label className="mt-2 inline-flex items-center gap-2 text-[13px] text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sameNpwpAsNik}
                        onChange={(e) => setSameNpwpAsNik(e.target.checked)}
                        className="h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942] focus:ring-[#0F2942]"
                      />
                      <span>Gunakan NIK 16 digit sebagai NPWP</span>
                    </label>
                  </div>

                  <div>
                    <label htmlFor="email" className={LABEL_CLASS}>
                      Alamat Email Aktif *
                    </label>
                    <input
                      id="email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="kontak" className={LABEL_CLASS}>
                      Nomor WhatsApp Aktif *
                    </label>
                    <input
                      id="kontak"
                      type="tel"
                      inputMode="tel"
                      required
                      value={kontak}
                      onChange={(e) => setKontak(e.target.value)}
                      placeholder="Contoh: 081234567890"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="alamat" className={LABEL_CLASS}>
                      Alamat Domisili Lengkap *
                    </label>
                    <textarea
                      id="alamat"
                      rows={3}
                      required
                      value={alamat}
                      onChange={(e) => setAlamat(e.target.value)}
                      placeholder="Jalan, nomor rumah, RT/RW, kelurahan, kecamatan"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="kabKota" className={LABEL_CLASS}>
                      Kabupaten / Kota Domisili
                    </label>
                    <input
                      id="kabKota"
                      type="text"
                      value={kabKota}
                      onChange={(e) => setKabKota(e.target.value)}
                      placeholder="Contoh: Kab. Minahasa Utara"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="propinsi" className={LABEL_CLASS}>
                      Provinsi Domisili
                    </label>
                    <input
                      id="propinsi"
                      type="text"
                      value={propinsi}
                      onChange={(e) => setPropinsi(e.target.value)}
                      placeholder="Contoh: Sulawesi Utara"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="instansi" className={LABEL_CLASS}>
                      Instansi / Sekolah Asal
                    </label>
                    <input
                      id="instansi"
                      type="text"
                      value={instansi}
                      onChange={(e) => setInstansi(e.target.value)}
                      placeholder="Nama sekolah, kampus, atau lembaga"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div>
                    <label htmlFor="lokasiSNT" className={LABEL_CLASS}>
                      Lokasi Penugasan SNT
                    </label>
                    <select
                      id="lokasiSNT"
                      value={lokasiSNT}
                      onChange={(e) => setLokasiSNT(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      <option value="">Pilih lokasi penugasan (jika sudah ditetapkan)</option>
                      {SNT_LOCATIONS_OPTIONS.map((loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* Bagian 2: Data Rekening Pembayaran */}
              <section className="border-t border-[#E5EBF2] pt-7 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-[18px] font-bold tracking-[-0.015em] text-[#0F2942]">
                    Data Rekening Pencairan Honorarium
                  </h2>
                  <p className="text-[14px] text-[#475569]">
                    Dana honorarium dan transport ditransfer ke rekening berikut. Periksa angka rekening sebelum mengirim.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="bankChoice" className={LABEL_CLASS}>
                      Nama Bank *
                    </label>
                    <select
                      id="bankChoice"
                      value={bankChoice}
                      onChange={(e) => setBankChoice(e.target.value)}
                      className={INPUT_CLASS}
                    >
                      {COMMON_INDONESIAN_BANKS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                      <option value="__OTHER__">Bank lainnya (ketik manual)</option>
                    </select>
                    {bankChoice === "__OTHER__" && (
                      <input
                        type="text"
                        value={customBankName}
                        onChange={(e) => setCustomBankName(e.target.value)}
                        placeholder="Tuliskan nama bank"
                        className={`${INPUT_CLASS} mt-2.5`}
                        required
                      />
                    )}
                  </div>

                  <div>
                    <label htmlFor="bankAccount" className={LABEL_CLASS}>
                      Nomor Rekening *
                    </label>
                    <input
                      id="bankAccount"
                      type="text"
                      inputMode="numeric"
                      required
                      value={bankAccount}
                      onChange={(e) => setBankAccount(e.target.value.replace(/\D/g, ""))}
                      placeholder="Masukkan angka nomor rekening"
                      className={`${INPUT_CLASS} tabular-nums`}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="namaRekening" className={LABEL_CLASS}>
                      Nama Pemilik Sesuai Buku Rekening *
                    </label>
                    <input
                      id="namaRekening"
                      type="text"
                      required
                      disabled={sameAccountName}
                      value={namaRekening}
                      onChange={(e) => setNamaRekening(e.target.value)}
                      placeholder="Tuliskan nama persis sesuai yang tertera di rekening"
                      className={`${INPUT_CLASS} disabled:bg-[#F1F5F9] disabled:text-[#475569]`}
                    />
                    <label className="mt-2 inline-flex items-center gap-2 text-[13px] text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sameAccountName}
                        onChange={(e) => setSameAccountName(e.target.checked)}
                        className="h-4 w-4 rounded border-[#CBD5E1] text-[#0F2942] focus:ring-[#0F2942]"
                      />
                      <span>Nama sesuai rekening sama persis dengan nama lengkap</span>
                    </label>
                  </div>
                </div>
              </section>

              {/* Bagian 3: Unggah Berkas Verifikasi */}
              <section className="border-t border-[#E5EBF2] pt-7 space-y-5">
                <div className="space-y-1">
                  <h2 className="text-[18px] font-bold tracking-[-0.015em] text-[#0F2942]">
                    Unggah Berkas Verifikasi
                  </h2>
                  <p className="text-[14px] text-[#475569]">
                    Unggah foto KTP yang terbaca jelas, pas foto formal terbaru, dan tanda tangan digital jika sudah tersedia.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  {/* File KTP */}
                  <div className="space-y-2.5">
                    <label htmlFor="ktpFileInput" className={LABEL_CLASS}>
                      Foto / Scan KTP *
                    </label>
                    <label
                      htmlFor="ktpFileInput"
                      className="flex min-h-[176px] flex-col items-center justify-center rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] p-4 text-center transition-colors hover:border-[#0F2942] hover:bg-[#F1F5F9]/70 cursor-pointer"
                    >
                      {ktpPreview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={ktpPreview}
                          alt="Pratinjau KTP"
                          className="max-h-36 w-auto rounded object-contain"
                        />
                      ) : ktpFile ? (
                        <div className="flex flex-col items-center gap-2 text-[#0D7A5F]">
                          <FileText className="h-8 w-8" />
                          <span className="text-[14px] font-semibold break-all">
                            {ktpFile.name}
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-[#475569]">
                          <Upload className="h-7 w-7 text-[#0F2942]" />
                          <span className="text-[14px] font-semibold text-[#0F2942]">
                            Pilih file KTP
                          </span>
                          <span className="text-[13px] text-[#64748B]">
                            JPG, PNG, WEBP, atau PDF maksimal 10 MB
                          </span>
                        </div>
                      )}
                      <input
                        id="ktpFileInput"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(e) => handleSelectKtp(e.target.files?.[0] || null)}
                        className="sr-only"
                      />
                    </label>
                    {ktpFile && (
                      <div className="flex items-center justify-between text-[13px] text-[#0D7A5F]">
                        <span className="truncate font-medium">{ktpFile.name}</span>
                        <button
                          type="button"
                          onClick={() => handleSelectKtp(null)}
                          className="text-[#475569] underline hover:text-[#0F2942] cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pas Foto */}
                  <div className="space-y-2.5">
                    <label htmlFor="pasFotoFileInput" className={LABEL_CLASS}>
                      Pas Foto Formal *
                    </label>
                    <label
                      htmlFor="pasFotoFileInput"
                      className="flex min-h-[176px] flex-col items-center justify-center rounded-lg border border-dashed border-[#94A3B8] bg-[#F8FAFC] p-4 text-center transition-colors hover:border-[#0F2942] hover:bg-[#F1F5F9]/70 cursor-pointer"
                    >
                      {pasFotoPreview ? (
                        <div className="h-36 w-28 overflow-hidden rounded border border-[#CBD5E1] bg-white">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={pasFotoPreview}
                            alt="Pratinjau Pas Foto"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-[#475569]">
                          <ImageIcon className="h-7 w-7 text-[#0F2942]" />
                          <span className="text-[14px] font-semibold text-[#0F2942]">
                            Pilih pas foto formal
                          </span>
                          <span className="text-[13px] text-[#64748B]">
                            JPG, PNG, atau WEBP maksimal 5 MB
                          </span>
                        </div>
                      )}
                      <input
                        id="pasFotoFileInput"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handleSelectPasFoto(e.target.files?.[0] || null)}
                        className="sr-only"
                      />
                    </label>
                    {pasFotoFile && (
                      <div className="flex items-center justify-between text-[13px] text-[#0D7A5F]">
                        <span className="truncate font-medium">{pasFotoFile.name}</span>
                        <button
                          type="button"
                          onClick={() => handleSelectPasFoto(null)}
                          className="text-[#475569] underline hover:text-[#0F2942] cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* TTD Digital Opsional */}
                <div className="pt-1 space-y-2">
                  <label htmlFor="ttdFileInput" className={LABEL_CLASS}>
                    Tanda Tangan Digital Berlatar Putih atau Transparan (Opsional)
                  </label>
                  <div className="flex flex-wrap items-center gap-4">
                    <label
                      htmlFor="ttdFileInput"
                      className="inline-flex items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-[14px] font-medium text-[#0F2942] transition-colors hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <PenTool className="h-4 w-4" />
                      <span>{ttdFile ? "Ganti Gambar TTD" : "Pilih Gambar TTD"}</span>
                      <input
                        id="ttdFileInput"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleSelectTtd(e.target.files?.[0] || null)}
                        className="sr-only"
                      />
                    </label>
                    {ttdPreview && (
                      <div className="flex items-center gap-3">
                        <div className="h-14 rounded border border-[#CBD5E1] bg-white px-3 py-1 flex items-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={ttdPreview}
                            alt="Pratinjau TTD"
                            className="max-h-11 w-auto object-contain"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectTtd(null)}
                          className="text-[13px] text-[#475569] underline hover:text-[#0F2942] cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </div>
                  <p className={HELPER_CLASS}>
                    Digunakan untuk mempercepat penyusunan Surat Perintah Kerja, Pakta Integritas, dan tanda terima honorarium.
                  </p>
                </div>
              </section>

              <div className="border-t border-[#E5EBF2] pt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[13px] text-[#475569] max-w-md">
                  Dengan menekan tombol kirim, Anda menyatakan seluruh data identitas dan nomor rekening yang diisi adalah benar.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#0F2942] px-6 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-[#173B5E] disabled:opacity-60 cursor-pointer shrink-0"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{submitting ? "Mengirim Data..." : "Kirim Data Fasilitator"}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
