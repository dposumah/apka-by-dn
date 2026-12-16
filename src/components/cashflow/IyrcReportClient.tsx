"use client";

import { useMemo, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import {
  Printer,
  Download,
  Share2,
  Check,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { formatCurrency, formatCompactRupiah } from "@/lib/format";
import {
  IYRC_INFO,
  IYRC_PROGRAM_OPTIONS,
  IYRC_SCOPE_OPTIONS,
  type IyrcScopeFilter,
  computeIyrcLedgerSummary,
  filterIyrcProgramsByScope,
  filterIyrcTransactionsByScope,
} from "@/lib/iyrc-utils";
import type { CashflowTxRecord } from "@/components/cashflow/MarkPaidModal";

interface IyrcReportClientProps {
  initialTransactions: CashflowTxRecord[];
}

const PROGRAM_LABEL_MAP = new Map<string, string>(
  IYRC_PROGRAM_OPTIONS.map((p) => [p.key, p.shortLabel])
);

export default function IyrcReportClient({
  initialTransactions,
}: IyrcReportClientProps) {
  const [scope, setScope] = useState<IyrcScopeFilter>("ALL");
  const [selectedMonth, setSelectedMonth] = useState<string>("ALL");
  const [copiedWa, setCopiedWa] = useState(false);
  const [collapsedPos, setCollapsedPos] = useState<Record<string, boolean>>({});

  const scopeMeta = useMemo(
    () => IYRC_SCOPE_OPTIONS.find((s) => s.key === scope) || IYRC_SCOPE_OPTIONS[0],
    [scope]
  );

  const scopeFilteredTransactions = useMemo(
    () => filterIyrcTransactionsByScope(initialTransactions, scope),
    [initialTransactions, scope]
  );

  // Daftar bulan unik dari data transaksi sesuai cakupan aktif
  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    for (const tx of scopeFilteredTransactions) {
      const d = new Date(tx.date);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (!map.has(key)) {
        map.set(
          key,
          d.toLocaleDateString("id-ID", { month: "long", year: "numeric" })
        );
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [scopeFilteredTransactions]);

  const scopedTransactions = useMemo(() => {
    if (selectedMonth === "ALL") return scopeFilteredTransactions;
    return scopeFilteredTransactions.filter((tx) => {
      const d = new Date(tx.date);
      if (Number.isNaN(d.getTime())) return false;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return key === selectedMonth;
    });
  }, [scopeFilteredTransactions, selectedMonth]);

  const ledger = useMemo(
    () => computeIyrcLedgerSummary(scopedTransactions),
    [scopedTransactions]
  );

  const visiblePrograms = useMemo(
    () => filterIyrcProgramsByScope(ledger.byProgram, scope),
    [ledger.byProgram, scope]
  );

  const incomeRows = useMemo(
    () =>
      scopedTransactions
        .filter((t) => t.type === "INCOME")
        .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)),
    [scopedTransactions]
  );

  const periodLabel = useMemo(() => {
    if (selectedMonth === "ALL") return "Kumulatif Seluruh Kegiatan";
    return availableMonths.find(([k]) => k === selectedMonth)?.[1] || selectedMonth;
  }, [selectedMonth, availableMonths]);

  const togglePos = (key: string) => {
    setCollapsedPos((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyWhatsApp = async () => {
    const lines: string[] = [
      `*${scopeMeta.reportTitle}*`,
      `Cakupan: ${scopeMeta.label}`,
      `Periode: ${periodLabel}`,
      ``,
      `*RINGKASAN UTAMA*`,
      `• Total Pendapatan: ${formatCurrency(ledger.totalIncome)} (${ledger.incomeCount} transaksi)`,
      `• Total Pengeluaran: ${formatCurrency(ledger.totalExpense)} (${ledger.expenseCount} transaksi)`,
      `• *Laba Bersih: ${formatCurrency(ledger.projectedProfit)} (Margin ${ledger.projectedMarginPct.toFixed(1)}%)*`,
      ``,
      `*RINCIAN PENGELUARAN PER POS*`,
      ...ledger.byBudgetPos
        .filter((p) => p.total > 0)
        .map(
          (p) => `• ${p.code} ${p.shortLabel}: ${formatCurrency(p.total)} (${p.sharePct.toFixed(1)}%)`
        ),
      ``,
      `*KEUNTUNGAN PER PROGRAM*`,
      ...visiblePrograms.map(
        (p) =>
          `• ${p.shortLabel}: ${formatCurrency(p.profit)}${
            p.marginPct !== null ? ` (${p.marginPct.toFixed(1)}%)` : ""
          }`
      ),
    ];

    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopiedWa(true);
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      alert("Gagal menyalin ringkasan ke clipboard.");
    }
  };

  const handleExportDetailCsv = () => {
    const rows: Array<Array<string | number>> = [
      [scopeMeta.reportTitle, periodLabel, scopeMeta.label, "", "", ""],
      [],
      ["RINGKASAN EKSEKUTIF", "Nominal (IDR)", "Keterangan", "", "", ""],
      ["Total Pendapatan", ledger.totalIncome, `${ledger.incomeCount} transaksi`, "", "", ""],
      ["Total Pengeluaran", ledger.totalExpense, `${ledger.expenseCount} transaksi`, "", "", ""],
      [
        "Laba / (Rugi) Bersih",
        ledger.projectedProfit,
        `Margin ${ledger.projectedMarginPct.toFixed(2)}%`,
        "",
        "",
        "",
      ],
      [],
      ["RINCIAN PENDAPATAN", "Tanggal", "Program", "Referensi", "Status", "Nominal (IDR)"],
      ...incomeRows.map((tx) => [
        tx.description,
        new Date(tx.date).toISOString().split("T")[0],
        tx.iyrcProgram || "-",
        tx.invoiceNumber || "-",
        tx.status === "COMPLETED" ? "Lunas" : "Pending",
        tx.amount,
      ]),
      [],
      ["RINCIAN PENGELUARAN PER POS", "Jumlah Trx", "Porsi (%)", "Lunas (IDR)", "Pending (IDR)", "Total (IDR)"],
      ...ledger.byBudgetPos.map((p) => [
        `${p.code} - ${p.label}`,
        p.txCount,
        `${p.sharePct.toFixed(1)}%`,
        p.completed,
        p.pending,
        p.total,
      ]),
      [],
      ["KEUNTUNGAN PER PROGRAM", "Pendapatan (IDR)", "Pengeluaran (IDR)", "Laba / (Rugi) (IDR)", "Margin (%)", "Jumlah Trx"],
      ...visiblePrograms.map((p) => [
        p.label,
        p.incomeTotal,
        p.expenseTotal,
        p.profit,
        p.marginPct !== null ? `${p.marginPct.toFixed(1)}%` : "-",
        p.txCount,
      ]),
      [],
      ["DETAIL SELURUH PENGELUARAN", "Tanggal", "Pos", "Program", "Vendor / Referensi", "Nominal (IDR)"],
      ...ledger.byBudgetPos.flatMap((pos) =>
        pos.items.map((tx) => [
          tx.description,
          new Date(tx.date).toISOString().split("T")[0],
          `${pos.code} ${pos.shortLabel}`,
          tx.iyrcProgram || "-",
          tx.vendorName || tx.invoiceNumber || "-",
          tx.amount,
        ])
      ),
    ];

    const escapeCsv = (val: string | number) => {
      const str = String(val ?? "");
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const csv = "\uFEFF" + rows.map((r) => r.map(escapeCsv).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Laporan_Detail_IYRC_2026_${scope}_${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar Aksi Laporan (No Print) */}
      <div className="no-print bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
              Laporan Detail &amp; Cetak IYRC China 2026
            </h1>
            <p className="text-sm text-slate-600">
              Pilih cakupan Semua IYRC, Tunas Bangsa, atau Gretha untuk melihat dan mencetak laporan terpisah.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm font-medium text-slate-800 cursor-pointer"
              aria-label="Pilih periode laporan"
            >
              <option value="ALL">Semua Periode (Kumulatif)</option>
              {availableMonths.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              {copiedWa ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" />
                  Tersalin
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4 text-teal-700" />
                  Salin WA
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportDetailCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Export CSV
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              Cetak / PDF
            </button>
          </div>
        </div>

        {/* Scope Switcher */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium">
            {IYRC_SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setScope(opt.key);
                  setSelectedMonth("ALL");
                }}
                className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                  scope === opt.key
                    ? "bg-white text-slate-900 shadow-2xs font-semibold"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
          <span className="text-xs text-slate-500">
            Cakupan aktif: <strong className="text-slate-800">{scopeMeta.label}</strong>
          </span>
        </div>
      </div>

      {/* KOP RESMI KHUSUS SAAT CETAK / PDF */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              PT Jully Tjindrawan Robotik (Robotic Explorer)
            </h1>
            <p className="text-xs text-slate-600">{IYRC_INFO.kopSurat.alamat}</p>
            <p className="text-xs text-slate-600">
              {IYRC_INFO.kopSurat.email} · {IYRC_INFO.kopSurat.telepon}
            </p>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold text-slate-900">
              {scopeMeta.reportTitle}
            </div>
            <div className="text-xs text-slate-600">Periode: {periodLabel}</div>
            <div className="text-xs text-slate-500">
              Dicetak:{" "}
              {new Date().toLocaleDateString("id-ID", {
                day: "2-digit",
                month: "long",
                year: "numeric",
              })}
            </div>
          </div>
        </div>
      </div>

      {/* BAGIAN A: RINGKASAN EKSEKUTIF LABA RUGI */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden print-break-inside-avoid">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            A. Ringkasan Eksekutif Laba Rugi · {scopeMeta.shortLabel} ({periodLabel})
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {ledger.totalCount} transaksi
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          <div className="p-4">
            <div className="text-xs text-slate-500">Total Pendapatan</div>
            <div className="text-lg font-semibold text-emerald-700 tabular-nums mt-1">
              {formatCurrency(ledger.totalIncome)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Total Pengeluaran</div>
            <div className="text-lg font-semibold text-rose-700 tabular-nums mt-1">
              {formatCurrency(ledger.totalExpense)}
            </div>
          </div>
          <div className="p-4 bg-slate-50/50">
            <div className="text-xs text-slate-500">Laba Bersih</div>
            <div
              className={`text-lg font-semibold tabular-nums mt-1 ${
                ledger.projectedProfit >= 0 ? "text-slate-900" : "text-rose-700"
              }`}
            >
              {formatCurrency(ledger.projectedProfit)}
            </div>
          </div>
          <div className="p-4">
            <div className="text-xs text-slate-500">Margin Keuntungan</div>
            <div className="text-lg font-semibold text-teal-800 tabular-nums mt-1">
              {ledger.projectedMarginPct.toFixed(1)}%
            </div>
          </div>
        </div>
      </section>

      {/* BAGIAN B: RINCIAN PENDAPATAN */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden print-break-inside-avoid">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            B. Rincian Pendapatan ({incomeRows.length} item)
          </h2>
          <span className="text-sm font-semibold text-emerald-700 tabular-nums">
            {formatCurrency(ledger.totalIncome)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50/70 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-2.5 text-left">Tanggal</th>
                <th className="px-4 py-2.5 text-left">Sumber Pendapatan</th>
                <th className="px-3 py-2.5 text-left">Program</th>
                <th className="px-3 py-2.5 text-right">Kontribusi</th>
                <th className="px-4 py-2.5 text-right">Nominal (IDR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {incomeRows.map((tx) => {
                const share =
                  ledger.totalIncome > 0
                    ? ((Number(tx.amount) || 0) / ledger.totalIncome) * 100
                    : 0;
                return (
                  <tr key={tx.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-600 tabular-nums">
                      {new Date(tx.date).toLocaleDateString("id-ID", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{tx.description}</div>
                      {tx.invoiceNumber && (
                        <div className="text-[11px] text-slate-500 font-mono">
                          {tx.invoiceNumber}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                      {tx.iyrcProgram
                        ? PROGRAM_LABEL_MAP.get(tx.iyrcProgram) || tx.iyrcProgram
                        : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">
                      {share.toFixed(1)}%
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.amount)}
                    </td>
                  </tr>
                );
              })}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td colSpan={3} className="px-4 py-2.5">
                  Total Pendapatan
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums">100,0%</td>
                <td className="px-4 py-2.5 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(ledger.totalIncome)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* BAGIAN C: RINCIAN PENGELUARAN DETAIL PER POS */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            C. Rincian Pengeluaran Detail per Pos ({ledger.expenseCount} item)
          </h2>
          <span className="text-sm font-semibold text-rose-700 tabular-nums">
            {formatCurrency(ledger.totalExpense)}
          </span>
        </div>

        <div className="divide-y divide-slate-200">
          {ledger.byBudgetPos.map((pos) => {
            const isCollapsed = Boolean(collapsedPos[pos.key]);
            return (
              <div key={pos.key} className="print-break-inside-avoid">
                <button
                  type="button"
                  onClick={() => togglePos(pos.key)}
                  className="w-full px-5 py-3 bg-slate-50/50 hover:bg-slate-100/70 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="no-print text-slate-400">
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </span>
                    <div>
                      <span className="text-xs font-semibold text-slate-900">
                        {pos.code} · {pos.label}
                      </span>
                      <span className="text-[11px] text-slate-500 ml-2 tabular-nums">
                        ({pos.txCount} item · {pos.sharePct.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                    {formatCurrency(pos.total)}
                  </span>
                </button>

                <div className={isCollapsed ? "hidden print:block" : "block"}>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-100 text-xs">
                      <tbody className="divide-y divide-slate-100">
                        {pos.items.length === 0 ? (
                          <tr>
                            <td className="px-5 py-2.5 text-slate-400 italic" colSpan={4}>
                              Tidak ada pengeluaran pada pos ini untuk periode terpilih.
                            </td>
                          </tr>
                        ) : (
                          pos.items.map((tx) => (
                            <tr key={tx.id} className="hover:bg-slate-50/50">
                              <td className="px-5 py-2 whitespace-nowrap text-slate-500 tabular-nums w-28">
                                {new Date(tx.date).toLocaleDateString("id-ID", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })}
                              </td>
                              <td className="px-3 py-2 text-slate-800">{tx.description}</td>
                              <td className="px-3 py-2 whitespace-nowrap text-slate-600 w-32">
                                {tx.iyrcProgram
                                  ? PROGRAM_LABEL_MAP.get(tx.iyrcProgram) || tx.iyrcProgram
                                  : "-"}
                              </td>
                              <td className="px-5 py-2 text-right font-medium text-slate-900 tabular-nums whitespace-nowrap w-36">
                                {formatCurrency(tx.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* BAGIAN D: ANALISIS LABA RUGI PER PROGRAM */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden print-break-inside-avoid">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            D. Analisis Keuntungan per Program
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50/70 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-2.5 text-left">Program</th>
                <th className="px-3 py-2.5 text-right">Pendapatan</th>
                <th className="px-3 py-2.5 text-right">Pengeluaran</th>
                <th className="px-3 py-2.5 text-right">Laba / Rugi</th>
                <th className="px-4 py-2.5 text-right">Margin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiblePrograms.map((p) => (
                <tr key={p.program}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{p.label}</div>
                    <div className="text-[11px] text-slate-500">{p.allocationNote}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                    {p.incomeTotal > 0 ? formatCurrency(p.incomeTotal) : "-"}
                  </td>
                  <td className="px-3 py-2.5 text-right text-rose-700 font-medium tabular-nums whitespace-nowrap">
                    {formatCurrency(p.expenseTotal)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                      p.profit >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {formatCurrency(p.profit)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {p.marginPct !== null ? `${p.marginPct.toFixed(1)}%` : "-"}
                  </td>
                </tr>
              ))}
              {ledger.unallocated.txCount > 0 && (
                <tr className="bg-slate-50/50">
                  <td className="px-4 py-2.5 text-slate-600 italic">
                    Belum Dialokasikan ke Program ({ledger.unallocated.txCount} item)
                  </td>
                  <td className="px-3 py-2.5 text-right text-emerald-700 tabular-nums">
                    {ledger.unallocated.income > 0
                      ? formatCurrency(ledger.unallocated.income)
                      : "-"}
                  </td>
                  <td className="px-3 py-2.5 text-right text-rose-700 tabular-nums">
                    {ledger.unallocated.expense > 0
                      ? formatCurrency(ledger.unallocated.expense)
                      : "-"}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                    {formatCurrency(ledger.unallocated.profit)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-slate-400">-</td>
                </tr>
              )}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td className="px-4 py-3">Total Gabungan</td>
                <td className="px-3 py-3 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(ledger.totalIncome)}
                </td>
                <td className="px-3 py-3 text-right text-rose-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(ledger.totalExpense)}
                </td>
                <td
                  className={`px-3 py-3 text-right tabular-nums whitespace-nowrap ${
                    ledger.projectedProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {formatCurrency(ledger.projectedProfit)}
                </td>
                <td className="px-4 py-3 text-right text-teal-800 tabular-nums">
                  {ledger.projectedMarginPct.toFixed(1)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* BAGIAN E: REKAP ARUS KAS BULANAN */}
      {ledger.byMonth.length > 0 && (
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden print-break-inside-avoid">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              E. Rekapitulasi Arus Kas per Bulan
            </h2>
          </div>

          <div className="no-print p-5 border-b border-slate-200">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={ledger.byMonth}
                  margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#334155" }} />
                  <YAxis
                    tickFormatter={(v) => formatCompactRupiah(Number(v))}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [
                      formatCurrency(Number(value) || 0),
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: "8px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar
                    dataKey="income"
                    name="Pendapatan"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="expense"
                    name="Pengeluaran"
                    fill="#be123c"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50/70 text-slate-600 font-medium">
                <tr>
                  <th className="px-4 py-2.5 text-left">Bulan</th>
                  <th className="px-3 py-2.5 text-center">Transaksi</th>
                  <th className="px-3 py-2.5 text-right">Pendapatan</th>
                  <th className="px-3 py-2.5 text-right">Pengeluaran</th>
                  <th className="px-4 py-2.5 text-right">Selisih Bersih</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.byMonth.map((m) => (
                  <tr key={m.monthKey}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">{m.label}</td>
                    <td className="px-3 py-2.5 text-center text-slate-600 tabular-nums">
                      {m.txCount}
                    </td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 font-medium tabular-nums">
                      {m.income > 0 ? formatCurrency(m.income) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-rose-700 font-medium tabular-nums">
                      {m.expense > 0 ? formatCurrency(m.expense) : "-"}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-semibold tabular-nums ${
                        m.profit >= 0 ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {formatCurrency(m.profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* BLOK TANDA TANGAN (KHUSUS CETAK) */}
      <div className="hidden print:grid grid-cols-2 gap-12 pt-10 text-xs text-slate-800 print-break-inside-avoid">
        <div className="text-center space-y-16">
          <div className="font-medium">Disusun Oleh,</div>
          <div>
            <div className="font-bold underline">{IYRC_INFO.preparedBy.nama}</div>
            <div className="text-slate-600">{IYRC_INFO.preparedBy.jabatan}</div>
          </div>
        </div>
        <div className="text-center space-y-16">
          <div className="font-medium">Menyetujui,</div>
          <div>
            <div className="font-bold underline">{IYRC_INFO.approvedBy.nama}</div>
            <div className="text-slate-600">{IYRC_INFO.approvedBy.jabatan}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
