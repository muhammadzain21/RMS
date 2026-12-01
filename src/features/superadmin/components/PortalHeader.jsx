import { ChevronRight, PanelLeftClose, PanelLeftOpen, LogOut } from 'lucide-react'
import ThemeToggle from '@shared/components/ThemeToggle.jsx'

export default function PortalHeader({
  pageLabel,
  username,
  sidebarOpen,
  onToggleSidebar,
  onClose,
  onLogout,
}) {
  const iconBtn = 'inline-flex items-center justify-center h-9 w-9 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors shrink-0'

  return (
    <header className="no-print sticky top-0 z-20 h-14 shrink-0 bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 text-white shadow-lg px-2.5 sm:px-3 lg:px-4 flex items-center gap-2">
      <button
        type="button"
        onClick={onToggleSidebar}
        className={iconBtn}
        title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
        aria-label={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
      >
        {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
      </button>

      <div className="min-w-0 flex-1 flex items-center gap-1.5 text-sm">
        <span className="font-bold text-white drop-shadow truncate tracking-tight">SuperAdmin</span>
        <ChevronRight size={14} className="shrink-0 text-white/60" />
        <span className="truncate text-white/90 font-semibold">{pageLabel}</span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {username ? (
          <div
            className="hidden sm:flex items-center px-2.5 py-1.5 rounded-xl bg-white/15 text-xs font-semibold text-white/95 max-w-[9rem] truncate"
            title={username}
          >
            {username}
          </div>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/20 hover:bg-white/30 text-white transition-colors"
        >
          Back to POS
        </button>
        {onLogout ? (
          <button
            type="button"
            onClick={onLogout}
            title="Log out"
            className="inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition-colors"
          >
            <LogOut size={14} />
            <span className="hidden md:inline">Log Out</span>
          </button>
        ) : null}
        <div className="bg-white/20 rounded-xl p-0.5 shrink-0">
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
