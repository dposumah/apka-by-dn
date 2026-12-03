"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { signOut, useSession } from "next-auth/react"
import {
  Menu,
  X,
  ChevronLeft,
  ChevronDown,
  ChevronsUpDown,
  Search,
  LogOut,
  Settings,
  LayoutGrid,
  Check,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useModal } from "@/components/modal-provider"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import {
  WORKSPACES,
  WORKSPACE_LIST,
  NAV_GROUPS,
  filterNavGroupsForRole,
  resolveBreadcrumb,
  type WorkspaceId,
} from "./navigation"
import { CommandPalette } from "./CommandPalette"

interface AppShellProps {
  workspace: WorkspaceId
  children: React.ReactNode
  headerExtra?: React.ReactNode
  contentClassName?: string
}

const SIDEBAR_STORAGE_KEY = "jtr-sidebar-collapsed"
const SIDEBAR_EVENT = "jtr-sidebar-collapsed-change"

function subscribeSidebarCollapsed(callback: () => void) {
  window.addEventListener("storage", callback)
  window.addEventListener(SIDEBAR_EVENT, callback)
  return () => {
    window.removeEventListener("storage", callback)
    window.removeEventListener(SIDEBAR_EVENT, callback)
  }
}

function getSidebarCollapsedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true"
  } catch {
    return false
  }
}

function getSidebarCollapsedServerSnapshot(): boolean {
  return false
}

export function AppShell({
  workspace,
  children,
  headerExtra,
  contentClassName,
}: AppShellProps) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { confirm } = useModal()

  const isCollapsed = React.useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getSidebarCollapsedServerSnapshot
  )
  const [isMobileOpen, setIsMobileOpen] = React.useState(false)
  const [isCommandOpen, setIsCommandOpen] = React.useState(false)
  const [isSwitcherOpen, setIsSwitcherOpen] = React.useState(false)
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)
  const [openMenus, setOpenMenus] = React.useState<Record<string, boolean>>({})

  const desktopSwitcherRef = React.useRef<HTMLDivElement>(null)
  const mobileSwitcherRef = React.useRef<HTMLDivElement>(null)

  const userRole = session?.user?.role
  const isFasilitator = userRole === "FASILITATOR"
  const userName = session?.user?.name || "Pengguna"
  const userEmail = session?.user?.email || ""
  const userInitials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "JT"

  const currentWorkspace = WORKSPACES[workspace]
  const WorkspaceIcon = currentWorkspace.icon
  const navGroups = React.useMemo(
    () => filterNavGroupsForRole(NAV_GROUPS[workspace], userRole),
    [workspace, userRole]
  )
  const breadcrumb = React.useMemo(
    () => resolveBreadcrumb(pathname, workspace),
    [pathname, workspace]
  )

  const setSidebarCollapsed = (next: boolean) => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      window.dispatchEvent(new Event(SIDEBAR_EVENT))
    } catch {
      // Ignore storage access errors
    }
  }

  const toggleCollapse = () => {
    setSidebarCollapsed(!isCollapsed)
  }

  // Close mobile drawer or switcher on Escape / outside click
  React.useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileOpen(false)
        setIsSwitcherOpen(false)
      }
    }
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node
      const insideDesktop = desktopSwitcherRef.current?.contains(target)
      const insideMobile = mobileSwitcherRef.current?.contains(target)
      if (!insideDesktop && !insideMobile) {
        setIsSwitcherOpen(false)
      }
    }
    document.addEventListener("keydown", handleKey)
    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("keydown", handleKey)
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [])

  // Prevent background scroll when mobile drawer is open
  React.useEffect(() => {
    if (isMobileOpen) {
      document.body.style.overflow = "hidden"
    } else {
      document.body.style.overflow = ""
    }
    return () => {
      document.body.style.overflow = ""
    }
  }, [isMobileOpen])

  const isHrefActive = (href: string) => {
    if (href === "/cashflow" || href === "/portal" || href === "/dashboard" || href === "/laporan" || href === "/fasilitator") {
      return pathname === href
    }
    return pathname === href || pathname?.startsWith(href + "/") || false
  }

  const toggleSubmenu = (title: string) => {
    setOpenMenus((prev) => ({ ...prev, [title]: !prev[title] }))
  }

  const handleLogout = async () => {
    if (isLoggingOut) return
    const confirmed = await confirm("Apakah Anda yakin ingin keluar dari akun ini?")
    if (confirmed) {
      setIsLoggingOut(true)
      await signOut({ callbackUrl: "/login" })
    }
  }

  const renderSidebarContent = (collapsed: boolean, mobile = false) => (
    <div className="flex h-full w-full flex-col bg-slate-900 text-slate-100 border-r border-slate-800">
      {/* Brand + Workspace Switcher */}
      <div className="relative shrink-0 border-b border-slate-800 p-3" ref={mobile ? mobileSwitcherRef : desktopSwitcherRef}>
        <div className="flex items-center justify-between gap-2">
          {!isFasilitator ? (
            <button
              type="button"
              onClick={() => setIsSwitcherOpen((prev) => !prev)}
              aria-expanded={isSwitcherOpen}
              aria-label="Pilih ruang kerja"
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1.5 text-left transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                collapsed && "justify-center"
              )}
            >
              <div
                className={cn(
                  "flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-white shadow-xs",
                  currentWorkspace.accentBg
                )}
              >
                <WorkspaceIcon className="h-4.5 w-4.5" />
              </div>
              {!collapsed && (
                <>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white leading-tight">
                      {currentWorkspace.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-400 leading-tight mt-0.5">
                      {currentWorkspace.subtitle}
                    </p>
                  </div>
                  <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
                </>
              )}
            </button>
          ) : (
            <div className={cn("flex min-w-0 flex-1 items-center gap-2.5 p-1.5", collapsed && "justify-center")}>
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-emerald-600 text-white">
                <WorkspaceIcon className="h-4.5 w-4.5" />
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white leading-tight">
                    Portal Fasilitator
                  </p>
                  <p className="truncate text-[11px] text-slate-400 leading-tight mt-0.5">
                    KKA SNT 2026
                  </p>
                </div>
              )}
            </div>
          )}

          {!mobile && (
            <button
              type="button"
              onClick={toggleCollapse}
              aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
              title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
              className="hidden md:flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <ChevronLeft
                className={cn("h-4 w-4 transition-transform duration-200", collapsed && "rotate-180")}
              />
            </button>
          )}
        </div>

        {/* Workspace Switcher Dropdown */}
        {isSwitcherOpen && !isFasilitator && (
          <div
            className={cn(
              "absolute z-50 mt-2 rounded-lg border border-slate-700 bg-slate-900 p-1.5 shadow-xl",
              collapsed ? "left-16 top-2 w-64" : "left-3 right-3 top-full"
            )}
          >
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Pindah Ruang Kerja
            </p>
            <div className="mt-1 space-y-0.5">
              {WORKSPACE_LIST.map((ws) => {
                const WsIcon = ws.icon
                const active = ws.id === workspace
                return (
                  <Link
                    key={ws.id}
                    href={ws.href}
                    onClick={() => {
                      setIsSwitcherOpen(false)
                      setIsMobileOpen(false)
                    }}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-2 text-left transition-colors",
                      active
                        ? "bg-slate-800 text-white"
                        : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white",
                        ws.accentBg
                      )}
                    >
                      <WsIcon className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">{ws.name}</p>
                      <p className="truncate text-[10px] text-slate-400">{ws.subtitle}</p>
                    </div>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
                  </Link>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Navigation Groups */}
      <nav aria-label="Navigasi utama" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {navGroups.map((group, groupIdx) => (
          <div key={group.label || groupIdx} className="space-y-1">
            {!collapsed && group.label && (
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {group.label}
              </p>
            )}
            {group.items.map((item) => {
              const Icon = item.icon
              const hasSubmenu = Boolean(item.submenu && item.submenu.length > 0)
              const submenuActive = item.submenu?.some((sub) => isHrefActive(sub.href)) ?? false
              const active = isHrefActive(item.href) || submenuActive
              const isExpanded =
                openMenus[item.title] !== undefined ? openMenus[item.title] : submenuActive

              if (hasSubmenu) {
                return (
                  <div key={item.title}>
                    <button
                      type="button"
                      onClick={() => {
                        if (collapsed) {
                          setSidebarCollapsed(false)
                          setOpenMenus((prev) => ({ ...prev, [item.title]: true }))
                        } else {
                          toggleSubmenu(item.title)
                        }
                      }}
                      title={collapsed ? item.title : undefined}
                      aria-expanded={isExpanded}
                      className={cn(
                        "group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                        collapsed && "justify-center px-2",
                        active
                          ? "bg-slate-800 text-white"
                          : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          active ? currentWorkspace.accentText : "text-slate-400 group-hover:text-slate-200"
                        )}
                      />
                      {!collapsed && (
                        <>
                          <span className="flex-1 truncate text-left">{item.title}</span>
                          <ChevronDown
                            className={cn(
                              "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150",
                              isExpanded ? "rotate-0" : "-rotate-90"
                            )}
                          />
                        </>
                      )}
                    </button>

                    {!collapsed && isExpanded && item.submenu && (
                      <div className="mt-1 ml-4 border-l border-slate-800 pl-3 space-y-0.5">
                        {item.submenu.map((sub) => {
                          const subActive = pathname === sub.href
                          return (
                            <Link
                              key={sub.href + sub.title}
                              href={sub.href}
                              onClick={() => setIsMobileOpen(false)}
                              className={cn(
                                "block rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
                                subActive
                                  ? "bg-slate-800 font-semibold text-white"
                                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-100"
                              )}
                            >
                              {sub.title}
                            </Link>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              }

              return (
                <Link
                  key={item.href + item.title}
                  href={item.href}
                  onClick={() => setIsMobileOpen(false)}
                  title={collapsed ? item.title : undefined}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500",
                    collapsed && "justify-center px-2",
                    active
                      ? currentWorkspace.activeRailBg
                      : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      active ? "text-white" : "text-slate-400 group-hover:text-slate-200"
                    )}
                  />
                  {!collapsed && <span className="flex-1 truncate">{item.title}</span>}
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Footer Quick Brand */}
      <div className="shrink-0 border-t border-slate-800 p-3">
        {!collapsed ? (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex min-w-0 items-center gap-2">
              <img
                src="/login-logo.png"
                alt="Logo JTR"
                className="h-6 w-6 rounded bg-white p-0.5 object-contain shrink-0"
              />
              <span className="truncate text-[11px] font-medium text-slate-400">
                PT. JT Robotic Explorer
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label="Keluar akun"
              title="Keluar akun"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={handleLogout}
              disabled={isLoggingOut}
              aria-label="Keluar akun"
              title="Keluar akun"
              className="flex h-9 w-9 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <div className="flex h-screen print:h-auto w-full overflow-hidden print:overflow-visible bg-slate-50 print:bg-white text-slate-900">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden md:block print:hidden shrink-0 transition-[width] duration-200 ease-out",
          isCollapsed ? "w-[68px]" : "w-64"
        )}
      >
        {renderSidebarContent(isCollapsed, false)}
      </aside>

      {/* Mobile Drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setIsMobileOpen(false)}
          />
          <div className="relative z-10 flex h-[100dvh] w-72 max-w-[85vw] flex-col shadow-2xl">
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              aria-label="Tutup menu navigasi"
              className="absolute top-3 -right-12 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/80 text-white shadow-md hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent(false, true)}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden print:overflow-visible">
        {/* Unified Sticky Header */}
        <header className="print:hidden sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 backdrop-blur px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="flex h-10 w-10 -ml-2 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 truncate">
                {breadcrumb.section && (
                  <>
                    <span className="hidden sm:inline font-medium text-slate-400">
                      {breadcrumb.section}
                    </span>
                    <span className="hidden sm:inline text-slate-300">/</span>
                  </>
                )}
                <span className="truncate">{breadcrumb.current}</span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block leading-tight">
                {currentWorkspace.name}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setIsCommandOpen(true)}
              aria-label="Cari menu cepat"
              className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 sm:px-3 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:bg-white hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="hidden sm:inline">Cari menu...</span>
              <kbd className="hidden md:inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
                Ctrl K
              </kbd>
            </button>

            {headerExtra}

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            {/* Unified User Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Menu akun pengguna"
                  className="flex items-center gap-2 rounded-md p-1 pr-1.5 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
                >
                  <div
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold text-white",
                      currentWorkspace.accentBg
                    )}
                  >
                    {userInitials}
                  </div>
                  <div className="hidden lg:block text-left leading-tight">
                    <p className="max-w-[140px] truncate text-xs font-semibold text-slate-800">
                      {userName}
                    </p>
                    <p className="text-[10px] font-medium text-slate-500">
                      {userRole || "ADMIN"}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="right" className="w-60">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-semibold text-slate-900">{userName}</p>
                  {userEmail && (
                    <p className="truncate text-xs text-slate-500 mt-0.5">{userEmail}</p>
                  )}
                  <span className="mt-1.5 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                    {userRole || "ADMIN"}
                  </span>
                </div>
                <DropdownMenuSeparator />
                {!isFasilitator && (
                  <DropdownMenuItem className="p-0">
                    <Link
                      href="/"
                      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-sm text-slate-700"
                    >
                      <LayoutGrid className="h-4 w-4 text-slate-400" />
                      <span>Semua Ruang Kerja</span>
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem className="p-0">
                  <Link
                    href={isFasilitator ? "/portal/profil" : "/pengaturan"}
                    className="flex w-full items-center gap-2 px-2.5 py-1.5 text-sm text-slate-700"
                  >
                    <Settings className="h-4 w-4 text-slate-400" />
                    <span>{isFasilitator ? "Profil Fasilitator" : "Pengaturan"}</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 gap-2"
                  onClick={handleLogout}
                >
                  <LogOut className="h-4 w-4" />
                  <span>{isLoggingOut ? "Sedang keluar..." : "Keluar Akun"}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Scrollable Content */}
        <main
          className={cn(
            "flex-1 overflow-y-auto print:overflow-visible",
            contentClassName
          )}
        >
          {children}
        </main>
      </div>

      {/* Global Command Palette */}
      <CommandPalette
        open={isCommandOpen}
        onOpenChange={setIsCommandOpen}
        userRole={userRole}
      />
    </div>
  )
}
