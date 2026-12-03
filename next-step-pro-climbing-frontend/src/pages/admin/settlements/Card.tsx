import { Coins } from 'lucide-react'

// ---------- shared pieces ----------

export function Card({
  title,
  icon: Icon,
  aside,
  children,
}: {
  title: string
  icon: typeof Coins
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="bg-surface-900 rounded-xl border border-surface-800 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium text-surface-300">
          <Icon className="w-4 h-4 text-surface-400" />
          {title}
        </div>
        {aside}
      </div>
      {children}
    </div>
  )
}
