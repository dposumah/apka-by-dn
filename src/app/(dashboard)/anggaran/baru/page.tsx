'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatCurrency, MONTHS_ID } from '@/lib/format';
import { useToast } from '@/components/ui/toast';

interface FiscalPeriodOption {
  id: string;
  name: string;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface BudgetLineDraft {
  accountId: string;
  monthlyAmounts: number[];
}

export default function AnggaranBaruPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [fiscalPeriodId, setFiscalPeriodId] = useState('');
  const [fiscalPeriods, setFiscalPeriods] = useState<FiscalPeriodOption[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [lines, setLines] = useState<BudgetLineDraft[]>([
    { accountId: '', monthlyAmounts: Array(12).fill(0) },
  ]);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const loadMeta = async () => {
      try {
        const res = await fetch('/api/budgets?meta=1', { cache: 'no-store' });
        const data = await res.json();
        if (res.ok) {
          const fps: FiscalPeriodOption[] = data.fiscalPeriods || [];
          const accs: AccountOption[] = data.accounts || [];
          setFiscalPeriods(fps);
          setAccounts(accs);
          if (fps.length > 0) setFiscalPeriodId(fps[0].id);
          if (accs.length > 0) {
            setLines([{ accountId: accs[0].id, monthlyAmounts: Array(12).fill(0) }]);
          }
        }
      } finally {
        setLoadingMeta(false);
      }
    };
    loadMeta();
  }, []);

  const handleAddLine = () => {
    setLines([
      ...lines,
      { accountId: accounts[0]?.id || '', monthlyAmounts: Array(12).fill(0) },
    ]);
  };

  const handleRemoveLine = (index: number) => {
    if (lines.length <= 1) return;
    setLines(lines.filter((_, i) => i !== index));
  };

  const handleLineChange = (index: number, monthIndex: number, value: string) => {
    const next = [...lines];
    const amounts = [...next[index].monthlyAmounts];
    amounts[monthIndex] = Math.max(0, Number(value) || 0);
    next[index] = { ...next[index], monthlyAmounts: amounts };
    setLines(next);
  };

  const handleSubmit = async (status: 'DRAFT' | 'ACTIVE') => {
    if (!name.trim() || !fiscalPeriodId) {
      toast({
        type: 'error',
        title: 'Data belum lengkap',
        description: 'Isi nama anggaran dan pilih periode fiskal terlebih dahulu.',
      });
      return;
    }
    const validLines = lines.filter((l) => l.accountId);
    if (validLines.length === 0) {
      toast({
        type: 'error',
        title: 'Akun wajib dipilih',
        description: 'Pilih minimal satu akun Pendapatan atau Beban.',
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/budgets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), fiscalPeriodId, status, lines: validLines }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          type: 'error',
          title: 'Gagal menyimpan anggaran',
          description: data.error || 'Terjadi kesalahan saat menyimpan.',
        });
        return;
      }
      toast({
        type: 'success',
        title: 'Anggaran tersimpan',
        description: `Anggaran "${name.trim()}" berhasil dibuat.`,
      });
      router.push(`/anggaran/${data.id}`);
    } finally {
      setSaving(false);
    }
  };

  const grandTotal = lines.reduce(
    (sum, line) => sum + line.monthlyAmounts.reduce((a, b) => a + b, 0),
    0
  );

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <Link
            href="/anggaran"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Daftar Anggaran
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Buat Anggaran Baru</h1>
        </div>
      </div>

      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Informasi Utama</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-700">Nama Anggaran</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Anggaran Operasional 2027"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-slate-700">Periode Fiskal</Label>
              <select
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900"
                value={fiscalPeriodId}
                onChange={(e) => setFiscalPeriodId(e.target.value)}
                disabled={loadingMeta}
              >
                {fiscalPeriods.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    Periode {fp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="bg-white border-slate-200">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <CardTitle className="text-base font-semibold">Rincian Bulanan per Akun</CardTitle>
          <Button size="sm" variant="outline" onClick={handleAddLine} disabled={loadingMeta}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Tambah Baris Akun
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-2 py-2.5 min-w-[230px] font-semibold text-slate-700">Akun COA</th>
                {MONTHS_ID.map((m) => (
                  <th key={m} className="px-1.5 py-2.5 w-24 font-semibold text-slate-700">
                    {m.slice(0, 3)}
                  </th>
                ))}
                <th className="px-2 py-2.5 text-right font-semibold text-slate-700 min-w-[120px]">
                  Total
                </th>
                <th className="px-2 py-2.5 w-10" />
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="p-2">
                    <select
                      className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-900"
                      value={line.accountId}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = { ...next[idx], accountId: e.target.value };
                        setLines(next);
                      }}
                    >
                      <option value="">-- Pilih Akun --</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.code} - {acc.name} ({acc.type === 'REVENUE' ? 'Pendapatan' : 'Beban'})
                        </option>
                      ))}
                    </select>
                  </td>
                  {line.monthlyAmounts.map((amt, mIdx) => (
                    <td key={mIdx} className="p-1">
                      <Input
                        type="number"
                        className="h-8 w-24 text-xs px-1.5 tabular-nums text-right"
                        value={amt || ''}
                        onChange={(e) => handleLineChange(idx, mIdx, e.target.value)}
                      />
                    </td>
                  ))}
                  <td className="p-2 text-right font-semibold tabular-nums text-slate-900">
                    {formatCurrency(line.monthlyAmounts.reduce((a, b) => a + b, 0))}
                  </td>
                  <td className="p-1 text-center">
                    {lines.length > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                        onClick={() => handleRemoveLine(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-100/80 font-bold">
                <td colSpan={13} className="p-3 text-right text-slate-800">
                  TOTAL KESELURUHAN
                </td>
                <td className="p-3 text-right text-sm tabular-nums text-blue-700">
                  {formatCurrency(grandTotal)}
                </td>
                <td />
              </tr>
            </tbody>
          </table>

          <div className="flex justify-end gap-2 mt-6">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSubmit('DRAFT')}
              disabled={saving || loadingMeta}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              Simpan Draft
            </Button>
            <Button size="sm" onClick={() => handleSubmit('ACTIVE')} disabled={saving || loadingMeta}>
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              Aktifkan Anggaran
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
