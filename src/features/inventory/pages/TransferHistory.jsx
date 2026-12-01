import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { format } from 'date-fns'
import { History, RefreshCw } from 'lucide-react'
import PageHero from '@shared/components/UiPageHero.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import DatePicker from '@shared/components/DatePicker.jsx'
import { useAuth } from '@/state/AuthContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { recordDateTime } from '@shared/utils/dateUtils.js'

function api() {
  return (typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'
}

function itemLines(items = []) {
  return (items || []).map(i => ({
    name: i.name || i.itemName || 'Item',
    qty: Number(i.qty || 0),
    unit: String(i.unit || '').trim(),
  }))
}

function transferFingerprint(list = []) {
  return (list || []).map(t => `${t._id || t.id}:${t.status}:${t.updatedAt || t.receivedAt || ''}`).join('|')
}

/** Branch: history of transfers already received from warehouse */
export default function TransferHistory() {
  const { token } = useAuth()
  const { activeBranchId, activeBranch } = useBranch()
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const fingerprintRef = useRef('')

  const load = useCallback(async (opts = {}) => {
    const silent = opts.silent === true
    if (!activeBranchId) return
    if (!silent) setLoading(true)
    try {
      const res = await fetch(
        `${api()}/api/warehouse/transfers?inbox=history&limit=500&branchId=${encodeURIComponent(activeBranchId)}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Branch-Id': activeBranchId,
          },
          cache: 'no-store',
        },
      )
      if (!res.ok) throw new Error('Failed')
      const data = await res.json()
      const next = Array.isArray(data) ? data : []
      const fp = transferFingerprint(next)
      if (fp !== fingerprintRef.current) {
        fingerprintRef.current = fp
        setList(next)
      }
    } catch {
      if (!silent) toast.error('Could not load transfer history')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [token, activeBranchId])

  useEffect(() => {
    fingerprintRef.current = ''
    setPage(1)
    load({ silent: false })
  }, [load])

  useLiveRefresh(() => load({ silent: true }), { intervalMs: 30000 })

  const filtered = useMemo(() => {
    const fromD = String(from || '').slice(0, 10)
    const toD = String(to || '').slice(0, 10)
    const query = String(q || '').trim().toLowerCase()
    return (Array.isArray(list) ? list : []).filter(t => {
      const d = String(t.date || t.receivedAt || '').slice(0, 10)
      if (fromD && d && d < fromD) return false
      if (toD && d && d > toD) return false
      if (!query) return true
      const hay = [
        t.notes,
        t.status,
        t.fromBranchName,
        t.fromWarehouseName,
        ...(t.items || []).map(i => i.name),
      ].join(' ').toLowerCase()
      return hay.includes(query)
    }).map(t => ({
      ...t,
      id: t._id || t.id,
      lines: itemLines(t.items),
      totalQty: itemLines(t.items).reduce((s, i) => s + Number(i.qty || 0), 0),
    }))
  }, [list, from, to, q])

  const total = filtered.length
  const totalPages = Math.ceil(total / limit) || 1
  const pageSafe = Math.min(page, totalPages)
  const pageRows = filtered.slice((pageSafe - 1) * limit, pageSafe * limit)

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <PageHero
        title="Branch Transfer History"
        subtitle={activeBranch ? `${activeBranch.name} — transfers received from warehouse` : 'Select a branch'}
        icon={History}
        actions={
          <button
            type="button"
            onClick={() => load({ silent: false })}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <DatePicker label="From" value={from} onChange={v => { setFrom(v || ''); setPage(1) }} />
          <DatePicker label="To" value={to} onChange={v => { setTo(v || ''); setPage(1) }} />
          <div className="flex flex-col gap-1 flex-1 min-w-[160px]">
            <label className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Search</label>
            <input
              value={q}
              onChange={e => { setQ(e.target.value); setPage(1) }}
              className="input"
              placeholder="Item, notes…"
            />
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
          <div className="font-bold text-[var(--color-text-primary)]">Received Transfers</div>
          <div className="text-sm font-semibold text-[var(--color-text-muted)]">
            {total} transfer{total === 1 ? '' : 's'}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl min-w-full">
            <thead>
              <tr>
                <th>Date</th>
                <th>Received</th>
                <th>From</th>
                <th>Items</th>
                <th className="text-right">Total Qty</th>
                <th>Notes</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading && !filtered.length && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-[var(--color-text-muted)] font-medium">Loading…</td>
                </tr>
              )}
              {pageRows.map(t => (
                <tr key={t.id}>
                  <td className="align-top whitespace-nowrap font-semibold tabular-nums">
                    {String(t.date || '').slice(0, 10) || '—'}
                  </td>
                  <td className="align-top whitespace-nowrap text-sm">
                    {t.receivedAt
                      ? format(new Date(t.receivedAt), 'dd MMM yyyy h:mm a')
                      : recordDateTime(t)}
                  </td>
                  <td className="align-top whitespace-nowrap">
                    {t.fromBranchName || t.fromName || t.fromWarehouseName || 'Warehouse'}
                  </td>
                  <td className="align-top min-w-[14rem]">
                    <div className="space-y-0.5">
                      {t.lines.map((line, i) => (
                        <div key={`${t.id}-line-${i}`} className="text-sm">
                          <span className="font-semibold text-[var(--color-text-primary)]">{line.name}</span>
                          <span className="ml-1.5 tabular-nums text-[var(--color-text-muted)]">
                            ×{Number(line.qty || 0).toLocaleString()}{line.unit ? ` ${line.unit}` : ''}
                          </span>
                        </div>
                      ))}
                      {!t.lines.length && <span className="text-[var(--color-text-muted)]">—</span>}
                    </div>
                  </td>
                  <td className="align-top text-right font-extrabold tabular-nums whitespace-nowrap">
                    {t.totalQty.toLocaleString()}
                  </td>
                  <td className="align-top max-w-[12rem]">
                    <div className="text-sm text-[var(--color-text-muted)] whitespace-normal break-words">
                      {t.notes || '—'}
                    </div>
                  </td>
                  <td className="align-top whitespace-nowrap">
                    <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                      {t.status || 'received'}
                    </span>
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-[var(--color-text-muted)] font-medium">
                    No received transfers yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {total > 0 && (
          <div className="p-3 border-t border-[var(--color-border)]">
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
        )}
      </div>
    </div>
  )
}
