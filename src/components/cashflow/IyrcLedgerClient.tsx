"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Sparkles,
  Search,
  Download,
  Edit2,
  Trash2,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageSquare,
  X,
  SlidersHorizontal,
} from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { formatForeignCurrency } from "@/lib/cashflow-invoice";
import {
  IYRC_EXPENSE_BUDGET_POSITIONS,
  IYRC_PROGRAM_OPTIONS,
} from "@/lib/iyrc-utils";
import { deleteCashflowTransaction } from "@/actions/cashflow";
import TransactionForm from "@/components/cashflow/TransactionForm";
import MarkPaidModal, {
  CashflowCoaOption,
  CashflowTxRecord,
} from "@/components/cashflow/MarkPaidModal";
import InvoiceWhatsappModal from "@/components/cashflow/InvoiceWhatsappModal";

interface CashflowProjectOption {
  id: string;
  name: string;
  description?: string | null;
}

interface IyrcLedgerClientProps {
  iyrcProject: CashflowProjectOption | null;
  initialTransactions: CashflowTxRecord[];
  coaAccounts: CashflowCoaOption[];
}

const PROGRAM_LABEL_MAP = new Map<string, string>(
  IYRC_PROGRAM_OPTIONS.map((p) => [p.key, p.shortLabel])
);

const POS_LABEL_MAP = new Map<string, string>(
  IYRC_EXPENSE_BUDGET_POSITIONS.map((p) => [p.key, `${p.code} ${p.shortLabel}`])
);

export default function IyrcLedgerClient({
  iyrcProject,
  initialTransactions,
  coaAccounts,
}: IyrcLedgerClientProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "EXPENSE" | "INCOME">("ALL");
  const [posFilter, setPosFilter] = useState<string>("ALL");
  const [programFilter, setProgramFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "COMPLETED" | "PENDING">("ALL");

  const [showFormModal, setShowFormModal] = useState(false);
  const [autoOpenScanner, setAutoOpenScanner] = useState(false);
  const [editingTx, setEditingTx] = useState<CashflowTxRecord | null>(null);
  const [defaultType, setDefaultType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [markPaidTx, setMarkPaidTx] = useState<CashflowTxRecord | null>(null);
  const [waModalTx, setWaModalTx] = useState<CashflowTxRecord | null>(null);

  const projectsList = useMemo(
    () => (iyrcProject ? [iyrcProject] : []),
    [iyrcProject]
  );

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const knownPrograms = new Set(IYRC_PROGRAM_OPTIONS.map((p) => p.key));

    return initialTransactions.filter((tx) => {
      if (typeFilter !== "ALL" && tx.type !== typeFilter) return false;
      if (statusFilter !== "ALL" && tx.status !== statusFilter) return false;
      if (posFilter !== "ALL") {
        if (tx.type !== "EXPENSE") return false;
        if ((tx.iyrcBudgetPos || "TAMBAHAN") !== posFilter) return false;
      }
      if (programFilter !== "ALL") {
        if (programFilter === "UNASSIGNED") {
          if (tx.iyrcProgram && knownPrograms.has(tx.iyrcProgram as any)) return false;
        } else if (tx.iyrcProgram !== programFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${tx.description || ""} ${tx.vendorName || ""} ${tx.invoiceNumber || ""} ${tx.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialTransactions, searchQuery, typeFilter, posFilter, programFilter, statusFilter]);

  const filteredStats = useMemo(() => {
    const income = filteredTransactions
      .filter((t) => t.type === "INCOME")
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const expense = filteredTransactions
      .filter((t) => t.type === "EXPENSE")
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const pendingCount = filteredTransactions.filter((t) => t.status === "PENDING").length;
    return {
      income,
      expense,
      net: income - expense,
      pendingCount,
    };
  }, [filteredTransactions]);

  const openNewForm = (type: "INCOME" | "EXPENSE", scanMode = false) => {
    setEditingTx(null);
    setDefaultType(type);
    setAutoOpenScanner(scanMode);
    setShowFormModal(true);
  };

  const closeFormModal = () => {
    setShowFormModal(false);
    setAutoOpenScanner(false);
    setEditingTx(null);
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

  const handleExportCsv = () => {
    const rows: Array<Array<string | number>> = [
      [
        "Tanggal",
        "Tipe",
        "Uraian",
        "Vendor / Sumber",
        "Nomor Invoice / Nota",
        "Pos Biaya",
        "Program",
        "Status",
        "Mata Uang",
        "Nominal Asli",
        "Nominal (IDR)",
        "Jurnal",
      ],
      ...filteredTransactions.map((tx) => [
        new Date(tx.date).toISOString().split("T")[0],
        tx.type === "INCOME" ? "Pemasukan" : "Pengeluaran",
        tx.description,
        tx.vendorName || "",
        tx.invoiceNumber || "",
        tx.iyrcBudgetPos || "",
        tx.iyrcProgram || "",
        tx.status === "COMPLETED" ? "Lunas" : "Pending",
        tx.currency || "IDR",
        tx.originalAmount ?? tx.amount,
        tx.amount,
        tx.journalEntry?.entryNumber || "",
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
    link.download = `Buku_Transaksi_IYRC_China_2026.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    typeFilter !== "ALL" ||
    posFilter !== "ALL" ||
    programFilter !== "ALL" ||
    statusFilter !== "ALL";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            Buku Transaksi IYRC China 2026
          </h1>
          <p className="text-sm text-slate-600">
            Kelola seluruh catatan pemasukan dan pengeluaran IYRC. Setiap perubahan langsung memperbarui keuntungan dan Jurnal Umum.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => openNewForm("EXPENSE", false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Catat Pengeluaran
          </button>
          <button
            type="button"
            onClick={() => openNewForm("INCOME", false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-teal-700 hover:bg-teal-800 text-white transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Catat Pemasukan
          </button>
          <button
            type="button"
            onClick={() => openNewForm("EXPENSE", true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
          >
            <Sparkles className="h-4 w-4 text-teal-700" />
            Scan PDF
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
            CSV
          </button>
        </div>
      </div>

      {/* Ringkasan Dinamis Mengikuti Filter */}
      <div className="bg-white rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500 font-medium">
            Pemasukan ({hasActiveFilter ? "terfilter" : "total"})
          </div>
          <div className="text-xl font-semibold text-emerald-700 tabular-nums mt-1">
            {formatCurrency(filteredStats.income)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500 font-medium">
            Pengeluaran ({hasActiveFilter ? "terfilter" : "total"})
          </div>
          <div className="text-xl font-semibold text-rose-700 tabular-nums mt-1">
            {formatCurrency(filteredStats.expense)}
          </div>
        </div>
        <div className="p-4 bg-slate-50/50">
          <div className="text-xs text-slate-500 font-medium">
            Selisih Bersih ({filteredTransactions.length} transaksi)
          </div>
          <div
            className={`text-xl font-semibold tabular-nums mt-1 ${
              filteredStats.net >= 0 ? "text-slate-900" : "text-rose-700"
            }`}
          >
            {formatCurrency(filteredStats.net)}
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari uraian, vendor, nomor nota atau invoice..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="inline-flex bg-slate-100 p-1 rounded-lg text-xs font-medium shrink-0">
            {(["ALL", "EXPENSE", "INCOME"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setTypeFilter(tab);
                  if (tab === "INCOME") setPosFilter("ALL");
                }}
                className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                  typeFilter === tab
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab === "ALL" ? "Semua" : tab === "EXPENSE" ? "Pengeluaran" : "Pemasukan"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filter:
          </span>

          <select
            value={posFilter}
            onChange={(e) => {
              const val = e.target.value;
              setPosFilter(val);
              if (val !== "ALL") setTypeFilter("EXPENSE");
            }}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
            aria-label="Filter Pos Biaya"
          >
            <option value="ALL">Semua Pos Biaya</option>
            {IYRC_EXPENSE_BUDGET_POSITIONS.map((pos) => (
              <option key={pos.key} value={pos.key}>
                {pos.code}: {pos.shortLabel}
              </option>
            ))}
          </select>

          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
            aria-label="Filter Program"
          >
            <option value="ALL">Semua Program</option>
            {IYRC_PROGRAM_OPTIONS.map((prog) => (
              <option key={prog.key} value={prog.key}>
                {prog.shortLabel}
              </option>
            ))}
            <option value="UNASSIGNED">Belum Dialokasikan</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
            aria-label="Filter Status"
          >
            <option value="ALL">Semua Status</option>
            <option value="COMPLETED">Lunas</option>
            <option value="PENDING">Pending</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setTypeFilter("ALL");
                setPosFilter("ALL");
                setProgramFilter("ALL");
                setStatusFilter("ALL");
              }}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 underline ml-auto cursor-pointer"
            >
              Reset filter
            </button>
          )}
        </div>
      </div>

      {/* Tabel Ledger Transaksi */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-slate-600 font-medium">
              <tr>
                <th className="px-4 py-3 text-left">Tanggal</th>
                <th className="px-4 py-3 text-left">Uraian, Pos, Program &amp; COA</th>
                <th className="px-3 py-3 text-center">Status &amp; Jurnal</th>
                <th className="px-4 py-3 text-right">Nominal</th>
                <th className="px-3 py-3 text-center">Bukti</th>
                <th className="px-3 py-3 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-500">
                    Tidak ada transaksi yang cocok dengan kriteria filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((tx) => {
                  const cur = (tx.currency || "IDR").toUpperCase();
                  const isFx = cur !== "IDR" && cur !== "RP";
                  const progLabel = tx.iyrcProgram
                    ? PROGRAM_LABEL_MAP.get(tx.iyrcProgram) || tx.iyrcProgram
                    : null;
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
                          {progLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 font-medium text-[10px]">
                              {progLabel}
                            </span>
                          )}
                          {tx.vendorName && <span>{tx.vendorName}</span>}
                          {tx.invoiceNumber && (
                            <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[10px] text-slate-600">
                              {tx.invoiceNumber}
                            </span>
                          )}
                        </div>
                        {tx.account && (
                          <div className="text-[10px] text-slate-500 mt-1">
                            COA {tx.account.code} · {tx.account.name}
                          </div>
                        )}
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
                          <div>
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
                      <td className="px-3 py-3 text-center space-y-1 whitespace-nowrap">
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
                      <td className="px-3 py-3 text-center whitespace-nowrap">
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
      </div>

      {/* Modal Tambah / Edit Transaksi */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-4xl rounded-xl shadow-2xl border border-slate-200 overflow-hidden my-8">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
              <h3 className="font-semibold text-base flex items-center gap-2">
                {autoOpenScanner && <Sparkles className="h-4 w-4 text-teal-300" />}
                {editingTx
                  ? "Edit Transaksi IYRC"
                  : autoOpenScanner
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
                initialData={editingTx}
                autoOpenScanner={autoOpenScanner}
                defaultProjectId={iyrcProject?.id}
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
          const found = initialTransactions.find((t) => t.id === id);
          if (found) setMarkPaidTx(found);
        }}
      />
    </div>
  );
}
