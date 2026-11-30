import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { format } from 'date-fns'
import { Inbox, RefreshCw, ShoppingCart, Volume2, VolumeX, CheckCheck } from 'lucide-react'
import PageHero from '@shared/components/UiPageHero.jsx'
import DataTable from '@shared/components/DataTable.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import DatePicker from '@shared/components/DatePicker.jsx'
import { useAuth } from '@/state/AuthContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import { useBusinessDateFilter } from '@/hooks/useBusinessDateFilter.js'
import {
  getCcInboxMuted,
  setCcInboxMuted,
  markCcInboxRead,
  playCcAlertTone,
} from '@/hooks/useCcInboxAlert.jsx'
import { ccStatusLabel, ccStatusStyle } from '@features/sales/utils/callCenterStatus.js'
import { useLiveRefresh, pokeLiveRefresh } from '@/hooks/useLiveRefresh.js'

function api() {
  return (typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'
}

function money(n) {
  return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

function orderDate(o) {
  const raw = o?.createdAt || o?.date || ''
  try {
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) return format(d, 'yyyy-MM-dd h:mm a')
  } catch {}
  return String(raw).slice(0, 16) || '—'
}

function orderDay(o) {
  const raw = o?.createdAt || o?.date || ''
  try {
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) return format(d, 'yyyy-MM-dd')
  } catch {}
  return String(raw).slice(0, 10)
}

function orderTs(o) {
  const raw = o?.createdAt || o?.date || ''
  const t = new Date(raw).getTime()
  return Number.isNaN(t) ? 0 : t
}

const REMAINING_STATUSES = new Set(['pending', 'accepted'])

/**
 * CC Inbox: business-date From/To (like Sales History) + status dropdown filter.
 */
export default function CallCenterInbox() {
  const { token } = useAuth()
  const { branches, activeBranchId, setActiveBranchId } = useBranch()
  const navigate = useNavigate()
  const { from, setFrom, to, setTo } = useBusinessDateFilter()
  const [muted, setMuted] = useState(() => getCcInboxMuted())
  const [readTick, setReadTick] = useState(0)
  const [remaining, setRemaining] = useState([])
  const [complete, setComplete] = useState([])
  const [statusFilter, setStatusFilter] = useState('all') // all | remaining | complete
  const [busyId, setBusyId] = useState('')
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(100)

  useEffect(() => {
    const onMute = (e) => setMuted(Boolean(e?.detail?.muted))
    const onRead = () => setReadTick((n) => n + 1)
    window.addEventListener('cc_inbox_mute', onMute)
    window.addEventListener('cc_inbox_read', onRead)
    return () => {
      window.removeEventListener('cc_inbox_mute', onMute)
      window.removeEventListener('cc_inbox_read', onRead)
    }
  }, [])

  const unreadCount = useMemo(() => {
    try {
      const raw = JSON.parse(localStorage.getItem('cc_inbox_read_ids') || '[]')
      const read = new Set(Array.isArray(raw) ? raw.map(String) : [])
      return remaining.filter((o) => {
        const id = String(o?._id || o?.id || '')
        return id && !read.has(id)
      }).length
    } catch {
      return remaining.length
    }
  }, [remaining, readTick])

  const branchName = (oOrId) => {
    if (oOrId && typeof oOrId === 'object') {
      const snap = String(oOrId.branchName || '').trim()
      if (snap) return snap
      const id = oOrId.branchId
      return branches.find(b => String(b._id) === String(id))?.name || id || '—'
    }
    return branches.find(b => String(b._id) === String(oOrId))?.name || oOrId || '—'
  }

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true)
    try {
      // Must match useCcInboxAlert: call-center-orders skip global X-Branch-Id inject
      const headers = {
        Authorization: `Bearer ${token}`,
        ...(activeBranchId ? { 'X-Branch-Id': String(activeBranchId) } : {}),
      }
      const [remRes, doneRes] = await Promise.all([
        fetch(`${api()}/api/call-center-orders/inbox?tab=remaining`, {
          headers,
          cache: 'no-store',
        }),
        fetch(`${api()}/api/call-center-orders/inbox?tab=complete`, {
          headers,
          cache: 'no-store',
        }),
      ])
      const rem = remRes.ok ? await remRes.json() : []
      const done = doneRes.ok ? await doneRes.json() : []
      let remList = Array.isArray(rem) ? rem : []
      let doneList = Array.isArray(done) ? done : []
      // Same client filter as the nav badge — keep list & notification in sync
      if (activeBranchId) {
        const bid = String(activeBranchId)
        remList = remList.filter((o) => String(o?.branchId || '') === bid)
        doneList = doneList.filter((o) => String(o?.branchId || '') === bid)
      }
      setRemaining(remList)
      setComplete(doneList)
    } catch {
      if (!quiet) toast.error('Could not load inbox')
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [token, activeBranchId])

  useEffect(() => { load() }, [load])
  useLiveRefresh(() => load({ quiet: true }), { intervalMs: 15000 })
  useEffect(() => { setPage(1) }, [statusFilter, from, to, search, activeBranchId])

  // Date-scoped counts (same From/To window as the table — like Sales History)
  const inDateRange = useCallback((o) => {
    const day = orderDay(o)
    if (from && day && day < from) return false
    if (to && day && day > to) return false
    return true
  }, [from, to])

  // Actionable remaining orders always show (badge/notification), even outside From/To
  const remainingVisible = remaining
  const completeInRange = useMemo(
    () => complete.filter(inDateRange),
    [complete, inDateRange],
  )

  const counts = useMemo(() => ({
    remaining: remainingVisible.length,
    complete: completeInRange.length,
    all: remainingVisible.length + completeInRange.length,
  }), [remainingVisible, completeInRange])

  const sourceList = useMemo(() => {
    if (statusFilter === 'remaining') return remainingVisible
    if (statusFilter === 'complete') return completeInRange
    const byId = new Map()
    for (const o of [...remainingVisible, ...completeInRange]) {
      const id = String(o?._id || o?.id || '')
      if (id) byId.set(id, o)
      else byId.set(`tmp-${byId.size}`, o)
    }
    return [...byId.values()]
  }, [statusFilter, remainingVisible, completeInRange])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = (sourceList || []).filter(o => {
      if (!q) return true
      const hay = [
        o.customer?.name, o.customer?.phone, o.customer?.address,
        o.orderType, o.status, ccStatusLabel(o.status), o.remarks, branchName(o),
        ...(o.items || []).map(i => i.name),
      ].join(' ').toLowerCase()
      return hay.includes(q)
    })
    // Most recent at the top
    rows.sort((a, b) => orderTs(b) - orderTs(a))
    return rows
  }, [sourceList, search, branches])

  const total = filtered.length
  const totalPages = Math.ceil(total / limit) || 1
  const pageSafe = Math.min(page, totalPages)
  const rows = filtered.slice((pageSafe - 1) * limit, pageSafe * limit)

  const acceptToCart = async (o) => {
    const id = o._id
    const orderBranchId = String(o.branchId || '')
    setBusyId(id)
    try {
      const headers = { Authorization: `Bearer ${token}` }
      if (orderBranchId) headers['X-Branch-Id'] = orderBranchId
      const res = await fetch(`${api()}/api/call-center-orders/${id}/accept`, {
        method: 'POST',
        headers,
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Accept failed')
      if (!j.cart || !Array.isArray(j.cart.items) || !j.cart.items.length) {
        throw new Error('Order has no items to load')
      }
      try {
        sessionStorage.setItem('cc_cart_payload', JSON.stringify(j.cart))
        if (j.cart.callCenterOrderId) sessionStorage.setItem('cc_order_id', String(j.cart.callCenterOrderId))
      } catch {}
      const needBranchSwitch = orderBranchId && String(activeBranchId || '') !== orderBranchId
      if (needBranchSwitch) {
        setActiveBranchId(orderBranchId)
        await new Promise((resolve) => {
          let settled = false
          const finish = () => {
            if (settled) return
            settled = true
            window.removeEventListener('data_rehydrated', onReh)
            clearTimeout(t)
            resolve()
          }
          const onReh = (e) => {
            const bid = String(e?.detail?.branchId || '')
            if (!orderBranchId || !bid || bid === orderBranchId) finish()
          }
          window.addEventListener('data_rehydrated', onReh)
          const t = setTimeout(finish, 2200)
        })
      }
      markCcInboxRead(id)
      pokeLiveRefresh({ source: 'call-center-accept', branchId: orderBranchId })
      navigate('/sales/new?from=callcenter')
    } catch (e) {
      toast.error(e.message || 'Failed')
    } finally {
      setBusyId('')
    }
  }

  const canAccept = (r) => REMAINING_STATUSES.has(String(r.status || ''))

  const columns = [
    {
      label: 'Date',
      key: 'date',
      render: r => <span className="whitespace-nowrap text-sm font-medium">{orderDate(r)}</span>,
    },
    {
      label: 'Branch',
      key: 'branch',
      render: r => (
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Branch</div>
          <div className="font-bold text-indigo-700 dark:text-indigo-300">
            {branchName(r)}
          </div>
        </div>
      ),
    },
    {
      label: 'Customer',
      key: 'customer',
      render: r => (
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Customer</div>
          <div className="font-bold text-gray-900 dark:text-gray-100">{r.customer?.name || '—'}</div>
          <div className="text-xs text-slate-500">{r.customer?.phone || '—'}</div>
          {r.isAddOn ? (
            <span className="mt-1 inline-flex rounded-md border border-violet-400 bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-900 dark:border-violet-500 dark:bg-violet-900/50 dark:text-violet-100">
              ADD-ON · same customer
            </span>
          ) : null}
        </div>
      ),
    },
    {
      label: 'Type',
      key: 'orderType',
      render: r => r.orderType || '—',
    },
    {
      label: 'Items',
      key: 'items',
      render: r => (
        <span className="text-xs text-slate-600 dark:text-slate-300">
          {(r.items || []).map(i => `${i.name}×${i.qty}`).join(', ') || '—'}
        </span>
      ),
    },
    {
      label: 'Address / Remarks',
      key: 'address',
      render: r => (
        <div className="max-w-[14rem]">
          <div className="text-xs truncate" title={r.customer?.address || ''}>{r.customer?.address || '—'}</div>
          {r.remarks ? <div className="text-[11px] text-amber-600 truncate" title={r.remarks}>{r.remarks}</div> : null}
        </div>
      ),
    },
    {
      label: 'Total',
      key: 'total',
      render: r => <span className="font-bold whitespace-nowrap">{money(r.total)}</span>,
    },
    {
      label: 'Status',
      key: 'status',
      render: r => (
        <div className="flex flex-col items-start gap-1">
          <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold ${ccStatusStyle(r.status)}`}>
            {ccStatusLabel(r.status)}
          </span>
          {r.isAddOn ? (
            <span className="inline-flex rounded-md border border-violet-400 bg-violet-100 px-2 py-0.5 text-[10px] font-extrabold text-violet-900 dark:border-violet-500 dark:bg-violet-900/50 dark:text-violet-100">
              Same customer
            </span>
          ) : null}
        </div>
      ),
    },
    {
      label: 'Action',
      key: 'action',
      render: r => (
        canAccept(r) ? (
          <button
            type="button"
            disabled={!!busyId}
            onClick={() => acceptToCart(r)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60 ${
              r.isAddOn ? 'bg-violet-600 hover:bg-violet-500' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            <ShoppingCart size={14} />
            {busyId === r._id ? 'Loading…' : (r.isAddOn ? 'ADD-ON → cart & KOT' : 'Add to cart & KOT')}
          </button>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHero
        title="Call-center inbox"
        subtitle="Remaining orders always show for this branch. From/To filters completed history."
        icon={Inbox}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = setCcInboxMuted(!muted)
                setMuted(next)
                if (!next) playCcAlertTone()
              }}
              title={muted ? 'Sound muted' : 'Sound on — repeats until mark as read'}
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
                muted ? 'bg-white/10 text-white/70' : 'bg-white/20 text-white'
              }`}
            >
              {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              {muted ? 'Muted' : 'Sound on'}
            </button>
            <button
              type="button"
              onClick={() => {
                const ids = remaining.map((o) => String(o?._id || o?.id || '')).filter(Boolean)
                markCcInboxRead(ids)
                toast.success(unreadCount ? 'Marked as read — alert stopped' : 'No unread orders')
              }}
              title="Stop alert for current remaining orders"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold"
            >
              <CheckCheck size={16} />
              Mark read{unreadCount ? ` (${unreadCount})` : ''}
            </button>
            <button type="button" onClick={load} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold">
              <RefreshCw size={16} /> Refresh
            </button>
          </div>
        }
      />

      <div className="filter-toolbar p-3 sm:p-4 rounded-xl bg-gradient-to-r from-indigo-100 to-purple-100 dark:from-indigo-950/40 dark:to-purple-950/40 border-2 border-indigo-300 dark:border-indigo-800">
        <div className="filter-field min-w-0">
          <DatePicker label="From" value={from} onChange={v => { setFrom(v || ''); setPage(1) }} className="w-full" />
        </div>
        <div className="filter-field min-w-0">
          <DatePicker label="To" value={to} onChange={v => { setTo(v || ''); setPage(1) }} className="w-full" />
        </div>
        <div className="filter-select min-w-0">
          <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Status</label>
          <select
            value={statusFilter}
            onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
            className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All ({counts.all})</option>
            <option value="remaining">Remaining ({counts.remaining})</option>
            <option value="complete">Complete ({counts.complete})</option>
          </select>
        </div>
        <div className="filter-search min-w-0 flex-1 basis-full sm:basis-auto">
          <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300 sm:sr-only">Search</label>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search…"
            className="w-full px-4 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      <div className="border-2 border-indigo-300 dark:border-indigo-800 rounded-xl overflow-hidden shadow-sm">
        <DataTable
          columns={columns}
          data={rows}
          searchable={false}
          exportable={false}
          pageSize={9999}
          showLimit={false}
          hidePagination
          maxHeight={null}
        />
      </div>

      <Pagination
        page={pageSafe}
        pages={totalPages}
        total={total}
        limit={limit}
        onLimitChange={n => { setLimit(n); setPage(1) }}
        onPageChange={setPage}
        loading={loading}
      />
    </div>
  )
}
