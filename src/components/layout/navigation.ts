import type { LucideIcon } from "lucide-react"
import {
  LayoutDashboard,
  Sparkles,
  Zap,
  ListTree,
  FilePenLine,
  BookOpen,
  Receipt,
  CreditCard,
  Package,
  Landmark,
  FileCheck2,
  Target,
  FileSpreadsheet,
  HelpCircle,
  Settings,
  Wallet,
  ClipboardList,
  FileText,
  Cpu,
  Users,
  Home,
  UserCircle,
  Lock,
  Globe,
  Building2,
  Presentation,
  Layers,
  TrendingUp,
} from "lucide-react"

export type WorkspaceId = "apka" | "snt" | "cashflow"

export interface WorkspaceMeta {
  id: WorkspaceId
  name: string
  shortName: string
  subtitle: string
  href: string
  icon: LucideIcon
  accentBg: string
  accentText: string
  accentBadge: string
  activeRailBg: string
  activePip: string
}

export interface NavSubItem {
  title: string
  href: string
}

export interface NavItem {
  title: string
  href: string
  icon: LucideIcon
  adminOnly?: boolean
  fasilOnly?: boolean
  submenu?: NavSubItem[]
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}

export const WORKSPACES: Record<WorkspaceId, WorkspaceMeta> = {
  apka: {
    id: "apka",
    name: "APKA Induk",
    shortName: "APKA",
    subtitle: "Akuntansi Perusahaan",
    href: "/dashboard",
    icon: Building2,
    accentBg: "bg-blue-600",
    accentText: "text-blue-400",
    accentBadge: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    activeRailBg: "bg-blue-600 text-white",
    activePip: "bg-blue-400",
  },
  snt: {
    id: "snt",
    name: "KKA SNT 2026",
    shortName: "KKA SNT",
    subtitle: "Monitoring RAB & Fasilitator",
    href: "/dashboard-rab",
    icon: Presentation,
    accentBg: "bg-emerald-600",
    accentText: "text-emerald-400",
    accentBadge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    activeRailBg: "bg-emerald-600 text-white",
    activePip: "bg-emerald-400",
  },
  cashflow: {
    id: "cashflow",
    name: "Cashflow IYRC 2026",
    shortName: "IYRC 2026",
    subtitle: "Pencatatan & Laba Rugi IYRC",
    href: "/cashflow",
    icon: Layers,
    accentBg: "bg-teal-600",
    accentText: "text-teal-400",
    accentBadge: "bg-teal-500/15 text-teal-300 border-teal-500/30",
    activeRailBg: "bg-teal-600 text-white",
    activePip: "bg-teal-400",
  },
}

export const WORKSPACE_LIST: WorkspaceMeta[] = [
  WORKSPACES.apka,
  WORKSPACES.snt,
  WORKSPACES.cashflow,
]

export const NAV_GROUPS: Record<WorkspaceId, NavGroup[]> = {
  apka: [
    {
      label: "Utama",
      items: [
        { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
        { title: "Kas Cepat", href: "/kas-cepat", icon: Zap },
        { title: "Analisis AI", href: "/analisis-ai", icon: Sparkles },
      ],
    },
    {
      label: "Pembukuan",
      items: [
        { title: "Bagan Akun", href: "/akun", icon: ListTree },
        { title: "Jurnal Umum", href: "/jurnal", icon: FilePenLine },
        { title: "Buku Besar", href: "/buku-besar", icon: BookOpen },
      ],
    },
    {
      label: "Operasional & Kas",
      items: [
        {
          title: "Piutang Usaha",
          href: "/piutang",
          icon: Receipt,
          submenu: [
            { title: "Pelanggan", href: "/piutang/pelanggan" },
            { title: "Invoice", href: "/piutang/invoice" },
            { title: "Pembayaran", href: "/piutang/pembayaran" },
            { title: "Aging Piutang", href: "/piutang/aging" },
          ],
        },
        {
          title: "Hutang Usaha",
          href: "/hutang",
          icon: CreditCard,
          submenu: [
            { title: "Supplier", href: "/hutang/supplier" },
            { title: "Tagihan", href: "/hutang/tagihan" },
            { title: "Pembayaran", href: "/hutang/pembayaran" },
            { title: "Aging Hutang", href: "/hutang/aging" },
          ],
        },
        {
          title: "Inventori",
          href: "/inventori",
          icon: Package,
          submenu: [
            { title: "Produk", href: "/inventori/produk" },
            { title: "Stok", href: "/inventori/stok" },
            { title: "Penyesuaian", href: "/inventori/penyesuaian" },
          ],
        },
        {
          title: "Bank",
          href: "/bank",
          icon: Landmark,
          submenu: [
            { title: "Akun Bank", href: "/bank/akun" },
            { title: "Transaksi", href: "/bank/transaksi" },
            { title: "Rekonsiliasi", href: "/bank/rekonsiliasi" },
          ],
        },
      ],
    },
    {
      label: "Laporan & Kepatuhan",
      items: [
        { title: "Pajak", href: "/pajak", icon: FileCheck2 },
        { title: "Anggaran", href: "/anggaran", icon: Target },
        { title: "Proyeksi & Target RE", href: "/proyeksi-re", icon: TrendingUp },
        {
          title: "Laporan Keuangan",
          href: "/laporan",
          icon: FileSpreadsheet,
          submenu: [
            { title: "Semua Laporan", href: "/laporan" },
            { title: "Laporan Proyek SNT", href: "/laporan/kka-snt" },
            { title: "Laba Rugi", href: "/laporan/laba-rugi" },
            { title: "Neraca", href: "/laporan/neraca" },
            { title: "Arus Kas", href: "/laporan/arus-kas" },
            { title: "Neraca Saldo", href: "/laporan/neraca-saldo" },
          ],
        },
      ],
    },
    {
      label: "Sistem",
      items: [
        { title: "Panduan", href: "/panduan", icon: HelpCircle },
        { title: "Pengaturan", href: "/pengaturan", icon: Settings },
      ],
    },
  ],
  snt: [
    {
      label: "Proyek & RAB",
      items: [
        { title: "Dashboard Proyek", href: "/dashboard-rab", icon: LayoutDashboard, adminOnly: true },
        { title: "Pengeluaran Lapangan", href: "/pengeluaran", icon: Wallet, adminOnly: true },
        { title: "Laporan Pengeluaran", href: "/laporan-pengeluaran", icon: ClipboardList, adminOnly: true },
        { title: "Paket Laporan SNT", href: "/laporan-paket", icon: FileText, adminOnly: true },
        { title: "Pelaporan Swakelola", href: "/pelaporan-swakelola", icon: FileSpreadsheet, adminOnly: true },
        { title: "Buku Register Nomor", href: "/buku-register", icon: BookOpen, adminOnly: true },
        { title: "Alat & Bahan IoT", href: "/alat-bahan-iot", icon: Cpu, adminOnly: true },
      ],
    },
    {
      label: "Fasilitator",
      items: [
        {
          title: "Manajemen Fasilitator",
          href: "/fasilitator",
          icon: Users,
          adminOnly: true,
          submenu: [
            { title: "Data Fasilitator", href: "/fasilitator" },
            { title: "Laporan Mingguan", href: "/fasilitator/laporan" },
            { title: "Rekap Honorarium", href: "/fasilitator/rekap-honor" },
            { title: "Laporan Bulanan", href: "/fasilitator/laporan-bulanan" },
            { title: "Target JP", href: "/fasilitator/target-jp" },
            { title: "Sewa & Akomodasi", href: "/fasilitator/akomodasi" },
            { title: "Tagihan Transport", href: "/fasilitator/transport" },
          ],
        },
      ],
    },
    {
      label: "Keuangan & Akun",
      items: [
        {
          title: "Laporan Keuangan",
          href: "/laporan",
          icon: FileSpreadsheet,
          adminOnly: true,
          submenu: [
            { title: "Laporan Proyek SNT", href: "/laporan/kka-snt" },
            { title: "Ringkasan Laporan", href: "/laporan" },
            { title: "Laba Rugi", href: "/laporan/laba-rugi" },
            { title: "Arus Kas", href: "/laporan/arus-kas" },
            { title: "Neraca Keuangan", href: "/laporan/neraca" },
          ],
        },
        { title: "Analisis AI", href: "/analisis-ai", icon: Sparkles, adminOnly: true },
        { title: "Pengaturan Akun", href: "/snt-akun", icon: Settings, adminOnly: true },
      ],
    },
    {
      label: "Portal Fasilitator",
      items: [
        { title: "Dashboard", href: "/portal", icon: Home, fasilOnly: true },
        { title: "Profil Fasilitator", href: "/portal/profil", icon: UserCircle, fasilOnly: true },
        { title: "Rekap Honorarium", href: "/portal/rekap", icon: FileText, fasilOnly: true },
        { title: "Pengaturan Sandi", href: "/portal/password", icon: Lock, fasilOnly: true },
      ],
    },
  ],
  cashflow: [
    {
      label: "Keuangan IYRC China 2026",
      items: [
        { title: "Ringkasan & Input", href: "/cashflow", icon: LayoutDashboard },
        { title: "Buku Transaksi", href: "/cashflow/transactions", icon: Wallet },
        { title: "Tunas Bangsa", href: "/cashflow/tunas-bangsa", icon: Users },
        { title: "Gretha", href: "/cashflow/gretha", icon: UserCircle },
        { title: "Laporan Detail & Cetak", href: "/cashflow/laporan", icon: ClipboardList },
      ],
    },
  ],
}

export function filterNavGroupsForRole(groups: NavGroup[], userRole?: string | null): NavGroup[] {
  const isFasil = userRole === "FASILITATOR"
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (isFasil && item.adminOnly) return false
        if (!isFasil && item.fasilOnly) return false
        return true
      }),
    }))
    .filter((group) => group.items.length > 0)
}

export interface SearchableNavEntry {
  title: string
  parentTitle?: string
  href: string
  workspaceId: WorkspaceId
  workspaceName: string
  icon: LucideIcon
}

export function getSearchableNavItems(userRole?: string | null): SearchableNavEntry[] {
  const isFasil = userRole === "FASILITATOR"
  const workspaceIds: WorkspaceId[] = isFasil ? ["snt"] : ["apka", "snt", "cashflow"]
  const entries: SearchableNavEntry[] = []
  const seen = new Set<string>()

  for (const wsId of workspaceIds) {
    const ws = WORKSPACES[wsId]
    const groups = filterNavGroupsForRole(NAV_GROUPS[wsId], userRole)

    for (const group of groups) {
      for (const item of group.items) {
        if (item.submenu && item.submenu.length > 0) {
          for (const sub of item.submenu) {
            const key = `${wsId}:${sub.href}:${sub.title}`
            if (seen.has(key)) continue
            seen.add(key)
            entries.push({
              title: sub.title,
              parentTitle: item.title,
              href: sub.href,
              workspaceId: wsId,
              workspaceName: ws.name,
              icon: item.icon,
            })
          }
        } else {
          const key = `${wsId}:${item.href}:${item.title}`
          if (seen.has(key)) continue
          seen.add(key)
          entries.push({
            title: item.title,
            href: item.href,
            workspaceId: wsId,
            workspaceName: ws.name,
            icon: item.icon,
          })
        }
      }
    }
  }

  return entries
}

export function resolveBreadcrumb(pathname: string | null, workspace: WorkspaceId): { section?: string; current: string } {
  const cleanPath = pathname || "/"
  const groups = NAV_GROUPS[workspace]

  for (const group of groups) {
    for (const item of group.items) {
      if (item.submenu) {
        for (const sub of item.submenu) {
          if (cleanPath === sub.href) {
            return { section: item.title, current: sub.title }
          }
        }
      }
      if (cleanPath === item.href) {
        return { current: item.title }
      }
    }
  }

  // Fallback for detail or nested routes such as /jurnal/baru or /piutang/invoice/[id]
  for (const group of groups) {
    for (const item of group.items) {
      if (item.submenu) {
        for (const sub of item.submenu) {
          if (sub.href !== "/" && cleanPath.startsWith(sub.href + "/")) {
            return { section: item.title, current: sub.title }
          }
        }
      }
      if (item.href !== "/" && cleanPath.startsWith(item.href + "/")) {
        return { current: item.title }
      }
    }
  }

  const segments = cleanPath.split("/").filter(Boolean)
  if (segments.length === 0) {
    return { current: WORKSPACES[workspace].name }
  }
  const formatted = segments
    .slice(0, 2)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/-/g, " "))
  return formatted.length > 1
    ? { section: formatted[0], current: formatted[1] }
    : { current: formatted[0] }
}
