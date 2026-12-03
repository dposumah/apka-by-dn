import * as React from "react"
import { Inbox } from "lucide-react"
import { cn } from "@/lib/utils"

interface EmptyStateProps {
  title: string
  description?: string
  icon?: string | React.ReactNode
  action?: React.ReactNode
  className?: string
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
        {icon ? (
          typeof icon === "string" ? <span className="text-xl">{icon}</span> : icon
        ) : (
          <Inbox className="h-5 w-5" />
        )}
      </div>
      <h3 className="mb-1 text-base font-semibold text-slate-900">{title}</h3>
      {description && <p className="mb-4 max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  )
}
