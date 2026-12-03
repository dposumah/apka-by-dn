"use client"

import * as React from "react"
import { Building2 } from "lucide-react"
import { AppShell } from "./AppShell"

function CompanyBadge() {
  const [companyName, setCompanyName] = React.useState("")

  React.useEffect(() => {
    let active = true
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.name) {
          setCompanyName(data.name)
        }
      })
      .catch(() => {
        // Ignore settings fetch error in header
      })
    return () => {
      active = false
    }
  }, [])

  if (!companyName) return null

  return (
    <span className="hidden xl:inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 max-w-[200px] truncate">
      <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      <span className="truncate">{companyName}</span>
    </span>
  )
}

export function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      workspace="apka"
      headerExtra={<CompanyBadge />}
      contentClassName="p-4 md:p-6 print:p-0"
    >
      {children}
    </AppShell>
  )
}
