import Link from 'next/link'
import { getRabDashboardData, getFasilitators, getRecentExpenses } from '@/app/actions/rab'
import { isIotRabCategory } from '@/lib/snt-rab-scope'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { PengeluaranForm } from './form'
import { RecentExpensesList } from './recent-expenses'

export const dynamic = 'force-dynamic';

export default async function PengeluaranPage() {
  const data = await getRabDashboardData()
  const fasilitators = await getFasilitators()
  const recentExpenses = await getRecentExpenses(100) // fetch last 100 expenses
  
  if (!data) return <div className="p-8">RAB data not found.</div>

  // Flatten items for the main form dropdown (RAB Utama A, B + C Unbudgeted; IoT D/E/F dikelola di menu Alat & Bahan IoT)
  const formItems = data.categories
    .filter(cat => !isIotRabCategory(cat.name))
    .flatMap(cat =>
      cat.items.map(item => ({
        ...item,
        categoryName: cat.name
      }))
    )

  // Full items list for editing any historical expense (including when IoT history toggle is turned on)
  const allItems = data.categories.flatMap(cat =>
    cat.items.map(item => ({
      ...item,
      categoryName: cat.name
    }))
  )

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Catat & Kelola Pengeluaran Lapangan</h1>
          <p className="text-sm text-slate-500 mt-1">
            Input pengeluaran riil RAB Utama (Kategori A, B, dan catatan C Unbudgeted), cetak kwitansi resmi, dan kelola riwayat transaksi.
          </p>
        </div>
        <Link
          href="/alat-bahan-iot?tab=rab-iot"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors shrink-0"
        >
          <span>Catat Pengeluaran IoT (D, E, F) →</span>
        </Link>
      </div>
      
      {/* 1. Formulir Input Pengeluaran (Di Bagian Atas) */}
      <Card className="shadow-sm border-slate-200">
        <CardHeader className="bg-slate-50/70 border-b pb-4">
          <CardTitle className="text-lg font-bold text-slate-900">Formulir Pengeluaran (Korwil)</CardTitle>
          <CardDescription>
            Isi formulir berikut untuk mencatat pengeluaran operasional RAB Utama. Untuk belanja IoT (Kupang, Tidore, Starter Kit 100), gunakan tab RAB &amp; Pengeluaran IoT di menu Alat &amp; Bahan IoT.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6">
          <PengeluaranForm items={formItems} fasilitators={fasilitators} />
        </CardContent>
      </Card>
      
      {/* 2. Tabel Rincian & Riwayat Pengeluaran (Dipindahkan ke Bawah, Full Width) */}
      <div className="w-full">
        <RecentExpensesList 
          expenses={recentExpenses} 
          items={allItems} 
          fasilitators={fasilitators} 
          categories={data.categories}
        />
      </div>
    </div>
  )
}
