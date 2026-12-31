'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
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
  ReferenceLine,
} from 'recharts';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCompactRupiah, formatCurrency } from '@/lib/format';
import { DEFAULT_OPEX_ITEMS, type ReOpexItem } from '@/lib/re-2026-baseline';
import { simulateProjection } from '@/lib/re-projection';

export interface ScenarioRecord {
  id: string;
  name: string;
  targetYear: number;
  baseYear: number;
  isDefault: boolean;
  baseEkskulStudents: number;
  addEkskulStudents: number;
  revPerEkskulStudentYr: number;
  baseMarkasStudents: number;
  addMarkasStudents: number;
  revPerMarkasStudentYr: number;
  holidayRevenueYr: number;
  otherRevenueYr: number;
  includeNonTeachingPayroll: boolean;
  useHolidayPayrollDiscount: boolean;
  monthlyFixedCorePayroll: number;
  monthlyPklPayroll: number;
  monthlyNonTeachingPayroll: number;
  monthlyFreelanceBase: number;
  activeSchoolMonths: number;
  marginalEkskulCostRate: number;
  marginalMarkasCostRate: number;
  monthlyNonSalaryOpex: number;
  opexItemsJson: ReOpexItem[];
  thrPerPerson: number;
  thrRecipientCount: number;
  syncedBudgetId?: string | null;
  syncedAt?: string | Date | null;
  notes?: string | null;
}

interface Simulator2027TabProps {
  scenarios: ScenarioRecord[];
  activeScenarioId: string;
  onSelectScenario: (id: string) => void;
  onSaveScenario: (scenario: Omit<ScenarioRecord, 'id'> & { id?: string }) => Promise<ScenarioRecord | null>;
  onSyncToBudget: (scenarioId: string) => Promise<void>;
  canEdit: boolean;
}

export function Simulator2027Tab({
  scenarios,
  activeScenarioId,
  onSelectScenario,
  onSaveScenario,
  onSyncToBudget,
  canEdit,
}: Simulator2027TabProps) {
  const activeFromProps = useMemo(
    () => scenarios.find((s) => s.id === activeScenarioId) || scenarios[0],
    [scenarios, activeScenarioId]
  );

  const [draft, setDraft] = useState<ScenarioRecord | null>(() =>
    activeFromProps
      ? {
          ...activeFromProps,
          opexItemsJson:
            Array.isArray(activeFromProps.opexItemsJson) && activeFromProps.opexItemsJson.length > 0
              ? activeFromProps.opexItemsJson
              : DEFAULT_OPEX_ITEMS,
        }
      : null
  );
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [customName, setCustomName] = useState('');
  const [showNewScenarioInput, setShowNewScenarioInput] = useState(false);

  const simulation = useMemo(() => {
    if (!draft) return null;
    return simulateProjection(draft);
  }, [draft]);

  const comparisonRows = useMemo(() => {
    return scenarios.map((sc) => ({
      scenario: sc,
      sim: simulateProjection(sc),
    }));
  }, [scenarios]);

  if (!draft || !simulation) {
    return (
      <Card className="bg-white border-slate-200 p-8 text-center text-sm text-slate-500">
        Belum ada skenario proyeksi tersedia.
      </Card>
    );
  }

  const updateDraft = (patch: Partial<ScenarioRecord>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  };

  const updateOpexItem = (idx: number, field: 'label' | 'monthlyAmount', val: string) => {
    const next = [...draft.opexItemsJson];
    const item = { ...next[idx] };
    if (field === 'label') item.label = val;
    else item.monthlyAmount = Math.max(0, Number(val) || 0);
    next[idx] = item;
    const total = next.reduce((s, it) => s + it.monthlyAmount, 0);
    updateDraft({ opexItemsJson: next, monthlyNonSalaryOpex: total });
  };

  const addOpexItem = () => {
    const next = [
      ...draft.opexItemsJson,
      { key: `opex_${Date.now()}`, label: 'Pos Operasional Baru', monthlyAmount: 500_000 },
    ];
    const total = next.reduce((s, it) => s + it.monthlyAmount, 0);
    updateDraft({ opexItemsJson: next, monthlyNonSalaryOpex: total });
  };

  const removeOpexItem = (idx: number) => {
    const next = draft.opexItemsJson.filter((_, i) => i !== idx);
    const total = next.reduce((s, it) => s + it.monthlyAmount, 0);
    updateDraft({ opexItemsJson: next, monthlyNonSalaryOpex: total });
  };

  const handleSaveCurrent = async () => {
    setSaving(true);
    try {
      await onSaveScenario(draft);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAsNew = async () => {
    if (!customName.trim()) return;
    setSaving(true);
    try {
      const rest: Omit<ScenarioRecord, 'id'> = {
        name: customName.trim(),
        targetYear: draft.targetYear,
        baseYear: draft.baseYear,
        isDefault: false,
        baseEkskulStudents: draft.baseEkskulStudents,
        addEkskulStudents: draft.addEkskulStudents,
        revPerEkskulStudentYr: draft.revPerEkskulStudentYr,
        baseMarkasStudents: draft.baseMarkasStudents,
        addMarkasStudents: draft.addMarkasStudents,
        revPerMarkasStudentYr: draft.revPerMarkasStudentYr,
        holidayRevenueYr: draft.holidayRevenueYr,
        otherRevenueYr: draft.otherRevenueYr,
        includeNonTeachingPayroll: draft.includeNonTeachingPayroll,
        useHolidayPayrollDiscount: draft.useHolidayPayrollDiscount,
        monthlyFixedCorePayroll: draft.monthlyFixedCorePayroll,
        monthlyPklPayroll: draft.monthlyPklPayroll,
        monthlyNonTeachingPayroll: draft.monthlyNonTeachingPayroll,
        monthlyFreelanceBase: draft.monthlyFreelanceBase,
        activeSchoolMonths: draft.activeSchoolMonths,
        marginalEkskulCostRate: draft.marginalEkskulCostRate,
        marginalMarkasCostRate: draft.marginalMarkasCostRate,
        monthlyNonSalaryOpex: draft.monthlyNonSalaryOpex,
        opexItemsJson: draft.opexItemsJson,
        thrPerPerson: draft.thrPerPerson,
        thrRecipientCount: draft.thrRecipientCount,
        notes: draft.notes,
      };
      const saved = await onSaveScenario(rest);
      if (saved) {
        setCustomName('');
        setShowNewScenarioInput(false);
        onSelectScenario(saved.id);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSyncClick = async () => {
    setSyncing(true);
    try {
      // Persist latest draft parameters first so synced Budget matches screen exactly
      const saved = await onSaveScenario(draft);
      await onSyncToBudget(saved?.id || draft.id);
    } finally {
      setSyncing(false);
    }
  };

  const chartData = simulation.months.map((m) => ({
    name: m.monthLabel.slice(0, 3),
    pendapatan: m.totalRevenue,
    biaya: m.totalCost,
    net: m.netProfit,
  }));

  return (
    <div className="space-y-6">
      {/* Scenario Switcher Toolbar */}
      <div className="bg-white p-4 rounded-lg border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {scenarios.map((sc) => {
            const active = sc.id === draft.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => onSelectScenario(sc.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sc.name}
              </button>
            );
          })}
          {canEdit && !showNewScenarioInput && (
            <Button
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={() => setShowNewScenarioInput(true)}
            >
              <Plus className="h-3.5 w-3.5 mr-1" />
              Skenario Baru
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draft.syncedBudgetId && (
            <Link
              href={`/anggaran/${draft.syncedBudgetId}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Lihat di Anggaran 2027</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
          {canEdit && (
            <>
              <Button size="sm" variant="outline" onClick={handleSaveCurrent} disabled={saving}>
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                )}
                Simpan Skenario
              </Button>
              <Button size="sm" onClick={handleSyncClick} disabled={syncing}>
                {syncing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                )}
                Sinkron ke Anggaran 2027
              </Button>
            </>
          )}
        </div>
      </div>

      {showNewScenarioInput && canEdit && (
        <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <Input
            placeholder="Nama skenario baru, misal: Target Ekspansi BSD & Bekasi 2027"
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            className="bg-white text-sm flex-1"
          />
          <Button size="sm" onClick={handleSaveAsNew} disabled={saving || !customName.trim()}>
            Simpan sebagai Skenario Baru
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setShowNewScenarioInput(false)}>
            Batal
          </Button>
        </div>
      )}

      {/* Main 2-Column Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Student Target Drivers */}
          <Card className="bg-white border-slate-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Users className="h-4 w-4 text-blue-700" />
                Target Penambahan Murid {draft.targetYear}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Basis Semester 2 2026: {draft.baseEkskulStudents} murid ekskul &{' '}
                {draft.baseMarkasStudents} murid Markas.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <Label className="font-medium text-slate-700">Tambah Murid Ekskul Baru</Label>
                  <span className="font-bold text-blue-700 tabular-nums">
                    +{draft.addEkskulStudents} murid (Total {simulation.totalEkskulStudents})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={400}
                  step={10}
                  value={draft.addEkskulStudents}
                  onChange={(e) => updateDraft({ addEkskulStudents: Number(e.target.value) })}
                  className="w-full accent-blue-700"
                  disabled={!canEdit}
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[11px] text-slate-500">Jumlah Tambah (Murid)</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.addEkskulStudents}
                      onChange={(e) =>
                        updateDraft({ addEkskulStudents: Math.max(0, Number(e.target.value) || 0) })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-slate-500">Omset / Murid / Thn</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.revPerEkskulStudentYr}
                      onChange={(e) =>
                        updateDraft({
                          revPerEkskulStudentYr: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between text-xs">
                  <Label className="font-medium text-slate-700">Tambah Murid Markas Baru</Label>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    +{draft.addMarkasStudents} murid (Total {simulation.totalMarkasStudents})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={draft.addMarkasStudents}
                  onChange={(e) => updateDraft({ addMarkasStudents: Number(e.target.value) })}
                  className="w-full accent-emerald-600"
                  disabled={!canEdit}
                />
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[11px] text-slate-500">Jumlah Tambah (Murid)</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.addMarkasStudents}
                      onChange={(e) =>
                        updateDraft({ addMarkasStudents: Math.max(0, Number(e.target.value) || 0) })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-slate-500">Omset / Murid / Thn</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.revPerMarkasStudentYr}
                      onChange={(e) =>
                        updateDraft({
                          revPerMarkasStudentYr: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                <div>
                  <Label className="text-[11px] text-slate-500">Target Holiday / Thn</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs tabular-nums"
                    value={draft.holidayRevenueYr}
                    onChange={(e) =>
                      updateDraft({ holidayRevenueYr: Math.max(0, Number(e.target.value) || 0) })
                    }
                    disabled={!canEdit}
                  />
                </div>
                <div>
                  <Label className="text-[11px] text-slate-500">Pelatihan & Kit / Thn</Label>
                  <Input
                    type="number"
                    className="h-8 text-xs tabular-nums"
                    value={draft.otherRevenueYr}
                    onChange={(e) =>
                      updateDraft({ otherRevenueYr: Math.max(0, Number(e.target.value) || 0) })
                    }
                    disabled={!canEdit}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Payroll & THR Controls */}
          <Card className="bg-white border-slate-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-semibold text-slate-900">
                Struktur Gaji & THR {draft.targetYear}
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Driver & ART tetap masuk beban operasional secara default; THR default Rp 1 jt per orang.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Sertakan Gaji Manajemen, Driver & ART
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {formatCurrency(draft.monthlyNonTeachingPayroll)}/bln (CEO, Driver, ART, Blessha)
                  </p>
                </div>
                <Switch
                  checked={draft.includeNonTeachingPayroll}
                  onCheckedChange={(checked) =>
                    updateDraft({ includeNonTeachingPayroll: checked })
                  }
                  disabled={!canEdit}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50/70 p-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Penyesuaian Gaji Bulan Libur (Jun, Jul, Des)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Aktifkan jika bulan libur memakai skema 65% gaji inti seperti Juni 2026
                  </p>
                </div>
                <Switch
                  checked={draft.useHolidayPayrollDiscount}
                  onCheckedChange={(checked) =>
                    updateDraft({ useHolidayPayrollDiscount: checked })
                  }
                  disabled={!canEdit}
                />
              </div>

              {/* THR Rp 1 jt / person */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    Estimasi THR {draft.targetYear}
                  </Label>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    {formatCurrency(simulation.annualThrYr)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: '10 Staf Tetap', count: 10 },
                    { label: '14 (+PKL)', count: 14 },
                    { label: '24 (+Freelance)', count: 24 },
                  ].map((preset) => (
                    <button
                      key={preset.count}
                      type="button"
                      disabled={!canEdit}
                      onClick={() => updateDraft({ thrRecipientCount: preset.count })}
                      className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors ${
                        draft.thrRecipientCount === preset.count
                          ? 'bg-blue-50 text-blue-800 border-blue-300'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[11px] text-slate-500">THR per Orang</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.thrPerPerson}
                      onChange={(e) =>
                        updateDraft({ thrPerPerson: Math.max(0, Number(e.target.value) || 0) })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                  <div>
                    <Label className="text-[11px] text-slate-500">Jumlah Penerima</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs tabular-nums"
                      value={draft.thrRecipientCount}
                      onChange={(e) =>
                        updateDraft({
                          thrRecipientCount: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      disabled={!canEdit}
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Itemized Editable Non-Salary OpEx Estimator */}
          <Card className="bg-white border-slate-200">
            <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Estimasi Biaya Operasional Non-Gaji
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 tabular-nums">
                  {formatCurrency(draft.monthlyNonSalaryOpex)}/bln ({formatCurrency(simulation.totalNonSalaryOpexYr)}/thn)
                </CardDescription>
              </div>
              {canEdit && (
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={addOpexItem}>
                  <Plus className="h-3 w-3 mr-1" />
                  Pos
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-2">
              {draft.opexItemsJson.map((item, idx) => (
                <div key={item.key || idx} className="flex items-center gap-1.5">
                  <Input
                    className="h-8 text-xs flex-1"
                    value={item.label}
                    onChange={(e) => updateOpexItem(idx, 'label', e.target.value)}
                    disabled={!canEdit}
                  />
                  <Input
                    type="number"
                    className="h-8 text-xs w-32 tabular-nums text-right"
                    value={item.monthlyAmount}
                    onChange={(e) => updateOpexItem(idx, 'monthlyAmount', e.target.value)}
                    disabled={!canEdit}
                  />
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600"
                      onClick={() => removeOpexItem(idx)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Right Outputs (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Output KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Card className="bg-white border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold text-slate-500">
                  Proyeksi Omset {draft.targetYear}
                </CardTitle>
                <div className="p-1.5 rounded-md bg-blue-50 text-blue-700">
                  <ArrowUpRight className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">
                  {formatCurrency(simulation.totalRevenueYr)}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Tambahan pertumbuhan: +{formatCompactRupiah(
                    simulation.additionalEkskulRevenueYr + simulation.additionalMarkasRevenueYr
                  )}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold text-slate-500">
                  Proyeksi Laba Bersih {draft.targetYear}
                </CardTitle>
                <div
                  className={`p-1.5 rounded-md ${
                    simulation.netProfitYr >= 0
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <p
                  className={`text-2xl font-bold tabular-nums tracking-tight ${
                    simulation.netProfitYr >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {simulation.netProfitYr >= 0 ? '+' : ''}
                  {formatCurrency(simulation.netProfitYr)}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Margin bersih {simulation.profitMarginPercent.toFixed(1)}% · Total biaya{' '}
                  {formatCompactRupiah(simulation.totalCostYr)}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold text-slate-500">
                  Target Break-Even Tambahan Murid
                </CardTitle>
                <div className="p-1.5 rounded-md bg-amber-50 text-amber-700">
                  <Target className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {simulation.breakEvenEkskulDelta === 0
                    ? 'Sudah di atas titik impas'
                    : `+${simulation.breakEvenEkskulDelta} Ekskul atau +${simulation.breakEvenMarkasDelta} Markas`}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Minimum tambahan dari basis Sem 2 agar Net Profit = Rp 0
                </p>
              </CardContent>
            </Card>

            <Card className="bg-white border-slate-200">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-xs font-semibold text-slate-500">
                  Cadangan Kas Musiman Disarankan
                </CardTitle>
                <div className="p-1.5 rounded-md bg-teal-50 text-teal-700">
                  <Calendar className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatCurrency(simulation.recommendedCashReserve)}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Menutup {simulation.deficitMonthsCount} bulan libur/transisi (terendah{' '}
                  {formatCompactRupiah(simulation.minMonthlyNet)}/bln)
                </p>
              </CardContent>
            </Card>
          </div>

          {/* 12-Month Seasonal Cashflow Projection Chart */}
          <Card className="bg-white border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold text-slate-900">
                Proyeksi Arus Kas 12 Bulan ({draft.targetYear})
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Distribusi musiman mengikuti kalender sekolah 2026 (puncak Feb–Apr & Agu–Okt, libur Jun–Jul & Des, THR di Maret).
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-2">
              <div className="h-72">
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
                    <ReferenceLine y={0} stroke="#94a3b8" />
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
                      dataKey="pendapatan"
                      name="Proyeksi Omset"
                      fill="#1d4ed8"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      dataKey="biaya"
                      name="Total Biaya (Gaji+THR+OpEx)"
                      fill="#e11d48"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                    />
                    <Line
                      type="monotone"
                      dataKey="net"
                      name="Net Bulanan"
                      stroke="#059669"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#059669' }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Cost Breakdown Summary */}
          <Card className="bg-white border-slate-200">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold text-slate-900">
                Rincian Struktur Biaya Proyeksi {draft.targetYear}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60">
                <p className="text-slate-500">Gaji Staff Tetap & PKL</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(simulation.fixedCorePayrollYr + simulation.pklPayrollYr)}
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60">
                <p className="text-slate-500">Freelance & Variabel Baru</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(simulation.freelanceBaseYr + simulation.marginalVariableCostYr)}
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60">
                <p className="text-slate-500">Manajemen, Driver & ART</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(simulation.nonTeachingPayrollYr)}
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60">
                <p className="text-slate-500">THR ({draft.thrRecipientCount} org)</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(simulation.annualThrYr)}
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-slate-200 bg-slate-50/60">
                <p className="text-slate-500">OpEx Non-Gaji (12 bln)</p>
                <p className="font-bold text-slate-900 tabular-nums mt-0.5">
                  {formatCurrency(simulation.totalNonSalaryOpexYr)}
                </p>
              </div>
              <div className="p-2.5 rounded-md border border-blue-200 bg-blue-50/60">
                <p className="text-blue-800">Total Biaya {draft.targetYear}</p>
                <p className="font-bold text-blue-950 tabular-nums mt-0.5">
                  {formatCurrency(simulation.totalCostYr)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Scenario Comparison Table */}
      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold text-slate-900">
            Perbandingan Skenario Target {draft.targetYear}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50/80">
                <TableHead className="text-xs font-semibold">Skenario</TableHead>
                <TableHead className="text-xs font-semibold text-right">Target Murid</TableHead>
                <TableHead className="text-xs font-semibold text-right">Proyeksi Omset</TableHead>
                <TableHead className="text-xs font-semibold text-right">Total Gaji + THR</TableHead>
                <TableHead className="text-xs font-semibold text-right">OpEx Non-Gaji</TableHead>
                <TableHead className="text-xs font-semibold text-right">Laba Bersih</TableHead>
                <TableHead className="text-xs font-semibold text-right">Margin</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparisonRows.map(({ scenario, sim }) => {
                const isSelected = scenario.id === draft.id;
                return (
                  <TableRow
                    key={scenario.id}
                    onClick={() => onSelectScenario(scenario.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50/60'
                    }`}
                  >
                    <TableCell className="text-xs font-semibold text-slate-900">
                      <div className="flex items-center gap-2">
                        <span>{scenario.name}</span>
                        {scenario.isDefault && (
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-blue-50 text-blue-700 border-blue-200"
                          >
                            Utama
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {sim.totalEkskulStudents} Ekskul (+{scenario.addEkskulStudents}) ·{' '}
                      {sim.totalMarkasStudents} Markas (+{scenario.addMarkasStudents})
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrency(sim.totalRevenueYr)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(sim.totalPayrollYr + sim.annualThrYr)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums text-slate-700">
                      {formatCurrency(sim.totalNonSalaryOpexYr)}
                    </TableCell>
                    <TableCell
                      className={`text-xs text-right tabular-nums font-bold ${
                        sim.netProfitYr >= 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {sim.netProfitYr >= 0 ? '+' : ''}
                      {formatCurrency(sim.netProfitYr)}
                    </TableCell>
                    <TableCell className="text-xs text-right tabular-nums font-semibold text-slate-800">
                      {sim.profitMarginPercent.toFixed(1)}%
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
