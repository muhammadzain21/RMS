import { ShieldCheck, LayoutGrid, KeyRound, LogOut } from 'lucide-react'

const NAV = [
  { id: 'features', label: 'Feature Access', icon: LayoutGrid },
  { id: 'license', label: 'License', icon: KeyRound },
]

export { NAV }

// Same tokens as main POS Sidebar
const SB_BG = 'bg-gradient-to-b from-[#0f2d5c] via-[#0c2449] to-[#0a1e3c]'
const SB_BORDER = 'border-white/10'
const SB_ITEM_BASE = 'flex items-center gap-2.5 px-3 py-3 md:py-2.5 rounded-lg text-[1rem] font-semibold transition-all duration-150 cursor-pointer w-full touch-manipulation'
const SB_ITEM_INACTIVE = 'text-slate-300 hover:bg-white/10 hover:text-white'
const SB_ITEM_ACTIVE = 'bg-blue-500 text-white shadow-lg shadow-blue-500/30'

export default function PortalSidebar({
  page,
  onNavigate,
  sidebarOpen,
  onLogout,
  username,
}) {
  return (
    <aside
      className={`
        ${sidebarOpen ? 'w-60 xl:w-64 min-w-0' : 'w-[4.5rem] min-w-[4.5rem]'} shrink-0 flex flex-col
        h-full max-h-full self-stretch overflow-hidden
        ${SB_BG} border-r ${SB_BORDER}
        transition-[width] duration-200
      `}
    >
      <div className={`flex items-center gap-3 px-4 py-4 border-b ${SB_BORDER} flex-shrink-0 ${sidebarOpen ? '' : 'justify-center'}`}>
        <div className="w-8 h-8 rounded-lg bg-blue-500 flex items-center justify-center flex-shrink-0 shadow-lg shadow-blue-500/40 overflow-hidden">
          <img
            src="/icon.ico"
            alt=""
            className="w-8 h-8 object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
              e.currentTarget.nextSibling?.classList.remove('hidden')
            }}
          />
          <ShieldCheck size={16} className="hidden text-white" />
        </div>
        {sidebarOpen && (
          <div className="min-w-0">
            <div className="text-base font-bold text-white leading-tight tracking-wide truncate">SuperAdmin</div>
            <div className="text-xs text-slate-400 font-medium tracking-wider uppercase">Owner portal</div>
          </div>
        )}
      </div>

      <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto min-h-0">
        {sidebarOpen && (
          <div className="px-3 pt-2 pb-1.5 text-[13px] font-bold tracking-wider uppercase text-sky-200/70 select-none">
            Manage
          </div>
        )}
        {NAV.map(item => {
          const Icon = item.icon
          const active = page === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              title={item.label}
              className={`${SB_ITEM_BASE} ${sidebarOpen ? '' : 'justify-center px-0'} ${active ? SB_ITEM_ACTIVE : SB_ITEM_INACTIVE}`}
            >
              <Icon size={18} className="flex-shrink-0" />
              {sidebarOpen && <span className="truncate">{item.label}</span>}
            </button>
          )
        })}
      </nav>

      {/* Same logout footer pattern as main POS sidebar */}
      <div className={`flex-shrink-0 border-t ${SB_BORDER} px-2 py-3`}>
        {sidebarOpen ? (
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-full bg-blue-500 flex items-center justify-center text-xs font-semibold text-white shrink-0">
                {(username?.[0] || 'S').toUpperCase()}
              </div>
              <span className="text-sm text-slate-300 truncate max-w-[100px]">{username || 'superadmin'}</span>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 text-white text-sm font-medium hover:bg-red-600 transition-colors"
            >
              <LogOut size={14} /> Log Out
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={onLogout}
              title="Logout"
              className="w-8 h-8 rounded-lg flex items-center justify-center bg-red-500 text-white hover:bg-red-600 transition-colors"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </div>
    </aside>
  )
}
