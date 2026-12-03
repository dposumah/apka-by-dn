import * as React from "react"
import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { AppShell } from "@/components/layout/AppShell"
import { SntNotificationBell } from "@/components/layout/SntNotificationBell"

export default async function SntLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    redirect("/login")
  }

  const isAdmin = session.user.role !== "FASILITATOR"
  let pendingWeekly = 0
  let pendingHonor = 0

  if (isAdmin) {
    const [weeklyCount, honorCount] = await Promise.all([
      prisma.laporanKegiatan.count({
        where: {
          statusTransport: "PENDING",
          OR: [{ biayaTransport: { gt: 0 } }, { biayaTransportLaut: { gt: 0 } }],
        },
      }),
      prisma.rekapHonorarium.count({ where: { status: "SUBMITTED" } }),
    ])
    pendingWeekly = weeklyCount
    pendingHonor = honorCount
  }

  return (
    <AppShell
      workspace="snt"
      headerExtra={
        isAdmin ? (
          <SntNotificationBell
            pendingWeekly={pendingWeekly}
            pendingHonor={pendingHonor}
          />
        ) : undefined
      }
    >
      {children}
    </AppShell>
  )
}
