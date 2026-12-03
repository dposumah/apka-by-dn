'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ui/toast'
import { useModal } from '@/components/modal-provider'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/format'
import { getExpenseReceiptUrls } from '@/lib/expense-receipts'
import {
  submitExpense,
  updateExpense,
  deleteExpense,
  createRabItem,
  updateRabItem,
  deleteRabItem,
} from '@/app/actions/rab'
import {
  Cpu,
  Plus,
  Pencil,
  Trash2,
  Printer,
  ExternalLink,
  Loader2,
  X,
  Paperclip,
  AlertTriangle,
  Wallet,
  CheckCircle2,
  TrendingUp,
} from 'lucide-react'

export interface IotRabExpense {
  id: string
  date?: string | Date | null
  createdAt?: string | Date | null
  description?: string | null
  amount: number
  rabItemId: string
  fasilitatorId?: string | null
  realizationType?: string | null
  vendorReceiptNo?: string | null
  receiptUrl?: string | null
  receiptUrls?: string[] | null
  paymentReceiptUrl?: string | null
  createdBy?: { name?: string | null } | null
  fasilitator?: { namaLengkap?: string | null } | null
  kwitansiRecord?: Array<{ noKwitansi?: string | null }> | { noKwitansi?: string | null } | null
  invoiceRecord?: Array<{ noInvoice?: string | null }> | { noInvoice?: string | null } | null
}

export interface IotRabItem {
  id: string
  categoryId?: string
  code: string
  name: string
  volume?: string | null
  unitPrice?: number | null
  totalBudget: number
  realized: number
  realizedPelaporan?: number
  realCount?: number
  expenses?: IotRabExpense[]
}

export interface IotRabCategory {
  id: string
  name: string
  budget: number
  realized: number
  remaining: number
  paketIoT?: { id: string; namaPaket?: string | null } | null
  items: IotRabItem[]
}

export interface IotRabSummary {
  categoryCount: number
  totalBudget: number
  totalRealized: number
  totalRemaining: number
  percentage?: number
  totalRealCount?: number
}

interface IotRabTabProps {
  iotCategories: IotRabCategory[]
  iotSummary: IotRabSummary | null
  fasilitators: Array<{ id: string; namaLengkap: string; lokasiSNT?: string | null }>
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function IotRabTab({ iotCategories, iotSummary, fasilitators }: IotRabTabProps) {
  const router = useRouter()
  const { notify } = useToast()
  const { confirm } = useModal()

  const [selectedCatId, setSelectedCatId] = useState<string>('ALL')
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [deletedExpenseIds, setDeletedExpenseIds] = useState<Record<string, true>>({})

  // Quick add IoT expense form state
  const allIotItems = useMemo(
    () =>
      iotCategories.flatMap((cat) =>
        (cat.items || []).map((item) => ({
          ...item,
          categoryId: cat.id,
          categoryName: cat.name,
        }))
      ),
    [iotCategories]
  )

  const [expForm, setExpForm] = useState({
    date: new Date().toISOString().split('T')[0],
    rabItemId: allIotItems[0]?.id || '',
    amount: '',
    description: '',
    fasilitatorId: '',
    vendorReceiptNo: '',
  })
  const [isSavingExp, setIsSavingExp] = useState(false)
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Detail transactions modal state
  const [detailItem, setDetailItem] = useState<{ item: IotRabItem; categoryName: string } | null>(null)
  const [deletingExpId, setDeletingExpId] = useState<string | null>(null)

  // Edit expense modal state
  const [editExpData, setEditExpData] = useState<{
    id: string
    date: string
    rabItemId: string
    amount: string
    description: string
    fasilitatorId: string
    vendorReceiptNo: string
  } | null>(null)
  const [isUpdatingExp, setIsUpdatingExp] = useState(false)

  // Create / Edit RAB Item modal state
  const [itemModalMode, setItemModalMode] = useState<'create' | 'edit' | null>(null)
  const [itemForm, setItemForm] = useState({
    id: '',
    categoryId: iotCategories[0]?.id || '',
    code: '',
    name: '',
    volume: '',
    unitPrice: '0',
    totalBudget: '0',
  })
  const [isSavingItem, setIsSavingItem] = useState(false)
  const [deletingItemId, setDeletingItemId] = useState<string | null>(null)

  const hasOptimisticDeletes = Object.keys(deletedExpenseIds).length > 0

  const getItemLiveExpenses = (item: IotRabItem): IotRabExpense[] => {
    const raw = Array.isArray(item.expenses) ? item.expenses : []
    if (!hasOptimisticDeletes) return raw
    return raw.filter((e) => !deletedExpenseIds[e.id])
  }

  const getItemLiveRealized = (item: IotRabItem): number => {
    if (!hasOptimisticDeletes) return Number(item.realized) || 0
    return getItemLiveExpenses(item)
      .filter((e) => e.realizationType !== 'PELAPORAN')
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0)
  }

  const computedSummary = useMemo(() => {
    let totalBudget = 0
    let totalRealized = 0
    let totalTxCount = 0
    let totalItemCount = 0

    for (const cat of iotCategories) {
      for (const item of cat.items || []) {
        totalItemCount += 1
        totalBudget += Number(item.totalBudget) || 0
        const liveExps = (Array.isArray(item.expenses) ? item.expenses : []).filter(
          (e) => !deletedExpenseIds[e.id]
        )
        const realExps = liveExps.filter((e) => e.realizationType !== 'PELAPORAN')
        if (hasOptimisticDeletes) {
          totalRealized += realExps.reduce((s, e) => s + (Number(e.amount) || 0), 0)
          totalTxCount += realExps.length
        } else {
          totalRealized += Number(item.realized) || 0
          totalTxCount += item.realCount ?? realExps.length
        }
      }
    }

    if (!hasOptimisticDeletes && iotSummary) {
      totalBudget = iotSummary.totalBudget
      totalRealized = iotSummary.totalRealized
      if (iotSummary.totalRealCount !== undefined) {
        totalTxCount = iotSummary.totalRealCount
      }
    }

    const totalRemaining = totalBudget - totalRealized
    const percentage = totalBudget > 0 ? (totalRealized / totalBudget) * 100 : 0

    return {
      categoryCount: iotCategories.length,
      totalItemCount,
      totalBudget,
      totalRealized,
      totalRemaining,
      percentage,
      totalTxCount,
    }
  }, [iotCategories, iotSummary, deletedExpenseIds, hasOptimisticDeletes])

  const visibleCategories = useMemo(() => {
    if (selectedCatId === 'ALL') return iotCategories
    return iotCategories.filter((c) => c.id === selectedCatId)
  }, [iotCategories, selectedCatId])

  const handleCreateIotExpense = async (e: React.FormEvent) => {
    e.preventDefault()
    setFeedbackMsg(null)
    const numericAmount = Number(expForm.amount)
    if (!expForm.rabItemId) {
      setFeedbackMsg({ type: 'error', text: 'Pilih pos item RAB IoT terlebih dahulu.' })
      return
    }
    if (!numericAmount || numericAmount <= 0) {
      setFeedbackMsg({ type: 'error', text: 'Nominal pengeluaran harus lebih dari 0.' })
      return
    }
    if (!expForm.description.trim()) {
      setFeedbackMsg({ type: 'error', text: 'Uraian belanja tidak boleh kosong.' })
      return
    }

    setIsSavingExp(true)
    try {
      const res = await submitExpense({
        rabItemId: expForm.rabItemId,
        amount: numericAmount,
        description: expForm.description.trim(),
        date: expForm.date,
        fasilitatorId: expForm.fasilitatorId || undefined,
        vendorReceiptNo: expForm.vendorReceiptNo.trim() || undefined,
        realizationType: 'REAL',
      })
      if (res && 'error' in res && res.error) {
        throw new Error(res.error)
      }
      setExpForm((prev) => ({
        ...prev,
        amount: '',
        description: '',
        vendorReceiptNo: '',
      }))
      setFeedbackMsg({ type: 'success', text: 'Pengeluaran IoT berhasil dicatat.' })
      setShowExpenseForm(false)
      router.refresh()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengeluaran IoT'
      setFeedbackMsg({ type: 'error', text: msg })
    } finally {
      setIsSavingExp(false)
    }
  }

  const handleOpenEditExpense = (exp: IotRabExpense) => {
    const rawDate = exp.date || exp.createdAt
    const isoDate = rawDate ? new Date(rawDate).toISOString().substring(0, 10) : new Date().toISOString().substring(0, 10)
    setEditExpData({
      id: exp.id,
      date: isoDate,
      rabItemId: exp.rabItemId,
      amount: String(exp.amount || 0),
      description: exp.description || '',
      fasilitatorId: exp.fasilitatorId || '',
      vendorReceiptNo: exp.vendorReceiptNo || '',
    })
  }

  const handleSaveEditExpense = async () => {
    if (!editExpData) return
    const amt = Number(editExpData.amount)
    if (!amt || amt <= 0) return notify('Nominal harus lebih dari 0.')
    if (!editExpData.description.trim()) return notify('Uraian tidak boleh kosong.')

    setIsUpdatingExp(true)
    try {
      const res = await updateExpense(editExpData.id, {
        rabItemId: editExpData.rabItemId,
        amount: amt,
        description: editExpData.description.trim(),
        fasilitatorId: editExpData.fasilitatorId || undefined,
        vendorReceiptNo: editExpData.vendorReceiptNo.trim() || null,
        date: new Date(editExpData.date),
        realizationType: 'REAL',
      })
      if (res?.error) throw new Error(res.error)
      setEditExpData(null)
      setDetailItem(null)
      router.refresh()
    } catch (err) {
      notify('Gagal mengubah pengeluaran: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setIsUpdatingExp(false)
    }
  }

  const handleDeleteExpense = async (exp: IotRabExpense) => {
    if (!(await confirm(`Hapus transaksi "${exp.description || '-'}" senilai ${formatCurrency(exp.amount)}?`, 'Hapus Transaksi', 'Hapus'))) return
    setDeletingExpId(exp.id)
    try {
      const res = await deleteExpense(exp.id)
      if (res?.error) throw new Error(res.error)
      setDeletedExpenseIds((prev) => ({ ...prev, [exp.id]: true }))
      router.refresh()
    } catch (err) {
      notify('Gagal menghapus transaksi: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setDeletingExpId(null)
    }
  }

  const openCreateItem = (categoryId: string) => {
    setItemForm({
      id: '',
      categoryId,
      code: '',
      name: '',
      volume: '',
      unitPrice: '0',
      totalBudget: '0',
    })
    setItemModalMode('create')
  }

  const openEditItem = (item: IotRabItem, categoryId: string) => {
    setItemForm({
      id: item.id,
      categoryId,
      code: item.code || '',
      name: item.name || '',
      volume: item.volume || '',
      unitPrice: String(item.unitPrice || 0),
      totalBudget: String(item.totalBudget || 0),
    })
    setItemModalMode('edit')
  }

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!itemForm.name.trim()) return notify('Nama item RAB IoT wajib diisi.')
    if (!itemForm.code.trim()) return notify('Kode item wajib diisi.')

    setIsSavingItem(true)
    try {
      if (itemModalMode === 'create') {
        const res = await createRabItem({
          categoryId: itemForm.categoryId,
          code: itemForm.code.trim(),
          name: itemForm.name.trim(),
          volume: itemForm.volume.trim() || undefined,
          unitPrice: Number(itemForm.unitPrice) || 0,
          totalBudget: Number(itemForm.totalBudget) || 0,
        })
        if (res?.error) throw new Error(res.error)
      } else if (itemModalMode === 'edit' && itemForm.id) {
        const res = await updateRabItem(itemForm.id, {
          categoryId: itemForm.categoryId,
          code: itemForm.code.trim(),
          name: itemForm.name.trim(),
          volume: itemForm.volume.trim() || undefined,
          unitPrice: Number(itemForm.unitPrice) || 0,
          totalBudget: Number(itemForm.totalBudget) || 0,
        })
        if (res?.error) throw new Error(res.error)
      }
      setItemModalMode(null)
      router.refresh()
    } catch (err) {
      notify('Gagal menyimpan item RAB IoT: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setIsSavingItem(false)
    }
  }

  const handleDeleteItem = async (item: IotRabItem) => {
    if (!(await confirm(`Hapus item RAB "${item.code} - ${item.name}"?`, 'Hapus Item RAB', 'Hapus'))) return
    setDeletingItemId(item.id)
    try {
      const res = await deleteRabItem(item.id)
      if (res?.error) throw new Error(res.error)
      router.refresh()
    } catch (err) {
      notify('Gagal menghapus item: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setDeletingItemId(null)
    }
  }

  const handlePrintIotRab = () => {
    const printDate = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })

    const sectionsHtml = visibleCategories
      .map((cat) => {
        const catBudget = (cat.items || []).reduce((s, it) => s + (Number(it.totalBudget) || 0), 0)
        const catRealized = (cat.items || []).reduce((s, it) => s + getItemLiveRealized(it), 0)
        const catRemaining = catBudget - catRealized

        const rows = (cat.items || [])
          .map((item) => {
            const real = getItemLiveRealized(item)
            const sisa = (Number(item.totalBudget) || 0) - real
            const pct = item.totalBudget > 0 ? ((real / item.totalBudget) * 100).toFixed(1) : '0.0'
            return `
              <tr>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;font-family:monospace;">${escapeHtml(item.code)}</td>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;">${escapeHtml(item.name)}${item.volume ? `<div style="font-size:10px;color:#64748b;">Vol: ${escapeHtml(item.volume)}</div>` : ''}</td>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(formatCurrency(item.totalBudget))}</td>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;font-weight:600;">${escapeHtml(formatCurrency(real))}</td>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;">${pct}%</td>
                <td style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;color:${sisa < 0 ? '#dc2626' : '#047857'};">${escapeHtml(formatCurrency(sisa))}</td>
              </tr>
            `
          })
          .join('')

        return `
          <h3 style="margin:20px 0 8px;font-size:13px;color:#0f172a;border-left:4px solid #4338ca;padding-left:8px;">
            ${escapeHtml(cat.name)}
          </h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px;">
            <thead>
              <tr style="background:#f1f5f9;">
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;width:70px;">Kode</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:left;">Uraian Item IoT</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;width:120px;">Pagu (Rp)</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;width:120px;">Realisasi (Rp)</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:center;width:65px;">Serapan</th>
                <th style="padding:6px 8px;border:1px solid #cbd5e1;text-align:right;width:120px;">Sisa (Rp)</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
            <tfoot>
              <tr style="background:#f8fafc;font-weight:700;">
                <td colspan="2" style="padding:7px 8px;border:1px solid #cbd5e1;text-align:right;">Subtotal ${escapeHtml(cat.name)}</td>
                <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(formatCurrency(catBudget))}</td>
                <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(formatCurrency(catRealized))}</td>
                <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:center;">${catBudget > 0 ? ((catRealized / catBudget) * 100).toFixed(1) : '0.0'}%</td>
                <td style="padding:7px 8px;border:1px solid #cbd5e1;text-align:right;">${escapeHtml(formatCurrency(catRemaining))}</td>
              </tr>
            </tfoot>
          </table>
        `
      })
      .join('')

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <title>Laporan RAB &amp; Pengeluaran IoT</title>
        <style>
          @page { size: A4 portrait; margin: 14mm; }
          body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 0; }
        </style>
      </head>
      <body>
        <div style="border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:14px;">
          <div style="font-size:16px;font-weight:700;">LAPORAN RAB &amp; REALISASI PENGELUARAN IoT</div>
          <div style="font-size:11px;color:#475569;margin-top:4px;">
            Pengelolaan Terpisah di Luar RAB Utama Swakelola (Kategori D, E, F) · Dicetak: ${escapeHtml(printDate)}
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
          <tr>
            <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#f8fafc;width:33%;">
              <div style="font-size:10px;color:#64748b;">TOTAL PAGU RAB IoT</div>
              <div style="font-size:14px;font-weight:700;margin-top:2px;">${escapeHtml(formatCurrency(computedSummary.totalBudget))}</div>
            </td>
            <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#eef2ff;width:33%;">
              <div style="font-size:10px;color:#4338ca;">TOTAL REALISASI IoT (${computedSummary.percentage.toFixed(1)}%)</div>
              <div style="font-size:14px;font-weight:700;color:#312e81;margin-top:2px;">${escapeHtml(formatCurrency(computedSummary.totalRealized))}</div>
            </td>
            <td style="padding:8px 10px;border:1px solid #cbd5e1;background:#ecfdf5;width:33%;">
              <div style="font-size:10px;color:#047857;">SISA PAGU IoT</div>
              <div style="font-size:14px;font-weight:700;color:${computedSummary.totalRemaining < 0 ? '#dc2626' : '#065f46'};margin-top:2px;">${escapeHtml(formatCurrency(computedSummary.totalRemaining))}</div>
            </td>
          </tr>
        </table>
        ${sectionsHtml}
      </body>
      </html>
    `

    const win = window.open('', '_blank')
    if (win) {
      win.document.write(html)
      win.document.close()
      setTimeout(() => {
        win.print()
      }, 400)
    }
  }

  return (
    <div className="space-y-6">
      {/* Info Banner */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <Cpu className="w-4 h-4 text-indigo-700 mt-0.5 shrink-0" />
          <p className="text-xs text-indigo-950 leading-relaxed">
            Pengelolaan RAB &amp; pengeluaran kategori IoT (<strong>D, E, F</strong>) dipusatkan di sini dan tidak dicampur ke total anggaran maupun pelaporan RAB Utama (Kategori A &amp; B).
          </p>
        </div>
        <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-[10px] font-bold shrink-0">
          {computedSummary.categoryCount} Kategori · {computedSummary.totalItemCount} Item
        </Badge>
      </div>

      {/* 3 Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-slate-500 flex items-center justify-between">
              <span>Total Pagu RAB IoT</span>
              <Wallet className="w-4 h-4 text-slate-500" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-slate-900">{formatCurrency(computedSummary.totalBudget)}</p>
            <p className="text-xs text-slate-500 mt-1">
              {computedSummary.categoryCount} kategori (Kupang, Tidore, Starter Kit 100)
            </p>
          </CardContent>
        </Card>

        <Card className="border-indigo-200 bg-indigo-50/40 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold uppercase text-indigo-700 flex items-center justify-between">
              <span>Total Realisasi IoT</span>
              <TrendingUp className="w-4 h-4 text-indigo-600" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-indigo-800">{formatCurrency(computedSummary.totalRealized)}</p>
            <p className="text-xs text-indigo-700/80 mt-1">
              Serapan: {computedSummary.percentage.toFixed(2)}% · {computedSummary.totalTxCount} transaksi
            </p>
          </CardContent>
        </Card>

        <Card className={`shadow-xs ${computedSummary.totalRemaining < 0 ? 'border-rose-200 bg-rose-50/40' : 'border-emerald-200 bg-emerald-50/40'}`}>
          <CardHeader className="pb-2">
            <CardTitle className={`text-xs font-semibold uppercase flex items-center justify-between ${computedSummary.totalRemaining < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              <span>Sisa Pagu IoT</span>
              <CheckCircle2 className={`w-4 h-4 ${computedSummary.totalRemaining < 0 ? 'text-rose-600' : 'text-emerald-600'}`} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className={`text-2xl font-bold ${computedSummary.totalRemaining < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              {formatCurrency(computedSummary.totalRemaining)}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {computedSummary.totalRemaining < 0 ? 'Melebihi pagu IoT' : 'Saldo anggaran IoT tersedia'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Toolbar: Category Filters + Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCatId('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              selectedCatId === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Semua Kategori IoT ({iotCategories.length})
          </button>
          {iotCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCatId(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                selectedCatId === cat.id
                  ? 'bg-indigo-700 text-white border-indigo-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setFeedbackMsg(null)
              if (!expForm.rabItemId && allIotItems[0]?.id) {
                setExpForm((prev) => ({ ...prev, rabItemId: allIotItems[0].id }))
              }
              setShowExpenseForm((prev) => !prev)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-lg text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showExpenseForm ? 'Tutup Form Pengeluaran' : 'Catat Pengeluaran IoT'}</span>
          </button>

          <button
            type="button"
            onClick={handlePrintIotRab}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak Laporan RAB IoT</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackMsg && (
        <div
          className={`rounded-lg px-4 py-2.5 text-xs font-medium border flex items-center justify-between ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span>{feedbackMsg.text}</span>
          <button type="button" onClick={() => setFeedbackMsg(null)} className="p-0.5 hover:opacity-70">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Inline Form: Catat Pengeluaran IoT */}
      {showExpenseForm && (
        <Card className="border-indigo-200 shadow-sm bg-indigo-50/20">
          <CardHeader className="pb-3 border-b bg-indigo-50/60">
            <CardTitle className="text-sm font-bold text-indigo-950">
              Formulir Pengeluaran RAB IoT (Khusus Kategori D, E, F)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleCreateIotExpense} className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal Transaksi *</label>
                <input
                  type="date"
                  required
                  value={expForm.date}
                  onChange={(e) => setExpForm({ ...expForm, date: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Pos Item RAB IoT *</label>
                <select
                  required
                  value={expForm.rabItemId}
                  onChange={(e) => setExpForm({ ...expForm, rabItemId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                >
                  <option value="">-- Pilih Item RAB IoT --</option>
                  {iotCategories.map((cat) => (
                    <optgroup key={cat.id} label={cat.name}>
                      {(cat.items || []).map((item) => (
                        <option key={item.id} value={item.id}>
                          [{item.code}] {item.name} (Pagu: {formatCurrency(item.totalBudget)})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nominal Pengeluaran (Rp) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  step="any"
                  placeholder="Contoh: 250000"
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md font-mono font-bold"
                />
                {expForm.amount && Number(expForm.amount) > 0 && (
                  <span className="text-[11px] text-indigo-700 font-medium mt-0.5 block">
                    {formatCurrency(Number(expForm.amount))}
                  </span>
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Fasilitator / Penerima (Opsional)</label>
                <select
                  value={expForm.fasilitatorId}
                  onChange={(e) => setExpForm({ ...expForm, fasilitatorId: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                >
                  <option value="">-- Umum / Vendor --</option>
                  {fasilitators.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.namaLengkap}{f.lokasiSNT ? ` (${f.lokasiSNT})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Nota / Invoice Vendor (Opsional)</label>
                <input
                  type="text"
                  placeholder="Contoh: INV-2026-001"
                  value={expForm.vendorReceiptNo}
                  onChange={(e) => setExpForm({ ...expForm, vendorReceiptNo: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block font-semibold text-slate-700 mb-1">Uraian Belanja / Keterangan *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Pembelian ESP32, sensor ultrasonik, dan kabel jumper untuk SNT Kupang"
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-md"
                />
              </div>

              <div className="md:col-span-3 flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowExpenseForm(false)}
                  className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-md text-slate-700 font-medium"
                  disabled={isSavingExp}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingExp}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md font-bold disabled:opacity-50"
                >
                  {isSavingExp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{isSavingExp ? 'Menyimpan...' : 'Simpan Pengeluaran IoT'}</span>
                </button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Category Breakdown Tables (D, E, F) */}
      {visibleCategories.length === 0 ? (
        <Card className="border-slate-200">
          <CardContent className="py-12 text-center text-sm text-slate-500">
            Belum ada kategori RAB IoT ditemukan.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {visibleCategories.map((cat) => {
            const catBudget = (cat.items || []).reduce((s, it) => s + (Number(it.totalBudget) || 0), 0)
            const catRealized = (cat.items || []).reduce((s, it) => s + getItemLiveRealized(it), 0)
            const catRemaining = catBudget - catRealized
            const catPercent = catBudget > 0 ? Math.min(Math.round((catRealized / catBudget) * 100), 999) : 0
            const isOverbudget = catRemaining < 0

            return (
              <Card key={cat.id} className="border-slate-200 shadow-sm overflow-hidden">
                <CardHeader className="bg-slate-50/90 border-b p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-indigo-100 text-indigo-800 font-bold text-xs shrink-0">
                        {cat.name.split('.')[0] || 'IoT'}
                      </span>
                      <CardTitle className="text-base font-bold text-slate-900">{cat.name}</CardTitle>
                      {isOverbudget && (
                        <Badge variant="destructive" className="text-[10px] uppercase font-bold">
                          <AlertTriangle className="w-3 h-3 mr-1" />
                          Overbudget
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {cat.paketIoT?.id && (
                        <Link
                          href={`/alat-bahan-iot/${cat.paketIoT.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Detail Paket IoT</span>
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => openCreateItem(cat.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tambah Item</span>
                      </button>
                    </div>
                  </div>

                  {/* Category Metric Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3 rounded-lg border border-slate-200/80 text-xs">
                    <div>
                      <span className="text-[11px] text-slate-500 block">Pagu Kategori</span>
                      <span className="font-bold text-slate-900">{formatCurrency(catBudget)}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Realisasi ({catPercent}%)</span>
                      <span className="font-bold text-indigo-700">{formatCurrency(catRealized)}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-500 block">Sisa Pagu</span>
                      <span className={`font-bold ${catRemaining < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                        {formatCurrency(catRemaining)}
                      </span>
                    </div>
                  </div>

                  {catBudget > 0 && (
                    <div className="w-full bg-slate-200/70 rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-1.5 rounded-full ${
                          catPercent > 100 ? 'bg-rose-500' : catPercent >= 80 ? 'bg-amber-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${Math.min(catPercent, 100)}%` }}
                      />
                    </div>
                  )}
                </CardHeader>

                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 uppercase border-b text-[10px]">
                        <tr>
                          <th className="px-4 py-2.5 w-20">Kode</th>
                          <th className="px-4 py-2.5">Uraian Item IoT</th>
                          <th className="px-4 py-2.5 text-right w-36">Pagu Anggaran</th>
                          <th className="px-4 py-2.5 text-right w-40">Realisasi (Klik Detail)</th>
                          <th className="px-4 py-2.5 text-right w-36">Sisa</th>
                          <th className="px-4 py-2.5 text-center w-24">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(cat.items || []).map((item) => {
                          const liveExps = getItemLiveExpenses(item)
                          const realAmount = getItemLiveRealized(item)
                          const sisa = (Number(item.totalBudget) || 0) - realAmount
                          const txCount = liveExps.filter((e) => e.realizationType !== 'PELAPORAN').length

                          return (
                            <tr key={item.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-2.5 font-mono font-medium text-slate-500 whitespace-nowrap">
                                {item.code}
                              </td>
                              <td className="px-4 py-2.5 font-medium text-slate-800">
                                <div>{item.name}</div>
                                {item.volume && (
                                  <span className="text-[10px] text-slate-400 font-normal">
                                    Vol: {item.volume}
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-2.5 text-right font-medium text-slate-800 whitespace-nowrap">
                                {formatCurrency(item.totalBudget)}
                              </td>
                              <td className="px-4 py-2.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setDetailItem({ item, categoryName: cat.name })}
                                  className="inline-flex items-center gap-1.5 text-indigo-700 hover:text-indigo-900 hover:underline font-semibold cursor-pointer"
                                  title="Klik untuk lihat, edit, atau hapus rincian transaksi"
                                >
                                  <span>{formatCurrency(realAmount)}</span>
                                  {txCount > 0 && (
                                    <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-indigo-100 text-indigo-800">
                                      {txCount}
                                    </span>
                                  )}
                                </button>
                              </td>
                              <td className={`px-4 py-2.5 text-right font-semibold whitespace-nowrap ${sisa < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>
                                {formatCurrency(sisa)}
                              </td>
                              <td className="px-4 py-2.5 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditItem(item, cat.id)}
                                    className="p-1 text-amber-700 bg-amber-50 hover:bg-amber-100 rounded border border-amber-200 cursor-pointer"
                                    title="Edit Item &amp; Pagu"
                                  >
                                    <Pencil className="w-3 h-3" />
                                  </button>
                                  {liveExps.length === 0 && (
                                    <button
                                      type="button"
                                      disabled={deletingItemId === item.id}
                                      onClick={() => handleDeleteItem(item)}
                                      className="p-1 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded border border-rose-200 disabled:opacity-50 cursor-pointer"
                                      title="Hapus Item"
                                    >
                                      {deletingItemId === item.id ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Trash2 className="w-3 h-3" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      {/* MODAL: Detail Transaksi Item IoT */}
      {detailItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden">
            {(() => {
              const liveExps = getItemLiveExpenses(detailItem.item).filter(
                (e) => e.realizationType !== 'PELAPORAN'
              )
              const totalReal = liveExps.reduce((s, e) => s + (Number(e.amount) || 0), 0)
              const sisa = (Number(detailItem.item.totalBudget) || 0) - totalReal

              return (
                <>
                  <div className="px-5 py-4 border-b bg-slate-50 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">Rincian Transaksi RAB IoT</span>
                        <Badge variant="outline" className="text-[10px] bg-indigo-50 text-indigo-800 border-indigo-200">
                          {detailItem.categoryName}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 font-medium">
                        {detailItem.item.code} - {detailItem.item.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDetailItem(null)}
                      className="p-1 text-slate-400 hover:text-slate-700 rounded"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="p-5 overflow-y-auto space-y-4">
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-slate-50 border">
                        <span className="text-slate-500 block">Pagu Anggaran</span>
                        <span className="text-sm font-bold text-slate-900">{formatCurrency(detailItem.item.totalBudget)}</span>
                      </div>
                      <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200">
                        <span className="text-indigo-700 block">Total Realisasi ({liveExps.length} tx)</span>
                        <span className="text-sm font-bold text-indigo-800">{formatCurrency(totalReal)}</span>
                      </div>
                      <div className={`p-3 rounded-lg border ${sisa < 0 ? 'bg-rose-50 border-rose-200' : 'bg-emerald-50 border-emerald-200'}`}>
                        <span className={sisa < 0 ? 'text-rose-700 block' : 'text-emerald-700 block'}>Sisa Pagu</span>
                        <span className={`text-sm font-bold ${sisa < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {formatCurrency(sisa)}
                        </span>
                      </div>
                    </div>

                    {liveExps.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-500 border rounded-lg bg-slate-50/50">
                        Belum ada transaksi pengeluaran untuk item ini.
                      </div>
                    ) : (
                      <div className="overflow-x-auto border rounded-lg">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-50 text-slate-600 uppercase border-b text-[10px]">
                            <tr>
                              <th className="px-3 py-2">Tanggal</th>
                              <th className="px-3 py-2">Uraian Pengeluaran</th>
                              <th className="px-3 py-2">Penerima</th>
                              <th className="px-3 py-2 text-right">Nominal</th>
                              <th className="px-3 py-2 text-center">Nota</th>
                              <th className="px-3 py-2 text-center">Aksi</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y">
                            {liveExps.map((exp) => {
                              const receipts = getExpenseReceiptUrls(exp)
                              const tgl = exp.date || exp.createdAt
                              return (
                                <tr key={exp.id} className="hover:bg-slate-50/60">
                                  <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                                    {tgl ? new Date(tgl).toLocaleDateString('id-ID') : '-'}
                                  </td>
                                  <td className="px-3 py-2 text-slate-800">
                                    <div>{exp.description || '-'}</div>
                                    {exp.vendorReceiptNo && (
                                      <div className="text-[10px] text-slate-400">Nota: {exp.vendorReceiptNo}</div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 whitespace-nowrap text-slate-600">
                                    {exp.fasilitator?.namaLengkap || exp.createdBy?.name || '-'}
                                  </td>
                                  <td className="px-3 py-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                                    {formatCurrency(exp.amount)}
                                  </td>
                                  <td className="px-3 py-2 text-center whitespace-nowrap">
                                    {receipts.length > 0 ? (
                                      <div className="flex flex-wrap justify-center gap-1">
                                        {receipts.map((url, idx) => (
                                          <a
                                            key={`${url}-${idx}`}
                                            href={url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded"
                                          >
                                            <Paperclip className="w-3 h-3" />
                                            <span>{receipts.length === 1 ? 'Lihat' : `#${idx + 1}`}</span>
                                          </a>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">-</span>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-center whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditExpense(exp)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded cursor-pointer"
                                      >
                                        <Pencil className="w-3 h-3" />
                                        <span>Edit</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingExpId === exp.id}
                                        onClick={() => handleDeleteExpense(exp)}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded disabled:opacity-50 cursor-pointer"
                                      >
                                        {deletingExpId === exp.id ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <Trash2 className="w-3 h-3" />
                                        )}
                                        <span>Hapus</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="px-5 py-3 border-t bg-slate-50 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setDetailItem(null)}
                      className="px-4 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 rounded-md text-xs font-medium text-slate-700"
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

      {/* MODAL: Edit Transaksi IoT */}
      {editExpData && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Edit Pengeluaran IoT</h3>
              <button type="button" onClick={() => setEditExpData(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tanggal</label>
                <input
                  type="date"
                  value={editExpData.date}
                  onChange={(e) => setEditExpData({ ...editExpData, date: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Pos Item RAB IoT</label>
                <select
                  value={editExpData.rabItemId}
                  onChange={(e) => setEditExpData({ ...editExpData, rabItemId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  {iotCategories.map((cat) => (
                    <optgroup key={cat.id} label={cat.name}>
                      {(cat.items || []).map((it) => (
                        <option key={it.id} value={it.id}>
                          [{it.code}] {it.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={editExpData.amount}
                  onChange={(e) => setEditExpData({ ...editExpData, amount: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono font-bold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Uraian Pengeluaran</label>
                <textarea
                  rows={2}
                  value={editExpData.description}
                  onChange={(e) => setEditExpData({ ...editExpData, description: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">No. Nota Vendor (Opsional)</label>
                <input
                  type="text"
                  value={editExpData.vendorReceiptNo}
                  onChange={(e) => setEditExpData({ ...editExpData, vendorReceiptNo: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div className="px-5 py-3 border-t bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditExpData(null)}
                disabled={isUpdatingExp}
                className="px-3.5 py-1.5 border border-slate-300 bg-white rounded-md text-xs font-medium text-slate-700"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEditExpense}
                disabled={isUpdatingExp}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md text-xs font-bold disabled:opacity-50"
              >
                {isUpdatingExp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Perubahan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Create / Edit Item RAB IoT */}
      {itemModalMode && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {itemModalMode === 'create' ? 'Tambah Item RAB IoT' : 'Edit Item & Pagu RAB IoT'}
              </h3>
              <button type="button" onClick={() => setItemModalMode(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kategori IoT</label>
                <select
                  value={itemForm.categoryId}
                  onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                >
                  {iotCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Kode *</label>
                  <input
                    type="text"
                    required
                    placeholder="D.1"
                    value={itemForm.code}
                    onChange={(e) => setItemForm({ ...itemForm, code: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Volume (Opsional)</label>
                  <input
                    type="text"
                    placeholder="1 paket / 100 kit"
                    value={itemForm.volume}
                    onChange={(e) => setItemForm({ ...itemForm, volume: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Uraian Item *</label>
                <input
                  type="text"
                  required
                  value={itemForm.name}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Harga Satuan (Rp)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={itemForm.unitPrice}
                    onChange={(e) => setItemForm({ ...itemForm, unitPrice: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Total Pagu (Rp) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={itemForm.totalBudget}
                    onChange={(e) => setItemForm({ ...itemForm, totalBudget: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setItemModalMode(null)}
                  disabled={isSavingItem}
                  className="px-3.5 py-1.5 border border-slate-300 bg-white rounded-md font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingItem}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-indigo-700 hover:bg-indigo-800 text-white rounded-md font-bold disabled:opacity-50"
                >
                  {isSavingItem && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
