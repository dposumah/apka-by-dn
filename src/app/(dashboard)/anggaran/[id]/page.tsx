'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency, MONTHS_ID } from '@/lib/format';

interface BudgetLineDetail {
  id: string;
  accountId: string;
  account?: { id: string; code: string; name: string; type: string };
  monthlyAmounts: number[];
  actualAmounts: number[];
  totalAmount: number;
  totalActual: number;
}

interface BudgetDetail {
  id: string;
  name: string;
  fiscalPeriodId: string;
  fiscalPeriodName: string;
  status: string;
  lines: BudgetLineDetail[];
}

export default function DetailAnggaranPage() {
  const { id } = useParams();
  const [budget, setBudget] = useState<BudgetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBudget = async () => {
      try {
        const res = await fetch(`/api/budgets/${id}`, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Data anggaran tidak ditemukan');
        setBudget(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat detail anggaran');
      } finally {
        setLoading(false);
      }
    };
    fetchBudget();
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !budget) {
    return (
      <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-4">
        <p className="text-sm text-rose-700">{error || 'Data tidak ditemukan.'}</p>
        <Button size="sm" variant="outline" asChild>
          <Link href="/anggaran">Kembali ke Daftar Anggaran</Link>
        </Button>
      </div>
    );
  }

  const revenueLines = budget.lines.filter((l) => l.account?.type === 'REVENUE');
  const expenseLines = budget.lines.filter((l) => l.account?.type !== 'REVENUE');

  const totalRevBudget = revenueLines.reduce((s, l) => s + l.totalAmount, 0);
  const totalRevActual = revenueLines.reduce((s, l) => s + l.totalActual, 0);
  const totalExpBudget = expenseLines.reduce((s, l) => s + l.totalAmount, 0);
  const totalExpActual = expenseLines.reduce((s, l) => s + l.totalActual, 0);

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <Link
            href="/anggaran"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar Anggaran
          </Link>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">{budget.name}</h1>
            <Badge
              variant="outline"
              className={
                budget.status === 'ACTIVE'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }
            >
              {budget.status}
            </Badge>
          </div>
          <p className="text-xs text-slate-500">
            Periode Fiskal {budget.fiscalPeriodName} · Realisasi dihitung otomatis dari Jurnal Umum berstatus POSTED.
          </p>
        </div>

        <Button size="sm" variant="outline" asChild>
          <Link href="/proyeksi-re">
            <TrendingUp className="h-4 w-4 mr-1.5" />
            Buka Proyeksi & Target RE
          </Link>
        </Button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="bg-white border-slate-200">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-semibold text-slate-500">
              Target Pendapatan ({budget.fiscalPeriodName})
            </CardDescription>
            <CardTitle className="text-xl font-bold text-emerald-700 tabular-nums">
              {formatCurrency(totalRevBudget)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500 tabular-nums">
            Realisasi Jurnal: {formatCurrency(totalRevActual)}
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-semibold text-slate-500">
              Pagu Beban ({budget.fiscalPeriodName})
            </CardDescription>
            <CardTitle className="text-xl font-bold text-rose-600 tabular-nums">
              {formatCurrency(totalExpBudget)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500 tabular-nums">
            Realisasi Jurnal: {formatCurrency(totalExpActual)}
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-semibold text-slate-500">
              Target Laba Bersih Anggaran
            </CardDescription>
            <CardTitle
              className={`text-xl font-bold tabular-nums ${
                totalRevBudget - totalExpBudget >= 0 ? 'text-blue-700' : 'text-rose-600'
              }`}
            >
              {formatCurrency(totalRevBudget - totalExpBudget)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-slate-500 tabular-nums">
            Realisasi Net: {formatCurrency(totalRevActual - totalExpActual)}
          </CardContent>
        </Card>
      </div>

      {/* Monitoring Table per Account */}
      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Monitoring Anggaran per Akun COA
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead className="text-xs font-semibold">Akun COA</TableHead>
                <TableHead className="text-xs font-semibold">Tipe</TableHead>
                <TableHead className="text-xs font-semibold text-right">Anggaran (1 Tahun)</TableHead>
                <TableHead className="text-xs font-semibold text-right">Realisasi Jurnal</TableHead>
                <TableHead className="text-xs font-semibold text-right">Varian</TableHead>
                <TableHead className="text-xs font-semibold text-center">Serapan</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {budget.lines.map((line) => {
                const isRevenue = line.account?.type === 'REVENUE';
                const variance = isRevenue
                  ? line.totalActual - line.totalAmount
                  : line.totalAmount - line.totalActual;
                const percent =
                  line.totalAmount > 0 ? (line.totalActual / line.totalAmount) * 100 : 0;

                const statusClass = isRevenue
                  ? percent >= 100
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                  : percent > 100
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : percent > 80
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                return (
                  <TableRow key={line.id}>
                    <TableCell className="text-xs font-medium text-slate-900">
                      {line.account ? `${line.account.code} — ${line.account.name}` : line.accountId}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {isRevenue ? 'Pendapatan' : 'Beban'}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-medium">
                      {formatCurrency(line.totalAmount)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums">
                      {formatCurrency(line.totalActual)}
                    </TableCell>
                    <TableCell
                      className={`text-xs text-right tabular-nums font-semibold ${
                        variance < 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {variance >= 0 ? '+' : ''}
                      {formatCurrency(variance)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className={`text-[11px] tabular-nums ${statusClass}`}>
                        {percent.toFixed(1)}%
                      </Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* 12-Month Breakdown Table */}
      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Distribusi Anggaran 12 Bulan ({budget.fiscalPeriodName})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead className="text-xs font-semibold min-w-[200px]">Akun</TableHead>
                {MONTHS_ID.map((m) => (
                  <TableHead key={m} className="text-xs font-semibold text-right whitespace-nowrap">
                    {m.slice(0, 3)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {budget.lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="text-xs font-medium text-slate-900 whitespace-nowrap">
                    {line.account ? `${line.account.code} ${line.account.name}` : line.accountId}
                  </TableCell>
                  {line.monthlyAmounts.map((amt, i) => (
                    <TableCell key={i} className="text-xs text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatCurrency(amt)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
