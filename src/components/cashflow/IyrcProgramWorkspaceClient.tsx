"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Sparkles,
  Printer,
  Download,
  Share2,
  Check,
  Search,
  Edit2,
  Trash2,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  X,
  ArrowUpRight,
  ArrowDownRight,
  AlertTriangle,
  ArrowRightLeft,
} from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { formatForeignCurrency } from "@/lib/cashflow-invoice";
import {
  IYRC_EXPENSE_BUDGET_POSITIONS,
  IYRC_INFO,
  computeIyrcLedgerSummary,
  filterIyrcTransactionsByScope,
  isPotentialGrethaTransaction,
  isPotentialTunasBangsaTransaction,
} from "@/lib/iyrc-utils";
import { deleteCashflowTransaction } from "@/actions/cashflow";
import { assignTransactionsToIyrcProgram } from "@/actions/iyrc";
import TransactionForm from "@/components/cashflow/TransactionForm";
import MarkPaidModal, {
  CashflowCoaOption,
  CashflowTxRecord,
} from "@/components/cashflow/MarkPaidModal";
import InvoiceWhatsappModal from "@/components/cashflow/InvoiceWhatsappModal";

export type DedicatedIyrcProgramKey = "TUNAS_BANGSA" | "GRETHA";

interface ProgramWorkspaceMeta {
  programKey: DedicatedIyrcProgramKey;
  shortName: string;
  shortCode: string;
  badgeText: string;
  pageTitle: string;
  pageSubtitle: string;
  printReportTitle: string;
  printSubtitle: string;
  csvTitle: string;
  csvFilename: string;
  waTitle: string;
  hintKeywordsLabel: string;
}

const PROGRAM_META: Record<DedicatedIyrcProgramKey, ProgramWorkspaceMeta> = {
  TUNAS_BANGSA: {
    programKey: "TUNAS_BANGSA",
    shortName: "Tunas Bangsa",
    shortCode: "TB",
    badgeText: "Pelaporan Terpisah · Program Tunas Bangsa",
    pageTitle: "Keuangan & Laporan Tunas Bangsa (IYRC 2026)",
    pageSubtitle:
      "Pencatatan terpisah untuk pemasukan, pengeluaran, dan keuntungan delegasi Tunas Bangsa. Setiap input dari halaman ini otomatis masuk ke alokasi Tunas Bangsa.",
    printReportTitle: "LAPORAN LABA RUGI TUNAS BANGSA – IYRC CHINA 2026",
    printSubtitle: "2 Siswa (Benjamin & Sebastian) + Pak Hardian",
    csvTitle: "LAPORAN KEUANGAN KHUSUS TUNAS BANGSA - IYRC CHINA 2026",
    csvFilename: "Laporan_Tunas_Bangsa_IYRC_2026.csv",
    waTitle: "LAPORAN LABA RUGI TUNAS BANGSA – IYRC CHINA 2026",
    hintKeywordsLabel: "Tunas Bangsa",
  },
  GRETHA: {
    programKey: "GRETHA",
    shortName: "Gretha",
    shortCode: "Gretha",
    badgeText: "Pelaporan Terpisah · Program Gretha (Pemda Kab. Kupang)",
    pageTitle: "Keuangan & Laporan Gretha (IYRC 2026)",
    pageSubtitle:
      "Pencatatan terpisah untuk pemasukan, pengeluaran, dan keuntungan peserta Gretha Gratia Tameno (Pemda Kab. Kupang). Setiap input dari halaman ini otomatis masuk ke alokasi Gretha.",
    printReportTitle: "LAPORAN LABA RUGI GRETHA – IYRC CHINA 2026",
    printSubtitle: "1 Siswa (Gretha Gratia Tameno – Pemda Kab. Kupang)",
    csvTitle: "LAPORAN KEUANGAN KHUSUS GRETHA - IYRC CHINA 2026",
    csvFilename: "Laporan_Gretha_IYRC_2026.csv",
    waTitle: "LAPORAN LABA RUGI GRETHA – IYRC CHINA 2026",
    hintKeywordsLabel: "Gretha / Greta / Pemda Kupang",
  },
};

interface CashflowProjectOption {
  id: string;
  name: string;
  description?: string | null;
}

export interface IyrcProgramWorkspaceClientProps {
  program: DedicatedIyrcProgramKey;
  iyrcProject: CashflowProjectOption | null;
  initialTransactions: CashflowTxRecord[];
  coaAccounts: CashflowCoaOption[];
}

const POS_LABEL_MAP = new Map<string, string>(
  IYRC_EXPENSE_BUDGET_POSITIONS.map((p) => [p.key, `${p.code} ${p.shortLabel}`])
);

export default function IyrcProgramWorkspaceClient({
  program,
  iyrcProject,
  initialTransactions,
  coaAccounts,
}: IyrcProgramWorkspaceClientProps) {
  const meta = PROGRAM_META[program];
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "EXPENSE" | "INCOME">("ALL");
  const [posFilter, setPosFilter] = useState<string>("ALL");
  const [copiedWa, setCopiedWa] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);

  const [showFormModal, setShowFormModal] = useState(false);
  const [autoOpenScanner, setAutoOpenScanner] = useState(false);
  const [editingTx, setEditingTx] = useState<CashflowTxRecord | null>(null);
  const [defaultType, setDefaultType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [defaultBudgetPos, setDefaultBudgetPos] = useState("");
  const [markPaidTx, setMarkPaidTx] = useState<CashflowTxRecord | null>(null);
  const [waModalTx, setWaModalTx] = useState<CashflowTxRecord | null>(null);

  const projectsList = useMemo(
    () => (iyrcProject ? [iyrcProject] : []),
    [iyrcProject]
  );

  const scopedTransactions = useMemo(
    () => filterIyrcTransactionsByScope(initialTransactions, program),
    [initialTransactions, program]
  );

  const suggestedTransactions = useMemo(() => {
    const detector =
      program === "TUNAS_BANGSA"
        ? isPotentialTunasBangsaTransaction
        : isPotentialGrethaTransaction;
    return initialTransactions.filter((t) => detector(t));
  }, [initialTransactions, program]);

  const ledger = useMemo(
    () => computeIyrcLedgerSummary(scopedTransactions),
    [scopedTransactions]
  );

  const programIncomes = useMemo(
    () =>
      scopedTransactions
        .filter((t) => t.type === "INCOME")
        .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)),
    [scopedTransactions]
  );

  const programExpenses = useMemo(
    () =>
      scopedTransactions
        .filter((t) => t.type === "EXPENSE")
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [scopedTransactions]
  );

  const filteredTableTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransactions.filter((tx) => {
      if (typeFilter !== "ALL" && tx.type !== typeFilter) return false;
      if (posFilter !== "ALL") {
        if (tx.type !== "EXPENSE") return false;
        if ((tx.iyrcBudgetPos || "TAMBAHAN") !== posFilter) return false;
      }
      if (q) {
        const hay = `${tx.description || ""} ${tx.vendorName || ""} ${tx.invoiceNumber || ""} ${tx.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedTransactions, searchQuery, typeFilter, posFilter]);

  const openQuickInput = (
    type: "INCOME" | "EXPENSE",
    budgetPos = "",
    scanMode = false
  ) => {
    setEditingTx(null);
    setDefaultType(type);
    setDefaultBudgetPos(budgetPos);
    setAutoOpenScanner(scanMode);
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setAutoOpenScanner(false);
    setEditingTx(null);
    setDefaultBudgetPos("");
  };

  const handleAssignSuggested = async (ids: string[]) => {
    if (ids.length === 0) return;
    setIsAssigning(true);
    try {
      const res = await assignTransactionsToIyrcProgram(ids, program);
      if (!res.success) {
        alert("Gagal memindahkan transaksi: " + res.error);
        return;
      }
      router.refresh();
    } finally {
      setIsAssigning(false);
    }
  };

  const handleDelete = async (tx: CashflowTxRecord) => {
    if (
      !confirm(
        `Hapus transaksi "${tx.description}"? Jika sudah masuk Jurnal Umum, jurnal terkait juga otomatis dihapus.`
      )
    ) {
      return;
    }
    const res = await deleteCashflowTransaction(tx.id);
    if (!res.success) {
      alert("Gagal menghapus transaksi: " + res.error);
      return;
    }
    router.refresh();
  };

  const handleCopyWhatsApp = async () => {
    const lines: string[] = [
      `*${meta.waTitle}*`,
      ``,
      `*RINGKASAN UTAMA*`,
      `• Total Pemasukan: ${formatCurrency(ledger.totalIncome)} (${ledger.incomeCount} transaksi)`,
      `• Total Pengeluaran: ${formatCurrency(ledger.totalExpense)} (${ledger.expenseCount} transaksi)`,
      `• *Laba / Rugi Bersih: ${formatCurrency(ledger.projectedProfit)} (Margin ${ledger.projectedMarginPct.toFixed(1)}%)*`,
      ``,
      `*RINCIAN PEMASUKAN*`,
      ...programIncomes.map((tx) => `• ${tx.description}: ${formatCurrency(tx.amount)}`),
      ``,
      `*RINCIAN PENGELUARAN PER POS*`,
      ...ledger.byBudgetPos
        .filter((p) => p.total > 0)
        .map(
          (p) =>
            `• ${p.code} ${p.shortLabel}: ${formatCurrency(p.total)} (${p.sharePct.toFixed(1)}%)`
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

  const handleExportCsv = () => {
    const rows: Array<Array<string | number>> = [
      [meta.csvTitle, "", "", "", "", ""],
      [],
      ["RINGKASAN", "Nominal (IDR)", "Keterangan", "", "", ""],
      ["Total Pemasukan", ledger.totalIncome, `${ledger.incomeCount} transaksi`, "", "", ""],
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
      [`RINCIAN PEMASUKAN ${meta.shortName.toUpperCase()}`, "Tanggal", "Referensi", "Vendor", "Status", "Nominal (IDR)"],
      ...programIncomes.map((tx) => [
        tx.description,
        new Date(tx.date).toISOString().split("T")[0],
        tx.invoiceNumber || "-",
        tx.vendorName || "-",
        tx.status === "COMPLETED" ? "Lunas" : "Pending",
        tx.amount,
      ]),
      [],
      [`RINCIAN PENGELUARAN ${meta.shortName.toUpperCase()}`, "Tanggal", "Pos Biaya", "Vendor / Referensi", "Status", "Nominal (IDR)"],
      ...programExpenses.map((tx) => [
        tx.description,
        new Date(tx.date).toISOString().split("T")[0],
        POS_LABEL_MAP.get(tx.iyrcBudgetPos || "TAMBAHAN") || tx.iyrcBudgetPos || "-",
        tx.vendorName || tx.invoiceNumber || "-",
        tx.status === "COMPLETED" ? "Lunas" : "Pending",
        tx.amount,
      ]),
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
    link.download = meta.csvFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const costRatioClamped = Math.min(100, Math.max(0, ledger.expenseRatioPct));
  const profitRatioClamped = Math.max(0, 100 - costRatioClamped);

  return (
    <div className="space-y-6">
      {/* BANNER DETEKSI TRANSAKSI PROGRAM YANG BELUM TER-TAG */}
      {suggestedTransactions.length > 0 && (
        <section className="no-print bg-amber-50/90 border border-amber-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950 space-y-0.5">
                <div className="font-semibold">
                  Ditemukan {suggestedTransactions.length} transaksi lain yang menyebut {meta.hintKeywordsLabel} tetapi belum masuk laporan ini
                </div>
                <p className="text-amber-900/80">
                  Klik tombol di samping agar transaksi berikut otomatis dipindahkan ke alokasi program {meta.shortName}.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isAssigning}
              onClick={() =>
                handleAssignSuggested(suggestedTransactions.map((t) => t.id))
              }
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Pindahkan Semua ke {meta.shortName}
            </button>
          </div>

          <div className="divide-y divide-amber-200/70 bg-white/80 rounded-lg border border-amber-200/70 text-xs">
            {suggestedTransactions.map((tx) => (
              <div
                key={tx.id}
                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <span className="font-medium text-slate-900">{tx.description}</span>
                  <span className="ml-2 text-[11px] text-slate-500">
                    Program saat ini: {tx.iyrcProgram || "Belum diatur"}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`font-semibold tabular-nums ${
                      tx.type === "INCOME" ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {tx.type === "INCOME" ? "+" : "-"} {formatCurrency(tx.amount)}
                  </span>
                  <button
                    type="button"
                    disabled={isAssigning}
                    onClick={() => handleAssignSuggested([tx.id])}
                    className="px-2 py-1 rounded bg-amber-100 hover:bg-amber-200 text-amber-900 font-medium text-[11px] cursor-pointer disabled:opacity-50"
                  >
                    Pindahkan
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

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
              {meta.printReportTitle}
            </div>
            <div className="text-xs text-slate-600">{meta.printSubtitle}</div>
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

      {/* MASTHEAD KHUSUS PROGRAM */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden print-break-inside-avoid">
        <div className="no-print p-5 sm:p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center font-medium text-teal-800 bg-teal-50 border border-teal-200 px-2.5 py-0.5 rounded-md">
                {meta.badgeText}
              </span>
              <span className="text-slate-500 tabular-nums">
                {scopedTransactions.length} transaksi tercatat
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
              {meta.pageTitle}
            </h1>
            <p className="text-sm text-slate-600 max-w-2xl">
              {meta.pageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openQuickInput("EXPENSE", "TAMBAHAN", false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Catat Pengeluaran {meta.shortCode}
            </button>
            <button
              type="button"
              onClick={() => openQuickInput("INCOME", "", false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Catat Pemasukan {meta.shortCode}
            </button>
            <button
              type="button"
              onClick={() => openQuickInput("EXPENSE", "", true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-teal-700" />
              Scan PDF
            </button>
          </div>
        </div>

        {/* Unified 4-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5 bg-slate-50/50">
            <div className="text-xs font-medium text-slate-500">
              Laba / Rugi {meta.shortName}
            </div>
            <div
              className={`text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums mt-1.5 ${
                ledger.projectedProfit >= 0 ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {formatCurrency(ledger.projectedProfit)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.pendingCount > 0
                ? `Kas lunas: ${formatCurrency(ledger.actualProfit)}`
                : `Seluruh transaksi ${meta.shortName} lunas`}
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Pemasukan {meta.shortCode}</span>
              <ArrowUpRight className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 mt-1.5">
              {formatCurrency(ledger.totalIncome)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.incomeCount} transaksi masuk
            </div>
          </div>

          <div className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Total Pengeluaran {meta.shortCode}</span>
              <ArrowDownRight className="h-4 w-4 text-rose-600" />
            </div>
            <div className="text-2xl font-semibold tracking-tight tabular-nums text-slate-900 mt-1.5">
              {formatCurrency(ledger.totalExpense)}
            </div>
            <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {ledger.expenseCount} transaksi keluar
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs font-medium text-slate-500">
              Margin {meta.shortName}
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
              Rasio biaya {ledger.expenseRatioPct.toFixed(1)}% dari pemasukan
            </div>
          </div>
        </div>

        {/* Proportional Bar + Report Actions */}
        <div className="no-print px-5 py-3.5 bg-slate-50/70 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex-1 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>Proporsi Biaya vs Laba {meta.shortName}</span>
              <span>
                Biaya {ledger.expenseRatioPct.toFixed(1)}% · Laba{" "}
                {ledger.projectedMarginPct.toFixed(1)}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden flex">
              <div
                className={`h-full transition-all duration-300 ${
                  ledger.projectedProfit < 0 ? "bg-rose-600" : "bg-slate-700"
                }`}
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              {copiedWa ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" /> Tersalin
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5 text-teal-700" /> Salin WA
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Cetak / PDF
            </button>
          </div>
        </div>
      </section>

      {/* RINGKASAN PEMASUKAN & POS PENGELUARAN */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 print-break-inside-avoid">
        {/* Rincian Pemasukan */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              A. Pemasukan {meta.shortName} ({programIncomes.length})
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
                  <th className="px-3 py-2.5 text-left">Sumber Pemasukan</th>
                  <th className="px-4 py-2.5 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {programIncomes.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-6 text-center text-slate-400">
                      Belum ada pemasukan {meta.shortName}.
                    </td>
                  </tr>
                ) : (
                  programIncomes.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-2.5 whitespace-nowrap text-slate-500 tabular-nums">
                        {new Date(tx.date).toLocaleDateString("id-ID", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-900">{tx.description}</div>
                        {tx.invoiceNumber && (
                          <div className="text-[11px] text-slate-500 font-mono">
                            {tx.invoiceNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatCurrency(tx.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Rincian Pengeluaran per Pos */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              B. Pengeluaran {meta.shortName} per Pos
            </h2>
            <span className="text-sm font-semibold text-rose-700 tabular-nums">
              {formatCurrency(ledger.totalExpense)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead className="bg-slate-50/70 text-slate-600 font-medium">
                <tr>
                  <th className="px-4 py-2.5 text-left">Pos Biaya</th>
                  <th className="px-3 py-2.5 text-right">Realisasi</th>
                  <th className="px-3 py-2.5 text-right">Porsi</th>
                  <th className="no-print px-3 py-2.5 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.byBudgetPos.map((pos) => (
                  <tr key={pos.key} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">
                        {pos.code} · {pos.shortLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {pos.txCount} transaksi
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {pos.total > 0 ? formatCurrency(pos.total) : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {pos.total > 0 ? `${pos.sharePct.toFixed(1)}%` : "-"}
                    </td>
                    <td className="no-print px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => openQuickInput("EXPENSE", pos.key, false)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Catat
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* BUKU TRANSAKSI LENGKAP */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              C. Rincian Seluruh Transaksi {meta.shortName} ({filteredTableTransactions.length})
            </h2>
            <p className="no-print text-xs text-slate-500 mt-0.5">
              Seluruh pemasukan dan pengeluaran yang dialokasikan ke {meta.shortName}
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Cari transaksi ${meta.shortCode}...`}
                className="rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <select
              value={posFilter}
              onChange={(e) => {
                const v = e.target.value;
                setPosFilter(v);
                if (v !== "ALL") setTypeFilter("EXPENSE");
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
              aria-label={`Filter Pos ${meta.shortName}`}
            >
              <option value="ALL">Semua Pos</option>
              {IYRC_EXPENSE_BUDGET_POSITIONS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.code}: {p.shortLabel}
                </option>
              ))}
            </select>

            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs font-medium">
              {(["ALL", "EXPENSE", "INCOME"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setTypeFilter(tab);
                    if (tab === "INCOME") setPosFilter("ALL");
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    typeFilter === tab
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {tab === "ALL" ? "Semua" : tab === "EXPENSE" ? "Keluar" : "Masuk"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-2.5 text-left">Tanggal</th>
                <th className="px-4 py-2.5 text-left">Uraian &amp; Pos</th>
                <th className="px-3 py-2.5 text-center">Status &amp; Jurnal</th>
                <th className="px-4 py-2.5 text-right">Nominal</th>
                <th className="no-print px-3 py-2.5 text-center">Bukti</th>
                <th className="no-print px-3 py-2.5 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTableTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-500">
                    Tidak ada transaksi {meta.shortName} yang cocok dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredTableTransactions.map((tx) => {
                  const cur = (tx.currency || "IDR").toUpperCase();
                  const isFx = cur !== "IDR" && cur !== "RP";
                  const posLabel =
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
                      <td className="px-4 py-3 max-w-md">
                        <div className="font-medium text-slate-900">{tx.description}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                          <span
                            className={`px-1.5 py-0.5 rounded font-medium text-[10px] ${
                              tx.type === "INCOME"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {tx.type === "INCOME" ? "Pemasukan" : posLabel || "Pengeluaran"}
                          </span>
                          {tx.vendorName && <span>{tx.vendorName}</span>}
                          {tx.invoiceNumber && (
                            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">
                              {tx.invoiceNumber}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-center space-y-1 whitespace-nowrap">
                        <div>
                          {tx.status === "COMPLETED" ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium text-[10px]">
                              <CheckCircle2 className="h-3 w-3" /> Lunas
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 font-medium text-[10px]">
                              <Clock className="h-3 w-3" /> Pending
                            </span>
                          )}
                        </div>
                        {tx.journalEntry?.entryNumber && (
                          <div className="no-print">
                            <Link
                              href={`/jurnal/${tx.journalEntry.id}`}
                              className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-teal-800 font-mono text-[10px] font-medium hover:underline"
                            >
                              {tx.journalEntry.entryNumber}
                            </Link>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums whitespace-nowrap">
                        <span className={tx.type === "INCOME" ? "text-emerald-700" : "text-rose-700"}>
                          {tx.type === "INCOME" ? "+" : "-"} {formatCurrency(tx.amount)}
                        </span>
                        {isFx && tx.originalAmount ? (
                          <span className="block text-[10px] text-slate-500 font-normal">
                            {formatForeignCurrency(tx.originalAmount, cur)}
                          </span>
                        ) : null}
                      </td>
                      <td className="no-print px-3 py-3 text-center space-y-1 whitespace-nowrap">
                        {tx.receiptUrl && (
                          <div>
                            <a
                              href={tx.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-preview-title={`Nota · ${tx.description}`}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline"
                            >
                              <ExternalLink className="h-3 w-3" /> Nota
                            </a>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => setWaModalTx(tx)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-medium cursor-pointer"
                        >
                          <MessageSquare className="h-3 w-3" /> WA
                        </button>
                      </td>
                      <td className="no-print px-3 py-3 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1">
                          {tx.status === "PENDING" && (
                            <button
                              type="button"
                              onClick={() => setMarkPaidTx(tx)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white font-medium text-[10px] cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Tandai Lunas
                            </button>
                          )}
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTx(tx);
                                setShowFormModal(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-teal-700 rounded hover:bg-teal-50 cursor-pointer"
                              title="Edit transaksi"
                              aria-label="Edit transaksi"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(tx)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                              title="Hapus transaksi"
                              aria-label="Hapus transaksi"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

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

      {/* Modal Input Cepat Khusus Program */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                {autoOpenScanner && <Sparkles className="h-4 w-4 text-teal-300" />}
                {editingTx
                  ? `Edit Transaksi ${meta.shortName}`
                  : autoOpenScanner
                  ? `Scan PDF Invoice Pengeluaran ${meta.shortName}`
                  : `Catat ${defaultType === "INCOME" ? "Pemasukan" : "Pengeluaran"} ${meta.shortName}`}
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
                initialData={editingTx}
                autoOpenScanner={autoOpenScanner}
                defaultProjectId={iyrcProject?.id}
                defaultIyrcBudgetPos={defaultBudgetPos}
                defaultIyrcProgram={program}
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

      <MarkPaidModal
        transaction={markPaidTx}
        accounts={coaAccounts}
        onClose={() => setMarkPaidTx(null)}
        onSuccess={() => {
          router.refresh();
        }}
      />

      <InvoiceWhatsappModal
        transaction={waModalTx}
        onClose={() => setWaModalTx(null)}
        onMarkPaid={async (id) => {
          const found = scopedTransactions.find((t) => t.id === id);
          if (found) setMarkPaidTx(found);
        }}
      />
    </div>
  );
}
