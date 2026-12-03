import * as React from "react"
import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"
import { authOptions } from "@/lib/auth"
import { AppShell } from "@/components/layout/AppShell"

export default async function CashflowLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions)

  if (!session) {
    redirect("/login")
  }

  if (session.user.role === "FASILITATOR") {
    redirect("/portal")
  }

  return <AppShell workspace="cashflow">{children}</AppShell>
}
