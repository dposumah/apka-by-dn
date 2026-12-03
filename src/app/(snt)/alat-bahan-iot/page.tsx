import { getPaketIoTList } from '@/app/actions/iot'
import { getIoTCashflowData } from '@/app/actions/iot-cashflow'
import { getRabDashboardData } from '@/app/actions/rab'
import { prisma } from '@/lib/prisma'
import { AlatBahanIotClient } from './client-page'

export const dynamic = 'force-dynamic'

export default async function AlatBahanIotPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const sp = searchParams ? await searchParams : {}
  const [paketList, fasilitators, cashflowData, rabData] = await Promise.all([
    getPaketIoTList(),
    prisma.fasilitator.findMany({
      where: { isActive: true },
      orderBy: { namaLengkap: 'asc' }
    }),
    getIoTCashflowData(),
    getRabDashboardData(),
  ])

  return (
    <AlatBahanIotClient 
      initialPaketList={paketList} 
      fasilitators={fasilitators} 
      initialCashflowData={cashflowData}
      iotRabCategories={rabData?.iotCategories || []}
      iotRabSummary={rabData?.iotSummary || null}
      initialTab={sp?.tab}
    />
  )
}
