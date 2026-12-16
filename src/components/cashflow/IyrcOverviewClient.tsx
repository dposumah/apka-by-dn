"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  Legend,
} from "recharts";
import {
  Plus,
  Sparkles,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Landmark,
  FileText,
  BookOpen,
  AlertTriangle,
  X,
  CheckCircle2,
  Clock,
  ChevronRight,
} from "lucide-react";
import { formatCurrency, formatCompactRupiah } from "@/lib/format";
import {
  IYRC_PNL_VERSION,
  IYRC_PROGRAM_OPTIONS,
  IYRC_EXPENSE_BUDGET_POSITIONS,
  IYRC_SCOPE_OPTIONS,
  type IyrcScopeFilter,
  computeIyrcLedgerSummary,
  filterIyrcProgramsByScope,
  filterIyrcTransactionsByScope,
} from "@/lib/iyrc-utils";
import { resyncIyrcCashflowAndJournals } from "@/actions/iyrc";
import TransactionForm from "@/components/cashflow/TransactionForm";
import MarkPaidModal, {
  CashflowCoaOption,
  CashflowTxRecord,
} from "@/components/cashflow/MarkPaidModal";

interface CashflowProjectOption {
  id: string;
  name: string;
  description?: string | null;
}

interface IyrcOverviewClientProps {
  iyrcProject: CashflowProjectOption | null;
  initialTransactions: CashflowTxRecord[];
  coaAccounts: CashflowCoaOption[];
}

const POS_BAR_COLORS = ["#0f766e", "#0d9488", "#0284c7", "#d97706", "#be123c"];

const PROGRAM_LABEL_MAP = new Map<string, string>(
  IYRC_PROGRAM_OPTIONS.map((p) => [p.key, p.shortLabel])
);

const POS_LABEL_MAP = new Map<string, string>(
  IYRC_EXPENSE_BUDGET_POSITIONS.map((p) => [p.key, `${p.code} ${p.shortLabel}`])
);

export default function IyrcOverviewClient({
  iyrcProject,
  initialTransactions,
  coaAccounts,
}: IyrcOverviewClientProps) {
  const router = useRouter();
  const [scope, setScope] = useState<IyrcScopeFilter>("ALL");
  const [showFormModal, setShowFormModal] = useState(false);
  const [autoOpenScanner, setAutoOpenScanner] = useState(false);
  const [defaultType, setDefaultType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [defaultBudgetPos, setDefaultBudgetPos] = useState("");
  const [defaultProgram, setDefaultProgram] = useState("");
  const [markPaidTx, setMarkPaidTx] = useState<CashflowTxRecord | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const projectsList = useMemo(
    () => (iyrcProject ? [iyrcProject] : []),
    [iyrcProject]
  );

  const scopedTransactions = useMemo(
    () => filterIyrcTransactionsByScope(initialTransactions, scope),
    [initialTransactions, scope]
  );

  const ledger = useMemo(
    () => computeIyrcLedgerSummary(scopedTransactions),
    [scopedTransactions]
  );

  const visiblePrograms = useMemo(
    () => filterIyrcProgramsByScope(ledger.byProgram, scope),
    [ledger.byProgram, scope]
  );

  const scopeDefaultProgram =
    scope === "TUNAS_BANGSA"
      ? "TUNAS_BANGSA"
      : scope === "GRETHA"
      ? "GRETHA"
      : "";

  const posChartData = useMemo(
    () =>
      ledger.byBudgetPos.map((pos, idx) => ({
        name: pos.shortLabel,
        code: pos.code,
        amount: pos.total,
        sharePct: pos.sharePct,
        color: POS_BAR_COLORS[idx % POS_BAR_COLORS.length],
      })),
    [ledger.byBudgetPos]
  );

  const programChartData = useMemo(
    () =>
      visiblePrograms.map((p) => ({
        name: p.shortLabel,
        Pendapatan: p.incomeTotal,
        Pengeluaran: p.expenseTotal,
        Laba: p.profit,
      })),
    [visiblePrograms]
  );

  const recentTransactions = useMemo(
    () => scopedTransactions.slice(0, 8),
    [scopedTransactions]
  );

  const openQuickInput = (
    type: "INCOME" | "EXPENSE",
    budgetPos = "",
    program = "",
    scanMode = false
  ) => {
    setDefaultType(type);
    setDefaultBudgetPos(budgetPos);
    setDefaultProgram(program);
    setAutoOpenScanner(scanMode);
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setAutoOpenScanner(false);
    setDefaultBudgetPos("");
    setDefaultProgram("");
  };

  const handleResync = async () => {
    setIsSyncing(true);
    try {
      const res = await resyncIyrcCashflowAndJournals();
      if (!res.success) {
        alert("Sinkronisasi gagal: " + res.error);
        return;
      }
      router.refresh();
    } finally {
      setIsSyncing(false);
    }
  };

  const costRatioClamped = Math.min(100, Math.max(0, ledger.expenseRatioPct));
  const profitRatioClamped = Math.max(0, 100 - costRatioClamped);

  return (
    <div className="space-y-6">
      {/* ==================== MASTHEAD POSISI KEUNTUNGAN & AKSI INPUT ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 font-medium text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-0.5 rounded-md">
                Basis data: {IYRC_PNL_VERSION}
              </span>
              <span className="inline-flex items-center gap-1 text-slate-600">
                <Landmark className="h-3.5 w-3.5 text-teal-700" />
                Jurnal Umum {ledger.syncedJournalCount}/{ledger.completedCount} lunas
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
              Keuangan &amp; Keuntungan IYRC China 2026
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              Seluruh angka dihitung langsung dari transaksi IYRC yang tercatat. Tambah pemasukan atau pengeluaran baru untuk memperbarui laba dan laporan secara otomatis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                openQuickInput(
                  "EXPENSE",
                  "TAMBAHAN",
                  scopeDefaultProgram || "STAF_RE",
                  false
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Catat Pengeluaran
            </button>
            <button
              type="button"
              onClick={() =>
                openQuickInput(
                  "INCOME",
                  "",
                  scopeDefaultProgram || "SNT",
                  false
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Catat Pemasukan
            </button>
            <button
              type="button"
              onClick={() =>
                openQuickInput(
                  "EXPENSE",
                  "",
                  scopeDefaultProgram,
                  true
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-teal-700" />
              Scan PDF
            </button>
            <button
              type="button"
              onClick={handleResync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer disabled:opacity-50"
              title="Sinkronkan ulang realisasi Google Sheet dan Jurnal Umum"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Sinkron</span>
            </button>
          </div>
        </div>

        {/* Scope Switcher: Semua IYRC | Tanpa Tunas Bangsa | Khusus Tunas Bangsa */}
        <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-200/70 p-1 rounded-lg text-xs font-medium">
            {IYRC_SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setScope(opt.key)}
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

          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/cashflow/tunas-bangsa"
              className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1"
            >
              Halaman Tunas Bangsa <ChevronRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/cashflow/gretha"
              className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1"
            >
              Halaman Gretha <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Unified 4-Column Financial Position Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5 bg-slate-50/50">
            <div className="text-xs font-medium text-slate-500">
              Laba Bersih Aktual
            </div>
            <div
              className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-1.5 ${
                ledger.actualProfit >= 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {formatCurrency(ledger.actualProfit)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.pendingCount > 0
                ? `Proyeksi termasuk pending: ${formatCurrency(ledger.projectedProfit)}`
                : "Seluruh pos sudah lunas terealisasi"}
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Pendapatan</span>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 mt-1.5">
              {formatCurrency(ledger.totalIncome)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.incomeCount} transaksi masuk
              {ledger.pendingIncome > 0
                ? ` · Pending ${formatCurrency(ledger.pendingIncome)}`
                : " · 100% masuk"}
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Pengeluaran</span>
              <ArrowDownRight className="h-4 w-4 text-rose-600" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 mt-1.5">
              {formatCurrency(ledger.totalExpense)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.expenseCount} transaksi keluar
              {ledger.pendingExpense > 0
                ? ` · Pending ${formatCurrency(ledger.pendingExpense)}`
                : " · 100% realisasi"}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              Margin Keuntungan
            </div>
            <div
              className={`text-2xl font-semibold tracking-tight tabular-nums mt-1.5 ${
                ledger.projectedMarginPct >= 10
                  ? "text-teal-800"
                  : ledger.projectedMarginPct >= 0
                  ? "text-amber-700"
                  : "text-rose-700"
              }`}
            >
              {ledger.projectedMarginPct.toFixed(1)}%
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Rasio biaya {ledger.expenseRatioPct.toFixed(1)}% dari pendapatan
            </div>
          </div>
        </div>

        {/* Proportional Cost vs Profit Bar */}
        <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              Komposisi terhadap Total Pendapatan ({formatCurrency(ledger.totalIncome)})
            </span>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-700" />
                Pengeluaran {ledger.expenseRatioPct.toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-600" />
                Keuntungan {ledger.projectedMarginPct.toFixed(1)}%
              </span>
            </div>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
            <div
              className="h-full bg-slate-700 transition-all duration-300"
              style={{ width: `${costRatioClamped}%` }}
            />
            {ledger.projectedProfit > 0 && (
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${profitRatioClamped}%` }}
              />
            )}
          </div>
        </div>
      </section>

      {/* ==================== ANALITIK VISUAL: BIAYA PER POS & LABA PER PROGRAM ==================== */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Komposisi Pengeluaran per Pos
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Distribusi realisasi biaya dari Pos 2 sampai Pos 6
              </p>
            </div>
            <span className="text-xs font-medium text-slate-600 tabular-nums">
              {formatCurrency(ledger.totalExpense)}
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={posChartData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatCompactRupiah(Number(v))}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "#e2e8f0" }}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: "#334155" }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value: any) => [formatCurrency(Number(value) || 0), "Realisasi"]}
                  contentStyle={{
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="amount" radius={[0, 4, 4, 0]} barSize={22}>
                  {posChartData.map((entry, idx) => (
                    <Cell key={entry.code} fill={POS_BAR_COLORS[idx % POS_BAR_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pendapatan vs Pengeluaran per Program
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan arus masuk dan keluar pada {visiblePrograms.length} alokasi program IYRC
              </p>
            </div>
            <Link
              href="/cashflow/laporan"
              className="text-xs font-medium text-teal-700 hover:text-teal-800 inline-flex items-center gap-1"
            >
              Laporan Detail <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={programChartData}
                margin={{ top: 4, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: "#334155" }}
                  axisLine={{ stroke: "#e2e8f0" }}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactRupiah(Number(v))}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={false}
                  tickLine={false}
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
                <Bar dataKey="Pendapatan" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="Pengeluaran" fill="#be123c" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* ==================== TABEL RINGKAS POS BIAYA & LABA PER PROGRAM ==================== */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Ringkasan Pos 2 - Pos 6 */}
        <div className="xl:col-span-6 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Rincian Biaya per Pos
              </h2>
              <p className="text-xs text-slate-500">
                Klik Catat pada pos terkait untuk langsung mencatat pengeluaran baru
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-medium">
                <tr>
                  <th className="px-4 py-2.5 text-left">Pos Biaya</th>
                  <th className="px-3 py-2.5 text-right">Realisasi</th>
                  <th className="px-3 py-2.5 text-right">Porsi</th>
                  <th className="px-3 py-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.byBudgetPos.map((pos) => (
                  <tr key={pos.key} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {pos.code} · {pos.shortLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                        {pos.txCount} transaksi
                        {pos.pending > 0 ? ` · Pending ${formatCurrency(pos.pending)}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {formatCurrency(pos.total)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {pos.sharePct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          openQuickInput(
                            "EXPENSE",
                            pos.key,
                            scopeDefaultProgram,
                            false
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Catat
                      </button>
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold text-slate-900">
                  <td className="px-4 py-3">Total Pengeluaran</td>
                  <td className="px-3 py-3 text-right tabular-nums whitespace-nowrap">
                    {formatCurrency(ledger.totalExpense)}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">100,0%</td>
                  <td className="px-3 py-3" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Laba Rugi Live per Program */}
        <div className="xl:col-span-6 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Keuntungan per Program
              </h2>
              <p className="text-xs text-slate-500">
                Rekonsiliasi live pendapatan dan pengeluaran {visiblePrograms.length} alokasi program
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50 text-slate-600 font-medium">
                <tr>
                  <th className="px-4 py-2.5 text-left">Program</th>
                  <th className="px-3 py-2.5 text-right">Masuk</th>
                  <th className="px-3 py-2.5 text-right">Keluar</th>
                  <th className="px-3 py-2.5 text-right">Laba / Rugi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visiblePrograms.map((prog) => {
                  const isThinMargin =
                    prog.marginPct !== null && prog.marginPct < 5 && prog.incomeTotal > 0;
                  return (
                    <tr
                      key={prog.program}
                      className={`hover:bg-slate-50/70 ${isThinMargin ? "bg-amber-50/40" : ""}`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-slate-900">{prog.shortLabel}</span>
                          {isThinMargin && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-medium">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Margin tipis {prog.marginPct?.toFixed(1)}%
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {prog.txCount} transaksi
                          {prog.marginPct !== null && !isThinMargin
                            ? ` · Margin ${prog.marginPct.toFixed(1)}%`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                        {prog.incomeTotal > 0 ? formatCurrency(prog.incomeTotal) : "-"}
                      </td>
                      <td className="px-3 py-3 text-right text-slate-700 font-medium tabular-nums whitespace-nowrap">
                        {prog.expenseTotal > 0 ? formatCurrency(prog.expenseTotal) : "-"}
                      </td>
                      <td
                        className={`px-3 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                          prog.profit >= 0 ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {formatCurrency(prog.profit)}
                      </td>
                    </tr>
                  );
                })}
                {ledger.unallocated.txCount > 0 && (
                  <tr className="bg-slate-50/60">
                    <td className="px-4 py-2.5 text-slate-600 italic">
                      Belum dialokasikan ({ledger.unallocated.txCount} trx)
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                      {ledger.unallocated.income > 0 ? formatCurrency(ledger.unallocated.income) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {ledger.unallocated.expense > 0 ? formatCurrency(ledger.unallocated.expense) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-700">
                      {formatCurrency(ledger.unallocated.profit)}
                    </td>
                  </tr>
                )}
                <tr className="bg-slate-50 font-semibold text-slate-900">
                  <td className="px-4 py-3">Total Gabungan</td>
                  <td className="px-3 py-3 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                    {formatCurrency(ledger.totalIncome)}
                  </td>
                  <td className="px-3 py-3 text-right text-slate-900 tabular-nums whitespace-nowrap">
                    {formatCurrency(ledger.totalExpense)}
                  </td>
                  <td
                    className={`px-3 py-3 text-right tabular-nums whitespace-nowrap ${
                      ledger.projectedProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {formatCurrency(ledger.projectedProfit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ==================== TRANSAKSI TERBARU & NAVIGASI CEPAT ==================== */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Transaksi Terbaru ({scopedTransactions.length} total)
            </h2>
            <p className="text-xs text-slate-500">
              Menampilkan 8 catatan paling mutakhir pada kegiatan IYRC China 2026
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/cashflow/transactions"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5 text-teal-700" />
              Buku Transaksi Lengkap
            </Link>
            <Link
              href="/cashflow/laporan"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 transition-colors"
            >
              <FileText className="h-3.5 w-3.5" />
              Laporan Detail &amp; Cetak
            </Link>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-2.5 text-left">Tanggal</th>
                <th className="px-4 py-2.5 text-left">Uraian &amp; Kategori</th>
                <th className="px-3 py-2.5 text-center">Status</th>
                <th className="px-4 py-2.5 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-10 text-center text-slate-500">
                    Belum ada transaksi IYRC tercatat. Mulai dengan menekan tombol Catat Pengeluaran atau Catat Pemasukan di atas.
                  </td>
                </tr>
              ) : (
                recentTransactions.map((tx) => {
                  const progName = tx.iyrcProgram
                    ? PROGRAM_LABEL_MAP.get(tx.iyrcProgram) || tx.iyrcProgram
                    : null;
                  const posName =
                    tx.type === "EXPENSE" && tx.iyrcBudgetPos
                      ? POS_LABEL_MAP.get(tx.iyrcBudgetPos) || tx.iyrcBudgetPos
                      : null;

                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 tabular-nums">
                        {new Date(tx.date).toLocaleDateString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{tx.description}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                          {posName && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                              {posName}
                            </span>
                          )}
                          {progName && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 font-medium">
                              {progName}
                            </span>
                          )}
                          {tx.vendorName && <span>{tx.vendorName}</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {tx.status === "COMPLETED" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-medium">
                            <CheckCircle2 className="h-3 w-3" /> Lunas
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setMarkPaidTx(tx)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-medium cursor-pointer"
                          >
                            <Clock className="h-3 w-3" /> Pending · Tandai Lunas
                          </button>
                        )}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap ${
                          tx.type === "INCOME" ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {tx.type === "INCOME" ? "+" : "-"} {formatCurrency(tx.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Input Cepat Transaksi IYRC */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                {autoOpenScanner && <Sparkles className="h-4 w-4 text-teal-300" />}
                {autoOpenScanner
                  ? "Scan PDF Invoice Pengeluaran IYRC"
                  : `Catat ${defaultType === "INCOME" ? "Pemasukan" : "Pengeluaran"} IYRC`}
              </h3>
              <button
                type="button"
                onClick={closeFormModal}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
                aria-label="Tutup modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 max-h-[82vh] overflow-y-auto">
              <TransactionForm
                projects={projectsList}
                accounts={coaAccounts}
                autoOpenScanner={autoOpenScanner}
                defaultProjectId={iyrcProject?.id}
                defaultIyrcBudgetPos={defaultBudgetPos}
                defaultIyrcProgram={defaultProgram}
                defaultType={defaultType}
                onSuccess={() => {
                  closeFormModal();
                  router.refresh();
                }}
                onCancel={closeFormModal}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Tandai Lunas (untuk transaksi Pending di masa depan) */}
      <MarkPaidModal
        transaction={markPaidTx}
        accounts={coaAccounts}
        onClose={() => setMarkPaidTx(null)}
        onSuccess={() => {
          router.refresh();
        }}
      />
    </div>
  );
}
