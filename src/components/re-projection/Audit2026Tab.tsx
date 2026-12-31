'use client';

import React, { useMemo, useState } from 'react';
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCompactRupiah, formatCurrency, MONTHS_ID } from '@/lib/format';
import type {
  ReMonthlyRecordInput,
  ReSchoolDetail,
  ReStaffDetail,
} from '@/lib/re-2026-baseline';
import { summarizeYearRecords } from '@/lib/re-projection';

interface Audit2026TabProps {
  year: number;
  records: ReMonthlyRecordInput[];
  includeNonTeaching: boolean;
  onSaveMonth: (payload: ReMonthlyRecordInput) => Promise<void>;
  canEdit: boolean;
}

export function Audit2026Tab({
  year,
  records,
  includeNonTeaching,
  onSaveMonth,
  canEdit,
}: Audit2026TabProps) {
  const summary = useMemo(
    () => summarizeYearRecords(records, { includeNonTeaching }),
    [records, includeNonTeaching]
  );

  const [editingMonth, setEditingMonth] = useState<number | null>(null);
  const [formState, setFormState] = useState<ReMonthlyRecordInput | null>(null);
  const [saving, setSaving] = useState(false);

  const openEditor = (month: number) => {
    const existing = records.find((r) => r.month === month);
    const initial: ReMonthlyRecordInput = existing
      ? {
          ...existing,
          schoolDetailsJson: Array.isArray(existing.schoolDetailsJson)
            ? [...existing.schoolDetailsJson]
            : [],
          staffDetailsJson: Array.isArray(existing.staffDetailsJson)
            ? [...existing.staffDetailsJson]
            : [],
        }
      : {
          year,
          month,
          ekskulYhb: 0,
          ekskulReguler: 0,
          markas: 0,
          holiday: 0,
          lainnya: 0,
          activeEkskulStudents: 0,
          activeMarkasStudents: 0,
          salaryCoreTeaching: 0,
          salaryFreelance: 0,
          salaryPkl: 0,
          salaryNonTeaching: 0,
          nonSalaryOpex: 0,
          thrAmount: 0,
          schoolDetailsJson: [],
          staffDetailsJson: [],
          isEstimated: false,
          auditNotes: '',
        };
    setEditingMonth(month);
    setFormState(initial);
  };

  const handleFieldChange = (field: keyof ReMonthlyRecordInput, value: string | boolean) => {
    if (!formState) return;
    if (typeof value === 'boolean') {
      setFormState({ ...formState, [field]: value });
      return;
    }
    if (field === 'auditNotes') {
      setFormState({ ...formState, auditNotes: value });
      return;
    }
    const num = Number(value) || 0;
    setFormState({ ...formState, [field]: num });
  };

  const handleSchoolRowChange = (
    idx: number,
    key: keyof ReSchoolDetail,
    value: string
  ) => {
    if (!formState) return;
    const next = [...(formState.schoolDetailsJson || [])];
    const row = { ...next[idx] };
    if (key === 'name' || key === 'day' || key === 'note') {
      row[key] = value;
    } else if (key === 'amount' || key === 'students' || key === 'feePerSession') {
      row[key] = Number(value) || 0;
    }
    next[idx] = row;
    setFormState({ ...formState, schoolDetailsJson: next });
  };

  const handleStaffRowChange = (
    idx: number,
    key: keyof ReStaffDetail,
    value: string
  ) => {
    if (!formState) return;
    const next = [...(formState.staffDetailsJson || [])];
    const row = { ...next[idx] };
    if (key === 'name' || key === 'note') {
      row[key] = value;
    } else if (key === 'category') {
      row.category = value as ReStaffDetail['category'];
    } else if (key === 'amount') {
      row.amount = Number(value) || 0;
    }
    next[idx] = row;
    setFormState({ ...formState, staffDetailsJson: next });
  };

  const handleSave = async () => {
    if (!formState) return;
    setSaving(true);
    try {
      await onSaveMonth(formState);
      setEditingMonth(null);
      setFormState(null);
    } finally {
      setSaving(false);
    }
  };

  const chartData = summary.months.map((m) => ({
    name: m.monthLabel.slice(0, 3),
    fullMonth: m.monthLabel,
    ekskulYhb: m.ekskulYhb,
    ekskulReguler: m.ekskulReguler,
    markasHoliday: m.markas + m.holiday + m.lainnya,
    beban: m.totalCost,
    surplus: m.netSurplus,
  }));

  const auditItems = summary.months.filter((m) => m.auditNotes && m.auditNotes.trim().length > 0);

  return (
    <div className="space-y-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-white border-slate-200">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500">
              Total Pendapatan {year}
            </CardTitle>
            <div className="p-1.5 rounded-md bg-emerald-50 text-emerald-700">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {formatCurrency(summary.totalRevenue)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Sem 2 tumbuh {summary.sem2GrowthPercent >= 0 ? '+' : ''}
              {summary.sem2GrowthPercent.toFixed(1)}% vs Sem 1
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500">
              Total Beban {includeNonTeaching ? '(Termasuk Mgmt/Driver/ART)' : '(Khusus Pengajar)'}
            </CardTitle>
            <div className="p-1.5 rounded-md bg-rose-50 text-rose-700">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-rose-600 tabular-nums tracking-tight">
              {formatCurrency(summary.totalCost)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Non-pengajar: {formatCompactRupiah(summary.totalSalaryNonTeaching)} · OpEx:{' '}
              {formatCompactRupiah(summary.totalNonSalaryOpex)}
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500">
              Surplus / Defisit {year}
            </CardTitle>
            <div
              className={`p-1.5 rounded-md ${
                summary.netSurplus >= 0
                  ? 'bg-blue-50 text-blue-700'
                  : 'bg-rose-50 text-rose-700'
              }`}
            >
              <TrendingUp className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p
              className={`text-2xl font-bold tabular-nums tracking-tight ${
                summary.netSurplus >= 0 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              {summary.netSurplus >= 0 ? '+' : ''}
              {formatCurrency(summary.netSurplus)}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              Margin {summary.marginPercent.toFixed(1)}% · {summary.deficitMonthsCount} bulan defisit
            </p>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500">
              Konsentrasi YHB / Tunas Bangsa
            </CardTitle>
            <div className="p-1.5 rounded-md bg-amber-50 text-amber-700">
              <ShieldAlert className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
              {summary.yhbConcentrationPercent.toFixed(1)}%
            </p>
            <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
              {formatCompactRupiah(summary.totalEkskulYhb)} dari total omset {year}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Audit Alert Banner for Estimated December & Reconciled Items */}
      {summary.hasEstimatedMonths && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-950">
                Gaji Desember {year} masih menggunakan estimasi default (Rp 53,70 Jt)
              </p>
              <p className="text-xs text-amber-900/90 leading-relaxed">
                Perbarui angka aktual Desember melalui edit manual atau unggah file Excel gaji Desember di tab Impor Excel.
              </p>
            </div>
          </div>
          {canEdit && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => openEditor(12)}
              className="border-amber-300 bg-white text-amber-950 hover:bg-amber-100 shrink-0"
            >
              <Edit3 className="h-3.5 w-3.5 mr-1.5" />
              Isi Gaji Desember
            </Button>
          )}
        </div>
      )}

      {/* Revenue vs Expense Monthly Chart + Semester Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 bg-white border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              Arus Pendapatan vs Beban Bulanan ({year})
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Perbandingan segmen pendapatan (YHB, Ekskul Reguler, Markas & Holiday) terhadap total beban bulanan.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => formatCompactRupiah(Number(v ?? 0))}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <RechartsTooltip
                    formatter={(value) => formatCurrency(Number(value ?? 0))}
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar
                    dataKey="ekskulYhb"
                    name="YHB / Tunas Bangsa"
                    stackId="rev"
                    fill="#1d4ed8"
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="ekskulReguler"
                    name="Ekskul Reguler"
                    stackId="rev"
                    fill="#0d9488"
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="markasHoliday"
                    name="Markas & Holiday"
                    stackId="rev"
                    fill="#059669"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                  />
                  <Line
                    type="monotone"
                    dataKey="beban"
                    name="Total Beban"
                    stroke="#e11d48"
                    strokeWidth={2.5}
                    dot={{ r: 3.5, fill: '#e11d48' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-white border-slate-200 flex flex-col justify-between">
          <CardHeader className="pb-2">
            <CardTitle className="text-base font-semibold text-slate-900">
              Perbandingan Semester 1 vs 2
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Jan–Jul (Semester 1) dibanding Agu–Des (Semester 2).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Semester 1 (Jan–Jul)</span>
                <Badge
                  variant="outline"
                  className={
                    summary.sem1Net >= 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }
                >
                  {summary.sem1Net >= 0 ? 'Surplus' : 'Defisit'}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-slate-500">Pendapatan</p>
                  <p className="font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(summary.sem1Revenue)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Beban</p>
                  <p className="font-semibold text-rose-600 tabular-nums">
                    {formatCurrency(summary.sem1Cost)}
                  </p>
                </div>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">Net Semester 1</span>
                <span
                  className={`font-bold tabular-nums ${
                    summary.sem1Net >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {summary.sem1Net >= 0 ? '+' : ''}
                  {formatCurrency(summary.sem1Net)}
                </span>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Semester 2 (Agu–Des)</span>
                <Badge
                  variant="outline"
                  className={
                    summary.sem2Net >= 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-rose-50 text-rose-700 border-rose-200'
                  }
                >
                  {summary.sem2Net >= 0 ? 'Surplus' : 'Defisit'}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <p className="text-slate-500">Pendapatan</p>
                  <p className="font-semibold text-slate-900 tabular-nums">
                    {formatCurrency(summary.sem2Revenue)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total Beban</p>
                  <p className="font-semibold text-rose-600 tabular-nums">
                    {formatCurrency(summary.sem2Cost)}
                  </p>
                </div>
              </div>
              <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600">Net Semester 2</span>
                <span
                  className={`font-bold tabular-nums ${
                    summary.sem2Net >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {summary.sem2Net >= 0 ? '+' : ''}
                  {formatCurrency(summary.sem2Net)}
                </span>
              </div>
            </div>

            <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3 text-xs text-blue-950 space-y-1">
              <p className="font-semibold">Komposisi Sumber Pendapatan {year}</p>
              <div className="flex justify-between tabular-nums">
                <span>Ekskul YHB / Tunas Bangsa</span>
                <span className="font-medium">{formatCompactRupiah(summary.totalEkskulYhb)}</span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span>Ekskul Sekolah Reguler</span>
                <span className="font-medium">{formatCompactRupiah(summary.totalEkskulReguler)}</span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span>Murid Markas</span>
                <span className="font-medium">{formatCompactRupiah(summary.totalMarkas)}</span>
              </div>
              <div className="flex justify-between tabular-nums">
                <span>Holiday & Pelatihan/Kit</span>
                <span className="font-medium">
                  {formatCompactRupiah(summary.totalHoliday + summary.totalLainnya)}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Inline Month Editor Panel */}
      {editingMonth !== null && formState && (
        <Card className="bg-white border-blue-300 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <CardTitle className="text-base font-semibold text-slate-900">
                Edit Realisasi Bulan {MONTHS_ID[editingMonth - 1]} {year}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Perbarui pendapatan, komponen gaji, OpEx non-gaji, serta rincian sekolah dan staf.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingMonth(null);
                setFormState(null);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="pt-4 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">YHB / Tunas Bangsa</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.ekskulYhb}
                  onChange={(e) => handleFieldChange('ekskulYhb', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Ekskul Reguler</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.ekskulReguler}
                  onChange={(e) => handleFieldChange('ekskulReguler', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Murid Markas</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.markas}
                  onChange={(e) => handleFieldChange('markas', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Holiday Program</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.holiday}
                  onChange={(e) => handleFieldChange('holiday', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Lainnya / Kit</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.lainnya}
                  onChange={(e) => handleFieldChange('lainnya', e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Gaji Staff & Training</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.salaryCoreTeaching}
                  onChange={(e) => handleFieldChange('salaryCoreTeaching', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Freelance Pengajar</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.salaryFreelance}
                  onChange={(e) => handleFieldChange('salaryFreelance', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">PKL / Magang</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.salaryPkl}
                  onChange={(e) => handleFieldChange('salaryPkl', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Mgmt, Driver & ART</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.salaryNonTeaching}
                  onChange={(e) => handleFieldChange('salaryNonTeaching', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">OpEx Non-Gaji</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.nonSalaryOpex}
                  onChange={(e) => handleFieldChange('nonSalaryOpex', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">THR</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.thrAmount}
                  onChange={(e) => handleFieldChange('thrAmount', e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Jumlah Murid Ekskul Aktif</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.activeEkskulStudents}
                  onChange={(e) => handleFieldChange('activeEkskulStudents', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-slate-600">Jumlah Murid Markas Aktif</Label>
                <Input
                  type="number"
                  className="tabular-nums"
                  value={formState.activeMarkasStudents}
                  onChange={(e) => handleFieldChange('activeMarkasStudents', e.target.value)}
                />
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!formState.isEstimated}
                    onChange={(e) => handleFieldChange('isEstimated', !e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Tandai sebagai data aktual final (bukan estimasi)
                </label>
              </div>
            </div>

            {/* Optional School & Staff Line Details */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Rincian Sekolah ({formState.schoolDetailsJson?.length || 0})
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      setFormState({
                        ...formState,
                        schoolDetailsJson: [
                          ...(formState.schoolDetailsJson || []),
                          { name: '', amount: 0 },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Baris Sekolah
                  </Button>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {(formState.schoolDetailsJson || []).map((row, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <Input
                        placeholder="Nama sekolah"
                        className="h-8 text-xs flex-1"
                        value={row.name}
                        onChange={(e) => handleSchoolRowChange(idx, 'name', e.target.value)}
                      />
                      <Input
                        type="number"
                        placeholder="Nominal"
                        className="h-8 text-xs w-32 tabular-nums"
                        value={row.amount}
                        onChange={(e) => handleSchoolRowChange(idx, 'amount', e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                        onClick={() =>
                          setFormState({
                            ...formState,
                            schoolDetailsJson: (formState.schoolDetailsJson || []).filter(
                              (_, i) => i !== idx
                            ),
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Rincian Staf ({formState.staffDetailsJson?.length || 0})
                  </Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() =>
                      setFormState({
                        ...formState,
                        staffDetailsJson: [
                          ...(formState.staffDetailsJson || []),
                          { name: '', category: 'CORE_TEACHING', amount: 0 },
                        ],
                      })
                    }
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Baris Staf
                  </Button>
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {(formState.staffDetailsJson || []).map((row, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <Input
                        placeholder="Nama staf"
                        className="h-8 text-xs flex-1"
                        value={row.name}
                        onChange={(e) => handleStaffRowChange(idx, 'name', e.target.value)}
                      />
                      <select
                        className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                        value={row.category}
                        onChange={(e) => handleStaffRowChange(idx, 'category', e.target.value)}
                      >
                        <option value="CORE_TEACHING">Pengajar</option>
                        <option value="FREELANCE">Freelance</option>
                        <option value="PKL">PKL</option>
                        <option value="NON_TEACHING">Non-Pengajar</option>
                      </select>
                      <Input
                        type="number"
                        placeholder="Nominal"
                        className="h-8 text-xs w-28 tabular-nums"
                        value={row.amount}
                        onChange={(e) => handleStaffRowChange(idx, 'amount', e.target.value)}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                        onClick={() =>
                          setFormState({
                            ...formState,
                            staffDetailsJson: (formState.staffDetailsJson || []).filter(
                              (_, i) => i !== idx
                            ),
                          })
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-slate-600">Catatan Audit / Keterangan Bulan</Label>
              <Input
                value={formState.auditNotes || ''}
                onChange={(e) => handleFieldChange('auditNotes', e.target.value)}
                placeholder="Catatan rekonsiliasi atau keterangan transaksi bulan ini"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditingMonth(null);
                  setFormState(null);
                }}
                disabled={saving}
              >
                Batal
              </Button>
              <Button size="sm" onClick={handleSave} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Save className="h-4 w-4 mr-1.5" />
                )}
                Simpan Perubahan Bulan
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Monthly Consolidated Table */}
      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Rekapitulasi Bulanan {year} (Teraudit)
          </CardTitle>
          <CardDescription className="text-xs text-slate-500">
            Rincian pendapatan, gaji pengajar, gaji manajemen/driver/ART, OpEx non-gaji, dan surplus bulanan.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead className="text-xs font-semibold">Bulan</TableHead>
                <TableHead className="text-xs font-semibold text-right">Ekskul Sekolah</TableHead>
                <TableHead className="text-xs font-semibold text-right">Markas & Lain</TableHead>
                <TableHead className="text-xs font-semibold text-right">Total Omset</TableHead>
                <TableHead className="text-xs font-semibold text-right">Gaji Pengajar</TableHead>
                <TableHead className="text-xs font-semibold text-right">Mgmt/Driver/ART</TableHead>
                <TableHead className="text-xs font-semibold text-right">Total Beban</TableHead>
                <TableHead className="text-xs font-semibold text-right">Surplus / Defisit</TableHead>
                {canEdit && (
                  <TableHead className="text-xs font-semibold text-center no-print">Aksi</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {summary.months.map((row) => {
                const teachingTotal =
                  row.salaryCoreTeaching + row.salaryFreelance + row.salaryPkl;
                return (
                  <TableRow key={row.month} className="hover:bg-slate-50/60">
                    <TableCell className="text-xs font-medium text-slate-900 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{row.monthLabel}</span>
                        {row.isEstimated && (
                          <Badge
                            variant="outline"
                            className="text-[10px] px-1.5 py-0 bg-amber-50 text-amber-800 border-amber-200"
                          >
                            Estimasi
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(row.ekskulTotal)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(row.markas + row.holiday + row.lainnya)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrency(row.totalRevenue)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(teachingTotal)}
                    </TableCell>
                    <TableCell
                      className={`text-xs text-right tabular-nums ${
                        includeNonTeaching ? 'text-slate-700' : 'text-slate-400 line-through'
                      }`}
                    >
                      {formatCurrency(row.salaryNonTeaching)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-medium text-rose-600">
                      {formatCurrency(row.totalCost)}
                    </TableCell>
                    <TableCell
                      className={`text-xs text-right tabular-nums font-bold ${
                        row.netSurplus >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {row.netSurplus >= 0 ? '+' : ''}
                      {formatCurrency(row.netSurplus)}
                    </TableCell>
                    {canEdit && (
                      <TableCell className="text-center no-print">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-blue-700 hover:bg-blue-50"
                          onClick={() => openEditor(row.month)}
                        >
                          <Edit3 className="h-3.5 w-3.5 mr-1" />
                          Edit
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}

              {/* Grand Total Row */}
              <TableRow className="bg-slate-100/90 font-bold border-t-2 border-slate-300">
                <TableCell className="text-xs text-slate-900">TOTAL {year}</TableCell>
                <TableCell className="text-xs text-right tabular-nums text-slate-900">
                  {formatCurrency(summary.totalEkskulYhb + summary.totalEkskulReguler)}
                </TableCell>
                <TableCell className="text-xs text-right tabular-nums text-slate-900">
                  {formatCurrency(
                    summary.totalMarkas + summary.totalHoliday + summary.totalLainnya
                  )}
                </TableCell>
                <TableCell className="text-xs text-right tabular-nums text-slate-950">
                  {formatCurrency(summary.totalRevenue)}
                </TableCell>
                <TableCell className="text-xs text-right tabular-nums text-slate-900">
                  {formatCurrency(summary.totalSalaryTeaching)}
                </TableCell>
                <TableCell
                  className={`text-xs text-right tabular-nums ${
                    includeNonTeaching ? 'text-slate-900' : 'text-slate-400 line-through'
                  }`}
                >
                  {formatCurrency(summary.totalSalaryNonTeaching)}
                </TableCell>
                <TableCell className="text-xs text-right tabular-nums text-rose-700">
                  {formatCurrency(summary.totalCost)}
                </TableCell>
                <TableCell
                  className={`text-xs text-right tabular-nums ${
                    summary.netSurplus >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {summary.netSurplus >= 0 ? '+' : ''}
                  {formatCurrency(summary.netSurplus)}
                </TableCell>
                {canEdit && <TableCell className="no-print" />}
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Audit Notes Log */}
      {auditItems.length > 0 && (
        <Card className="bg-white border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-blue-700" />
              Catatan Audit & Rekonsiliasi {year}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-slate-100">
              {auditItems.map((item) => (
                <div key={item.month} className="py-2.5 flex flex-col sm:flex-row sm:items-start gap-2">
                  <Badge variant="outline" className="w-fit text-[11px] bg-slate-50 text-slate-700 shrink-0">
                    {item.monthLabel}
                  </Badge>
                  <p className="text-xs text-slate-700 leading-relaxed">{item.auditNotes}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
