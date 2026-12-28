"use client"

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatCurrency } from '@/lib/format'
import React, { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useToast } from '@/components/ui/toast'
import { Badge } from '@/components/ui/badge'
import { getExpenseReceiptUrls } from '@/lib/expense-receipts'
import { isPrimaryRabCategory } from '@/lib/snt-rab-scope'
import { isPelaporanOnlyReportRabCode } from '@/lib/snt-report-templates'
import { updateExpense, deleteExpense, updateRabItem } from '@/app/actions/rab'
import { Search, Trash2, X, AlertCircle, Loader2, Pencil, FileText, Paperclip, Cpu } from 'lucide-react'

export function LaporanClientPage({ 
  initialData, 
  rabData,
  initialCategoryId
}: { 
  initialData: any[]
  rabData: any
  initialCategoryId?: string 
}) {
  const router = useRouter()
  const { notify } = useToast()
  const searchParams = useSearchParams()
  
  const initCat = initialCategoryId || searchParams.get('categoryId') || ''
  const [expensesList, setExpensesList] = useState<any[]>(() => {
    const incoming = initialData || []
    return initCat ? incoming : incoming.filter((e: any) => isPrimaryRabCategory(e.rabItem?.category?.name))
  })
  const [searchQuery, setSearchQuery] = useState('')
  const [realizationView, setRealizationView] = useState<'COMPARE' | 'REAL' | 'PELAPORAN'>('REAL')
  const [startDate, setStartDate] = useState(searchParams.get('startDate') || '')
  const [endDate, setEndDate] = useState(searchParams.get('endDate') || '')
  const [selectedCategory, setSelectedCategory] = useState(initCat)

  const [showEditModal, setShowEditModal] = useState(false)
  const [editData, setEditData] = useState<any>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<any>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deletedExpenseIds, setDeletedExpenseIds] = useState<Record<string, true>>({})

  // Edit RAB Item modal state
  const [showEditItemModal, setShowEditItemModal] = useState(false)
  const [editItemData, setEditItemData] = useState<any>(null)
  const [isSavingItem, setIsSavingItem] = useState(false)

  // Detail Realisasi RAB Item popup modal state
  const [detailRealizationItem, setDetailRealizationItem] = useState<any>(null)
  const [detailModalFilter, setDetailModalFilter] = useState<'REAL' | 'PELAPORAN' | 'ALL'>('REAL')

  const openDetailModal = (item: any, categoryName: string, mode: 'REAL' | 'PELAPORAN' | 'ALL') => {
    setDetailModalFilter(mode)
    setDetailRealizationItem({ ...item, categoryName })
  }

  const openEditItemModal = (item: any, categoryId?: string) => {
    setEditItemData({
      id: item.id,
      code: item.code || '',
      name: item.name || '',
      volume: item.volume || '',
      totalBudget: item.totalBudget || 0,
      categoryId: item.categoryId || categoryId || ''
    })
    setShowEditItemModal(true)
  }

  const handleSaveItemEdit = async () => {
    if (!editItemData) return;
    if (!editItemData.name.trim()) return notify('Nama item tidak boleh kosong');
    setIsSavingItem(true);
    try {
      const res = await updateRabItem(editItemData.id, {
        code: editItemData.code,
        name: editItemData.name.trim(),
        volume: editItemData.volume || undefined,
        totalBudget: Number(editItemData.totalBudget) || 0,
      });
      if (res?.error) throw new Error(res.error);
      setShowEditItemModal(false);
      router.refresh();
    } catch (err: any) {
      notify("Gagal memperbarui item: " + (err.message || err));
    } finally {
      setIsSavingItem(false);
    }
  }

  const primaryCategories = useMemo(
    () => rabData?.primaryCategories || (rabData?.categories || []).filter((c: any) => isPrimaryRabCategory(c.name)),
    [rabData]
  )

  // Keep expensesList in sync with initialData from server (strictly RAB Utama when no explicit category filter)
  useEffect(() => {
    const incoming = initialData || []
    setExpensesList(
      selectedCategory
        ? incoming
        : incoming.filter((e: any) => isPrimaryRabCategory(e.rabItem?.category?.name))
    )
  }, [initialData, selectedCategory])

  const activeCategoryObj = primaryCategories.find((c: any) => c.id === selectedCategory)

  const activeExpensesForView = useMemo(() => {
    return expensesList.filter((exp) => {
      if (deletedExpenseIds[exp.id]) return false;
      const t = exp.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL';
      if (realizationView === 'REAL') return t === 'REAL';
      if (realizationView === 'PELAPORAN') return t === 'PELAPORAN';
      return true;
    });
  }, [expensesList, deletedExpenseIds, realizationView]);

  // Real-time filtering based on search query & realizationView
  const filteredExpenses = useMemo(() => {
    if (!searchQuery.trim()) return activeExpensesForView;
    const q = searchQuery.toLowerCase().trim();
    return activeExpensesForView.filter((exp) => {
      const catName = exp.rabItem?.category?.name?.toLowerCase() || '';
      const itemName = exp.rabItem?.name?.toLowerCase() || '';
      const itemCode = exp.rabItem?.code?.toLowerCase() || '';
      const desc = exp.description?.toLowerCase() || '';
      const penerima = (exp.fasilitator ? exp.fasilitator.namaLengkap : (exp.createdBy?.name || 'Lainnya')).toLowerCase();
      const nominal = exp.amount?.toString() || '';
      const dateStr = new Date(exp.date).toLocaleDateString('id-ID').toLowerCase();

      return (
        desc.includes(q) ||
        itemName.includes(q) ||
        itemCode.includes(q) ||
        catName.includes(q) ||
        penerima.includes(q) ||
        nominal.includes(q) ||
        dateStr.includes(q)
      );
    });
  }, [activeExpensesForView, searchQuery]);

  const openEditModal = (expense: any) => {
    setEditData({
      id: expense.id,
      date: expense.date ? new Date(expense.date).toISOString().substring(0,10) : new Date(expense.createdAt).toISOString().substring(0,10),
      description: expense.description,
      amount: expense.amount,
      rabItemId: expense.rabItemId,
      realizationType: expense.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL',
    })
    setShowEditModal(true)
  }

  const handleSaveEdit = async () => {
    if (!editData) return;
    setIsSaving(true);
    try {
      const res = await updateExpense(editData.id, {
        date: new Date(editData.date),
        description: editData.description,
        amount: parseFloat(editData.amount),
        rabItemId: editData.rabItemId,
        realizationType: editData.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL',
      });
      if (res?.error) throw new Error(res.error);
      setShowEditModal(false);
      router.refresh();
    } catch (err: any) {
      notify("Gagal mengedit: " + (err.message || err));
    } finally {
      setIsSaving(false);
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await deleteExpense(deleteTarget.id);
      if (res?.error) throw new Error(res.error);

      // Optimistic delete from state
      const deletedId = deleteTarget.id;
      setExpensesList(prev => prev.filter(e => e.id !== deletedId));
      setDeletedExpenseIds(prev => ({ ...prev, [deletedId]: true }));
      setDeleteTarget(null);
      router.refresh();
    } catch (err: any) {
      notify("Gagal menghapus pengeluaran: " + (err.message || err));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleFilter = () => {
    const params = new URLSearchParams()
    if (startDate) params.set('startDate', startDate)
    if (endDate) params.set('endDate', endDate)
    if (selectedCategory) params.set('categoryId', selectedCategory)
    router.push(`/laporan-pengeluaran?${params.toString()}`)
  }

  const exportCSV = () => {
    const dataToExport = filteredExpenses;
    if (!dataToExport.length) return notify('Tidak ada data untuk diexport');
    
    const headers = ['Tanggal', 'Jenis Realisasi', 'Kategori RAB', 'Item RAB', 'Deskripsi', 'Nominal', 'Penerima', 'Status', 'Bukti Transfer'];
    
    const rows = dataToExport.map(exp => {
      const date = new Date(exp.date).toLocaleDateString('id-ID');
      const jenis = exp.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL';
      const cat = (exp.rabItem?.category?.name || '-').replace(/,/g, ' ');
      const item = (exp.rabItem?.name || '-').replace(/,/g, ' ');
      const desc = (exp.description || '').replace(/,/g, ' ');
      const amount = exp.amount;
      const penerima = (exp.fasilitator ? exp.fasilitator.namaLengkap : (exp.createdBy?.name || 'Lainnya')).replace(/,/g, ' ');
      const status = exp.status;
      const bukti = getExpenseReceiptUrls(exp).join(' | ');
      
      return [date, jenis, cat, item, desc, amount, penerima, status, bukti].join(',');
    });
    
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    const catLabel = activeCategoryObj ? activeCategoryObj.name.replace(/[^a-zA-Z0-9]/g, '_') : 'Semua';
    link.setAttribute("download", `Laporan_Pengeluaran_${realizationView}_${catLabel}_${startDate || 'All'}_${endDate || 'All'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  const exportPDF = () => {
    window.print();
  }

  const hasDateFilter = Boolean(startDate || endDate);

  const realExpensesOnly = useMemo(
    () => expensesList.filter((e) => !deletedExpenseIds[e.id] && e.realizationType !== 'PELAPORAN'),
    [expensesList, deletedExpenseIds]
  );
  const pelaporanExpensesOnly = useMemo(
    () => expensesList.filter((e) => !deletedExpenseIds[e.id] && e.realizationType === 'PELAPORAN'),
    [expensesList, deletedExpenseIds]
  );

  const totalRealOnlyAmount = realExpensesOnly.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
  const totalPelaporanOnlyAmount = pelaporanExpensesOnly.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

  const filteredRealAmount = filteredExpenses
    .filter((e) => e.realizationType !== 'PELAPORAN')
    .reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
  const filteredPelaporanAmount = filteredExpenses
    .filter((e) => e.realizationType === 'PELAPORAN')
    .reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

  // Filtered categories for Section 1 Ringkasan Realisasi (strictly RAB Utama A & B)
  const displayCategories = selectedCategory
    ? primaryCategories.filter((c: any) => c.id === selectedCategory)
    : primaryCategories;

  const totalDisplayBudget = displayCategories?.reduce((acc: number, c: any) => {
    return acc + (c.items || []).reduce((sum: number, it: any) => sum + (it.totalBudget || 0), 0);
  }, 0) || 0;

  // Map date-filtered expenses by rabItemId so Section A matches Section B when startDate/endDate is set
  const dateFilteredByItemId = useMemo(() => {
    const map = new Map<string, { realSum: number; realCount: number; pelSum: number; pelCount: number }>();
    for (const exp of expensesList) {
      if (deletedExpenseIds[exp.id]) continue;
      const itemId = exp.rabItemId || exp.rabItem?.id;
      if (!itemId) continue;
      const entry = map.get(itemId) || { realSum: 0, realCount: 0, pelSum: 0, pelCount: 0 };
      const amt = Number(exp.amount) || 0;
      if (exp.realizationType === 'PELAPORAN') {
        entry.pelSum += amt;
        entry.pelCount += 1;
      } else {
        entry.realSum += amt;
        entry.realCount += 1;
      }
      map.set(itemId, entry);
    }
    return map;
  }, [expensesList, deletedExpenseIds]);

  const hasOptimisticDeletes = Object.keys(deletedExpenseIds).length > 0;
  const totalDisplayRealized = hasDateFilter
    ? totalRealOnlyAmount
    : displayCategories?.reduce((acc: number, c: any) => {
        return acc + (c.items || []).reduce((sum: number, it: any) => {
          if (!hasOptimisticDeletes) return sum + (it.realized || 0);
          const liveReal = (Array.isArray(it.expenses) ? it.expenses : [])
            .filter((e: any) => !deletedExpenseIds[e.id] && (e.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL') === 'REAL')
            .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
          return sum + liveReal;
        }, 0);
      }, 0) || 0;

  const totalDisplayRealizedTemplate = hasDateFilter
    ? totalPelaporanOnlyAmount
    : displayCategories?.reduce((acc: number, c: any) => {
        return acc + (c.items || []).reduce((sum: number, it: any) => {
          if (!hasOptimisticDeletes) return sum + (it.realizedTemplate ?? it.realized ?? 0);
          const liveExps = (Array.isArray(it.expenses) ? it.expenses : []).filter((e: any) => !deletedExpenseIds[e.id]);
          const pelExps = liveExps.filter((e: any) => e.realizationType === 'PELAPORAN');
          const livePel = pelExps.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
          const liveReal = liveExps
            .filter((e: any) => e.realizationType !== 'PELAPORAN')
            .reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
          if (isPelaporanOnlyReportRabCode(it.code)) return sum + livePel;
          return sum + (pelExps.length > 0 ? livePel : liveReal);
        }, 0);
      }, 0) || 0;

  const profitFromReal = totalDisplayBudget - totalDisplayRealized;

  const generateAutoNarasi = (viewOverride?: 'COMPARE' | 'REAL' | 'PELAPORAN') => {
    const mode = viewOverride || realizationView;
    const catPrefix = activeCategoryObj ? `untuk kategori "${activeCategoryObj.name}" ` : "";
    if (mode === 'REAL') {
      if (realExpensesOnly.length === 0) return "Belum ada transaksi REAL (kas aktual) pada periode ini.";
      const highestItem = realExpensesOnly.reduce((acc, curr) => curr.amount > acc.amount ? curr : acc, realExpensesOnly[0]);
      const profitLabel = profitFromReal >= 0
        ? `Sisa anggaran (keuntungan proyek dari transaksi REAL) tercatat sebesar ${formatCurrency(profitFromReal)}.`
        : `Terdapat selisih lebih pengeluaran REAL terhadap pagu sebesar ${formatCurrency(Math.abs(profitFromReal))}.`;
      return `Berdasarkan data transaksi REAL (kas aktual) ${catPrefix}pada periode laporan ini, total pengeluaran riil adalah ${formatCurrency(totalRealOnlyAmount)} dari ${realExpensesOnly.length} transaksi terhadap pagu ${formatCurrency(totalDisplayBudget)}. Pengeluaran terbesar terdapat pada item RAB "${highestItem?.rabItem?.name || '-'}" sebesar ${formatCurrency(highestItem.amount)}. ${profitLabel}`;
    }
    if (mode === 'PELAPORAN') {
      if (pelaporanExpensesOnly.length === 0) return "Belum ada entri PELAPORAN (SPJ) pada periode ini.";
      const highestItem = pelaporanExpensesOnly.reduce((acc, curr) => curr.amount > acc.amount ? curr : acc, pelaporanExpensesOnly[0]);
      return `Berdasarkan data entri PELAPORAN (SPJ) ${catPrefix}pada periode laporan ini, total pelaporan adalah ${formatCurrency(totalPelaporanOnlyAmount)} dari ${pelaporanExpensesOnly.length} transaksi. Alokasi terbesar pada item RAB "${highestItem?.rabItem?.name || '-'}" sebesar ${formatCurrency(highestItem.amount)}.`;
    }
    return `Pada periode laporan ini ${catPrefix}tercatat dua basis data terpisah: total pengeluaran REAL (kas aktual) sebesar ${formatCurrency(totalRealOnlyAmount)} (${realExpensesOnly.length} transaksi, sisa/keuntungan pagu ${formatCurrency(profitFromReal)}) dan total entri PELAPORAN (SPJ) sebesar ${formatCurrency(totalPelaporanOnlyAmount)} (${pelaporanExpensesOnly.length} transaksi).`;
  };

  const generateAutoUpcoming = () => {
    let estHonor = 0;
    let estTransport = 0;
    
    if (primaryCategories.length > 0) {
      primaryCategories.forEach((cat: any) => {
        cat.items.forEach((item: any) => {
          const remaining = item.totalBudget - item.realized;
          if (remaining > 0) {
            const nameLower = item.name.toLowerCase();
            if (nameLower.includes('fasilitator koding') || nameLower.includes('honor')) {
              estHonor += remaining;
            }
            if (nameLower.includes('sewa rumah') || nameLower.includes('transport')) {
              estTransport += remaining;
            }
          }
        });
      });
    }
    
    return `Ringkasan Sisa Pagu / Keuntungan Basis REAL:
- Sisa Pagu / Keuntungan Total (Pagu - REAL): ${formatCurrency(profitFromReal)}
- Sisa Pagu Honorarium (Basis REAL): ${formatCurrency(estHonor)}
- Sisa Pagu Transport / Sewa Rumah (Basis REAL): ${formatCurrency(estTransport)}`;
  };

  const [narasi, setNarasi] = useState(() => generateAutoNarasi('REAL'));
  const [upcoming, setUpcoming] = useState(() => generateAutoUpcoming());

  const handleChangeRealizationView = (nextView: 'COMPARE' | 'REAL' | 'PELAPORAN') => {
    setRealizationView(nextView);
    setNarasi(generateAutoNarasi(nextView));
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-end print:hidden">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Laporan Pengeluaran</h1>
          <p className="text-slate-500 mt-1">
            {activeCategoryObj 
              ? `Laporan arus kas pengeluaran khusus kategori: ${activeCategoryObj.name}`
              : 'Laporan arus kas pengeluaran RAB Utama (Kategori A & B — di luar IoT dan Unbudgeted).'}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Link
            href="/pengeluaran"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md transition-colors"
          >
            <span>+ Tambah / Cek Transaksi REAL</span>
          </Link>
          <Link
            href="/alat-bahan-iot?tab=rab-iot"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors"
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Kelola RAB IoT</span>
          </Link>
          <Button onClick={exportCSV} variant="outline" className="bg-white">
            Export CSV ({realizationView})
          </Button>
          <Button onClick={exportPDF} className="bg-slate-900 hover:bg-slate-800 text-white">
            Print Laporan ({realizationView})
          </Button>
        </div>
      </div>

      <Card className="print:hidden">
        <CardHeader className="bg-slate-50 border-b space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80">
            <div className="text-xs font-semibold text-slate-700">
              Mode Tampilan Realisasi:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: 'REAL' as const, label: `Khusus REAL / Kas Nyata (${realExpensesOnly.length} tx)` },
                { key: 'PELAPORAN' as const, label: `Khusus PELAPORAN / SPJ (${pelaporanExpensesOnly.length} tx)` },
                { key: 'COMPARE' as const, label: 'Perbandingan (Terpisah)' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleChangeRealizationView(opt.key)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold border transition-colors ${
                    realizationView === opt.key
                      ? opt.key === 'REAL'
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : opt.key === 'PELAPORAN'
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-4 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Kategori RAB</label>
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="h-10 px-3 py-2 rounded-md border border-slate-200 bg-white text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-slate-400 max-w-xs"
              >
                <option value="">Semua Kategori RAB Utama (A &amp; B)</option>
                {primaryCategories.map((cat: any) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Dari Tanggal</label>
              <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Sampai Tanggal</label>
              <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} />
            </div>
            <Button onClick={handleFilter}>Filter Transaksi</Button>
            {(startDate || endDate || selectedCategory) && (
              <Button 
                variant="ghost" 
                onClick={() => { 
                  setStartDate(''); 
                  setEndDate(''); 
                  setSelectedCategory(''); 
                  router.push('/laporan-pengeluaran'); 
                }}
              >
                Reset
              </Button>
            )}
          </div>
        </CardHeader>
      </Card>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6 print:hidden">
        <Card>
          <CardHeader className="bg-slate-50 border-b py-3 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Narasi / Ringkasan Laporan</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setNarasi(generateAutoNarasi())} className="h-7 text-xs">Auto Generate</Button>
          </CardHeader>
          <CardContent className="p-4">
            <textarea 
              className="w-full p-3 border border-slate-200 rounded-md text-sm min-h-[120px]" 
              value={narasi} 
              onChange={(e) => setNarasi(e.target.value)}
              placeholder="Ketik narasi laporan di sini..."
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="bg-slate-50 border-b py-3 flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-sm">Perkiraan Pengeluaran Mendatang</CardTitle>
            <Button variant="outline" size="sm" onClick={() => setUpcoming(generateAutoUpcoming())} className="h-7 text-xs">Auto Generate</Button>
          </CardHeader>
          <CardContent className="p-4">
            <textarea 
              className="w-full p-3 border border-slate-200 rounded-md text-sm min-h-[120px]" 
              value={upcoming} 
              onChange={(e) => setUpcoming(e.target.value)}
              placeholder="Ketik perkiraan pengeluaran mendatang..."
            />
          </CardContent>
        </Card>
      </div>

      <div id="report-container" className="space-y-8 bg-white print:p-4">
        {/* Header for PDF only */}
        <div className="hidden print:block mb-6">
          <img src="/kop-maleo.png" alt="Kop Yayasan Maleo" className="w-full object-contain mb-4 border-b-4 border-slate-800 pb-2" />
          <h2 className="text-xl font-bold text-center uppercase mt-4">
            Laporan Pelaksanaan Anggaran (RAB) & Pengeluaran
          </h2>
          {activeCategoryObj && (
            <h3 className="text-base font-bold text-center text-slate-800 mt-1 uppercase">
              Kategori: {activeCategoryObj.name}
            </h3>
          )}
          <p className="text-center text-sm mt-1">
            {rabData?.name === 'Proyek SNT' || !rabData?.name
              ? 'Program KKA Sekolah Nasional Terintegrasi (SNT) Tahun 2026'
              : rabData.name}
            {' · '}
            Basis: {realizationView === 'REAL' ? 'Transaksi REAL (Kas Nyata)' : realizationView === 'PELAPORAN' ? 'Entri PELAPORAN (SPJ)' : 'Perbandingan REAL vs PELAPORAN'}
          </p>
          {(startDate || endDate) ? <p className="text-center text-sm mt-1">Periode: {startDate || 'Awal'} s/d {endDate || 'Akhir'}</p> : <p className="text-center text-sm mt-1">Periode: Keseluruhan</p>}
          
          <div className="mt-6 mb-4 text-justify text-sm leading-relaxed">
            <p className="whitespace-pre-wrap">{narasi}</p>
          </div>
        </div>

        {/* Ringkasan Keuntungan & Realisasi */}
        {realizationView === 'REAL' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border-slate-200 bg-white">
              <CardContent className="p-4">
                <div className="text-xs font-semibold uppercase text-slate-500">Pagu RAB Utama</div>
                <div className="text-xl font-bold text-slate-900 mt-1">{formatCurrency(totalDisplayBudget)}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Kategori A &amp; B</div>
              </CardContent>
            </Card>
            <Card className="border-rose-200 bg-rose-50/40">
              <CardContent className="p-4">
                <div className="text-xs font-semibold uppercase text-rose-700">Total Pengeluaran REAL</div>
                <div className="text-xl font-bold text-rose-700 mt-1">{formatCurrency(totalDisplayRealized)}</div>
                <div className="text-[11px] text-rose-600 mt-0.5">
                  {realExpensesOnly.length} transaksi REAL · {totalDisplayBudget > 0 ? ((totalDisplayRealized / totalDisplayBudget) * 100).toFixed(1) : '0.0'}% pagu
                </div>
              </CardContent>
            </Card>
            <Card className="border-emerald-200 bg-emerald-50/40">
              <CardContent className="p-4">
                <div className="text-xs font-semibold uppercase text-emerald-800">Sisa / Keuntungan Proyek (REAL)</div>
                <div className={`text-xl font-bold mt-1 ${profitFromReal >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {formatCurrency(profitFromReal)}
                </div>
                <div className="text-[11px] text-emerald-700 mt-0.5">
                  Pagu dikurangi total transaksi REAL
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* SECTION 1: RAB Realisasi */}
        <Card className="shadow-sm print:shadow-none print:border-none">
          <CardHeader className="print:py-2">
            <CardTitle className="text-xl">
              A. Ringkasan Realisasi {activeCategoryObj ? `Kategori (${activeCategoryObj.name})` : 'RAB'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0 print:p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 border-b border-t print:bg-slate-200">
                  <tr>
                    <th className="py-2 px-4">Kategori &amp; Item</th>
                    <th className="py-2 px-4 text-right w-32">Anggaran (Rp)</th>
                    {realizationView === 'COMPARE' ? (
                      <>
                        <th className="py-2 px-4 text-right w-32 text-emerald-700">Real Kas (Rp)</th>
                        <th className="py-2 px-4 text-right w-32 text-blue-700">Pelaporan (Rp)</th>
                        <th className="py-2 px-4 text-right w-28 text-amber-800">Selisih (Rp)</th>
                      </>
                    ) : (
                      <>
                        <th className="py-2 px-4 text-right w-32">
                          {realizationView === 'PELAPORAN' ? 'Pelaporan (Rp)' : 'Realisasi REAL (Rp)'}
                        </th>
                        <th className="py-2 px-4 text-center w-24">% Pakai</th>
                        <th className="py-2 px-4 text-right w-36">
                          {realizationView === 'REAL' ? 'Sisa / Keuntungan (Rp)' : 'Sisa (Rp)'}
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayCategories?.map((cat: any) => (
                    <React.Fragment key={cat.id}>
                      <tr className="bg-slate-50 print:bg-slate-50 font-bold">
                        <td colSpan={5} className="py-2 px-4">{cat.name}</td>
                      </tr>
                      {cat.items.map((item: any) => {
                        const liveItemExps = (Array.isArray(item.expenses) ? item.expenses : []).filter(
                          (e: any) => !deletedExpenseIds[e.id]
                        );
                        const realItemExps = liveItemExps.filter(
                          (e: any) => (e.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL') === 'REAL'
                        );
                        const pelItemExps = liveItemExps.filter(
                          (e: any) => e.realizationType === 'PELAPORAN'
                        );
                        const dateBucket = hasDateFilter ? dateFilteredByItemId.get(item.id) : null;
                        const realSum = hasDateFilter
                          ? (dateBucket?.realSum || 0)
                          : liveItemExps.length === (item.expenses?.length || 0)
                            ? (item.realized || 0)
                            : realItemExps.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
                        const pelSum = hasDateFilter
                          ? (dateBucket?.pelSum || 0)
                          : pelItemExps.reduce((s: number, e: any) => s + (Number(e.amount) || 0), 0);
                        const realCountForItem = hasDateFilter ? (dateBucket?.realCount || 0) : realItemExps.length;
                        const pelCountForItem = hasDateFilter ? (dateBucket?.pelCount || 0) : pelItemExps.length;
                        const isPelaporanOnlyPos = isPelaporanOnlyReportRabCode(item.code);
                        const itTemplate = hasDateFilter
                          ? pelSum
                          : isPelaporanOnlyPos
                            ? pelSum
                            : pelItemExps.length > 0
                              ? pelSum
                              : realSum;
                        const itActive = realizationView === 'PELAPORAN' ? itTemplate : realSum;
                        const activeCount =
                          realizationView === 'REAL'
                            ? realCountForItem
                            : hasDateFilter || isPelaporanOnlyPos || pelCountForItem > 0
                              ? pelCountForItem
                              : realCountForItem;
                        const sisa = item.totalBudget - itActive;
                        const persen = item.totalBudget > 0 ? (itActive / item.totalBudget) * 100 : 0;
                        const variance = itTemplate - realSum;
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/50">
                            <td className="py-2 px-4 pl-8 text-slate-700">
                              <div className="flex items-center justify-between gap-2">
                                <span>
                                  {item.code} - {item.name}
                                  {pelItemExps.length > 0 && (
                                    <span className="ml-1.5 print:hidden text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                                      SPJ
                                    </span>
                                  )}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item, cat.id)}
                                  className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors print:hidden"
                                  title="Edit Nama / Anggaran Item RAB"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                            <td className="py-2 px-4 text-right">{formatCurrency(item.totalBudget)}</td>
                            {realizationView === 'COMPARE' ? (
                              <>
                                  <td className="py-2 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => openDetailModal(item, cat.name, 'REAL')}
                                    className="inline-flex items-center justify-end gap-1.5 font-medium text-emerald-700 hover:underline cursor-pointer"
                                    title="Klik untuk melihat rincian transaksi Real (Kas)"
                                  >
                                    <span>{formatCurrency(realSum)}</span>
                                    {realCountForItem > 0 && (
                                      <span className="print:hidden text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                                        {realCountForItem}
                                      </span>
                                    )}
                                  </button>
                                </td>
                                <td className="py-2 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => openDetailModal(item, cat.name, 'PELAPORAN')}
                                    className="inline-flex items-center justify-end gap-1.5 font-semibold text-blue-700 hover:underline cursor-pointer"
                                    title="Klik untuk melihat rincian transaksi Pelaporan (SPJ)"
                                  >
                                    <span>{formatCurrency(itTemplate)}</span>
                                    {pelCountForItem > 0 && (
                                      <span className="print:hidden text-[10px] font-semibold bg-blue-50 text-blue-600 border border-blue-200 px-1.5 py-0.5 rounded-full">
                                        {pelCountForItem}
                                      </span>
                                    )}
                                  </button>
                                </td>
                                <td className={`py-2 px-4 text-right font-medium ${variance >= 0 ? 'text-amber-700' : 'text-rose-600'}`}>
                                  {variance === 0 ? '-' : `${variance > 0 ? '+' : ''}${formatCurrency(variance)}`}
                                </td>
                              </>
                            ) : (
                              <>
                                <td className="py-2 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openDetailModal(
                                        item,
                                        cat.name,
                                        realizationView === 'PELAPORAN' ? 'PELAPORAN' : 'REAL'
                                      )
                                    }
                                    className={`inline-flex items-center justify-end gap-1.5 font-medium transition-colors cursor-pointer print:pointer-events-none print:no-underline ${
                                      itActive > 0 || activeCount > 0
                                        ? 'text-blue-600 hover:text-blue-800 hover:underline'
                                        : 'text-blue-500/80 hover:text-blue-700 hover:underline'
                                    }`}
                                    title={`Klik untuk melihat rincian transaksi ${realizationView === 'PELAPORAN' ? 'Pelaporan (SPJ)' : 'Real (Kas)'}`}
                                  >
                                    <span>{formatCurrency(itActive)}</span>
                                    {activeCount > 0 && (
                                      <span className="print:hidden text-[10px] font-semibold bg-blue-50 text-blue-600 border border-blue-200 px-1.5 py-0.5 rounded-full">
                                        {activeCount}
                                      </span>
                                    )}
                                  </button>
                                </td>
                                <td className="py-2 px-4 text-center">
                                  <Badge variant={persen > 100 ? "destructive" : persen > 80 ? "default" : "secondary"}>
                                    {persen.toFixed(1)}%
                                  </Badge>
                                </td>
                                <td className="py-2 px-4 text-right">{formatCurrency(sisa)}</td>
                              </>
                            )}
                          </tr>
                        )
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300 print:bg-slate-200">
                  {realizationView === 'COMPARE' ? (
                    <tr>
                      <td className="py-3 px-4 text-right">TOTAL {selectedCategory ? 'KATEGORI' : 'KESELURUHAN'}:</td>
                      <td className="py-3 px-4 text-right">{formatCurrency(totalDisplayBudget)}</td>
                      <td className="py-3 px-4 text-right text-emerald-700">{formatCurrency(totalDisplayRealized)}</td>
                      <td className="py-3 px-4 text-right text-blue-700">{formatCurrency(totalDisplayRealizedTemplate)}</td>
                      <td className="py-3 px-4 text-right text-amber-800">
                        {totalDisplayRealizedTemplate - totalDisplayRealized >= 0 ? '+' : ''}
                        {formatCurrency(totalDisplayRealizedTemplate - totalDisplayRealized)}
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td className="py-3 px-4 text-right">TOTAL {selectedCategory ? 'KATEGORI' : 'KESELURUHAN'}:</td>
                      <td className="py-3 px-4 text-right">{formatCurrency(totalDisplayBudget)}</td>
                      <td className="py-3 px-4 text-right text-blue-600">
                        {formatCurrency(realizationView === 'PELAPORAN' ? totalDisplayRealizedTemplate : totalDisplayRealized)}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {totalDisplayBudget > 0
                          ? (((realizationView === 'PELAPORAN' ? totalDisplayRealizedTemplate : totalDisplayRealized) / totalDisplayBudget) * 100).toFixed(1)
                          : 0}%
                      </td>
                      <td className="py-3 px-4 text-right text-green-600">
                        {formatCurrency(totalDisplayBudget - (realizationView === 'PELAPORAN' ? totalDisplayRealizedTemplate : totalDisplayRealized))}
                      </td>
                    </tr>
                  )}
                </tfoot>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* SECTION 2: Transaksi Pengeluaran */}
        <Card className="shadow-sm print:shadow-none print:border-none print:mt-8 print:break-before-page">
          <CardHeader className="print:py-2">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="text-xl">
                  B. Rincian Transaksi Pengeluaran {activeCategoryObj ? `(${activeCategoryObj.name})` : ''}
                </CardTitle>
                <p className="text-xs text-slate-500 mt-1 print:hidden">
                  {searchQuery 
                    ? `Menampilkan ${filteredExpenses.length} dari ${activeExpensesForView.length} transaksi (${realizationView})` 
                    : `Menampilkan ${filteredExpenses.length} transaksi · Mode: ${realizationView === 'REAL' ? 'Khusus REAL (Kas Nyata)' : realizationView === 'PELAPORAN' ? 'Khusus PELAPORAN (SPJ)' : 'Perbandingan (REAL & PELAPORAN terpisah)'}`}
                </p>
              </div>
              <div className="relative w-full sm:w-80 print:hidden">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Cari transaksi, deskripsi, penerima..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 pr-8 h-9 text-sm bg-white"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
                    title="Hapus pencarian"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0 print:p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 border-b border-t print:bg-slate-200">
                  <tr>
                    <th className="py-3 px-4 w-28">Tanggal</th>
                    <th className="py-3 px-4">Kategori RAB</th>
                    <th className="py-3 px-4">Item RAB</th>
                    <th className="py-3 px-4 w-64">Deskripsi</th>
                    <th className="py-3 px-4">Penerima</th>
                    <th className="py-3 px-4 text-right">Nominal</th>
                    <th className="py-3 px-4 text-center print:hidden">Bukti</th>
                    <th className="py-3 px-4 text-center print:hidden w-36">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        {searchQuery 
                          ? `Tidak ditemukan transaksi yang cocok dengan pencarian "${searchQuery}".`
                          : 'Tidak ada pengeluaran pada periode / filter ini.'}
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((exp) => (
                      <tr key={exp.id} className="hover:bg-slate-50">
                        <td className="py-2 px-4 whitespace-nowrap">{new Date(exp.date).toLocaleDateString('id-ID')}</td>
                        <td className="py-2 px-4">
                          <span className="text-[11px] font-semibold px-2 py-1 bg-slate-200 rounded-md whitespace-nowrap">
                            {exp.rabItem?.category?.name || '-'}
                          </span>
                        </td>
                        <td className="py-2 px-4">{exp.rabItem?.name || '-'}</td>
                        <td className="py-2 px-4 text-slate-600" title={exp.description}>
                          <span
                            className={`inline-block mr-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                              exp.realizationType === 'PELAPORAN'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {exp.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL'}
                          </span>
                          {exp.description}
                        </td>
                        <td className="py-2 px-4 whitespace-nowrap">{exp.fasilitator ? exp.fasilitator.namaLengkap : (exp.createdBy?.name || 'Lainnya')}</td>
                        <td className="py-2 px-4 text-right font-medium whitespace-nowrap">{formatCurrency(exp.amount)}</td>
                        <td className="py-2 px-4 text-center print:hidden whitespace-nowrap">
                          {(() => {
                            const receipts = getExpenseReceiptUrls(exp)
                            if (receipts.length === 0) return '-'
                            return (
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                {receipts.map((url, rIdx) => (
                                  <a 
                                    key={`${url}-${rIdx}`}
                                    href={url} 
                                    target="_blank" 
                                    rel="noreferrer"
                                    data-preview-title={`Bukti Pengeluaran ${receipts.length > 1 ? `#${rIdx + 1} ` : ''}- ${exp.rabItem?.name || exp.description || 'Nota'}`}
                                    className="text-blue-600 text-xs hover:underline inline-flex items-center gap-1 font-medium"
                                  >
                                    📎 {receipts.length === 1 ? 'Lihat' : `Nota ${rIdx + 1}`}
                                  </a>
                                ))}
                              </div>
                            )
                          })()}
                        </td>
                        <td className="py-2 px-4 text-center print:hidden whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1.5">
                            <button 
                              onClick={() => openEditModal(exp)} 
                              className="text-xs bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded transition-colors"
                              title="Edit transaksi pengeluaran"
                            >
                              Edit
                            </button>
                            <button 
                              onClick={() => setDeleteTarget(exp)} 
                              className="text-xs bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded transition-colors inline-flex items-center gap-1"
                              title="Hapus transaksi pengeluaran"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredExpenses.length > 0 && (
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold print:bg-slate-100">
                    {realizationView === 'COMPARE' ? (
                      <>
                        <tr>
                          <td colSpan={5} className="py-2.5 px-4 text-right text-sm text-emerald-800">
                            Total Transaksi REAL (Kas Aktual):
                          </td>
                          <td className="py-2.5 px-4 text-right text-sm text-emerald-700">{formatCurrency(filteredRealAmount)}</td>
                          <td className="print:hidden" colSpan={2}></td>
                        </tr>
                        <tr>
                          <td colSpan={5} className="py-2.5 px-4 text-right text-sm text-blue-800">
                            Total Transaksi PELAPORAN (SPJ):
                          </td>
                          <td className="py-2.5 px-4 text-right text-sm text-blue-700">{formatCurrency(filteredPelaporanAmount)}</td>
                          <td className="print:hidden" colSpan={2}></td>
                        </tr>
                      </>
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-4 px-4 text-right text-base">
                          Total Transaksi {realizationView === 'REAL' ? 'REAL' : 'PELAPORAN'} ({filteredExpenses.length} tx):
                        </td>
                        <td className="py-4 px-4 text-right text-base text-red-600">
                          {formatCurrency(realizationView === 'REAL' ? filteredRealAmount : filteredPelaporanAmount)}
                        </td>
                        <td className="print:hidden"></td>
                        <td className="print:hidden"></td>
                      </tr>
                    )}
                  </tfoot>
                )}
              </table>
            </div>
          </CardContent>
        </Card>
        
        {/* SECTION 3: Perkiraan Pengeluaran Mendatang (Print Only) */}
        <div className="hidden print:block mt-8">
          <div className="border-t-2 border-slate-800 pt-4 text-sm leading-relaxed">
            <p className="whitespace-pre-wrap">{upcoming}</p>
          </div>
        </div>
      </div>

      {/* Modal Edit Pengeluaran */}
      {showEditModal && editData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white p-6 rounded-lg shadow-xl w-[500px] max-w-full">
            <h3 className="text-lg font-bold mb-4">Edit Pengeluaran</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Tanggal</label>
                <input 
                  type="date" 
                  value={editData.date}
                  onChange={e => setEditData({...editData, date: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Deskripsi</label>
                <textarea 
                  value={editData.description}
                  onChange={e => setEditData({...editData, description: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm h-20"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Nominal</label>
                <input 
                  type="number" 
                  value={editData.amount}
                  onChange={e => setEditData({...editData, amount: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Pilih Item RAB</label>
                <select 
                  value={editData.rabItemId}
                  onChange={e => setEditData({...editData, rabItemId: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm bg-white"
                >
                  {rabData?.categories?.flatMap((cat: any) => 
                    cat.items.map((item: any) => (
                      <option key={item.id} value={item.id}>{cat.name} - {item.name}</option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Jenis Realisasi</label>
                <select
                  value={editData.realizationType || 'REAL'}
                  onChange={e => setEditData({ ...editData, realizationType: e.target.value })}
                  className="w-full border rounded px-3 py-2 text-sm bg-white"
                >
                  <option value="REAL">Realisasi Real (Kas Aktual)</option>
                  <option value="PELAPORAN">Realisasi Pelaporan (Template SNT)</option>
                </select>
              </div>
            </div>
            <div className="mt-6 flex justify-end space-x-2">
              <button 
                onClick={() => setShowEditModal(false)}
                className="px-4 py-2 border rounded hover:bg-slate-50 text-sm"
                disabled={isSaving}
              >
                Batal
              </button>
              <button 
                onClick={handleSaveEdit}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm"
                disabled={isSaving}
              >
                {isSaving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Pengeluaran */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-md">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="p-2.5 bg-red-100 rounded-full">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Hapus Pengeluaran</h3>
                <p className="text-xs text-slate-500">Tindakan ini tidak dapat dibatalkan.</p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 my-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Tanggal:</span>
                <span className="font-semibold text-slate-800">
                  {new Date(deleteTarget.date || deleteTarget.createdAt).toLocaleDateString('id-ID')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Item RAB:</span>
                <span className="font-semibold text-slate-800 text-right max-w-[220px]">
                  {deleteTarget.rabItem?.name || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Deskripsi:</span>
                <span className="font-semibold text-slate-800 text-right max-w-[220px] truncate" title={deleteTarget.description}>
                  {deleteTarget.description || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Penerima:</span>
                <span className="font-semibold text-slate-800">
                  {deleteTarget.fasilitator ? deleteTarget.fasilitator.namaLengkap : (deleteTarget.createdBy?.name || 'Lainnya')}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
                <span className="font-bold text-slate-700">Nominal:</span>
                <span className="font-bold text-red-600">{formatCurrency(deleteTarget.amount)}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-5">
              Apakah Anda yakin ingin menghapus data pengeluaran ini dari sistem?
            </p>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={isDeleting}
                className="px-4 py-2 border border-slate-300 rounded-md text-sm text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-md text-sm font-semibold transition-colors disabled:opacity-50 inline-flex items-center gap-1.5"
              >
                {isDeleting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isDeleting ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

    
      {/* Modal Edit Item RAB */}
      {showEditItemModal && editItemData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-lg">
            <div className="flex items-center gap-2 mb-4">
              <div className="p-2 bg-blue-100 rounded-lg text-blue-600">
                <Pencil className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Edit Item RAB</h3>
                <p className="text-xs text-slate-500">Ubah nama/uraian, kode, volume, atau pagu anggaran item ini.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Item</label>
                  <input 
                    type="text" 
                    value={editItemData.code}
                    onChange={e => setEditItemData({...editItemData, code: e.target.value})}
                    className="w-full border rounded px-3 py-2 text-sm bg-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Volume (Opsional)</label>
                  <input 
                    type="text" 
                    placeholder="Contoh: 1 Paket, 6 Bulan"
                    value={editItemData.volume}
                    onChange={e => setEditItemData({...editItemData, volume: e.target.value})}
                    className="w-full border rounded px-3 py-2 text-sm bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama / Uraian Item RAB <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  value={editItemData.name}
                  onChange={e => setEditItemData({...editItemData, name: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm bg-white font-medium"
                  placeholder="Nama item RAB..."
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pagu Anggaran RAB (Rp)
                </label>
                <input 
                  type="number" 
                  min="0"
                  value={editItemData.totalBudget}
                  onChange={e => setEditItemData({...editItemData, totalBudget: e.target.value})}
                  className="w-full border rounded px-3 py-2 text-sm bg-white font-semibold"
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button 
                onClick={() => setShowEditItemModal(false)}
                className="px-4 py-2 border rounded hover:bg-slate-50 text-sm text-slate-700 transition-colors"
                disabled={isSavingItem}
              >
                Batal
              </button>
              <button 
                onClick={handleSaveItemEdit}
                className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold transition-colors inline-flex items-center gap-1.5"
                disabled={isSavingItem}
              >
                {isSavingItem && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSavingItem ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rincian Realisasi Item RAB */}
      {detailRealizationItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:hidden"
          onClick={() => setDetailRealizationItem(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div className="px-6 py-4 border-b bg-slate-50 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-lg mt-0.5">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      Rincian Realisasi RAB
                    </h3>
                    {detailRealizationItem.categoryName && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                        {detailRealizationItem.categoryName}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium text-blue-700 mt-0.5">
                    {detailRealizationItem.code} - {detailRealizationItem.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailRealizationItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
                aria-label="Tutup modal rincian"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Ringkasan Anggaran Item */}
            {(() => {
              const budget = Number(detailRealizationItem.totalBudget) || 0
              const allExps = (
                Array.isArray(detailRealizationItem.expenses)
                  ? detailRealizationItem.expenses
                  : []
              ).filter((e: any) => !deletedExpenseIds[e.id])
              const realExps = allExps.filter(
                (e: any) => (e.realizationType === 'PELAPORAN' ? 'PELAPORAN' : 'REAL') === 'REAL'
              )
              const pelExps = allExps.filter((e: any) => e.realizationType === 'PELAPORAN')
              const itemsList =
                detailModalFilter === 'REAL'
                  ? realExps
                  : detailModalFilter === 'PELAPORAN'
                    ? pelExps
                    : allExps
              const realized = itemsList.reduce(
                (sum: number, e: any) => sum + (Number(e.amount) || 0),
                0
              )
              const sisa = budget - realized
              const pct = budget > 0 ? (realized / budget) * 100 : 0

              return (
                <>
                  <div className="px-6 py-2.5 bg-slate-50/80 border-b flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Filter Transaksi Item Ini:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { key: 'REAL' as const, label: `Real Kas (${realExps.length})` },
                          { key: 'PELAPORAN' as const, label: `Pelaporan SPJ (${pelExps.length})` },
                          { key: 'ALL' as const, label: `Semua (${allExps.length})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setDetailModalFilter(opt.key)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                            detailModalFilter === opt.key
                              ? opt.key === 'REAL'
                                ? 'bg-emerald-700 text-white border-emerald-800'
                                : opt.key === 'PELAPORAN'
                                  ? 'bg-blue-700 text-white border-blue-800'
                                  : 'bg-slate-900 text-white border-slate-950'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="px-6 py-3 bg-white border-b grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
                      <div className="text-[11px] font-medium text-slate-500">Pagu Anggaran</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">
                        {formatCurrency(budget)}
                      </div>
                    </div>
                    <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-3.5 py-2.5">
                      <div className="text-[11px] font-medium text-blue-700">
                        Total {detailModalFilter === 'REAL' ? 'Real Kas' : detailModalFilter === 'PELAPORAN' ? 'Pelaporan SPJ' : 'Gabungan'} ({itemsList.length} transaksi · {pct.toFixed(1)}%)
                      </div>
                      <div className="text-sm font-bold text-blue-700 mt-0.5">
                        {formatCurrency(realized)}
                      </div>
                    </div>
                    <div
                      className={`rounded-lg border px-3.5 py-2.5 ${
                        sisa < 0
                          ? 'border-red-200 bg-red-50/60'
                          : 'border-emerald-200 bg-emerald-50/60'
                      }`}
                    >
                      <div
                        className={`text-[11px] font-medium ${
                          sisa < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        Sisa Anggaran
                      </div>
                      <div
                        className={`text-sm font-bold mt-0.5 ${
                          sisa < 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(sisa)}
                      </div>
                    </div>
                  </div>

                  {/* Tabel Daftar Transaksi Realisasi */}
                  <div className="flex-1 overflow-y-auto p-6 pt-4">
                    {itemsList.length === 0 ? (
                      <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
                        Belum ada transaksi {detailModalFilter === 'REAL' ? 'Real (Kas)' : detailModalFilter === 'PELAPORAN' ? 'Pelaporan (SPJ)' : ''} yang disetujui untuk item RAB ini.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border rounded-lg">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-100 text-slate-700 border-b">
                            <tr>
                              <th className="py-2.5 px-3 w-10 text-center">No</th>
                              <th className="py-2.5 px-3 whitespace-nowrap">Tanggal</th>
                              <th className="py-2.5 px-3">Uraian Pengeluaran</th>
                              <th className="py-2.5 px-3 whitespace-nowrap">Penerima / Pelapor</th>
                              <th className="py-2.5 px-3 text-right whitespace-nowrap">Nominal</th>
                              <th className="py-2.5 px-3 text-center whitespace-nowrap">Bukti Nota</th>
                              <th className="py-2.5 px-3 text-center whitespace-nowrap">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {itemsList.map((exp: any, idx: number) => {
                              const receipts = getExpenseReceiptUrls(exp)
                              const penerima = exp.fasilitator
                                ? exp.fasilitator.namaLengkap
                                : exp.createdBy?.name || 'Lainnya'
                              const isPelaporan = exp.realizationType === 'PELAPORAN'
                              return (
                                <tr key={exp.id || idx} className="hover:bg-slate-50/80">
                                  <td className="py-2.5 px-3 text-center text-slate-500">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                    {new Date(exp.date || exp.createdAt).toLocaleDateString('id-ID', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })}
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-800">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                          isPelaporan
                                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}
                                      >
                                        {isPelaporan ? 'SPJ' : 'REAL'}
                                      </span>
                                      <span>{exp.description || '-'}</span>
                                    </div>
                                    {(exp.kwitansiRecord?.noKwitansi || exp.invoiceRecord?.noInvoice) && (
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        {exp.kwitansiRecord?.noKwitansi
                                          ? `Kwt: ${exp.kwitansiRecord.noKwitansi}`
                                          : ''}
                                        {exp.kwitansiRecord?.noKwitansi && exp.invoiceRecord?.noInvoice
                                          ? ' · '
                                          : ''}
                                        {exp.invoiceRecord?.noInvoice
                                          ? `Inv: ${exp.invoiceRecord.noInvoice}`
                                          : ''}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                    {penerima}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900 whitespace-nowrap">
                                    {formatCurrency(exp.amount)}
                                  </td>
                                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                    {receipts.length > 0 ? (
                                      <div className="flex flex-wrap items-center justify-center gap-1">
                                        {receipts.map((url, rIdx) => (
                                          <a
                                            key={`${url}-${rIdx}`}
                                            href={url}
                                            target="_blank"
                                            rel="noreferrer"
                                            data-preview-title={`Bukti Pengeluaran ${
                                              receipts.length > 1 ? `#${rIdx + 1} ` : ''
                                            }- ${detailRealizationItem.name || exp.description || 'Nota'}`}
                                            className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 hover:underline bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded"
                                          >
                                            <Paperclip className="w-3 h-3" />
                                            <span>
                                              {receipts.length === 1 ? 'Lihat' : `Nota ${rIdx + 1}`}
                                            </span>
                                          </a>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                    <div className="inline-flex items-center justify-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDetailRealizationItem(null)
                                          openEditModal(exp)
                                        }}
                                        className="inline-flex items-center gap-1 text-[11px] bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 px-2 py-0.5 rounded transition-colors"
                                        title="Edit pengeluaran ini"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDeleteTarget({
                                            ...exp,
                                            rabItem: exp.rabItem || {
                                              id: detailRealizationItem.id,
                                              code: detailRealizationItem.code,
                                              name: detailRealizationItem.name,
                                            },
                                          })
                                        }
                                        className="inline-flex items-center gap-1 text-[11px] bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-2 py-0.5 rounded transition-colors"
                                        title="Hapus pengeluaran ini"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        <span>Hapus</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                          <tfoot className="bg-slate-50 border-t font-bold text-slate-900">
                            <tr>
                              <td colSpan={4} className="py-2.5 px-3 text-right">
                                TOTAL {detailModalFilter === 'REAL' ? 'REAL KAS' : detailModalFilter === 'PELAPORAN' ? 'PELAPORAN SPJ' : 'REALISASI ITEM'}:
                              </td>
                              <td className="py-2.5 px-3 text-right text-blue-700 whitespace-nowrap">
                                {formatCurrency(realized)}
                              </td>
                              <td colSpan={2}></td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    )}
                    {(startDate || endDate) && (
                      <p className="text-[11px] text-slate-400 mt-3">
                        Catatan: Rincian di atas menampilkan seluruh realisasi kumulatif item RAB yang berstatus disetujui (APPROVED), bukan hanya rentang filter tanggal di bagian B.
                      </p>
                    )}
                  </div>

                  {/* Footer Modal */}
                  <div className="px-6 py-3 border-t bg-slate-50 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDetailRealizationItem(null)}
                      className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-100 rounded-md text-sm font-medium text-slate-700 transition-colors"
                    >
                      Tutup
                    </button>
                  </div>
                </>
              )
            })()}
          </div>
        </div>
      )}

    </div>
  )
}