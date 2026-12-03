'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { formatCurrency, formatCompactRupiah } from '@/lib/format';
import {
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Wallet,
  CreditCard,
  Landmark,
  ChevronRight,
  Info,
  ExternalLink,
  BookOpen,
  FolderKanban,
  FileSpreadsheet,
  Sparkles,
  Calendar,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import Link from 'next/link';

interface DashboardData {
  summary: {
    totalRevenue: number;
    totalExpense: number;
    netProfit: number;
    totalAccountsReceivable: number;
    totalAccountsPayable: number;
    cashAndBank: number;
    periodLabel?: string;
    periodType?: string;
    startDate?: string;
    endDate?: string;
  };
  monthlyData: {
    name: string;
    pendapatan: number;
    beban: number;
  }[];
  expenseCategories: {
    name: string;
    value: number;
  }[];
  recentJournals: {
    id: string;
    date: string;
    description: string;
    amount: number;
    type: string;
  }[];
  overdueInvoices: {
    id: string;
    invoiceNumber: string;
    dueDate: string;
    customer: string;
    amount: number;
  }[];
  lowStockAlerts: {
    id: string;
    name: string;
    currentStock: number;
    minStock: number;
  }[];
  details?: {
    revenue: {
      total: number;
      byAccount: { code: string; name: string; amount: number; percentage: number }[];
      transactions: {
        id: string;
        date: string;
        entryNumber: string;
        description: string;
        accountName: string;
        amount: number;
      }[];
    };
    expense: {
      total: number;
      byAccount: { code: string; name: string; amount: number; percentage: number }[];
      transactions: {
        id: string;
        date: string;
        entryNumber: string;
        description: string;
        accountName: string;
        amount: number;
      }[];
    };
    profit: {
      revenue: number;
      expense: number;
      netProfit: number;
      profitMargin: number;
      status: string;
    };
    receivable: {
      total: number;
      invoices: {
        id: string;
        number: string;
        customer: string;
        dueDate: string;
        total: number;
        remaining: number;
        status: string;
      }[];
    };
    payable: {
      total: number;
      bills: {
        id: string;
        number: string;
        supplier: string;
        dueDate: string;
        total: number;
        remaining: number;
        status: string;
      }[];
    };
    cashAndBank: {
      total: number;
      accounts: {
        id: string;
        code: string;
        name: string;
        subType: string;
        balance: number;
      }[];
    };
  };
}

const COLORS = ['#1d4ed8', '#059669', '#0d9488', '#d97706', '#64748b', '#e11d48'];

const MONTHS = [
  { value: 1, label: 'Januari' },
  { value: 2, label: 'Februari' },
  { value: 3, label: 'Maret' },
  { value: 4, label: 'April' },
  { value: 5, label: 'Mei' },
  { value: 6, label: 'Juni' },
  { value: 7, label: 'Juli' },
  { value: 8, label: 'Agustus' },
  { value: 9, label: 'September' },
  { value: 10, label: 'Oktober' },
  { value: 11, label: 'November' },
  { value: 12, label: 'Desember' },
];

const QUARTERS = [
  { value: 1, label: 'Triwulan 1 (Jan - Mar)' },
  { value: 2, label: 'Triwulan 2 (Apr - Jun)' },
  { value: 3, label: 'Triwulan 3 (Jul - Sep)' },
  { value: 4, label: 'Triwulan 4 (Okt - Des)' },
];

const SEMESTERS = [
  { value: 1, label: 'Semester 1 (Jan - Jun)' },
  { value: 2, label: 'Semester 2 (Jul - Des)' },
];

const YEARS = [2024, 2025, 2026, 2027];

const computePeriodRange = (
  type: 'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR',
  year: number,
  month: number,
  quarter: number,
  semester: number
) => {
  let startDate = '';
  let endDate = '';
  let label = '';

  if (type === 'MONTH') {
    const startM = String(month).padStart(2, '0');
    const lastDay = new Date(year, month, 0).getDate();
    startDate = `${year}-${startM}-01`;
    endDate = `${year}-${startM}-${String(lastDay).padStart(2, '0')}`;
    const monthName = MONTHS.find((m) => m.value === month)?.label || '';
    label = `${monthName} ${year}`;
  } else if (type === 'QUARTER') {
    const startM = (quarter - 1) * 3 + 1;
    const endM = quarter * 3;
    const lastDay = new Date(year, endM, 0).getDate();
    startDate = `${year}-${String(startM).padStart(2, '0')}-01`;
    endDate = `${year}-${String(endM).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    label = `Triwulan ${quarter} ${year}`;
  } else if (type === 'SEMESTER') {
    const startM = semester === 1 ? 1 : 7;
    const endM = semester === 1 ? 6 : 12;
    const lastDay = new Date(year, endM, 0).getDate();
    startDate = `${year}-${String(startM).padStart(2, '0')}-01`;
    endDate = `${year}-${String(endM).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    label = `Semester ${semester} ${year}`;
  } else {
    startDate = `${year}-01-01`;
    endDate = `${year}-12-31`;
    label = `Tahun ${year}`;
  }

  return { startDate, endDate, label };
};


export default function DashboardPage() {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12
  const currentQuarter = Math.floor(now.getMonth() / 3) + 1; // 1-4
  const currentSemester = now.getMonth() < 6 ? 1 : 2; // 1-2

  const [periodType, setPeriodType] = useState<'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR'>('MONTH');
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonth);
  const [selectedQuarter, setSelectedQuarter] = useState<number>(currentQuarter);
  const [selectedSemester, setSelectedSemester] = useState<number>(currentSemester);
  const [refreshing, setRefreshing] = useState(false);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeModal, setActiveModal] = useState<
    'REVENUE' | 'EXPENSE' | 'PROFIT' | 'RECEIVABLE' | 'PAYABLE' | 'CASH' | null
  >(null);

  const loadData = async (
    type = periodType,
    yr = selectedYear,
    mo = selectedMonth,
    q = selectedQuarter,
    sem = selectedSemester
  ) => {
    try {
      setRefreshing(true);
      const { startDate, endDate, label } = computePeriodRange(type, yr, mo, q, sem);
      const params = new URLSearchParams({
        periodType: type,
        startDate,
        endDate,
        label,
        year: yr.toString(),
      });
      const response = await fetch(`/api/dashboard?${params.toString()}`);
      if (!response.ok) {
        throw new Error('Gagal mengambil data dashboard');
      }
      const result = await response.json();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(periodType, selectedYear, selectedMonth, selectedQuarter, selectedSemester);
  }, [periodType, selectedYear, selectedMonth, selectedQuarter, selectedSemester]);

  const handleResetToCurrentMonth = () => {
    const today = new Date();
    setPeriodType('MONTH');
    setSelectedYear(today.getFullYear());
    setSelectedMonth(today.getMonth() + 1);
  };

  const currentLabel =
    data?.summary?.periodLabel ||
    computePeriodRange(periodType, selectedYear, selectedMonth, selectedQuarter, selectedSemester).label;

  const profitMarginVal =
    data?.summary?.totalRevenue && data.summary.totalRevenue > 0
      ? ((data.summary.netProfit / data.summary.totalRevenue) * 100).toFixed(1)
      : '0';
  const isSurplus = (data?.summary?.netProfit || 0) >= 0;

  if (error) {
    return (
      <div className="flex items-center justify-center h-full p-6">
        <Card className="w-full max-w-md border-red-200">
          <CardHeader>
            <CardTitle className="text-red-600 flex items-center gap-2">
              <AlertCircle className="w-5 h-5" />
              Error
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p>{error}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">Ringkasan Keuangan</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Pilih kartu ringkasan untuk menelusuri rincian akun dan riwayat transaksi periode {currentLabel}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/kas-cepat">
              <span>Catat Kas Cepat</span>
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/analisis-ai">
              <Sparkles className="h-4 w-4" />
              <span>Analisis AI</span>
            </Link>
          </Button>
        </div>
      </div>

      {/* Dynamic Period Filter Toolbar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-lg border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-1">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            <span>Periode</span>
          </div>

          {/* Mode Selector */}
          <Select
            value={periodType}
            onValueChange={(val: 'MONTH' | 'QUARTER' | 'SEMESTER' | 'YEAR') => setPeriodType(val)}
          >
            <SelectTrigger className="w-[130px] sm:w-[140px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
              <SelectValue placeholder="Pilih Jenis" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="MONTH">Bulanan</SelectItem>
              <SelectItem value="QUARTER">Triwulan</SelectItem>
              <SelectItem value="SEMESTER">Semester</SelectItem>
              <SelectItem value="YEAR">Tahunan</SelectItem>
            </SelectContent>
          </Select>

          {/* Conditional Month Selector */}
          {periodType === 'MONTH' && (
            <Select
              value={selectedMonth.toString()}
              onValueChange={(val) => setSelectedMonth(parseInt(val))}
            >
              <SelectTrigger className="w-[145px] sm:w-[165px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
                <SelectValue placeholder="Pilih Bulan" />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={m.value.toString()}>
                    {m.label} {m.value === currentMonth && selectedYear === currentYear ? '(Berjalan)' : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Conditional Quarter Selector */}
          {periodType === 'QUARTER' && (
            <Select
              value={selectedQuarter.toString()}
              onValueChange={(val) => setSelectedQuarter(parseInt(val))}
            >
              <SelectTrigger className="w-[185px] sm:w-[205px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
                <SelectValue placeholder="Pilih Triwulan" />
              </SelectTrigger>
              <SelectContent>
                {QUARTERS.map((q) => (
                  <SelectItem key={q.value} value={q.value.toString()}>
                    {q.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Conditional Semester Selector */}
          {periodType === 'SEMESTER' && (
            <Select
              value={selectedSemester.toString()}
              onValueChange={(val) => setSelectedSemester(parseInt(val))}
            >
              <SelectTrigger className="w-[185px] sm:w-[205px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200">
                <SelectValue placeholder="Pilih Semester" />
              </SelectTrigger>
              <SelectContent>
                {SEMESTERS.map((s) => (
                  <SelectItem key={s.value} value={s.value.toString()}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Year Selector */}
          <Select
            value={selectedYear.toString()}
            onValueChange={(val) => setSelectedYear(parseInt(val))}
          >
            <SelectTrigger className="w-[95px] sm:w-[105px] h-9 text-xs sm:text-sm font-medium bg-slate-50 border-slate-200 tabular-nums">
              <SelectValue placeholder="Tahun" />
            </SelectTrigger>
            <SelectContent>
              {YEARS.map((y) => (
                <SelectItem key={y} value={y.toString()}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Active Period Badge + Margin Status + Quick Reset Button */}
        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <Badge
            variant="outline"
            className="bg-slate-50 border-slate-200 text-slate-700 font-medium px-2.5 py-1 text-xs flex items-center gap-1.5"
          >
            {refreshing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-700" />
            ) : (
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{currentLabel}</span>
          </Badge>

          {!loading && (
            <span
              className={`inline-flex items-center rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                isSurplus
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-rose-200 bg-rose-50 text-rose-700'
              }`}
            >
              {isSurplus ? `Margin +${profitMarginVal}%` : `Defisit ${profitMarginVal}%`}
            </span>
          )}

          {(periodType !== 'MONTH' || selectedMonth !== currentMonth || selectedYear !== currentYear) && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetToCurrentMonth}
              className="h-8 text-xs px-2.5"
              title="Kembali ke Bulan Berjalan"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Bulan Berjalan</span>
            </Button>
          )}
        </div>
      </div>

      {/* Interactive Stat Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* 1. Total Pendapatan */}
        <Card
          onClick={() => setActiveModal('REVENUE')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Pendapatan
            </CardTitle>
            <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-700">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div className="text-2xl font-bold text-emerald-700 tabular-nums tracking-tight">
                  {formatCurrency(data?.summary.totalRevenue || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Rincian akun &amp; transaksi
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 2. Total Beban */}
        <Card
          onClick={() => setActiveModal('EXPENSE')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Beban
            </CardTitle>
            <div className="p-1.5 rounded-md bg-rose-50 text-rose-700">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div className="text-2xl font-bold text-rose-600 tabular-nums tracking-tight">
                  {formatCurrency(data?.summary.totalExpense || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Rincian akun &amp; transaksi
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 3. Laba/Rugi Bersih */}
        <Card
          onClick={() => setActiveModal('PROFIT')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Laba / Rugi Bersih
            </CardTitle>
            <div className="p-1.5 rounded-md bg-blue-50 text-blue-700">
              <Landmark className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div
                  className={`text-2xl font-bold tabular-nums tracking-tight ${
                    (data?.summary.netProfit || 0) >= 0 ? 'text-slate-900' : 'text-rose-600'
                  }`}
                >
                  {formatCurrency(data?.summary.netProfit || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Analisis surplus &amp; margin
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 4. Total Piutang */}
        <Card
          onClick={() => setActiveModal('RECEIVABLE')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Piutang
            </CardTitle>
            <div className="p-1.5 rounded-md bg-amber-50 text-amber-700">
              <Clock className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatCurrency(data?.summary.totalAccountsReceivable || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Status invoice &amp; pelanggan
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 5. Total Hutang */}
        <Card
          onClick={() => setActiveModal('PAYABLE')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Hutang
            </CardTitle>
            <div className="p-1.5 rounded-md bg-slate-100 text-slate-700">
              <CreditCard className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatCurrency(data?.summary.totalAccountsPayable || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Tagihan hutang supplier
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* 6. Saldo Kas & Bank */}
        <Card
          onClick={() => setActiveModal('CASH')}
          className="cursor-pointer transition-all duration-150 hover:shadow-md hover:border-slate-300 hover:-translate-y-0.5 active:scale-[0.99] group bg-white"
        >
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Saldo Kas &amp; Bank
            </CardTitle>
            <div className="p-1.5 rounded-md bg-teal-50 text-teal-700">
              <Wallet className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-8 w-[140px]" />
            ) : (
              <>
                <div className="text-2xl font-bold text-teal-700 tabular-nums tracking-tight">
                  {formatCurrency(data?.summary.cashAndBank || 0)}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span className="font-medium text-slate-600 group-hover:text-blue-700 transition-colors">
                    Rincian kas &amp; rekening bank
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Charts */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-7">
        {/* Chart Pendapatan vs Beban */}
        <Card className="col-span-1 md:col-span-2 lg:col-span-4 bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              {periodType === 'MONTH' ? `Pendapatan vs Beban (Tren 6 Bulan s/d ${currentLabel})` : `Pendapatan vs Beban (${currentLabel})`}
            </CardTitle>
          </CardHeader>
          <CardContent className="pl-2 pt-2">
            {loading ? (
              <Skeleton className="h-[340px] w-full" />
            ) : (
              <ResponsiveContainer width="100%" height={340}>
                <BarChart data={data?.monthlyData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={{ stroke: '#e2e8f0' }} tickLine={false} />
                  <YAxis tickFormatter={(value) => formatCompactRupiah(Number(value ?? 0))} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} width={76} />
                  <RechartsTooltip
                    formatter={(value) => formatCurrency(Number(value ?? 0))}
                    contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', fontSize: '12px' }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="pendapatan" name="Pendapatan" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="beban" name="Beban" fill="#e11d48" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        {/* Chart Kategori Beban */}
        <Card className="col-span-1 md:col-span-2 lg:col-span-3 bg-white">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">Rincian Beban ({currentLabel})</CardTitle>
          </CardHeader>
          <CardContent className="pt-2">
            {loading ? (
              <Skeleton className="h-[340px] w-full" />
            ) : (
              <div className="h-[340px] flex items-center justify-center">
                {data?.expenseCategories && data.expenseCategories.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.expenseCategories}
                        cx="50%"
                        cy="46%"
                        innerRadius={58}
                        outerRadius={86}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {data.expenseCategories.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <RechartsTooltip
                        formatter={(value) => formatCurrency(Number(value ?? 0))}
                        contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 4px 12px rgba(15,23,42,0.08)', fontSize: '12px' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-sm text-slate-500">Tidak ada data beban pada periode ini.</div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {/* Transaksi Terakhir */}
        <Card className="col-span-1 lg:col-span-2 bg-white">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold text-slate-900">Transaksi Terakhir</CardTitle>
            <Link href="/jurnal" className="text-xs font-medium text-blue-700 hover:underline">
              Lihat Semua Jurnal
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-[200px] w-full" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tanggal</TableHead>
                    <TableHead>Deskripsi</TableHead>
                    <TableHead>Tipe</TableHead>
                    <TableHead className="text-right">Jumlah</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data?.recentJournals && data.recentJournals.length > 0 ? (
                    data.recentJournals.map((journal) => (
                      <TableRow key={journal.id}>
                        <TableCell className="tabular-nums text-slate-600 whitespace-nowrap">{journal.date}</TableCell>
                        <TableCell className="font-medium text-slate-900">{journal.description}</TableCell>
                        <TableCell>
                          <Badge variant="outline">{journal.type}</Badge>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums whitespace-nowrap">
                          {formatCurrency(journal.amount)}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={4} className="text-center text-muted-foreground py-4">
                        Belum ada transaksi
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Peringatan & Jatuh Tempo */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-red-600 flex items-center gap-2 text-base">
                <AlertCircle className="h-4 w-4" />
                Faktur Jatuh Tempo
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-[100px] w-full" />
              ) : (
                <div className="space-y-4">
                  {data?.overdueInvoices && data.overdueInvoices.length > 0 ? (
                    data.overdueInvoices.map((invoice) => (
                      <div
                        key={invoice.id}
                        className="flex justify-between items-center text-sm border-b pb-2 last:border-0 last:pb-0"
                      >
                        <div>
                          <p className="font-medium">{invoice.invoiceNumber}</p>
                          <p className="text-muted-foreground">{invoice.customer}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium text-red-600">
                            {formatCurrency(invoice.amount)}
                          </p>
                          <p className="text-xs text-muted-foreground">{invoice.dueDate}</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                      Tidak ada faktur jatuh tempo
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-orange-600 flex items-center gap-2 text-base">
                <AlertCircle className="h-4 w-4" />
                Stok Menipis
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <Skeleton className="h-[100px] w-full" />
              ) : (
                <div className="space-y-4">
                  {data?.lowStockAlerts && data.lowStockAlerts.length > 0 ? (
                    data.lowStockAlerts.map((item) => (
                      <div
                        key={item.id}
                        className="flex justify-between items-center text-sm border-b pb-2 last:border-0 last:pb-0"
                      >
                        <p className="font-medium">{item.name}</p>
                        <p className="text-orange-600 font-medium">
                          {item.currentStock}{' '}
                          <span className="text-xs text-muted-foreground">
                            / {item.minStock}
                          </span>
                        </p>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-muted-foreground flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                      Stok aman
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ==================== INTERACTIVE DETAIL DIALOG ==================== */}
      <Dialog
        open={activeModal !== null}
        onOpenChange={(open) => !open && setActiveModal(null)}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          {/* 1. REVENUE MODAL */}
          {activeModal === 'REVENUE' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
                    <ArrowUpRight className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Rincian Total Pendapatan</DialogTitle>
                    <DialogDescription>
                      Realisasi seluruh pendapatan operasional & proyek periode {currentLabel}.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Total Banner */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-transparent border border-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-emerald-800 uppercase tracking-wider">
                    Total Pendapatan Terverifikasi
                  </p>
                  <p className="text-2xl font-extrabold text-emerald-700">
                    {formatCurrency(data?.details?.revenue.total || data?.summary.totalRevenue || 0)}
                  </p>
                </div>
                <div className="text-xs text-emerald-700 bg-white/80 px-3 py-1.5 rounded-lg border border-emerald-200 font-medium self-start sm:self-auto">
                  {data?.details?.revenue.byAccount.length || 0} Akun Pendapatan Aktif
                </div>
              </div>

              {/* Tabs: Breakdown & Transactions */}
              <Tabs defaultValue="akun" className="w-full">
                <TabsList className="grid grid-cols-2 w-full max-w-xs mb-3">
                  <TabsTrigger value="akun">Rincian per Akun</TabsTrigger>
                  <TabsTrigger value="transaksi">
                    Transaksi Jurnal ({data?.details?.revenue.transactions.length || 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="akun">
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader className="bg-slate-50">
                        <TableRow>
                          <TableHead>Kode & Akun</TableHead>
                          <TableHead className="w-32">Kontribusi</TableHead>
                          <TableHead className="text-right">Nominal (Rp)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.details?.revenue.byAccount &&
                        data.details.revenue.byAccount.length > 0 ? (
                          data.details.revenue.byAccount.map((acc) => (
                            <TableRow key={acc.code}>
                              <TableCell>
                                <span className="font-mono text-xs font-semibold text-slate-500 mr-2">
                                  {acc.code}
                                </span>
                                <span className="font-medium text-slate-800">{acc.name}</span>
                              </TableCell>
                              <TableCell>
                                <div className="space-y-1">
                                  <div className="text-xs font-semibold text-emerald-700">
                                    {acc.percentage}%
                                  </div>
                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className="bg-emerald-500 h-1.5 rounded-full"
                                      style={{ width: `${Math.min(acc.percentage, 100)}%` }}
                                    />
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-bold text-emerald-600">
                                {formatCurrency(acc.amount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center text-muted-foreground py-6">
                              Belum ada pendapatan yang tercatat pada periode {currentLabel}.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="transaksi">
                  <div className="border rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-slate-50 sticky top-0">
                        <TableRow>
                          <TableHead>Tanggal</TableHead>
                          <TableHead>No. Jurnal</TableHead>
                          <TableHead>Keterangan</TableHead>
                          <TableHead className="text-right">Jumlah</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.details?.revenue.transactions &&
                        data.details.revenue.transactions.length > 0 ? (
                          data.details.revenue.transactions.map((tx) => (
                            <TableRow key={tx.id}>
                              <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                                {tx.date}
                              </TableCell>
                              <TableCell className="font-mono text-xs font-semibold text-blue-600 whitespace-nowrap">
                                {tx.entryNumber}
                              </TableCell>
                              <TableCell className="text-xs text-slate-700">
                                <div>{tx.description}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {tx.accountName}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-semibold text-xs text-emerald-600 whitespace-nowrap">
                                {formatCurrency(tx.amount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                              Tidak ada riwayat transaksi pendapatan periode {currentLabel}.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Link href="/jurnal">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <BookOpen size={14} /> Jurnal Umum
                  </Button>
                </Link>
                <Link href="/laporan/kka-snt">
                  <Button variant="outline" size="sm" className="gap-1.5 text-emerald-700">
                    <FolderKanban size={14} /> Laporan Proyek SNT
                  </Button>
                </Link>
                <Link href="/laporan/laba-rugi">
                  <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                    <FileSpreadsheet size={14} /> Laporan Laba Rugi
                  </Button>
                </Link>
              </DialogFooter>
            </div>
          )}

          {/* 2. EXPENSE MODAL */}
          {activeModal === 'EXPENSE' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
                    <ArrowDownRight className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Rincian Total Beban</DialogTitle>
                    <DialogDescription>
                      Rincian seluruh beban operasional dan biaya kegiatan periode {currentLabel}.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Total Banner */}
              <div className="p-4 rounded-xl bg-gradient-to-r from-rose-500/10 via-orange-500/10 to-transparent border border-rose-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-rose-800 uppercase tracking-wider">
                    Total Pengeluaran Beban
                  </p>
                  <p className="text-2xl font-extrabold text-rose-700">
                    {formatCurrency(data?.details?.expense.total || data?.summary.totalExpense || 0)}
                  </p>
                </div>
                <div className="text-xs text-rose-700 bg-white/80 px-3 py-1.5 rounded-lg border border-rose-200 font-medium self-start sm:self-auto">
                  {data?.details?.expense.byAccount.length || 0} Akun Beban Aktif
                </div>
              </div>

              {/* Tabs: Breakdown & Transactions */}
              <Tabs defaultValue="akun" className="w-full">
                <TabsList className="grid grid-cols-2 w-full max-w-xs mb-3">
                  <TabsTrigger value="akun">Rincian per Akun</TabsTrigger>
                  <TabsTrigger value="transaksi">
                    Transaksi Jurnal ({data?.details?.expense.transactions.length || 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="akun">
                  <div className="border rounded-lg overflow-hidden">
                    <Table>
                      <TableHeader className="bg-slate-50">
                        <TableRow>
                          <TableHead>Kode & Akun</TableHead>
                          <TableHead className="w-32">Porsi</TableHead>
                          <TableHead className="text-right">Nominal (Rp)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.details?.expense.byAccount &&
                        data.details.expense.byAccount.length > 0 ? (
                          data.details.expense.byAccount.map((acc) => (
                            <TableRow key={acc.code}>
                              <TableCell>
                                <span className="font-mono text-xs font-semibold text-slate-500 mr-2">
                                  {acc.code}
                                </span>
                                <span className="font-medium text-slate-800">{acc.name}</span>
                              </TableCell>
                              <TableCell>
                                <div className="space-y-1">
                                  <div className="text-xs font-semibold text-rose-700">
                                    {acc.percentage}%
                                  </div>
                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className="bg-rose-500 h-1.5 rounded-full"
                                      style={{ width: `${Math.min(acc.percentage, 100)}%` }}
                                    />
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-bold text-rose-600">
                                {formatCurrency(acc.amount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={3} className="text-center text-muted-foreground py-6">
                              Belum ada beban yang tercatat pada periode {currentLabel}.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>

                <TabsContent value="transaksi">
                  <div className="border rounded-lg overflow-hidden max-h-72 overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-slate-50 sticky top-0">
                        <TableRow>
                          <TableHead>Tanggal</TableHead>
                          <TableHead>No. Jurnal</TableHead>
                          <TableHead>Keterangan</TableHead>
                          <TableHead className="text-right">Jumlah</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data?.details?.expense.transactions &&
                        data.details.expense.transactions.length > 0 ? (
                          data.details.expense.transactions.map((tx) => (
                            <TableRow key={tx.id}>
                              <TableCell className="text-xs text-slate-500 whitespace-nowrap">
                                {tx.date}
                              </TableCell>
                              <TableCell className="font-mono text-xs font-semibold text-blue-600 whitespace-nowrap">
                                {tx.entryNumber}
                              </TableCell>
                              <TableCell className="text-xs text-slate-700">
                                <div>{tx.description}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {tx.accountName}
                                </div>
                              </TableCell>
                              <TableCell className="text-right font-semibold text-xs text-rose-600 whitespace-nowrap">
                                {formatCurrency(tx.amount)}
                              </TableCell>
                            </TableRow>
                          ))
                        ) : (
                          <TableRow>
                            <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                              Tidak ada riwayat transaksi beban periode {currentLabel}.
                            </TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Link href="/pengeluaran">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <Wallet size={14} /> Pengeluaran SNT
                  </Button>
                </Link>
                <Link href="/jurnal">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <BookOpen size={14} /> Jurnal Umum
                  </Button>
                </Link>
                <Link href="/laporan/laba-rugi">
                  <Button size="sm" className="bg-rose-600 hover:bg-rose-700 text-white gap-1.5">
                    <FileSpreadsheet size={14} /> Laporan Laba Rugi
                  </Button>
                </Link>
              </DialogFooter>
            </div>
          )}

          {/* 3. PROFIT MODAL */}
          {activeModal === 'PROFIT' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                    <Landmark className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Analisis Laba / Rugi Bersih</DialogTitle>
                    <DialogDescription>
                      Kalkulasi kinerja keuangan murni antara pendapatan dan seluruh beban periode {currentLabel}.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              {/* Formula Card */}
              <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-600 font-medium">Total Pendapatan ({currentLabel})</span>
                  <span className="font-bold text-emerald-600">
                    + {formatCurrency(data?.summary.totalRevenue || 0)}
                  </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-slate-600 font-medium">Total Beban Operasional & Proyek ({currentLabel})</span>
                  <span className="font-bold text-rose-600">
                    - {formatCurrency(data?.summary.totalExpense || 0)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-300 flex justify-between items-center">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Laba (Rugi) Bersih Berjalan
                    </p>
                    <Badge
                      className={
                        (data?.summary.netProfit || 0) >= 0
                          ? 'bg-blue-600 text-white mt-1'
                          : 'bg-rose-600 text-white mt-1'
                      }
                    >
                      {(data?.summary.netProfit || 0) >= 0
                        ? 'SURPLUS KEUNTUNGAN'
                        : 'DEFISIT BERJALAN'}
                    </Badge>
                  </div>
                  <div className="text-right">
                    <p
                      className={`text-2xl font-extrabold ${
                        (data?.summary.netProfit || 0) >= 0 ? 'text-blue-700' : 'text-rose-700'
                      }`}
                    >
                      {formatCurrency(data?.summary.netProfit || 0)}
                    </p>
                    <p className="text-xs text-slate-500">
                      Margin Keuntungan: <span className="font-bold text-slate-800">{data?.details?.profit.profitMargin || 0}%</span>
                    </p>
                  </div>
                </div>
              </div>

              {/* Friendly Explanation */}
              <div className="p-4 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-blue-900 flex gap-3">
                <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-blue-900">Penjelasan Ringkas</p>
                  <p className="text-blue-800 leading-relaxed">
                    Laba Bersih adalah sisa dana bersih dari pendapatan riil yang masuk setelah dikurangi
                    seluruh pengeluaran operasional dan biaya kegiatan yang telah dibukukan. Angka surplus
                    menunjukkan dana operasional perusahaan berada dalam posisi sehat.
                  </p>
                </div>
              </div>

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Link href="/laporan/arus-kas">
                  <Button variant="outline" size="sm" className="gap-1.5">
                    <Wallet size={14} /> Laporan Arus Kas
                  </Button>
                </Link>
                <Link href="/laporan/kka-snt">
                  <Button variant="outline" size="sm" className="gap-1.5 text-emerald-700">
                    <FolderKanban size={14} /> Laporan Proyek SNT
                  </Button>
                </Link>
                <Link href="/laporan/laba-rugi">
                  <Button size="sm" className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                    <FileSpreadsheet size={14} /> Laporan Laba Rugi
                  </Button>
                </Link>
              </DialogFooter>
            </div>
          )}

          {/* 4. RECEIVABLE MODAL */}
          {activeModal === 'RECEIVABLE' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-orange-50 text-orange-600">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Rincian Piutang Usaha</DialogTitle>
                    <DialogDescription>
                      Daftar tagihan penjualan / invoice yang belum dilunasi oleh pelanggan.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-4 rounded-xl bg-orange-50/60 border border-orange-200 flex justify-between items-center">
                <div>
                  <p className="text-xs font-semibold text-orange-800 uppercase tracking-wider">
                    Total Piutang Berjalan
                  </p>
                  <p className="text-2xl font-extrabold text-orange-700">
                    {formatCurrency(data?.summary.totalAccountsReceivable || 0)}
                  </p>
                </div>
              </div>

              {data?.details?.receivable.invoices && data.details.receivable.invoices.length > 0 ? (
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead>No. Invoice</TableHead>
                        <TableHead>Pelanggan</TableHead>
                        <TableHead>Jatuh Tempo</TableHead>
                        <TableHead className="text-right">Sisa Piutang</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.details.receivable.invoices.map((inv) => (
                        <TableRow key={inv.id}>
                          <TableCell className="font-mono text-xs font-semibold text-blue-600">
                            {inv.number}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-800">
                            {inv.customer}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500">{inv.dueDate}</TableCell>
                          <TableCell className="text-right text-xs font-bold text-orange-600">
                            {formatCurrency(inv.remaining)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="p-8 text-center border rounded-lg bg-slate-50 space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                  <p className="font-semibold text-slate-800">Tidak Ada Piutang Tertunggak</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Seluruh transaksi penjualan dan tagihan invoice saat ini berstatus lunas atau belum ada
                    faktur piutang yang jatuh tempo.
                  </p>
                </div>
              )}

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Link href="/piutang/aging">
                  <Button variant="outline" size="sm">
                    Laporan Aging Piutang
                  </Button>
                </Link>
                <Link href="/piutang/invoice/baru">
                  <Button variant="outline" size="sm">
                    Buat Invoice Baru
                  </Button>
                </Link>
                <Link href="/piutang">
                  <Button size="sm" className="bg-orange-600 hover:bg-orange-700 text-white">
                    Kelola Piutang Usaha
                  </Button>
                </Link>
              </DialogFooter>
            </div>
          )}

          {/* 5. PAYABLE MODAL */}
          {activeModal === 'PAYABLE' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-md bg-slate-100 text-slate-700">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Rincian Hutang Usaha</DialogTitle>
                    <DialogDescription>
                      Daftar tagihan operasional dari supplier/vendor yang belum dibayarkan.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex justify-between items-center">
                <div>
                  <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    Total Hutang Berjalan
                  </p>
                  <p className="text-2xl font-bold text-slate-900 tabular-nums">
                    {formatCurrency(data?.summary.totalAccountsPayable || 0)}
                  </p>
                </div>
              </div>

              {data?.details?.payable.bills && data.details.payable.bills.length > 0 ? (
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow>
                        <TableHead>No. Tagihan</TableHead>
                        <TableHead>Supplier</TableHead>
                        <TableHead>Jatuh Tempo</TableHead>
                        <TableHead className="text-right">Sisa Hutang</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.details.payable.bills.map((bill) => (
                        <TableRow key={bill.id}>
                          <TableCell className="font-mono text-xs font-semibold text-blue-700">
                            {bill.number}
                          </TableCell>
                          <TableCell className="text-xs font-medium text-slate-800">
                            {bill.supplier}
                          </TableCell>
                          <TableCell className="text-xs text-slate-500 tabular-nums">{bill.dueDate}</TableCell>
                          <TableCell className="text-right text-xs font-bold text-slate-900 tabular-nums">
                            {formatCurrency(bill.remaining)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="p-8 text-center border rounded-lg bg-slate-50 space-y-2">
                  <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                  <p className="font-semibold text-slate-800">Tidak Ada Hutang Tertunggak</p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Seluruh kewajiban hutang operasional dan tagihan supplier saat ini berstatus lunas.
                  </p>
                </div>
              )}

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Button variant="outline" size="sm" asChild>
                  <Link href="/hutang/aging">Laporan Aging Hutang</Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/hutang/tagihan/baru">Input Tagihan Baru</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href="/hutang">Kelola Hutang Usaha</Link>
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* 6. CASH & BANK MODAL */}
          {activeModal === 'CASH' && (
            <div className="space-y-4">
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-teal-50 text-teal-600">
                    <Wallet className="w-5 h-5" />
                  </div>
                  <div>
                    <DialogTitle className="text-xl">Rincian Saldo Kas & Bank</DialogTitle>
                    <DialogDescription>
                      Posisi saldo likuid di seluruh rekening perbankan dan kas tunai perusahaan.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="p-4 rounded-xl bg-teal-50/60 border border-teal-200 flex justify-between items-center">
                <div>
                  <p className="text-xs font-semibold text-teal-800 uppercase tracking-wider">
                    Total Likuiditas Kas & Bank
                  </p>
                  <p className="text-2xl font-extrabold text-teal-700">
                    {formatCurrency(data?.summary.cashAndBank || 0)}
                  </p>
                </div>
                <div className="text-xs text-teal-700 bg-white/80 px-3 py-1.5 rounded-lg border border-teal-200 font-medium">
                  {data?.details?.cashAndBank.accounts.length || 0} Rekening / Akun
                </div>
              </div>

              <div className="border rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50">
                    <TableRow>
                      <TableHead>Kode Akun</TableHead>
                      <TableHead>Nama Akun / Rekening</TableHead>
                      <TableHead>Kategori</TableHead>
                      <TableHead className="text-right">Saldo Saat Ini</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data?.details?.cashAndBank.accounts &&
                    data.details.cashAndBank.accounts.length > 0 ? (
                      data.details.cashAndBank.accounts.map((acc) => (
                        <TableRow key={acc.id}>
                          <TableCell className="font-mono text-xs font-semibold text-slate-500">
                            {acc.code}
                          </TableCell>
                          <TableCell className="font-medium text-slate-900 text-xs sm:text-sm">
                            {acc.name}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-[10px]">
                              {acc.subType || 'Kas & Bank'}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={`text-right font-bold text-xs sm:text-sm ${
                              acc.balance > 0
                                ? 'text-teal-700'
                                : acc.balance < 0
                                ? 'text-rose-600'
                                : 'text-slate-400'
                            }`}
                          >
                            {formatCurrency(acc.balance)}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                          Tidak ada data akun kas & bank.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              <DialogFooter className="flex flex-wrap gap-2 pt-3 border-t">
                <Link href="/bank/rekonsiliasi">
                  <Button variant="outline" size="sm">
                    Rekonsiliasi Bank
                  </Button>
                </Link>
                <Link href="/laporan/arus-kas">
                  <Button variant="outline" size="sm">
                    Laporan Arus Kas
                  </Button>
                </Link>
                <Link href="/bank/akun">
                  <Button size="sm" className="bg-teal-600 hover:bg-teal-700 text-white">
                    Kelola Akun Bank
                  </Button>
                </Link>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
