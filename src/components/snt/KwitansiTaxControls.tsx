"use client";

import React from "react";
import type {
  KwitansiPphType,
  KwitansiPpnBasis,
  KwitansiTaxConfig,
  KwitansiTaxMode,
} from "@/lib/snt-brand-kop";

const PPH_OPTIONS: Array<{ value: KwitansiPphType; label: string; defaultPct: number }> = [
  { value: "NONE", label: "Tanpa PPh", defaultPct: 0 },
  { value: "PPH21", label: "PPh 21 (Honor/Orang Pribadi)", defaultPct: 5 },
  { value: "PPH22", label: "PPh 22 (Barang)", defaultPct: 1.5 },
  { value: "PPH23", label: "PPh 23 (Jasa/Sewa Alat)", defaultPct: 2 },
  { value: "PPH4_2", label: "PPh 4(2) (Sewa Bangunan)", defaultPct: 10 },
];

export interface KwitansiTaxControlsProps {
  title?: string;
  value: KwitansiTaxConfig;
  onChange: (next: KwitansiTaxConfig) => void;
  compact?: boolean;
  syncAction?: {
    recordedCount: number;
    isSyncing: boolean;
    onSync: () => void;
  };
}

export function KwitansiTaxControls({
  title = "Pengaturan Pajak Kwitansi",
  value,
  onChange,
  compact = false,
  syncAction,
}: KwitansiTaxControlsProps) {
  const mode: KwitansiTaxMode =
    value.taxMode === "WITH_TAX" || value.taxMode === "NON_TAX"
      ? value.taxMode
      : (Number(value.ppnPct) || 0) > 0 || (value.pphType && value.pphType !== "NONE" && (Number(value.pphPct) || 0) > 0)
        ? "WITH_TAX"
        : "NON_TAX";
  const ppnPct = Number(value.ppnPct) || 0;
  const ppnBasis: KwitansiPpnBasis = value.ppnBasis === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE";
  const pphType: KwitansiPphType = value.pphType || "NONE";
  const pphPct = Number(value.pphPct) || 0;

  const patch = (partial: Partial<KwitansiTaxConfig>) => {
    onChange({
      taxMode: mode,
      ppnPct,
      ppnBasis,
      pphType,
      pphPct,
      ...partial,
    });
  };

  return (
    <div
      className={`rounded-lg border border-teal-200 bg-teal-50/40 ${
        compact ? "p-2.5 space-y-2" : "p-3 space-y-2.5"
      } text-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-teal-950">{title}</span>
          <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "NON_TAX" as const, label: "Tanpa Pajak" },
              { key: "WITH_TAX" as const, label: "Dengan Pajak" },
            ] as const
          ).map((opt) => {
            const active = mode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => patch({ taxMode: opt.key })}
                className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                  active
                    ? opt.key === "WITH_TAX"
                      ? "bg-teal-700 text-white border-teal-800 shadow-xs"
                      : "bg-slate-800 text-white border-slate-900 shadow-xs"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
          {syncAction && syncAction.recordedCount > 0 && (
            <button
              type="button"
              disabled={syncAction.isSyncing}
              onClick={syncAction.onSync}
              className="px-2.5 py-1 rounded-md border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors disabled:opacity-50"
              title="Terapkan tarif pajak ini ke transaksi SPJ yang sudah tercatat pada BKU & Rekap Pajak"
            >
              {syncAction.isSyncing
                ? "Menyinkronkan..."
                : `Terapkan ke BKU (${syncAction.recordedCount} SPJ)`}
            </button>
          )}
        </div>
      </div>

      {mode === "NON_TAX" ? (
        <p className="text-[11px] text-slate-600">
          Kwitansi dicetak bersih tanpa baris Subtotal, PPN, maupun potongan PPh (hanya tampil nominal dan Total Pembayaran).
        </p>
      ) : (
        <>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">PPN (%)</label>
            <div className="flex items-center gap-1">
              <select
                value={ppnPct === 0 || ppnPct === 11 ? String(ppnPct) : "CUSTOM"}
                onChange={(e) => {
                  if (e.target.value === "CUSTOM") return;
                  patch({ taxMode: "WITH_TAX", ppnPct: Number(e.target.value) || 0 });
                }}
                className="flex-1 h-8 px-2 rounded border border-slate-200 bg-white text-xs font-semibold"
              >
                <option value="0">0% (Tanpa PPN)</option>
                <option value="11">11% (PPN)</option>
                {ppnPct !== 0 && ppnPct !== 11 && <option value="CUSTOM">{ppnPct}%</option>}
              </select>
              <input
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={ppnPct}
                onChange={(e) =>
                  patch({ taxMode: "WITH_TAX", ppnPct: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-14 h-8 px-1.5 rounded border border-slate-200 bg-white text-right text-xs"
                title="Tarif PPN (%)"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Basis Hitung PPN</label>
            <select
              value={ppnBasis}
              disabled={ppnPct <= 0}
              onChange={(e) =>
                patch({
                  taxMode: "WITH_TAX",
                  ppnBasis: e.target.value === "INCLUSIVE" ? "INCLUSIVE" : "EXCLUSIVE",
                })
              }
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs disabled:opacity-50"
            >
              <option value="EXCLUSIVE">Tambah di Atas Subtotal</option>
              <option value="INCLUSIVE">Inklusif (DPP 100/111)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Potongan PPh</label>
            <select
              value={pphType}
              onChange={(e) => {
                const nextType = e.target.value as KwitansiPphType;
                const opt = PPH_OPTIONS.find((o) => o.value === nextType);
                patch({
                  taxMode: "WITH_TAX",
                  pphType: nextType,
                  pphPct: nextType === "NONE" ? 0 : pphPct > 0 ? pphPct : opt?.defaultPct || 0,
                });
              }}
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-xs font-semibold"
            >
              {PPH_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Tarif PPh (%)</label>
            <input
              type="number"
              min={0}
              max={100}
              step="0.5"
              disabled={pphType === "NONE"}
              value={pphType === "NONE" ? 0 : pphPct}
              onChange={(e) =>
                patch({ taxMode: "WITH_TAX", pphPct: Math.max(0, Number(e.target.value) || 0) })
              }
              placeholder="0"
              className="w-full h-8 px-2 rounded border border-slate-200 bg-white text-right text-xs disabled:opacity-50"
            />
          </div>
        </div>
        <p className="text-[11px] text-teal-900">
          Otomatis tersinkron ke BKU (baris potong pajak PJK P) dan Rekap Pajak saat klik + SPJ, Masuk Semua SPJ, Simpan Draft, atau tombol Terapkan ke BKU.
        </p>
        </>
      )}
    </div>
  );
}
