"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { generateCashflowInsights } from "@/actions/cashflow";
import {
  Clock,
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  SlidersHorizontal,
  Sparkles,
  Loader2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency, formatCompactRupiah, MONTHS_ID } from "@/lib/format";
import { useToast } from "@/components/ui/toast";

const COLORS = ["#1d4ed8", "#059669", "#0d9488", "#d97706", "#64748b", "#e11d48"];
const YEARS = [2024, 2025, 2026, 2027];

interface CashflowProject {
  id: string;
  name: string;
}

interface CashflowTx {
  id: string;
  projectId: string;
  date: string | Date;
  type: string;
  category: string;
  amount: number;
  status: string;
  description?: string | null;
}

function SafeInsightsView({ text }: { text: string }) {
  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return (
    <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        const cleaned = line.replace(/\*\*/g, "").replace(/^#+\s*/, "").replace(/^[-*•]\s+/, "");
        if (/^#{1,3}\s+/.test(line) || (/^\*\*.+\*\*:?$/.test(line) && line.length < 90)) {
          return (
            <h4 key={idx} className="pt-2 first:pt-0 text-sm font-semibold text-slate-900">
              {cleaned}
            </h4>
          );
        }
        if (/^([-*•]|\d+\.)\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
              <p className="flex-1">{cleaned}</p>
            </div>
          );
        }
        return <p key={idx}>{cleaned}</p>;
      })}
    </div>
  );
}

export default function CashflowDashboardClient({
  initialTransactions,
  projects,
}: {
  initialTransactions: CashflowTx[];
  projects: CashflowProject[];
}) {
  const { toast } = useToast();
  const [selectedProject, setSelectedProject] = useState("ALL");
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth());
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const [insights, setInsights] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  const filteredTransactions = initialTransactions.filter((t) => {
    const d = new Date(t.date);
    const matchProject = selectedProject !== "ALL" ? t.projectId === selectedProject : true;
    const matchMonth = d.getMonth() === selectedMonth;
    const matchYear = d.getFullYear() === selectedYear;
    return matchProject && matchMonth && matchYear;
  });

  const completedTransactions = filteredTransactions.filter((t) => t.status === "COMPLETED");
  const pendingExpenses = filteredTransactions.filter(
    (t) => t.status === "PENDING" && t.type === "EXPENSE"
  );

  const totalIncome = completedTransactions
    .filter((t) => t.type === "INCOME")
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpense = completedTransactions
    .filter((t) => t.type === "EXPENSE")
    .reduce((sum, t) => sum + t.amount, 0);
  const netProfit = totalIncome - totalExpense;
  const profitMargin =
    totalIncome > 0 ? ((netProfit / totalIncome) * 100).toFixed(1) : "0.0";
  const totalPendingExpense = pendingExpenses.reduce((sum, t) => sum + t.amount, 0);

  const barChartData = [
    { name: "Pemasukan", amount: totalIncome, fill: "#059669" },
    { name: "Pengeluaran", amount: totalExpense, fill: "#e11d48" },
  ];

  const expenseByCategory = completedTransactions
    .filter((t) => t.type === "EXPENSE")
    .reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);

  const pieChartData = Object.entries(expenseByCategory).map(([name, value]) => ({
    name,
    value,
  }));

  const handleGenerateInsights = async () => {
    setIsGenerating(true);
    setInsights("");
    try {
      const res = await generateCashflowInsights(filteredTransactions);
      if (res.success) {
        setInsights(res.insights || "");
      } else {
        toast({
          type: "error",
          title: "Gagal membuat rekomendasi",
          description: res.error || "Terjadi kendala saat menganalisis data arus kas.",
        });
      }
    } catch {
      toast({
        type: "error",
        title: "Gagal membuat rekomendasi",
        description: "Tidak dapat terhubung ke layanan analisis AI.",
      });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Unified Filter Toolbar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-lg border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-1">
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
            <span>Filter</span>
          </div>

          <Select value={selectedProject} onValueChange={setSelectedProject}>
            <SelectTrigger className="w-[175px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
              <SelectValue placeholder="Pilih Proyek" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Semua Proyek</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedMonth.toString()}
            onValueChange={(val) => setSelectedMonth(parseInt(val, 10))}
          >
            <SelectTrigger className="w-[140px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
              <SelectValue placeholder="Pilih Bulan" />
            </SelectTrigger>
            <SelectContent>
              {MONTHS_ID.map((monthLabel, idx) => (
                <SelectItem key={monthLabel} value={idx.toString()}>
                  {monthLabel}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={selectedYear.toString()}
            onValueChange={(val) => setSelectedYear(parseInt(val, 10))}
          >
            <SelectTrigger className="w-[95px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200 tabular-nums">
              <SelectValue placeholder="Tahun" />
            </SelectTrigger>
            <SelectContent>
              {YEARS.map((yr) => (
                <SelectItem key={yr} value={yr.toString()}>
                  {yr}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span>
            {completedTransactions.length} transaksi lunas
          </span>
          <span className="text-slate-300">|</span>
          <span
            className={`font-semibold ${
              netProfit >= 0 ? "text-emerald-700" : "text-rose-600"
            }`}
          >
            Margin {profitMargin}%
          </span>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pemasukan Lunas
            </CardTitle>
            <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-700">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-emerald-700 tabular-nums tracking-tight">
              {formatCurrency(totalIncome)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Periode {MONTHS_ID[selectedMonth]} {selectedYear}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pengeluaran Lunas
            </CardTitle>
            <div className="p-1.5 rounded-md bg-rose-50 text-rose-700">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-rose-600 tabular-nums tracking-tight">
              {formatCurrency(totalExpense)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              {Object.keys(expenseByCategory).length} kategori pengeluaran
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Profit Bersih
            </CardTitle>
            <div className="p-1.5 rounded-md bg-blue-50 text-blue-700">
              <TrendingUp className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p
              className={`text-2xl font-bold tabular-nums tracking-tight ${
                netProfit >= 0 ? "text-slate-900" : "text-rose-600"
              }`}
            >
              {formatCurrency(netProfit)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Rasio margin bersih {profitMargin}%
            </p>
          </CardContent>
        </Card>

        <Card className="bg-amber-50/50 border-amber-200/90 flex flex-col justify-between">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              Menunggu Pembayaran
            </CardTitle>
            <div className="p-1.5 rounded-md bg-amber-100 text-amber-800">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-amber-900 tabular-nums tracking-tight">
              {formatCurrency(totalPendingExpense)}
            </p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-xs text-amber-800/80 tabular-nums">
                {pendingExpenses.length} invoice pending
              </span>
              {pendingExpenses.length > 0 && (
                <Link
                  href="/cashflow/transactions?status=PENDING"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 hover:underline"
                >
                  <span>Kelola</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              Pemasukan vs Pengeluaran Terealisasi
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="h-72">
              {totalIncome === 0 && totalExpense === 0 ? (
                <div className="flex items-center justify-center h-full text-sm text-slate-500">
                  Belum ada transaksi lunas pada periode ini.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barChartData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 12, fill: "#64748b" }}
                      axisLine={{ stroke: "#e2e8f0" }}
                      tickLine={false}
                    />
                    <YAxis
                      tickFormatter={(value) => formatCompactRupiah(Number(value ?? 0))}
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      axisLine={false}
                      tickLine={false}
                      width={76}
                    />
                    <RechartsTooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid #e2e8f0",
                        boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="amount" name="Nominal" radius={[4, 4, 0, 0]} maxBarSize={64} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              Kategori Pengeluaran Lunas
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="h-72">
              {pieChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieChartData}
                      cx="50%"
                      cy="46%"
                      innerRadius={52}
                      outerRadius={82}
                      paddingAngle={3}
                      dataKey="value"
                    >
                      {pieChartData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{
                        borderRadius: "8px",
                        border: "1px solid #e2e8f0",
                        boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                        fontSize: "12px",
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: "12px" }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-slate-500">
                  Belum ada data pengeluaran lunas pada periode ini.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* AI Recommendations */}
      <Card className="bg-white border-slate-200">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-50 text-teal-700">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Rekomendasi Arus Kas AI
              </CardTitle>
              <p className="text-xs text-slate-500 mt-0.5">
                Analisis ringkas berdasarkan transaksi periode {MONTHS_ID[selectedMonth]} {selectedYear}
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={handleGenerateInsights}
            disabled={isGenerating || filteredTransactions.length === 0}
          >
            {isGenerating && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{isGenerating ? "Menganalisis..." : "Buat Rekomendasi"}</span>
          </Button>
        </CardHeader>
        <CardContent className="pt-4">
          {insights ? (
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-4">
              <SafeInsightsView text={insights} />
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Klik Buat Rekomendasi untuk menghasilkan catatan efisiensi biaya dan proyeksi arus kas dari data periode terpilih.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
