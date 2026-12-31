'use client';

import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  Printer,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { Audit2026Tab } from './Audit2026Tab';
import { Simulator2027Tab, type ScenarioRecord } from './Simulator2027Tab';
import { ImportExportTab } from './ImportExportTab';
import type { ReMonthlyRecordInput } from '@/lib/re-2026-baseline';
import { simulateProjection, summarizeYearRecords } from '@/lib/re-projection';

interface ReProjectionWorkspaceProps {
  canEdit: boolean;
}

export function ReProjectionWorkspace({ canEdit }: ReProjectionWorkspaceProps) {
  const { toast } = useToast();
  const [year, setYear] = useState(2026);
  const [availableYears, setAvailableYears] = useState<number[]>([2026, 2027]);
  const [records, setRecords] = useState<ReMonthlyRecordInput[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioRecord[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string>('');
  const [includeNonTeaching, setIncludeNonTeaching] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (targetYear: number, showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/re-projection?year=${targetYear}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat data Proyeksi RE');
      }
      setRecords(data.records || []);
      setAvailableYears(data.availableYears || [2026, 2027]);
      const loadedScenarios: ScenarioRecord[] = data.scenarios || [];
      setScenarios(loadedScenarios);
      setActiveScenarioId((prev) => {
        if (prev && loadedScenarios.some((s) => s.id === prev)) return prev;
        const def = loadedScenarios.find((s) => s.isDefault) || loadedScenarios[0];
        return def?.id || '';
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch(`/api/re-projection?year=${year}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Gagal memuat data Proyeksi RE');
        return data;
      })
      .then((data) => {
        if (!active) return;
        setError(null);
        setRecords(data.records || []);
        setAvailableYears(data.availableYears || [2026, 2027]);
        const loadedScenarios: ScenarioRecord[] = data.scenarios || [];
        setScenarios(loadedScenarios);
        setActiveScenarioId((prev) => {
          if (prev && loadedScenarios.some((s) => s.id === prev)) return prev;
          const def = loadedScenarios.find((s) => s.isDefault) || loadedScenarios[0];
          return def?.id || '';
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memuat data');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [year]);

  const handleSaveMonth = async (payload: ReMonthlyRecordInput) => {
    const res = await fetch('/api/re-projection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'month', ...payload }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        type: 'error',
        title: 'Gagal menyimpan bulan',
        description: data.error || 'Periksa kembali nilai yang dimasukkan.',
      });
      return;
    }
    toast({
      type: 'success',
      title: 'Data bulanan tersimpan',
      description: `Realisasi bulan ${payload.month}/${payload.year} berhasil diperbarui.`,
    });
    await loadData(year);
  };

  const handleSaveScenario = async (
    scenario: Omit<ScenarioRecord, 'id'> & { id?: string }
  ): Promise<ScenarioRecord | null> => {
    const res = await fetch('/api/re-projection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'scenario', ...scenario }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        type: 'error',
        title: 'Gagal menyimpan skenario',
        description: data.error || 'Periksa kembali parameter skenario.',
      });
      return null;
    }
    toast({
      type: 'success',
      title: 'Skenario tersimpan',
      description: `Skenario "${scenario.name}" berhasil diperbarui.`,
    });
    await loadData(year);
    return data.scenario as ScenarioRecord;
  };

  const handleSyncToBudget = async (scenarioId: string) => {
    const res = await fetch('/api/re-projection/sync-budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenarioId }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        type: 'error',
        title: 'Sinkronisasi ke Anggaran gagal',
        description: data.error || 'Pastikan Bagan Akun sudah tersedia.',
      });
      return;
    }
    toast({
      type: 'success',
      title: 'Tersinkron ke Anggaran 2027',
      description: `Anggaran "${data.budget?.name}" aktif di menu Anggaran APKA.`,
    });
    await loadData(year);
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const audit = summarizeYearRecords(records, { includeNonTeaching });
    const sheet1Rows = audit.months.map((m) => ({
      Bulan: m.monthLabel,
      Ekskul_YHB: m.ekskulYhb,
      Ekskul_Reguler: m.ekskulReguler,
      Markas: m.markas,
      Holiday_Lainnya: m.holiday + m.lainnya,
      Total_Pendapatan: m.totalRevenue,
      Gaji_Pengajar: m.salaryCoreTeaching + m.salaryFreelance + m.salaryPkl,
      Gaji_Mgmt_Driver_ART: m.salaryNonTeaching,
      OpEx_Non_Gaji: m.nonSalaryOpex,
      THR: m.thrAmount,
      Total_Beban: m.totalCost,
      Surplus_Defisit: m.netSurplus,
      Status: m.isEstimated ? 'Estimasi' : 'Aktual',
    }));
    const ws1 = XLSX.utils.json_to_sheet(sheet1Rows);
    XLSX.utils.book_append_sheet(wb, ws1, `Audit ${year}`);

    const activeSc = scenarios.find((s) => s.id === activeScenarioId) || scenarios[0];
    if (activeSc) {
      const sim = simulateProjection(activeSc);
      const sheet2Rows = sim.months.map((m) => ({
        Bulan: m.monthLabel,
        Musim: m.seasonType,
        Ekskul: m.ekskulRevenue,
        Markas: m.markasRevenue,
        Holiday_Lainnya: m.holidayOtherRevenue,
        Total_Pendapatan: m.totalRevenue,
        Gaji_Pengajar: m.payrollTeaching,
        Gaji_Mgmt_Driver_ART: m.payrollNonTeaching,
        THR: m.thrAmount,
        OpEx_Non_Gaji: m.nonSalaryOpex,
        Total_Biaya: m.totalCost,
        Net_Profit: m.netProfit,
        Kas_Kumulatif: m.cumulativeCash,
      }));
      const ws2 = XLSX.utils.json_to_sheet(sheet2Rows);
      XLSX.utils.book_append_sheet(wb, ws2, `Proyeksi ${activeSc.targetYear}`);
    }

    const sheet3Rows = scenarios.map((sc) => {
      const sim = simulateProjection(sc);
      return {
        Skenario: sc.name,
        Target_Ekskul: sim.totalEkskulStudents,
        Tambah_Ekskul: sc.addEkskulStudents,
        Target_Markas: sim.totalMarkasStudents,
        Tambah_Markas: sc.addMarkasStudents,
        Proyeksi_Omset: sim.totalRevenueYr,
        Total_Gaji: sim.totalPayrollYr,
        THR: sim.annualThrYr,
        OpEx_Non_Gaji: sim.totalNonSalaryOpexYr,
        Total_Biaya: sim.totalCostYr,
        Laba_Bersih: sim.netProfitYr,
        Margin_Persen: Number(sim.profitMarginPercent.toFixed(1)),
      };
    });
    const ws3 = XLSX.utils.json_to_sheet(sheet3Rows);
    XLSX.utils.book_append_sheet(wb, ws3, 'Perbandingan Skenario');

    XLSX.writeFile(wb, `Proyeksi_Operasional_RE_${year}_2027.xlsx`);
    toast({
      type: 'success',
      title: 'Workbook Excel diunduh',
      description: `File Proyeksi_Operasional_RE_${year}_2027.xlsx berhasil dibuat.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Proyeksi & Operasional Robotic Explorer
          </h1>
          <p className="text-sm text-slate-500">
            Audit pendapatan dan gaji 2026, simulasi target penambahan murid 2027, dan sinkronisasi ke Anggaran APKA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
            <SelectTrigger className="w-[115px] h-9 text-xs font-medium bg-white border-slate-200 tabular-nums">
              <SelectValue placeholder="Tahun" />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map((yr) => (
                <SelectItem key={yr} value={String(yr)}>
                  Tahun {yr}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 h-9">
            <Switch
              id="toggle-non-teaching"
              checked={includeNonTeaching}
              onCheckedChange={setIncludeNonTeaching}
            />
            <label
              htmlFor="toggle-non-teaching"
              className="text-xs font-medium text-slate-700 cursor-pointer whitespace-nowrap"
            >
              Mgmt/Driver/ART
            </label>
          </div>

          <Button size="sm" variant="outline" onClick={handleExportExcel} disabled={loading}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Ekspor Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => window.print()} disabled={loading}>
            <Printer className="h-3.5 w-3.5 mr-1.5" />
            Cetak
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 w-full rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-80 w-full rounded-lg" />
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-rose-800">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold">Gagal memuat data Proyeksi RE</p>
              <p className="text-xs mt-0.5">{error}</p>
            </div>
          </div>
          <Button size="sm" variant="outline" onClick={() => loadData(year)}>
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            Muat Ulang
          </Button>
        </div>
      ) : (
        <Tabs defaultValue="audit" className="space-y-4">
          <TabsList className="bg-slate-100 p-1 no-print">
            <TabsTrigger value="audit" className="text-xs sm:text-sm">
              Realisasi & Audit {year}
            </TabsTrigger>
            <TabsTrigger value="simulator" className="text-xs sm:text-sm">
              Simulator Target Murid 2027
            </TabsTrigger>
            <TabsTrigger value="import" className="text-xs sm:text-sm">
              Impor Excel & Ekspor
            </TabsTrigger>
          </TabsList>

          <TabsContent value="audit">
            <Audit2026Tab
              year={year}
              records={records}
              includeNonTeaching={includeNonTeaching}
              onSaveMonth={handleSaveMonth}
              canEdit={canEdit}
            />
          </TabsContent>

          <TabsContent value="simulator">
            <Simulator2027Tab
              key={activeScenarioId}
              scenarios={scenarios}
              activeScenarioId={activeScenarioId}
              onSelectScenario={setActiveScenarioId}
              onSaveScenario={handleSaveScenario}
              onSyncToBudget={handleSyncToBudget}
              canEdit={canEdit}
            />
          </TabsContent>

          <TabsContent value="import">
            <ImportExportTab
              onImportCommitted={() => loadData(year)}
              onExportExcel={handleExportExcel}
              onPrintPdf={() => window.print()}
              canEdit={canEdit}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
