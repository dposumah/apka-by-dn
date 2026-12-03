"use client"

import * as React from "react"
import Link from "next/link"
import { Bell, Truck, FileCheck } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"

interface SntNotificationBellProps {
  pendingWeekly: number
  pendingHonor: number
}

export function SntNotificationBell({ pendingWeekly, pendingHonor }: SntNotificationBellProps) {
  const pendingCount = pendingWeekly + pendingHonor

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={
            pendingCount > 0
              ? `Notifikasi pengajuan, ${pendingCount} menunggu verifikasi`
              : "Notifikasi pengajuan"
          }
          className="relative flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
        >
          <Bell className="h-4 w-4" />
          {pendingCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white tabular-nums">
              {pendingCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="right" className="w-72 p-0">
        <div className="border-b border-slate-100 bg-slate-50/80 px-3 py-2.5">
          <p className="text-xs font-semibold text-slate-900">Notifikasi Pengajuan SNT</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {pendingCount > 0
              ? `${pendingCount} pengajuan menunggu verifikasi`
              : "Semua pengajuan sudah terverifikasi"}
          </p>
        </div>
        <div className="p-1">
          <DropdownMenuItem className="p-0">
            <Link
              href="/fasilitator/transport"
              className="flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm text-slate-700"
            >
              <span className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-amber-600" />
                <span>Tagihan Transport</span>
              </span>
              <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 tabular-nums">
                {pendingWeekly}
              </span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="p-0">
            <Link
              href="/fasilitator/rekap-honor"
              className="flex w-full items-center justify-between rounded-sm px-2.5 py-2 text-sm text-slate-700"
            >
              <span className="flex items-center gap-2">
                <FileCheck className="h-4 w-4 text-blue-700" />
                <span>Rekap Honorarium</span>
              </span>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 tabular-nums">
                {pendingHonor}
              </span>
            </Link>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
