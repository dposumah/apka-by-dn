'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Plus, Target, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCurrency } from '@/lib/format';

interface BudgetRow {
  id: string;
  name: string;
  fiscalPeriodId: string;
  fiscalPeriodName: string;
  status: string;
  totalBudget: number;
  totalRevenueBudget: number;
  totalExpenseBudget: number;
  totalRealized: number;
}

export default function AnggaranPage() {
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBudgets = async () => {
      try {
        const res = await fetch('/api/budgets', { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat daftar anggaran');
        setBudgets(Array.isArray(data) ? data : []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal memuat anggaran');
      } finally {
        setLoading(false);
      }
    };
    fetchBudgets();
  }, []);

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Daftar Anggaran</h1>
          <p className="text-sm text-slate-500">
            Pantau pagu anggaran tahunan, realisasi jurnal terposting, dan hasil sinkronisasi Proyeksi RE.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/proyeksi-re">
              <TrendingUp className="h-4 w-4 mr-1.5" />
              Proyeksi & Target RE
            </Link>
          </Button>
          <Button size="sm" asChild>
            <Link href="/anggaran/baru">
              <Plus className="h-4 w-4 mr-1.5" />
              Buat Anggaran
            </Link>
          </Button>
        </div>
      </div>

      <Card className="bg-white border-slate-200">
        <CardContent className="p-0 overflow-x-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-700">{error}</div>
          ) : budgets.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <Target className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-slate-800">Belum ada data anggaran</p>
                <p className="text-xs text-slate-500">
                  Buat anggaran baru secara manual atau sinkronkan langsung dari modul Proyeksi & Target RE 2027.
                </p>
              </div>
              <div className="flex justify-center gap-2 pt-1">
                <Button size="sm" variant="outline" asChild>
                  <Link href="/proyeksi-re">Buka Proyeksi RE 2027</Link>
                </Button>
                <Button size="sm" asChild>
                  <Link href="/anggaran/baru">Buat Anggaran Manual</Link>
                </Button>
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50/80">
                  <TableHead className="text-xs font-semibold">Nama Anggaran</TableHead>
                  <TableHead className="text-xs font-semibold">Periode Fiskal</TableHead>
                  <TableHead className="text-xs font-semibold">Status</TableHead>
                  <TableHead className="text-xs font-semibold text-right">Target Pendapatan</TableHead>
                  <TableHead className="text-xs font-semibold text-right">Pagu Beban</TableHead>
                  <TableHead className="text-xs font-semibold text-right">Realisasi Jurnal</TableHead>
                  <TableHead className="text-xs font-semibold text-center">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {budgets.map((b) => (
                  <TableRow key={b.id} className="hover:bg-slate-50/60">
                    <TableCell className="text-sm font-medium text-slate-900">{b.name}</TableCell>
                    <TableCell className="text-xs text-slate-700 tabular-nums">
                      {b.fiscalPeriodName}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          b.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : b.status === 'CLOSED'
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }
                      >
                        {b.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-medium text-emerald-700">
                      {formatCurrency(b.totalRevenueBudget)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-medium text-slate-900">
                      {formatCurrency(b.totalExpenseBudget)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(b.totalRealized)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Link
                        href={`/anggaran/${b.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                      >
                        <span>Detail</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
