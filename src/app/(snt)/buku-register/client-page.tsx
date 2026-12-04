"use client";
import { useToast } from '@/components/ui/toast';
import { useModal } from '@/components/modal-provider';

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Download,
  Printer,
  Plus,
  Search,
  Trash2,
  Copy,
  Check,
  Loader2,
  FileText,
  Receipt,
  FileCheck2,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import {
  allocateOfficialDocNumberForEvidence,
  deleteDocumentNumberRecord,
} from "@/app/actions/snt-reports";
import {
  buildDocumentRegisterCsv,
  buildPersonnelSlipRegisterEntry,
  computeKwitansiRangeUsage,
  computeNextSeqForEntity,
  computeSlipRangeUsage,
  DEFAULT_KWITANSI_BOOKING_RANGE,
  DEFAULT_SLIP_HONORARIUM_RANGE,
  DocumentRegisterEntry,
  formatSntDocumentNumber,
  KwitansiBookingRange,
  renderDocumentRegisterPdfHtml,
  resolveOwnerNameFromEntity,
  SNT_ENTITY_OPTIONS,
  SntDocKind,
  SntEntityCode,
} from "@/lib/snt-doc-numbering";
import { KwitansiRangePanel } from "@/components/snt/KwitansiRangePanel";

interface BukuRegisterClientPageProps {
  initialEntries: DocumentRegisterEntry[];
  canManage: boolean;
  initialKwitansiRange?: KwitansiBookingRange;
  initialSlipRange?: KwitansiBookingRange;
}

export function BukuRegisterClientPage({
  initialEntries,
  canManage,
  initialKwitansiRange,
  initialSlipRange,
}: BukuRegisterClientPageProps) {
  const { notify } = useToast();
  const { confirm } = useModal();
  const router = useRouter();
  const [entries, setEntries] = useState<DocumentRegisterEntry[]>(initialEntries || []);
  const [kwitansiRange, setKwitansiRange] = useState<KwitansiBookingRange>(
    initialKwitansiRange || DEFAULT_KWITANSI_BOOKING_RANGE
  );
  const [slipRange, setSlipRange] = useState<KwitansiBookingRange>(
    initialSlipRange || DEFAULT_SLIP_HONORARIUM_RANGE
  );
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"ALL" | "KW" | "INV" | "NOTA" | "SH">("ALL");
  const [entityFilter, setEntityFilter] = useState<"ALL" | SntEntityCode>("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "REAL" | "PELAPORAN" | "STANDALONE">("ALL");
  const [monthFilter, setMonthFilter] = useState<string>("ALL");

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Modal / panel cepat alokasi nomor resmi baru
  const [showAllocateForm, setShowAllocateForm] = useState(false);
  const [allocKind, setAllocKind] = useState<SntDocKind>("KW");
  const [allocEntity, setAllocEntity] = useState<SntEntityCode>("MTC");
  const [allocDate, setAllocDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [allocPerihal, setAllocPerihal] = useState("");
  const [allocOwner, setAllocOwner] = useState(resolveOwnerNameFromEntity("MTC"));
  const [allocNominal, setAllocNominal] = useState<string>("");
  const [isAllocating, setIsAllocating] = useState(false);

  // Daftar bulan unik yang tersedia dari data register
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.tanggal && /^\d{4}-\d{2}/.test(e.tanggal)) {
        set.add(e.tanggal.slice(0, 7));
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const kpi = useMemo(() => {
    let kwCount = 0;
    let kwSum = 0;
    let invCount = 0;
    let invSum = 0;
    let shCount = 0;
    let shSum = 0;
    let notaCount = 0;
    let standaloneCount = 0;
    for (const e of entries) {
      if (e.kind === "KW") {
        kwCount += 1;
        kwSum += Number(e.nominal) || 0;
      } else if (e.kind === "INV") {
        invCount += 1;
        invSum += Number(e.nominal) || 0;
      } else if (e.kind === "SH") {
        shCount += 1;
        shSum += Number(e.nominal) || 0;
      } else {
        notaCount += 1;
      }
      if (e.source === "STANDALONE") standaloneCount += 1;
    }
    return { total: entries.length, kwCount, kwSum, invCount, invSum, shCount, shSum, notaCount, standaloneCount };
  }, [entries]);

  const kwitansiUsage = useMemo(() => {
    const allKw = entries.filter((e) => e.kind === "KW").map((e) => e.docNumber);
    return computeKwitansiRangeUsage(allKw, kwitansiRange);
  }, [entries, kwitansiRange]);

  const slipUsage = useMemo(() => {
    const allSh = entries.filter((e) => e.kind === "SH").map((e) => e.docNumber);
    return computeSlipRangeUsage(allSh, slipRange);
  }, [entries, slipRange]);

  const nextNumbersPreview = useMemo(() => {
    const allInv = entries.filter((e) => e.kind === "INV").map((e) => e.docNumber);
    const today = new Date().toISOString().slice(0, 10);
    return SNT_ENTITY_OPTIONS.map((ent) => ({
      ...ent,
      nextKw:
        kwitansiUsage.nextSeq !== null
          ? formatSntDocumentNumber("KW", ent.code, kwitansiUsage.nextSeq, today)
          : "KUOTA PENUH",
      nextInv: formatSntDocumentNumber(
        "INV",
        ent.code,
        computeNextSeqForEntity(allInv, "INV", ent.code),
        today
      ),
    }));
  }, [entries, kwitansiUsage]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (kindFilter !== "ALL" && e.kind !== kindFilter) return false;
      if (entityFilter !== "ALL" && e.entityCode !== entityFilter) return false;
      if (sourceFilter === "STANDALONE" && e.source !== "STANDALONE") return false;
      if (sourceFilter === "REAL" && (e.source === "STANDALONE" || e.realizationType !== "REAL")) return false;
      if (sourceFilter === "PELAPORAN" && (e.source === "STANDALONE" || e.realizationType !== "PELAPORAN")) return false;
      if (monthFilter !== "ALL" && !(e.tanggal || "").startsWith(monthFilter)) return false;
      if (!q) return true;
      return (
        e.docNumber.toLowerCase().includes(q) ||
        (e.vendorReceiptNo || "").toLowerCase().includes(q) ||
        e.perihal.toLowerCase().includes(q) ||
        e.rabCode.toLowerCase().includes(q) ||
        e.rabName.toLowerCase().includes(q) ||
        e.penerimaOrOwner.toLowerCase().includes(q)
      );
    });
  }, [entries, kindFilter, entityFilter, sourceFilter, monthFilter, search]);

  const filteredTotalNominal = useMemo(
    () => filteredEntries.reduce((s, e) => s + (Number(e.nominal) || 0), 0),
    [filteredEntries]
  );

  const handleCopyDocNumber = async (id: string, docNumber: string) => {
    try {
      await navigator.clipboard.writeText(docNumber);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Fallback tidak memblokir UI
    }
  };

  const handleExportCsv = () => {
    const csv = buildDocumentRegisterCsv(filteredEntries);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `buku-register-nomor-snt-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    const html = renderDocumentRegisterPdfHtml({
      title: "BUKU REGISTER NOMOR KWITANSI, INVOICE & NOTA VENDOR",
      subtitle: `SNT Wilayah 2 · Entitas: ${entityFilter} · Jenis: ${kindFilter} · Bulan: ${monthFilter} (${filteredEntries.length} dokumen)`,
      entries: filteredEntries,
    });
    const w = window.open("", "_blank");
    if (!w) {
      notify("Popup diblokir browser. Izinkan popup untuk mencetak Buku Register.");
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  };

  const handleAllocateNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocPerihal.trim()) {
      setBanner({ type: "err", text: "Isi perihal / uraian dokumen terlebih dahulu." });
      return;
    }
    setIsAllocating(true);
    setBanner(null);
    try {
      const nominalNum = Math.max(0, Number(allocNominal) || 0);
      const res = await allocateOfficialDocNumberForEvidence({
        kind: allocKind,
        entityCode: allocEntity,
        date: allocDate,
        perihal: allocPerihal.trim(),
        nominal: nominalNum,
        owner: allocOwner.trim() || resolveOwnerNameFromEntity(allocEntity),
      });
      if (!res.success || !("docNumber" in res)) {
        setBanner({
          type: "err",
          text: ("error" in res && res.error) || "Gagal mengalokasikan nomor dokumen resmi.",
        });
        return;
      }

      const newEntry: DocumentRegisterEntry = {
        id: `${allocKind === "KW" ? "kw" : "inv"}-${res.id}`,
        kind: allocKind,
        docNumber: res.docNumber,
        entityCode: res.entityCode,
        tanggal: allocDate,
        rabCode: "-",
        rabName: "Register Mandiri (+ No. Resmi)",
        realizationType: "PELAPORAN",
        perihal: allocPerihal.trim(),
        penerimaOrOwner: allocOwner.trim() || resolveOwnerNameFromEntity(allocEntity),
        vendorReceiptNo: null,
        nominal: nominalNum,
        expenseId: null,
        recordId: res.id,
        source: "STANDALONE",
      };

      setEntries((prev) => [newEntry, ...prev]);
      setBanner({
        type: "ok",
        text: `Nomor resmi berhasil didaftarkan di Buku Register: ${res.docNumber}`,
      });
      setAllocPerihal("");
      setAllocNominal("");
      setShowAllocateForm(false);
      router.refresh();
    } finally {
      setIsAllocating(false);
    }
  };

  const handleDeleteRecord = async (entry: DocumentRegisterEntry) => {
    if (!entry.recordId || (entry.kind !== "KW" && entry.kind !== "INV")) return;
    if (
      !(await confirm(
        `Hapus nomor ${entry.kind === "KW" ? "Kwitansi" : "Invoice"} "${entry.docNumber}" dari Buku Register? (Transaksi pengeluaran & jurnal tidak akan terhapus.)`
      ))
    ) {
      return;
    }
    setDeletingId(entry.id);
    setBanner(null);
    try {
      const res = await deleteDocumentNumberRecord(entry.kind, entry.recordId);
      if (!res.success) {
        setBanner({ type: "err", text: res.error || "Gagal menghapus nomor dokumen." });
        return;
      }
      setEntries((prev) => prev.filter((item) => item.id !== entry.id));
      setBanner({ type: "ok", text: `Nomor ${entry.docNumber} telah dihapus dari Buku Register.` });
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-[1440px] mx-auto space-y-5">
      {/* Header Utama */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                Buku Register Nomor Dokumen
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Pemantauan terpusat Nomor Kwitansi (<span className="font-mono">KWT.YYYY.MM.DD.NNN</span>), Nomor Invoice, dan Nota Vendor SNT Wilayah 2.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/laporan-paket">
            <Button type="button" variant="outline" size="sm" className="bg-white text-xs gap-1.5">
              <FileText className="w-3.5 h-3.5" />
              Paket Laporan SNT
            </Button>
          </Link>
          {canManage && (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAllocateForm((v) => !v)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
            >
              {showAllocateForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showAllocateForm ? "Tutup Form" : "Alokasi Nomor Baru"}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-50 text-xs gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV ({filteredEntries.length})
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handlePrintPdf}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Cetak PDF
          </Button>
        </div>
      </div>

      {/* Blok Nomor Booking Kwitansi (120–180) & Slip Gaji (47–71) */}
      <KwitansiRangePanel
        usage={kwitansiUsage}
        slipUsage={slipUsage}
        canManage={canManage}
        onRangeSaved={(nextRange) => setKwitansiRange(nextRange)}
        onSlipRangeSaved={(nextRange) => {
          setSlipRange(nextRange);
          setEntries((prev) =>
            prev.map((entry) => {
              if (entry.kind !== "SH" || !entry.expenseId) return entry;
              const updated = buildPersonnelSlipRegisterEntry({
                id: entry.expenseId,
                rabCode: entry.rabCode,
                rabName: entry.rabName,
                realizationType: entry.realizationType,
                description: entry.perihal,
                tanggal: entry.tanggal,
                nominal: entry.nominal,
                penerima: entry.penerimaOrOwner,
                vendorReceiptNo: entry.vendorReceiptNo,
                rangeStart: nextRange.start,
              });
              return updated ? { ...entry, docNumber: updated.docNumber } : entry;
            })
          );
        }}
        onRenumbered={(changes) => {
          const map = new Map(changes.map((c) => [c.id, c.newNoKwitansi]));
          setEntries((prev) =>
            prev.map((entry) =>
              entry.kind === "KW" && entry.recordId && map.has(entry.recordId)
                ? { ...entry, docNumber: map.get(entry.recordId)! }
                : entry
            )
          );
        }}
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <Card className="border-slate-200">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Total Dokumen Terdaftar</span>
              <BookOpen className="w-4 h-4 text-slate-400" />
            </div>
            <div className="text-2xl font-bold text-slate-900 mt-1">{kpi.total}</div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Termasuk {kpi.standaloneCount} alokasi mandiri (+ No. Resmi)
            </div>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-emerald-800">
              <span>Nomor Kwitansi Resmi</span>
              <FileCheck2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-bold text-emerald-950 mt-1">{kpi.kwCount}</div>
            <div className="text-[11px] text-emerald-700 mt-0.5 font-semibold">
              {formatCurrency(kpi.kwSum)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-sky-200 bg-sky-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-sky-800">
              <span>Nomor Invoice Resmi</span>
              <Receipt className="w-4 h-4 text-sky-600" />
            </div>
            <div className="text-2xl font-bold text-sky-950 mt-1">{kpi.invCount}</div>
            <div className="text-[11px] text-sky-700 mt-0.5 font-semibold">
              {formatCurrency(kpi.invSum)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-teal-200 bg-teal-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-teal-800">
              <span>Nomor Slip Gaji (SH)</span>
              <FileText className="w-4 h-4 text-teal-600" />
            </div>
            <div className="text-2xl font-bold text-teal-950 mt-1">{kpi.shCount}</div>
            <div className="text-[11px] text-teal-700 mt-0.5 font-semibold">
              {formatCurrency(kpi.shSum)}
            </div>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="p-4">
            <div className="flex items-center justify-between text-xs font-medium text-amber-800">
              <span>No. Nota / Faktur Vendor</span>
              <FileText className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-2xl font-bold text-amber-950 mt-1">{kpi.notaCount}</div>
            <div className="text-[11px] text-amber-700 mt-0.5">
              Tercatat pada transaksi pengeluaran
            </div>
          </CardContent>
        </Card>
      </div>

      {banner && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 ${
            banner.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="underline font-bold">
            Tutup
          </button>
        </div>
      )}

      {/* Form Cepat Alokasi Nomor Resmi Baru */}
      {showAllocateForm && canManage && (
        <Card className="border-indigo-300 bg-indigo-50/40">
          <CardHeader className="py-3 px-5 border-b border-indigo-200/70">
            <CardTitle className="text-sm font-bold text-indigo-950">
              Alokasi Nomor Dokumen Resmi Baru (Anti-Duplikat DB)
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4">
            <form onSubmit={handleAllocateNew} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Jenis Dokumen</label>
                <select
                  value={allocKind}
                  onChange={(e) => setAllocKind(e.target.value as SntDocKind)}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold"
                >
                  <option value="KW">Kwitansi (KWT.YYYY.MM.DD.NNN)</option>
                  <option value="INV">Invoice (INV...)</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Entitas Penerbit</label>
                <select
                  value={allocEntity}
                  onChange={(e) => {
                    const next = e.target.value as SntEntityCode;
                    setAllocEntity(next);
                    setAllocOwner(resolveOwnerNameFromEntity(next));
                  }}
                  className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold"
                >
                  {SNT_ENTITY_OPTIONS.map((ent) => (
                    <option key={ent.code} value={ent.code}>
                      {ent.shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Dokumen</label>
                <Input
                  type="date"
                  value={allocDate}
                  onChange={(e) => setAllocDate(e.target.value)}
                  className="h-9 text-xs bg-white"
                  required
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nominal (Rp)</label>
                <Input
                  type="number"
                  min={0}
                  value={allocNominal}
                  onChange={(e) => setAllocNominal(e.target.value)}
                  placeholder="0"
                  className="h-9 text-xs bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Penerbit / Penerima</label>
                <Input
                  value={allocOwner}
                  onChange={(e) => setAllocOwner(e.target.value)}
                  placeholder="Yayasan Maleo Talenta Cendekia"
                  className="h-9 text-xs bg-white"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block font-semibold text-slate-700 mb-1">Perihal / Uraian Pembayaran</label>
                <Input
                  value={allocPerihal}
                  onChange={(e) => setAllocPerihal(e.target.value)}
                  placeholder="Mis. Honorarium Koordinator Wilayah 2 Bulan Oktober 2026 (Pos A.3)"
                  className="h-9 text-xs bg-white"
                  required
                />
              </div>
              <div className="sm:col-span-2 flex items-end justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAllocateForm(false)}
                  className="h-9 bg-white text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isAllocating}
                  className="h-9 bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
                >
                  {isAllocating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  Generate &amp; Simpan Nomor
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Preview Urutan Nomor Berikutnya per Entitas */}
      <Card className="border-indigo-200 bg-indigo-50/30">
        <CardContent className="p-4 space-y-2.5">
          <div className="text-xs font-bold text-indigo-950">
            Urutan Nomor Resmi Berikutnya per Entitas (Atomic DB Counter — Hari Ini):
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {nextNumbersPreview.map((ent) => (
              <div
                key={ent.code}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs space-y-1"
              >
                <span className={`inline-block font-bold px-2 py-0.5 rounded border text-[10px] ${ent.badgeClass}`}>
                  {ent.shortLabel}
                </span>
                <div className="font-mono text-[11px] text-emerald-800 pt-0.5">
                  Next Kwitansi: <strong>{ent.nextKw}</strong>
                </div>
                <div className="font-mono text-[11px] text-sky-800">
                  Next Invoice: <strong>{ent.nextInv}</strong>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Filter & Tabel Utama Buku Register */}
      <Card className="border-slate-200">
        <CardHeader className="py-4 px-5 bg-slate-50 border-b space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor kwitansi, invoice, nota vendor, pos RAB, perihal, atau penerima..."
                className="pl-8 h-9 text-xs bg-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="h-9 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="ALL">Semua Bulan</option>
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    Bulan {ym}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-slate-600 mr-1">Jenis:</span>
              {([
                { k: "ALL" as const, l: "Semua" },
                { k: "KW" as const, l: `Kwitansi (${kpi.kwCount})` },
                { k: "INV" as const, l: `Invoice (${kpi.invCount})` },
                { k: "SH" as const, l: `Slip Gaji (${kpi.shCount})` },
                { k: "NOTA" as const, l: `Nota Vendor (${kpi.notaCount})` },
              ]).map((j) => (
                <button
                  key={j.k}
                  type="button"
                  onClick={() => setKindFilter(j.k)}
                  className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                    kindFilter === j.k
                      ? "bg-indigo-700 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {j.l}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-slate-600 mr-1">Entitas:</span>
              {(["ALL", "MTC", "LPD", "RE"] as const).map((ent) => (
                <button
                  key={ent}
                  type="button"
                  onClick={() => setEntityFilter(ent)}
                  className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                    entityFilter === ent
                      ? "bg-slate-900 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {ent === "ALL" ? "Semua" : ent}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="font-semibold text-slate-600 mr-1">Sumber:</span>
              {([
                { k: "ALL" as const, l: "Semua" },
                { k: "REAL" as const, l: "Real Kas" },
                { k: "PELAPORAN" as const, l: "Pelaporan SPJ" },
                { k: "STANDALONE" as const, l: "Register Mandiri" },
              ]).map((s) => (
                <button
                  key={s.k}
                  type="button"
                  onClick={() => setSourceFilter(s.k)}
                  className={`px-2.5 py-1 rounded font-semibold transition-colors ${
                    sourceFilter === s.k
                      ? "bg-emerald-700 text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {s.l}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-700 border-b">
              <tr>
                <th className="py-2.5 px-3 text-center w-10">No</th>
                <th className="py-2.5 px-3 text-center">Jenis</th>
                <th className="py-2.5 px-3 text-center">Entitas</th>
                <th className="py-2.5 px-3">Nomor Dokumen</th>
                <th className="py-2.5 px-3">No. Nota Vendor</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Tanggal</th>
                <th className="py-2.5 px-3">Pos RAB / Sumber &amp; Perihal</th>
                <th className="py-2.5 px-3">Penerima / Penerbit</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Nominal</th>
                {canManage && <th className="py-2.5 px-3 text-center">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 10 : 9} className="py-12 text-center text-slate-500">
                    Belum ada nomor dokumen yang cocok dengan filter ini.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry, idx) => (
                  <tr key={entry.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 text-center text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-bold ${
                          entry.kind === "KW"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : entry.kind === "INV"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : entry.kind === "SH"
                                ? "bg-teal-50 text-teal-700 border-teal-200"
                                : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {entry.kind === "KW"
                          ? "KWITANSI"
                          : entry.kind === "INV"
                            ? "INVOICE"
                            : entry.kind === "SH"
                              ? "SLIP GAJI"
                              : "NOTA"}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="inline-block font-bold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">
                        {entry.entityCode}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span>{entry.docNumber}</span>
                        <button
                          type="button"
                          onClick={() => handleCopyDocNumber(entry.id, entry.docNumber)}
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-700 hover:bg-indigo-50"
                          title="Salin nomor dokumen"
                        >
                          {copiedId === entry.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {entry.vendorReceiptNo || "-"}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                      {entry.tanggal || "-"}
                    </td>
                    <td className="py-2.5 px-3 min-w-[240px]">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {entry.source === "STANDALONE" ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded border bg-purple-50 text-purple-700 border-purple-200">
                            MANDIRI
                          </span>
                        ) : entry.source === "REKAP" ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded border bg-teal-50 text-teal-700 border-teal-200">
                            REKAP HONOR
                          </span>
                        ) : (
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                              entry.realizationType === "PELAPORAN"
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {entry.realizationType}
                          </span>
                        )}
                        <span className="font-semibold text-slate-800">
                          {entry.rabCode !== "-" ? `${entry.rabCode} — ` : ""}
                          {entry.rabName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                        {entry.perihal}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">{entry.penerimaOrOwner || "-"}</td>
                    <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap text-slate-900">
                      {formatCurrency(entry.nominal)}
                    </td>
                    {canManage && (
                      <td className="py-2.5 px-3 text-center">
                        {entry.recordId && (entry.kind === "KW" || entry.kind === "INV") ? (
                          <button
                            type="button"
                            disabled={deletingId === entry.id}
                            onClick={() => handleDeleteRecord(entry)}
                            className="p-1 rounded text-rose-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                            title="Hapus nomor dokumen ini dari Buku Register"
                          >
                            {deletingId === entry.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
            {filteredEntries.length > 0 && (
              <tfoot className="bg-slate-100 border-t-2 border-slate-200 font-bold text-slate-900">
                <tr>
                  <td colSpan={8} className="py-2.5 px-3 text-right">
                    TOTAL ({filteredEntries.length} DOKUMEN TAMPIL):
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap text-indigo-900">
                    {formatCurrency(filteredTotalNominal)}
                  </td>
                  {canManage && <td></td>}
                </tr>
              </tfoot>
            )}
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
