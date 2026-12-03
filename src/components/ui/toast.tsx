"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react"
import { cn } from "@/lib/utils"

export type ToastType = "default" | "success" | "error" | "warning"

export interface Toast {
  id: string
  title?: string
  description?: string
  type?: ToastType
  variant?: "default" | "destructive"
  duration?: number
}

interface ToastContextProps {
  toasts: Toast[]
  toast: (props: Omit<Toast, "id">) => void
  notify: (message: string, type?: ToastType) => void
  dismiss: (id: string) => void
}

const ToastContext = React.createContext<ToastContextProps | null>(null)

const emptySubscribe = () => () => {}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<Toast[]>([])

  const toast = React.useCallback((props: Omit<Toast, "id">) => {
    const id = Math.random().toString(36).substring(2, 9)
    const newToast = { ...props, id }
    setToasts((prev) => [...prev.slice(-4), newToast])

    if (props.duration !== Infinity) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, props.duration || 4000)
    }
  }, [])

  const notify = React.useCallback(
    (message: string, explicitType?: ToastType) => {
      const lower = message.toLowerCase()
      const inferred: ToastType =
        explicitType ??
        (lower.includes("gagal") ||
        lower.includes("error") ||
        lower.includes("kesalahan") ||
        lower.includes("tidak boleh") ||
        lower.includes("wajib") ||
        lower.includes("tidak valid")
          ? "error"
          : lower.includes("berhasil") ||
              lower.includes("tersimpan") ||
              lower.includes("disalin") ||
              lower.includes("selesai")
            ? "success"
            : lower.includes("pilih") ||
                lower.includes("isi ") ||
                lower.includes("masukkan") ||
                lower.includes("belum") ||
                lower.includes("kosong") ||
                lower.includes("tidak ada") ||
                lower.includes("harap") ||
                lower.includes("minimal")
              ? "warning"
              : "default")

      toast({
        type: inferred,
        title:
          inferred === "error"
            ? "Terjadi Kendala"
            : inferred === "success"
              ? "Berhasil"
              : inferred === "warning"
                ? "Perhatian"
                : "Informasi",
        description: message,
      })
    },
    [toast]
  )

  const dismiss = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={{ toasts, toast, notify, dismiss }}>
      {children}
      <Toaster />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = React.useContext(ToastContext)
  if (!context) {
    throw new Error("useToast must be used within ToastProvider")
  }
  return context
}

export function Toaster() {
  const context = React.useContext(ToastContext)
  const isClient = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )

  if (!context || !isClient || typeof document === "undefined") return null

  const { toasts, dismiss } = context
  if (toasts.length === 0) return null

  return createPortal(
    <div
      role="region"
      aria-label="Notifikasi"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[100] flex max-h-screen w-[calc(100vw-2rem)] max-w-sm flex-col gap-2 pointer-events-none"
    >
      {toasts.map((t) => {
        const isError = t.type === "error" || t.variant === "destructive"
        const isSuccess = t.type === "success"
        const isWarning = t.type === "warning"

        return (
          <div
            key={t.id}
            role="status"
            className={cn(
              "pointer-events-auto relative flex w-full items-start gap-3 overflow-hidden rounded-lg border p-3.5 pr-9 shadow-lg transition-all animate-fade-in",
              isError
                ? "bg-white border-rose-200 text-slate-900 border-l-4 border-l-rose-600"
                : isSuccess
                  ? "bg-white border-emerald-200 text-slate-900 border-l-4 border-l-emerald-600"
                  : isWarning
                    ? "bg-white border-amber-200 text-slate-900 border-l-4 border-l-amber-500"
                    : "bg-white border-slate-200 text-slate-900 border-l-4 border-l-blue-700"
            )}
          >
            <div className="mt-0.5 shrink-0">
              {isError ? (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              ) : isSuccess ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : isWarning ? (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              ) : (
                <Info className="h-4 w-4 text-blue-700" />
              )}
            </div>
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              {t.title && <h3 className="text-sm font-semibold text-slate-900 leading-snug">{t.title}</h3>}
              {t.description && (
                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line break-words">
                  {t.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Tutup notifikasi"
              className="absolute right-2 top-2 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>,
    document.body
  )
}
