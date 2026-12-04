"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Hash,
  Settings2,
  Check,
  AlertTriangle,
  Loader2,
  X,
  ArrowUpDown,
  ArrowRight,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  applyChronologicalKwitansiRenumber,
  previewChronologicalKwitansiRenumber,
  saveKwitansiBookingRange,
  saveSlipHonorariumRange,
} from "@/app/actions/snt-reports";
import {
  formatKwitansiNumber,
  formatSlipHonorariumNumber,
  KwitansiBookingRange,
  KwitansiRangeUsage,
  KwitansiRenumberChange,
} from "@/lib/snt-doc-numbering";

interface KwitansiRangePanelProps {
  usage: KwitansiRangeUsage;
  slipUsage?: KwitansiRangeUsage;
  canManage?: boolean;
  onRangeSaved?: (range: KwitansiBookingRange, usage: KwitansiRangeUsage) => void;
  onSlipRangeSaved?: (range: KwitansiBookingRange, usage: KwitansiRangeUsage) => void;
  onRenumbered?: (changes: KwitansiRenumberChange[], usage: KwitansiRangeUsage) => void;
}

function resolveSlipMonthKeyFromSeq(seq: number, rangeStart: number): string {
  const monthIdx = Math.max(0, Math.floor((seq - rangeStart) / 8));
  const year = 2026 + Math.floor((8 + monthIdx) / 12);
  const month = ((8 + monthIdx) % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function KwitansiRangePanel({
  usage,
  slipUsage,
  canManage = true,
  onRangeSaved,
  onSlipRangeSaved,
  onRenumbered,
}: KwitansiRangePanelProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [startInput, setStartInput] = useState(String(usage.start));
  const [endInput, setEndInput] = useState(String(usage.end));
  const [isSaving, setIsSaving] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Slip Honorarium / Gaji range editor state
  const [isEditingSlip, setIsEditingSlip] = useState(false);
  const [slipStartInput, setSlipStartInput] = useState(String(slipUsage?.start ?? 47));
  const [slipEndInput, setSlipEndInput] = useState(String(slipUsage?.end ?? 71));
  const [isSavingSlip, setIsSavingSlip] = useState(false);
  const [slipMsg, setSlipMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Chronological renumber preview modal state
  const [isPreviewingReorder, setIsPreviewingReorder] = useState(false);
  const [isApplyingReorder, setIsApplyingReorder] = useState(false);
  const [reorderPreview, setReorderPreview] = useState<{
    range: KwitansiBookingRange;
    totalInRange: number;
    changes: KwitansiRenumberChange[];
  } | null>(null);

  const pct = usage.capacity > 0 ? Math.min(100, Math.round((usage.usedCount / usage.capacity) * 100)) : 100;
  const isLow = !usage.isExhausted && usage.remainingCount <= Math.max(5, Math.ceil(usage.capacity * 0.15));
  const today = new Date().toISOString().slice(0, 10);
  const nextPreview =
    usage.nextSeq !== null ? formatKwitansiNumber(today, usage.nextSeq) : "KUOTA PENUH";

  const handleOpenEdit = () => {
    setStartInput(String(usage.start));
    setEndInput(String(usage.end));
    setMsg(null);
    setIsEditing(true);
  };

  const handleOpenSlipEdit = () => {
    if (!slipUsage) return;
    setSlipStartInput(String(slipUsage.start));
    setSlipEndInput(String(slipUsage.end));
    setSlipMsg(null);
    setIsEditingSlip(true);
  };

  const handleSaveSlip = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlipMsg(null);
    const start = Number.parseInt(slipStartInput, 10);
    const end = Number.parseInt(slipEndInput, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) {
      setSlipMsg({
        type: "err",
        text: "Rentang tidak valid. Pastikan nomor awal minimal 1 dan nomor akhir >= nomor awal.",
      });
      return;
    }

    setIsSavingSlip(true);
    try {
      const res = await saveSlipHonorariumRange({ start, end });
      if (!res.success) {
        setSlipMsg({ type: "err", text: res.error || "Gagal menyimpan rentang slip gaji." });
        return;
      }
      onSlipRangeSaved?.(res.range, res.usage);
      setIsEditingSlip(false);
      setSlipMsg({
        type: "ok",
        text: `Rentang nomor slip gaji diperbarui menjadi ${res.range.start}–${res.range.end} (${res.usage.remainingCount} slot tersedia).`,
      });
      router.refresh();
    } catch (err: unknown) {
      setSlipMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan rentang slip gaji.",
      });
    } finally {
      setIsSavingSlip(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    const start = Number.parseInt(startInput, 10);
    const end = Number.parseInt(endInput, 10);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) {
      setMsg({
        type: "err",
        text: "Rentang tidak valid. Pastikan nomor awal minimal 1 dan nomor akhir >= nomor awal.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveKwitansiBookingRange({ start, end });
      if (!res.success) {
        setMsg({ type: "err", text: res.error || "Gagal menyimpan rentang booking." });
        return;
      }
      onRangeSaved?.(res.range, res.usage);
      setIsEditing(false);
      setMsg({
        type: "ok",
        text: `Rentang nomor kwitansi diperbarui menjadi ${res.range.start}–${res.range.end} (${res.usage.remainingCount} slot tersedia).`,
      });
      router.refresh();
    } catch (err: unknown) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal menyimpan rentang booking.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handlePreviewReorder = async () => {
    setMsg(null);
    setIsPreviewingReorder(true);
    try {
      const res = await previewChronologicalKwitansiRenumber();
      if (!res.success) {
        setMsg({ type: "err", text: res.error || "Gagal memeriksa urutan kwitansi." });
        return;
      }
      if (res.totalInRange === 0) {
        setMsg({
          type: "ok",
          text: `Belum ada kwitansi pada rentang ${res.range.start}–${res.range.end} yang perlu diurutkan.`,
        });
        return;
      }
      if (res.alreadyOrdered || res.changes.length === 0) {
        setMsg({
          type: "ok",
          text: `Seluruh ${res.totalInRange} kwitansi pada rentang ${res.range.start}–${res.range.end} sudah berurutan sesuai tanggal.`,
        });
        return;
      }
      setReorderPreview({
        range: res.range,
        totalInRange: res.totalInRange,
        changes: res.changes,
      });
    } catch (err: unknown) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal memeriksa urutan kwitansi.",
      });
    } finally {
      setIsPreviewingReorder(false);
    }
  };

  const handleApplyReorder = async () => {
    setIsApplyingReorder(true);
    try {
      const res = await applyChronologicalKwitansiRenumber();
      if (!res.success) {
        setMsg({ type: "err", text: res.error || "Gagal merapikan urutan nomor kwitansi." });
        setReorderPreview(null);
        return;
      }
      setReorderPreview(null);
      onRangeSaved?.(res.range, res.usage);
      onRenumbered?.(res.changes, res.usage);
      setMsg({
        type: "ok",
        text:
          res.updatedCount > 0
            ? `Berhasil merapikan ${res.updatedCount} nomor kwitansi pada rentang ${res.range.start}–${res.range.end} sesuai urutan tanggal.`
            : "Seluruh nomor kwitansi sudah berurutan sesuai tanggal.",
      });
      router.refresh();
    } catch (err: unknown) {
      setMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Gagal merapikan urutan nomor kwitansi.",
      });
    } finally {
      setIsApplyingReorder(false);
    }
  };

  const slipPct = slipUsage
    ? slipUsage.capacity > 0
      ? Math.min(100, Math.round((slipUsage.usedCount / slipUsage.capacity) * 100))
      : 100
    : 0;
  const isSlipLow = slipUsage
    ? !slipUsage.isExhausted && slipUsage.remainingCount <= Math.max(3, Math.ceil(slipUsage.capacity * 0.15))
    : false;
  const nextSlipPreview = slipUsage
    ? slipUsage.nextSeq !== null
      ? formatSlipHonorariumNumber(
          slipUsage.nextSeq,
          resolveSlipMonthKeyFromSeq(slipUsage.nextSeq, slipUsage.start),
          "MTC"
        )
      : "KUOTA PENUH"
    : null;

  return (
    <>
      <div className={slipUsage ? "grid grid-cols-1 xl:grid-cols-2 gap-4" : ""}>
      <Card
        className={
          usage.isExhausted
            ? "border-rose-300 bg-rose-50/60"
            : isLow
              ? "border-amber-300 bg-amber-50/50"
              : "border-indigo-200 bg-indigo-50/40"
        }
      >
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  usage.isExhausted
                    ? "bg-rose-100 text-rose-700"
                    : isLow
                      ? "bg-amber-100 text-amber-700"
                      : "bg-indigo-100 text-indigo-700"
                }`}
              >
                {usage.isExhausted ? (
                  <AlertTriangle className="w-5 h-5" />
                ) : (
                  <Hash className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900">
                    Blok Nomor Booking Kwitansi: {usage.start} – {usage.end}
                  </h3>
                  <Badge
                    variant="outline"
                    className={
                      usage.isExhausted
                        ? "bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-bold"
                        : isLow
                          ? "bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold"
                          : "bg-indigo-100 text-indigo-800 border-indigo-200 text-[10px] font-bold"
                    }
                  >
                    {usage.isExhausted
                      ? "Kuota Penuh"
                      : `Sisa ${usage.remainingCount} / ${usage.capacity} slot`}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Format <span className="font-mono font-semibold text-slate-800">KWT.tahun.bulan.tanggal.nomor</span> · Terpakai{" "}
                  <span className="font-semibold text-slate-900">{usage.usedCount}</span> dari{" "}
                  <span className="font-semibold text-slate-900">{usage.capacity}</span> nomor · Nomor berikutnya:{" "}
                  <span
                    className={`font-mono font-bold ${
                      usage.isExhausted ? "text-rose-700" : "text-indigo-700"
                    }`}
                  >
                    {nextPreview}
                  </span>
                </p>
              </div>
            </div>

            {canManage && !isEditing && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isPreviewingReorder}
                  onClick={handlePreviewReorder}
                  className="bg-white text-xs gap-1.5 text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                  title="Urutkan ulang nomor kwitansi dalam rentang booking berdasarkan tanggal transaksi paling awal"
                >
                  {isPreviewingReorder ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowUpDown className="w-3.5 h-3.5" />
                  )}
                  <span>Rapikan Urutan Tanggal</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenEdit}
                  className="bg-white text-xs gap-1.5"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Ubah Rentang</span>
                </Button>
              </div>
            )}
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-white/80 border border-slate-200/80 rounded-full h-2 overflow-hidden">
            <div
              className={`h-2 rounded-full transition-all ${
                usage.isExhausted
                  ? "bg-rose-600"
                  : isLow
                    ? "bg-amber-500"
                    : "bg-indigo-600"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {usage.isExhausted && (
            <p className="text-xs font-medium text-rose-800">
              Generate kwitansi baru dihentikan sementara karena seluruh nomor pada rentang {usage.start}–{usage.end} sudah terpakai. Klik Ubah Rentang untuk memperluas blok nomor booking.
            </p>
          )}

          {isEditing && (
            <form
              onSubmit={handleSave}
              className="pt-2 border-t border-slate-200/80 flex flex-wrap items-end gap-3 text-xs"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nomor Awal</label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  required
                  value={startInput}
                  onChange={(e) => setStartInput(e.target.value)}
                  className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nomor Akhir</label>
                <input
                  type="number"
                  min={1}
                  max={99999}
                  required
                  value={endInput}
                  onChange={(e) => setEndInput(e.target.value)}
                  className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono font-bold"
                />
              </div>
              <div className="text-[11px] text-slate-500 pb-1.5">
                Total slot:{" "}
                <span className="font-bold text-slate-800">
                  {Math.max(
                    0,
                    (Number.parseInt(endInput, 10) || 0) - (Number.parseInt(startInput, 10) || 0) + 1
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5 ml-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditing(false)}
                  disabled={isSaving}
                  className="bg-white text-xs h-8"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Batal
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSaving}
                  className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs h-8"
                >
                  {isSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                  ) : (
                    <Check className="w-3.5 h-3.5 mr-1" />
                  )}
                  Simpan Rentang
                </Button>
              </div>
            </form>
          )}

          {msg && (
            <div
              className={`text-xs px-3 py-2 rounded-md border flex items-center justify-between ${
                msg.type === "ok"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-rose-50 text-rose-800 border-rose-200"
              }`}
            >
              <span>{msg.text}</span>
              <button type="button" onClick={() => setMsg(null)} className="ml-2 underline font-semibold">
                Tutup
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      {slipUsage && (
        <Card
          className={
            slipUsage.isExhausted
              ? "border-rose-300 bg-rose-50/60"
              : isSlipLow
                ? "border-amber-300 bg-amber-50/50"
                : "border-teal-200 bg-teal-50/40"
          }
        >
          <CardContent className="p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    slipUsage.isExhausted
                      ? "bg-rose-100 text-rose-700"
                      : isSlipLow
                        ? "bg-amber-100 text-amber-700"
                        : "bg-teal-100 text-teal-700"
                  }`}
                >
                  {slipUsage.isExhausted ? (
                    <AlertTriangle className="w-5 h-5" />
                  ) : (
                    <Hash className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-slate-900">
                      Blok Nomor Slip Gaji / Honorarium: {slipUsage.start} – {slipUsage.end}
                    </h3>
                    <Badge
                      variant="outline"
                      className={
                        slipUsage.isExhausted
                          ? "bg-rose-100 text-rose-800 border-rose-300 text-[10px] font-bold"
                          : isSlipLow
                            ? "bg-amber-100 text-amber-800 border-amber-300 text-[10px] font-bold"
                            : "bg-teal-100 text-teal-800 border-teal-200 text-[10px] font-bold"
                      }
                    >
                      {slipUsage.isExhausted
                        ? "Kuota Penuh"
                        : `Sisa ${slipUsage.remainingCount} / ${slipUsage.capacity} slot`}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Format <span className="font-mono font-semibold text-slate-800">NNN/SH-SNT/MTC/ROMAWI/TAHUN</span> · Terpakai{" "}
                    <span className="font-semibold text-slate-900">{slipUsage.usedCount}</span> dari{" "}
                    <span className="font-semibold text-slate-900">{slipUsage.capacity}</span> nomor · Berikutnya:{" "}
                    <span
                      className={`font-mono font-bold ${
                        slipUsage.isExhausted ? "text-rose-700" : "text-teal-700"
                      }`}
                    >
                      {nextSlipPreview}
                    </span>
                  </p>
                </div>
              </div>

              {canManage && !isEditingSlip && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleOpenSlipEdit}
                    className="bg-white text-xs gap-1.5"
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Ubah Rentang</span>
                  </Button>
                </div>
              )}
            </div>

            <div className="w-full bg-white/80 border border-slate-200/80 rounded-full h-2 overflow-hidden">
              <div
                className={`h-2 rounded-full transition-all ${
                  slipUsage.isExhausted
                    ? "bg-rose-600"
                    : isSlipLow
                      ? "bg-amber-500"
                      : "bg-teal-600"
                }`}
                style={{ width: `${slipPct}%` }}
              />
            </div>

            {isEditingSlip && (
              <form
                onSubmit={handleSaveSlip}
                className="pt-2 border-t border-slate-200/80 flex flex-wrap items-end gap-3 text-xs"
              >
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nomor Awal</label>
                  <input
                    type="number"
                    min={1}
                    max={99999}
                    required
                    value={slipStartInput}
                    onChange={(e) => setSlipStartInput(e.target.value)}
                    className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Nomor Akhir</label>
                  <input
                    type="number"
                    min={1}
                    max={99999}
                    required
                    value={slipEndInput}
                    onChange={(e) => setSlipEndInput(e.target.value)}
                    className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-md font-mono font-bold"
                  />
                </div>
                <div className="text-[11px] text-slate-500 pb-1.5">
                  Total slot:{" "}
                  <span className="font-bold text-slate-800">
                    {Math.max(
                      0,
                      (Number.parseInt(slipEndInput, 10) || 0) - (Number.parseInt(slipStartInput, 10) || 0) + 1
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 ml-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsEditingSlip(false)}
                    disabled={isSavingSlip}
                    className="bg-white text-xs h-8"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Batal
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSavingSlip}
                    className="bg-teal-700 hover:bg-teal-800 text-white text-xs h-8"
                  >
                    {isSavingSlip ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />
                    ) : (
                      <Check className="w-3.5 h-3.5 mr-1" />
                    )}
                    Simpan Rentang
                  </Button>
                </div>
              </form>
            )}

            {slipMsg && (
              <div
                className={`text-xs px-3 py-2 rounded-md border flex items-center justify-between ${
                  slipMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
              >
                <span>{slipMsg.text}</span>
                <button type="button" onClick={() => setSlipMsg(null)} className="ml-2 underline font-semibold">
                  Tutup
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
      </div>

      {/* Modal Pratinjau Rapikan Urutan Tanggal */}
      {reorderPreview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b bg-slate-50 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Pratinjau Rapikan Urutan Nomor Kwitansi ({reorderPreview.range.start}–{reorderPreview.range.end})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {reorderPreview.changes.length} dari {reorderPreview.totalInRange} kwitansi pada rentang booking akan disesuaikan agar urut dari tanggal paling awal.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReorderPreview(null)}
                disabled={isApplyingReorder}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                <span>
                  Pastikan kwitansi di bawah ini belum dicetak dan ditandatangani fisik sebelum mengubah nomornya. Kwitansi lama di luar rentang {reorderPreview.range.start}–{reorderPreview.range.end} tidak akan tersentuh.
                </span>
              </div>

              <div className="overflow-x-auto border rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase border-b text-[10px]">
                    <tr>
                      <th className="px-3 py-2 w-24">Tanggal</th>
                      <th className="px-3 py-2">Perihal / Uraian</th>
                      <th className="px-3 py-2 w-40">Nomor Lama</th>
                      <th className="px-2 py-2 w-6 text-center"></th>
                      <th className="px-3 py-2 w-40">Nomor Baru</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {reorderPreview.changes.map((ch) => (
                      <tr key={ch.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">
                          {ch.tanggal}
                        </td>
                        <td className="px-3 py-2 text-slate-800">{ch.perihal}</td>
                        <td className="px-3 py-2 font-mono text-rose-600 line-through whitespace-nowrap">
                          {ch.oldNoKwitansi}
                        </td>
                        <td className="px-2 py-2 text-center text-slate-400">
                          <ArrowRight className="w-3.5 h-3.5 inline" />
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {ch.newNoKwitansi}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3 border-t bg-slate-50 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isApplyingReorder}
                onClick={() => setReorderPreview(null)}
                className="bg-white text-xs"
              >
                Batal
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isApplyingReorder}
                onClick={handleApplyReorder}
                className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs gap-1.5"
              >
                {isApplyingReorder ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Terapkan {reorderPreview.changes.length} Perubahan</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
