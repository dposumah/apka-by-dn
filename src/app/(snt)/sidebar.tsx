"use client"
import { useModal } from '@/components/modal-provider';

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut, useSession } from "next-auth/react"
import { cn } from "@/lib/utils"
import {
  LayoutDashboard,
  Wallet,
  Users,
  ClipboardList, FileText,
  Award,
  Bus,
  Settings,
  Home,
  UserCircle,
  Lock,
  LogOut,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  ArrowLeftRight,
  Building2,
  FileSpreadsheet,
  Sparkles,
  BookOpen,
  Cpu,
} from "lucide-react"

interface MenuItem {
  title: string
  href: string
  icon: React.ElementType
  adminOnly?: boolean
  fasilOnly?: boolean
  submenu?: { title: string; href: string }[]
}

const menuItems: MenuItem[] = [
  { title: "Dashboard Proyek", href: "/dashboard-rab", icon: LayoutDashboard, adminOnly: true },
  { title: "Pengeluaran Lapangan", href: "/pengeluaran", icon: Wallet, adminOnly: true },
  { title: "Laporan Pengeluaran", href: "/laporan-pengeluaran", icon: ClipboardList, adminOnly: true },
  { title: "Paket Laporan SNT", href: "/laporan-paket", icon: FileText, adminOnly: true },
  { title: "Pelaporan Swakelola", href: "/pelaporan-swakelola", icon: FileSpreadsheet, adminOnly: true },
  { title: "Buku Register Nomor", href: "/buku-register", icon: BookOpen, adminOnly: true },
  { title: "Alat & Bahan IoT", href: "/alat-bahan-iot", icon: Cpu, adminOnly: true },
  {
    title: "Manajemen Fasilitator",
    href: "/fasilitator",
    icon: Users,
    adminOnly: true,
    submenu: [
      { title: "Data Fasilitator", href: "/fasilitator" },
      { title: "Laporan Mingguan", href: "/fasilitator/laporan" },
      { title: "Rekap Honorarium", href: "/fasilitator/rekap-honor" },{ title: "Laporan Bulanan", href: "/fasilitator/laporan-bulanan" },
          { title: "Target JP", href: "/fasilitator/target-jp" },
      { title: "Sewa & Akomodasi", href: "/fasilitator/akomodasi" },
      { title: "Tagihan Transport", href: "/fasilitator/transport" },
    ],
  },
  {
    title: "Laporan Keuangan",
    href: "/laporan",
    icon: FileSpreadsheet,
    adminOnly: true,
    submenu: [
      { title: "✨ Analisis AI Finansial", href: "/analisis-ai" },
      { title: "Laporan Proyek SNT", href: "/laporan/kka-snt" },
      { title: "Ringkasan Laporan", href: "/laporan" },
      { title: "Laba Rugi", href: "/laporan/laba-rugi" },
      { title: "Arus Kas", href: "/laporan/arus-kas" },
      { title: "Neraca Keuangan", href: "/laporan/neraca" },
    ],
  },
  { title: "✨ Analisis AI", href: "/analisis-ai", icon: Sparkles, adminOnly: true },
  { title: "Pengaturan Akun", href: "/snt-akun", icon: Settings, adminOnly: true },
  { title: "Dashboard", href: "/portal", icon: Home, fasilOnly: true },
  { title: "Profil Fasilitator", href: "/portal/profil", icon: UserCircle, fasilOnly: true },
  { title: "Rekap Honorarium", href: "/portal/rekap", icon: FileText, fasilOnly: true },
  { title: "Pengaturan Sandi", href: "/portal/password", icon: Lock, fasilOnly: true },
]

export function SntSidebar({ isCollapsed = false, onToggleCollapse }: { isCollapsed?: boolean; onToggleCollapse?: () => void }) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const userRole = session?.user?.role
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);
  const handleLogout = async (e: React.SyntheticEvent) => { e.preventDefault(); if (isLoggingOut) return; if (await confirm('Apakah Anda yakin ingin keluar dari akun?')) { setIsLoggingOut(true); signOut({ callbackUrl: '/login' }); } };
  const [openMenus, setOpenMenus] = React.useState<Record<string, boolean>>({ "Manajemen Fasilitator": true, "Laporan Keuangan": true })

  const toggleMenu = (title: string) => {
    setOpenMenus(prev => ({ ...prev, [title]: !prev[title] }))
  }

  const isActive = (href: string) => {
    if (href === "/portal") return pathname === "/portal"
    return pathname === href || pathname?.startsWith(href + "/")
  }

  const filteredMenus = menuItems.filter(item => {
    if (userRole === "FASILITATOR" && item.adminOnly) return false
    if (userRole !== "FASILITATOR" && item.fasilOnly) return false
    return true
  })

  return (
    <div className="flex h-full w-full flex-col bg-gradient-to-b from-slate-900 via-slate-800 to-slate-900 border-r border-slate-700">
      {/* Header */}
      <div className="flex items-center justify-between p-5 border-b border-slate-700">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 bg-gradient-to-r from-emerald-500 to-teal-600 rounded-lg flex items-center justify-center shrink-0">
            <span className="text-white font-bold text-sm">JT</span>
          </div>
          {!isCollapsed && (
            <div className="min-w-0 flex-1">
              <h1 className="text-[15px] font-bold text-white leading-tight tracking-wide">PT. JT Robotic<span className="block text-emerald-400 text-sm">Explorer</span></h1>
              <p className="text-[11px] text-slate-400 truncate">KKA SNT 2026</p>
            </div>
          )}
        </div>

        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="hidden lg:flex p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white transition-colors duration-200 items-center justify-center"
          >
            <ChevronLeft
              size={18}
              className={cn("transition-transform duration-300", isCollapsed && "rotate-180")}
            />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {filteredMenus.map((item) => {
          const Icon = item.icon
          const active = isActive(item.href) || (item.submenu?.some(s => isActive(s.href)) ?? false)

          if (item.submenu) {
            return (
              <div key={item.title}>
                <button
                  onClick={() => toggleMenu(item.title)}
                  className={cn(
                    "w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg transition-all duration-200 group",
                    active
                      ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg"
                      : "text-slate-300 hover:bg-slate-700/60 hover:text-white"
                  )}
                >
                  <Icon
                    size={20}
                    className={cn(
                      "shrink-0 transition-colors duration-200",
                      active ? "text-white" : "text-slate-400 group-hover:text-white"
                    )}
                  />
                  {!isCollapsed && (
                    <>
                      <span className="font-medium text-sm flex-1 text-left">{item.title}</span>
                      <ChevronDown
                        size={16}
                        className={cn(
                          "shrink-0 transition-transform duration-200",
                          openMenus[item.title] ? "rotate-0" : "-rotate-90"
                        )}
                      />
                    </>
                  )}
                </button>
                {openMenus[item.title] && !isCollapsed && (
                  <div className="mt-1 ml-5 pl-4 border-l border-slate-700 space-y-0.5">
                    {item.submenu.map((sub) => (
                      <Link
                        key={sub.title}
                        href={sub.href}
                        className={cn(
                          "block rounded-lg px-3 py-2 text-sm transition-all duration-200",
                          isActive(sub.href)
                            ? "bg-slate-700/80 font-medium text-white"
                            : "text-slate-400 hover:bg-slate-700/40 hover:text-white"
                        )}
                      >
                        {sub.title}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )
          }

          return (
            <Link
              key={item.title}
              href={item.href}
              className={cn(
                "flex items-center space-x-3 px-3 py-2.5 rounded-lg transition-all duration-200 group",
                active
                  ? "bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg"
                  : "text-slate-300 hover:bg-slate-700/60 hover:text-white"
              )}
            >
              <Icon
                size={20}
                className={cn(
                  "shrink-0 transition-colors duration-200",
                  active ? "text-white" : "text-slate-400 group-hover:text-white"
                )}
              />
              {!isCollapsed && (
                <>
                  <span className="font-medium text-sm">{item.title}</span>
                  {active && <div className="ml-auto w-1.5 h-1.5 bg-white rounded-full opacity-80" />}
                </>
              )}
            </Link>
          )
        })}
      </nav>

      {/* Footer */}
      <div className="shrink-0 border-t border-slate-700 p-4">
        {!isCollapsed ? (
          <div className="flex flex-col space-y-3">
            <div className="flex items-center space-x-3 px-2">
              <div className="w-9 h-9 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full flex items-center justify-center shrink-0">
                <span className="text-white font-semibold text-sm uppercase">
                  {session?.user?.name?.[0] || "U"}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {session?.user?.name || "Pengguna"}
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {session?.user?.role || "Role"}
                </p>
              </div>
            </div>
            
            <div className="flex flex-col gap-2">
              {userRole !== "FASILITATOR" && (<>
                <Link href="/dashboard" className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-blue-200 bg-blue-900/50 hover:bg-blue-800/70 border border-blue-700/60 rounded-lg transition-colors shadow-sm mb-1.5">
                  <Building2 size={15} />
                  Ke Akuntansi Utama (APKA)
                </Link>
                <Link href="/" className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-emerald-400 bg-emerald-400/10 hover:bg-emerald-400/20 rounded-lg transition-colors">
                  <ArrowLeftRight size={16} />
                  Ganti Aplikasi
                </Link>
              </>)}
              <button
                onClick={handleLogout} onTouchEnd={handleLogout}
                disabled={isLoggingOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-red-400 bg-red-400/10 hover:bg-red-400/20 rounded-lg transition-colors disabled:opacity-50"
              >
                <LogOut size={16} />
                {isLoggingOut ? 'Sedang Keluar...' : 'Keluar Akun'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div className="w-9 h-9 bg-gradient-to-r from-emerald-400 to-teal-500 rounded-full flex items-center justify-center">
              <span className="text-white font-semibold text-sm uppercase">
                {session?.user?.name?.[0] || "U"}
              </span>
            </div>
            {userRole !== "FASILITATOR" && (
              <Link
                href="/dashboard"
                className="p-2 rounded-lg text-blue-400 hover:text-blue-300 hover:bg-blue-400/10 transition-colors"
                title="Ke Akuntansi Utama (APKA)"
              >
                <Building2 size={18} />
              </Link>
            )}
            {userRole !== "FASILITATOR" && (
              <Link
                href="/"
                className="p-2 rounded-lg text-emerald-400 hover:text-emerald-300 hover:bg-emerald-400/10 transition-colors"
                title="Ganti Aplikasi"
              >
                <ArrowLeftRight size={18} />
              </Link>
            )}
            <button
              onClick={handleLogout} onTouchEnd={handleLogout}
              disabled={isLoggingOut}
              className="p-2 rounded-lg text-red-400 hover:text-red-300 hover:bg-red-400/10 transition-colors disabled:opacity-50"
              title="Keluar"
            >
              <LogOut size={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}



