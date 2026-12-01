import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'react-hot-toast'
import { format } from 'date-fns'
import { PackagePlus, RefreshCw, History } from 'lucide-react'
import PageHero from '@shared/components/UiPageHero.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import ReceiveTransferModal from '@features/inventory/components/ReceiveTransferModal.jsx'
import { useAuth } from '@/state/AuthContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { recordDateTime } from '@shared/utils/dateUtils.js'

function api() {
  return (typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'
}

function fmtDate(d) {
  const s = String(d || '').slice(0, 10)
  return s || '—'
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

function mapRows(list = []) {
  return (Array.isArray(list) ? list : []).map(t => ({
    ...t,
    id: t._id || t.id,
    lines: itemLines(t.items),
    totalQty: itemLines(t.items).reduce((s, i) => s + Number(i.qty || 0), 0),
  }))
}

/** Branch transfers: verify before inventory + history of received */
export default function TransferInbox() {
  const { token } = useAuth()
  const { activeBranchId, activeBranch } = useBranch()
  const { dispatch } = useData()
  const [tab, setTab] = useState('pending') // pending | history
  const [pending, setPending] = useState([])
  const [history, setHistory] = useState([])
  const [busyId, setBusyId] = useState('')
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const [verifyTransfer, setVerifyTransfer] = useState(null)
  const pendingFp = useRef('')
  const historyFp = useRef('')

  const authHeaders = useMemo(() => ({
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(activeBranchId ? { 'X-Branch-Id': activeBranchId } : {}),
  }), [token, activeBranchId])

  const refreshIngredients = useCallback(async () => {
    try {
      const res = await fetch(`${api()}/api/ingredients`, { headers: authHeaders, cache: 'no-store' })
      if (!res.ok) return
      const rows = await res.json()
      dispatch({
        type: 'HYDRATE',
        payload: { ingredients: (rows || []).map(x => ({ ...x, id: x.id || x._id })) },
      })
    } catch { /* ignore */ }
  }, [authHeaders, dispatch])

  const loadPending = useCallback(async (silent = false) => {
    if (!activeBranchId) return
    if (!silent) setLoading(true)
    try {
      const res = await fetch(
        `${api()}/api/warehouse/transfers?inbox=1&limit=500`,
        { headers: authHeaders, cache: 'no-store' },
      )
      if (!res.ok) throw new Error('Failed')
      const data = await res.json()
      const next = Array.isArray(data) ? data : []
      const fp = transferFingerprint(next)
      if (fp !== pendingFp.current) {
        pendingFp.current = fp
        setPending(next)
      }
    } catch {
      if (!silent) toast.error('Could not load transfers')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [activeBranchId, authHeaders])

  const loadHistory = useCallback(async (silent = false) => {
    if (!activeBranchId) return
    if (!silent) setLoading(true)
    try {
      const res = await fetch(
        `${api()}/api/warehouse/transfers?inbox=history&limit=500`,
        { headers: authHeaders, cache: 'no-store' },
      )
      if (!res.ok) throw new Error('Failed')
      const data = await res.json()
      const next = Array.isArray(data) ? data : []
      const fp = transferFingerprint(next)
      if (fp !== historyFp.current) {
        historyFp.current = fp
        setHistory(next)
      }
    } catch {
      if (!silent) toast.error('Could not load transfer history')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [activeBranchId, authHeaders])

  const loadAll = useCallback(async (silent = false) => {
    await Promise.all([loadPending(silent), loadHistory(silent)])
  }, [loadPending, loadHistory])

  useEffect(() => {
    pendingFp.current = ''
    historyFp.current = ''
    setPage(1)
    loadAll(false)
  }, [loadAll])

  useLiveRefresh(() => loadAll(true), { intervalMs: 20000 })

  useEffect(() => { setPage(1) }, [tab])

  const pendingRows = useMemo(() => mapRows(pending), [pending])
  const historyRows = useMemo(() => mapRows(history), [history])
  const rows = tab === 'pending' ? pendingRows : historyRows
  const total = rows.length
  const totalPages = Math.ceil(total / limit) || 1
  const pageSafe = Math.min(page, totalPages)
  const pageRows = rows.slice((pageSafe - 1) * limit, pageSafe * limit)

  const confirmReceive = async ({ items, notes }) => {
    if (!verifyTransfer?.id) return
    setBusyId(verifyTransfer.id)
    try {
      const res = await fetch(`${api()}/api/warehouse/transfers/${verifyTransfer.id}/receive`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, notes }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Receive failed')
      toast.success(j.already ? 'Already added to inventory' : 'Added to inventory')
      setVerifyTransfer(null)
      await loadAll(true)
      await refreshIngredients()
      setTab('history')
      setPage(1)
    } catch (e) {
      toast.error(e.message || 'Failed')
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <PageHero
        title="Branch Transfers"
        subtitle={activeBranch ? `${activeBranch.name} — verify then add warehouse stock` : 'Select a branch'}
        icon={PackagePlus}
        actions={
          <button
            type="button"
            onClick={() => loadAll(false)}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-sm font-semibold"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
          </button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('pending')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold border ${
            tab === 'pending'
              ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-100'
              : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-muted)]'
          }`}
        >
          <PackagePlus size={16} />
          Pending
          <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs dark:bg-amber-900/50 dark:text-amber-200">
            {pendingRows.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold border ${
            tab === 'history'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-700 dark:text-emerald-100'
              : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-muted)]'
          }`}
        >
          <History size={16} />
          History (Received)
          <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs dark:bg-emerald-900/50 dark:text-emerald-200">
            {historyRows.length}
          </span>
        </button>
      </div>

      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between gap-3">
          <div className="font-bold text-[var(--color-text-primary)]">
            {tab === 'pending' ? 'Pending Transfers' : 'Received from Warehouse'}
          </div>
          <div className="text-sm font-semibold text-[var(--color-text-muted)]">
            {total} transfer{total === 1 ? '' : 's'}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl min-w-full">
            <thead>
              <tr>
                <th>Date</th>
                {tab === 'history' && <th>Received</th>}
                <th>From</th>
                <th>Items</th>
                <th className="text-right">Total Qty</th>
                <th>Notes</th>
                <th>Status</th>
                {tab === 'pending' && <th style={{ textAlign: 'right' }}>Action</th>}
              </tr>
            </thead>
            <tbody>
              {loading && !rows.length && (
                <tr>
                  <td colSpan={tab === 'pending' ? 7 : 7} className="text-center py-10 text-[var(--color-text-muted)] font-medium">
                    Loading…
                  </td>
                </tr>
              )}
              {pageRows.map(t => (
                <tr key={t.id}>
                  <td className="align-top whitespace-nowrap font-semibold tabular-nums">{fmtDate(t.date)}</td>
                  {tab === 'history' && (
                    <td className="align-top whitespace-nowrap text-sm">
                      {t.receivedAt
                        ? format(new Date(t.receivedAt), 'dd MMM yyyy h:mm a')
                        : recordDateTime(t)}
                    </td>
                  )}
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
                    {tab === 'pending' ? (
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                        Pending
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                        Added
                      </span>
                    )}
                  </td>
                  {tab === 'pending' && (
                    <td className="align-top text-right">
                      <button
                        type="button"
                        disabled={!!busyId}
                        onClick={() => setVerifyTransfer(t)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-60"
                      >
                        <PackagePlus size={14} />
                        Add to inventory
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-[var(--color-text-muted)] font-medium">
                    {tab === 'pending' ? 'No pending warehouse transfers' : 'No received transfers yet'}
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

      <ReceiveTransferModal
        open={!!verifyTransfer}
        transfer={verifyTransfer}
        busy={busyId === verifyTransfer?.id}
        onClose={() => { if (!busyId) setVerifyTransfer(null) }}
        onConfirm={confirmReceive}
      />
    </div>
  )
}
