import { useState, useEffect, useRef } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { useData } from '@/state/DataContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import ThemeToggle from '@shared/components/ThemeToggle.jsx'
import { PanelLeft, PanelLeftClose, PanelLeftOpen, PanelLeftDashed, ChevronDown, LogOut, KeyRound, RefreshCw, Inbox } from 'lucide-react'
import { dashboardItem } from '@/layout/navConfig.js'
import { isDashboardVisible, getVisibleSections } from '@/layout/Sidebar.jsx'

export default function Header({ brand, onMenuClick, onCollapseClick, collapsed, user, canSell, onBlockedSellClick, logout, sidebarHidden, onToggleSidebarHidden, ccInboxCount = 0 }) {
  const { state, businessDate, rehydrate } = useData()
  const { branches, selectableBranches, activeBranchId, activeBranch, setActiveBranchId } = useBranch()
  const [refreshing, setRefreshing] = useState(false)

  const onRefreshData = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      if (typeof rehydrate === 'function') await rehydrate()
      window.dispatchEvent(new CustomEvent('live_refresh'))
      toast.success('Data refreshed')
    } catch {
      toast.error('Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }
  const isHqUser = user?.role === 'Admin' || user?.role === 'SuperAdmin' || !!user?.isHq
  const multiBranchStaff = !isHqUser && Array.isArray(selectableBranches) && selectableBranches.length > 1
  const staffBranchLabel = activeBranch?.name || activeBranch?.code
    || branches.find(b => String(b._id) === String(user?.homeBranchId || activeBranchId || ''))?.name
    || branches.find(b => String(b._id) === String(user?.homeBranchId || activeBranchId || ''))?.code
    || ''
  const navigate = useNavigate()
  const [currentTime, setCurrentTime] = useState(new Date())
  const [licenseInfo, setLicenseInfo] = useState({ valid: true, daysRemaining: Infinity })
  const [openMenu, setOpenMenu] = useState(null)
  const navRef = useRef(null)

  useEffect(() => {
    const onDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setOpenMenu(null)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [])

  const enabledPaths = state?.settings?.enabledPaths
  const visibleSections = getVisibleSections(user, enabledPaths)
  const dashboardVisible = isDashboardVisible(user, enabledPaths)
  const inboxBadge = Number(ccInboxCount) > 0 ? (Number(ccInboxCount) > 99 ? '99+' : String(ccInboxCount)) : ''

  const DD_ITEM = 'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors w-full text-left'
  const DD_INACTIVE = 'text-gray-700 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-gray-700'
  const DD_ACTIVE = 'bg-blue-600 text-white'

  const DropItem = ({ item }) => {
    if (item.gated && !canSell) {
      return (
        <button onClick={(e) => { setOpenMenu(null); onBlockedSellClick(e) }}
          className={`${DD_ITEM} text-gray-400 dark:text-gray-500 cursor-not-allowed italic`}>
          {item.icon ? <item.icon size={15} className="flex-shrink-0" /> : null}<span>{item.label} (Locked)</span>
        </button>
      )
    }
    const showBadge = item.to === '/sales/cc-inbox' && inboxBadge
    return (
      <NavLink to={item.to} end={item.end} onClick={() => setOpenMenu(null)}
        className={({ isActive }) => `${DD_ITEM} ${isActive ? DD_ACTIVE : DD_INACTIVE}`}>
        {item.icon ? <item.icon size={15} className="flex-shrink-0" /> : null}
        <span className="flex-1 flex items-center justify-between gap-2 min-w-0">
          <span className="truncate">{item.label}</span>
          {showBadge ? (
            <span className="shrink-0 min-w-[1.25rem] h-5 px-1.5 rounded-full bg-amber-400 text-[10px] font-extrabold text-slate-900 flex items-center justify-center tabular-nums">{inboxBadge}</span>
          ) : null}
        </span>
      </NavLink>
    )
  }

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    let off
    ;(async () => {
      try {
        if (window.license?.getStatus) {
          const st = await window.license.getStatus()
          if (st) setLicenseInfo(st)
        }
        if (window.license?.onStatus) {
          off = window.license.onStatus(st => { if (st) setLicenseInfo(st) })
        }
      } catch {}
    })()
    return () => { try { off && off() } catch {} }
  }, [])

  const showLicenseWarn = !!licenseInfo?.valid && licenseInfo?.daysRemaining !== Infinity && Number(licenseInfo.daysRemaining) <= 5
  const warnText = showLicenseWarn ? `License expires in ${Number(licenseInfo.daysRemaining)} day${Number(licenseInfo.daysRemaining) === 1 ? '' : 's'}. Contact administrator.` : ''
  // Show in Electron packaged + browser/VPS (window.license from preload or browser shim)
  const showLicenseBtn = typeof window !== 'undefined' && !!window.license
  const licenseBtnTitle = !licenseInfo?.valid
    ? 'License missing or expired — click to activate'
    : licenseInfo?.daysRemaining === Infinity
      ? 'License: permanent — click to update'
      : `License: ${Number(licenseInfo?.daysRemaining)} day${Number(licenseInfo?.daysRemaining) === 1 ? '' : 's'} remaining — click to update`
  const openLicenseDialog = () => window.dispatchEvent(new CustomEvent('app:open-license-dialog'))

  const bizDate = businessDate || new Date().toISOString().slice(0, 10)
  const dayOpen = !!state?.daybook?.open

  const iconBtn = 'inline-flex items-center justify-center h-10 w-10 sm:h-9 sm:w-9 rounded-xl bg-white/20 hover:bg-white/30 text-white transition-colors touch-manipulation shrink-0 disabled:opacity-60'
  const chip = 'inline-flex items-center gap-1.5 min-h-9 px-2.5 rounded-xl bg-white/20 text-[11px] sm:text-xs font-semibold text-white shadow-sm shrink-0'

  // Keep as elements (not nested components) so the <select> is not remounted on every Header re-render
  const branchControlClass = (extra = '') => `flex items-center gap-1.5 min-w-0 ${extra}`
  const branchSelectClass = 'min-w-0 w-full max-w-full truncate rounded-xl border-0 bg-white/25 px-2.5 py-2 text-xs font-bold text-white outline-none shadow-sm touch-manipulation'
  const branchControl = isHqUser && branches.length > 0 ? (
    <label className={branchControlClass()} title="Header branch wins over page filters" data-branch-control="hq">
      <span className="hidden xl:inline text-[10px] font-semibold text-white/80 whitespace-nowrap shrink-0">Working as</span>
      <select
        value={String(activeBranchId || '')}
        onChange={(e) => setActiveBranchId(e.target.value)}
        title="Working as — preferred over page branch filters"
        className={branchSelectClass}
      >
        <option value="" className="text-slate-900">All branches</option>
        {branches.map(b => (
          <option key={String(b._id)} value={String(b._id)} className="text-slate-900">{b.name || b.code}</option>
        ))}
      </select>
    </label>
  ) : multiBranchStaff ? (
    <label className={branchControlClass()} title="Switch between your assigned branches" data-branch-control="multi">
      <span className="hidden xl:inline text-[10px] font-semibold text-white/80 whitespace-nowrap shrink-0">Branch</span>
      <select
        value={String(activeBranchId || '')}
        onChange={(e) => setActiveBranchId(e.target.value)}
        className={branchSelectClass}
      >
        {selectableBranches.map(b => (
          <option key={String(b._id)} value={String(b._id)} className="text-slate-900">{b.name || b.code}</option>
        ))}
      </select>
    </label>
  ) : staffBranchLabel ? (
    <span
      className={`${chip} border border-white/20 bg-emerald-400/25 max-w-[11rem]`}
      title={`Logged in branch: ${staffBranchLabel}`}
      data-branch-control="single"
    >
      <span className="hidden lg:inline text-[10px] font-semibold text-white/80 whitespace-nowrap shrink-0">Branch</span>
      <span className="truncate">{staffBranchLabel}</span>
    </span>
  ) : null

  const dateChip = (
    <div className={chip} title={`Business Date: ${bizDate}`}>
      <span className="hidden xl:inline text-white/80 font-medium">Date</span>
      <span className="font-bold text-white tabular-nums">{bizDate}</span>
      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${dayOpen ? 'bg-emerald-400 text-emerald-900' : 'bg-slate-500 text-white'}`}>
        {dayOpen ? 'Open' : 'Closed'}
      </span>
    </div>
  )

  return (
    <header className="no-print sticky top-0 z-20 bg-gradient-to-r from-blue-600 via-blue-700 to-indigo-700 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 text-white shadow-lg px-2.5 sm:px-3 lg:px-4 app-header-safe">
      {/* Primary bar — always one row */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-h-11">
        <button
          type="button"
          onClick={onMenuClick}
          className={`md:hidden ${iconBtn}`}
          title="Open menu"
          aria-label="Open menu"
        >
          <PanelLeft size={18} />
        </button>

        {!sidebarHidden && (
          <button
            type="button"
            onClick={onCollapseClick}
            className={`hidden md:inline-flex ${iconBtn}`}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleSidebarHidden}
          className={`hidden md:inline-flex ${iconBtn}`}
          title={sidebarHidden ? 'Show sidebar' : 'Hide sidebar (nav moves to header)'}
          aria-label={sidebarHidden ? 'Show sidebar' : 'Hide sidebar'}
        >
          {sidebarHidden ? <PanelLeftOpen size={16} /> : <PanelLeftDashed size={16} />}
        </button>

        <div className="min-w-0 flex-1 truncate font-bold text-white drop-shadow text-[0.95rem] sm:text-base lg:text-lg tracking-tight" title={brand}>
          {brand}
        </div>

        {/* Desktop meta (inline) */}
        <div className="hidden lg:flex items-center gap-2 min-w-0 max-w-[52%] xl:max-w-none">
          <div className="w-[14rem] xl:w-[16rem] flex-none min-w-0">{branchControl}</div>
          {dateChip}
          {showLicenseWarn && (
            <button
              type="button"
              onClick={openLicenseDialog}
              title={licenseBtnTitle}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/40 backdrop-blur text-xs border border-amber-200 text-white font-bold hover:bg-amber-500/60 transition-colors animate-pulse"
            >
              {warnText}
            </button>
          )}
          {showLicenseBtn && !showLicenseWarn && (
            <button type="button" onClick={openLicenseDialog} title={licenseBtnTitle} className={`hidden xl:inline-flex ${iconBtn}`}>
              <KeyRound size={15} />
            </button>
          )}
          <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/20 text-xs shrink-0" title="System Time">
            <span className="font-mono font-bold text-white tabular-nums">
              {currentTime.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })}
            </span>
          </div>
          {user?.username || user?.name ? (
            <div
              className="hidden xl:flex items-center px-2.5 py-1.5 rounded-xl bg-white/15 text-xs font-semibold text-white/95 max-w-[9rem] truncate shrink-0"
              title={user.username || user.name}
            >
              {user.username || user.name}
            </div>
          ) : null}
        </div>

        {/* Always-visible actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onRefreshData}
            disabled={refreshing}
            title="Refresh app data (no page reload)"
            className={iconBtn}
            aria-label="Refresh"
          >
            <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/cc-inbox')}
            title={inboxBadge ? `${inboxBadge} remaining call-center order(s)` : 'CC Inbox'}
            aria-label="CC Inbox"
            className={`relative inline-flex items-center justify-center gap-1.5 h-10 min-w-10 sm:h-9 px-2 sm:px-2.5 rounded-xl text-white transition-colors touch-manipulation shrink-0 ${
              inboxBadge
                ? 'bg-amber-400 text-slate-900 hover:bg-amber-300 font-bold'
                : 'bg-white/20 hover:bg-white/30'
            }`}
          >
            <Inbox size={15} />
            <span className="hidden sm:inline text-xs font-semibold">Inbox</span>
            {inboxBadge ? (
              <span className="text-[10px] font-extrabold tabular-nums">{inboxBadge}</span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => { logout(); navigate('/login') }}
            title="Log out"
            aria-label="Log out"
            className="inline-flex items-center justify-center gap-1 h-10 min-w-10 sm:h-9 sm:min-w-0 px-2 sm:px-2.5 rounded-xl bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition-colors touch-manipulation shrink-0"
          >
            <LogOut size={15} />
            <span className="hidden md:inline">Log Out</span>
          </button>
          <div className="bg-white/20 rounded-xl p-0.5 shrink-0"><ThemeToggle /></div>
        </div>
      </div>

      {/* Mobile + tablet meta strip */}
      <div className="flex lg:hidden items-center gap-1.5 mt-1.5 pt-1.5 border-t border-white/15 overflow-x-auto app-header-meta">
        <div className="flex-1 min-w-[9rem] max-w-[14rem] min-w-0">{branchControl}</div>
        {dateChip}
        {showLicenseWarn && (
          <button
            type="button"
            onClick={openLicenseDialog}
            title={licenseBtnTitle}
            className="inline-flex items-center gap-1.5 px-2.5 min-h-9 rounded-xl bg-amber-500/40 border border-amber-200 text-[11px] font-bold text-white shrink-0"
          >
            License ≤{Number(licenseInfo.daysRemaining)}d
          </button>
        )}
        {user?.username || user?.name ? (
          <div
            className="hidden sm:inline-flex items-center px-2.5 min-h-9 rounded-xl bg-white/15 text-xs font-semibold text-white/95 max-w-[8rem] truncate shrink-0"
            title={user.username || user.name}
          >
            {user.username || user.name}
          </div>
        ) : null}
      </div>

      {sidebarHidden && (
        <nav ref={navRef} className="hidden md:flex items-center gap-1 mt-2 pt-2 border-t border-white/20 overflow-x-auto">
          {dashboardVisible && (
            <NavLink to={dashboardItem.path} end
              className={({ isActive }) => `flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${isActive ? 'bg-white text-blue-700 shadow' : 'text-white/90 hover:bg-white/20'}`}>
              {dashboardItem.icon ? <dashboardItem.icon size={15} /> : null}Dashboard
            </NavLink>
          )}
          {visibleSections.map(section => (
            <div key={section.label} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setOpenMenu(openMenu === section.label ? null : section.label)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${openMenu === section.label ? 'bg-white text-blue-700 shadow' : 'text-white/90 hover:bg-white/20'}`}
              >
                {section.label}<ChevronDown size={14} className={`transition-transform ${openMenu === section.label ? 'rotate-180' : ''}`} />
              </button>
              {openMenu === section.label && (
                <div className="absolute left-0 top-full mt-1 w-56 max-h-[70vh] overflow-y-auto rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 shadow-2xl p-1.5 z-50">
                  {section.items.map(item => <DropItem key={item.to} item={item} />)}
                </div>
              )}
            </div>
          ))}
        </nav>
      )}
    </header>
  )
}
