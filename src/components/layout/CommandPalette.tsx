"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Search, CornerDownLeft, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { getSearchableNavItems, WORKSPACES, type SearchableNavEntry } from "./navigation"

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  userRole?: string | null
}

function CommandPaletteDialog({
  onClose,
  userRole,
}: {
  onClose: () => void
  userRole?: string | null
}) {
  const router = useRouter()
  const [query, setQuery] = React.useState("")
  const [selectedIndex, setSelectedIndex] = React.useState(0)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const allItems = React.useMemo(() => getSearchableNavItems(userRole), [userRole])

  const filteredItems = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allItems
    return allItems.filter((item) => {
      const haystack = `${item.title} ${item.parentTitle || ""} ${item.workspaceName} ${item.href}`.toLowerCase()
      return haystack.includes(q)
    })
  }, [allItems, query])

  React.useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 20)
    return () => clearTimeout(t)
  }, [])

  const handleQueryChange = (value: string) => {
    setQuery(value)
    setSelectedIndex(0)
  }

  const handleSelect = (entry: SearchableNavEntry) => {
    onClose()
    router.push(entry.href)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (filteredItems.length === 0) return
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % filteredItems.length)
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length)
    } else if (e.key === "Enter") {
      e.preventDefault()
      const chosen = filteredItems[selectedIndex]
      if (chosen) handleSelect(chosen)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat menu"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center border-b border-slate-200 px-3.5">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Cari halaman, laporan, jurnal, RAB, atau proyek..."
            className="h-12 w-full bg-transparent px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange("")}
              aria-label="Hapus kata kunci"
              className="mr-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Tidak ditemukan menu untuk &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <ul className="space-y-0.5" role="listbox">
              {filteredItems.slice(0, 30).map((item, idx) => {
                const Icon = item.icon
                const ws = WORKSPACES[item.workspaceId]
                const isSelected = idx === selectedIndex
                return (
                  <li key={`${item.workspaceId}-${item.href}-${item.title}`} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => handleSelect(item)}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm transition-colors",
                        isSelected ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0 text-slate-400" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">
                            {item.parentTitle ? (
                              <>
                                <span className="text-slate-400 font-normal">{item.parentTitle} / </span>
                                {item.title}
                              </>
                            ) : (
                              item.title
                            )}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {ws.shortName}
                        </span>
                        {isSelected && <CornerDownLeft className="h-3.5 w-3.5 text-slate-400" />}
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-3.5 py-2 text-[11px] text-slate-500">
          <span>Gunakan panah atas/bawah untuk memilih, Enter untuk membuka</span>
          <span className="tabular-nums">{filteredItems.length} menu</span>
        </div>
      </div>
    </div>
  )
}

export function CommandPalette({ open, onOpenChange, userRole }: CommandPaletteProps) {
  React.useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        onOpenChange(!open)
      } else if (e.key === "Escape" && open) {
        onOpenChange(false)
      }
    }
    window.addEventListener("keydown", handleGlobalKey)
    return () => window.removeEventListener("keydown", handleGlobalKey)
  }, [open, onOpenChange])

  if (!open) return null

  return <CommandPaletteDialog onClose={() => onOpenChange(false)} userRole={userRole} />
}
