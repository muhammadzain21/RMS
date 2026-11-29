import { useCallback, useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import { History } from 'lucide-react'
import { useAuth } from '@/state/AuthContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { useBusinessDateFilter } from '@/hooks/useBusinessDateFilter.js'
import DatePicker from '@shared/components/DatePicker.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import PageHero from '@shared/components/UiPageHero.jsx'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js'
import { exportDateStamp } from '@shared/utils/listReportExport.js'
import { ccStatusLabel, ccStatusStyle } from '@features/sales/utils/callCenterStatus.js'

function api() {
  return (typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'
}

function money(n) {
  return `PKR ${Number(n || 0).toLocaleString()}`
}

function orderDateTime(o) {
  const raw = o?.createdAt || o?.date || ''
  try {
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) return format(d, 'yyyy-MM-dd h:mm a')
  } catch {}
  return String(raw).slice(0, 16) || '—'
}

function itemsText(o) {
  return (o.items || []).map(i => `${i.name}×${i.qty}`).join(', ') || '—'
}

/**
 * Call Center → Order History
 * Tabular list with business-date From/To, status filter, Print / PDF / CSV.
 */
export default function CallCenterOrderHistory() {
  const { token } = useAuth()
  const { branches } = useBranch()
  const { state } = useData()
  const { from: fromDate, setFrom: setFromDate, to: toDate, setTo: setToDate } = useBusinessDateFilter()
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [branchFilter, setBranchFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(100)

  const branchName = useCallback((o) => {
    const snap = String(o?.branchName || '').trim()
    if (snap) return snap
    const id = String(o?.branchId || '')
    return branches.find(b => String(b._id || b.id) === id)?.name || id || '—'
  }, [branches])

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setLoading(true)
    try {
      const q = new URLSearchParams()
      if (fromDate) q.set('from', fromDate)
      if (toDate) q.set('to', toDate)
      if (branchFilter && branchFilter !== 'all') q.set('branchId', branchFilter)
      if (statusFilter === 'remaining' || statusFilter === 'complete') q.set('tab', statusFilter)
      q.set('limit', '2000')
      const res = await fetch(`${api()}/api/call-center-orders?${q.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      })
      if (!res.ok) throw new Error('Failed to load')
      const list = await res.json()
      setOrders(Array.isArray(list) ? list : [])
    } catch {
      if (!quiet) toast.error('Could not load call-center orders')
      setOrders([])
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [token, fromDate, toDate, branchFilter, statusFilter])

  useEffect(() => { load() }, [load])
  useLiveRefresh(() => load({ quiet: true }))
  useEffect(() => { setPage(1) }, [fromDate, toDate, search, statusFilter, branchFilter])

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    let list = [...orders]
    if (statusFilter && statusFilter !== 'all' && statusFilter !== 'remaining' && statusFilter !== 'complete') {
      list = list.filter(o => String(o.status || '') === statusFilter)
    }
    if (q) {
      list = list.filter(o => {
        const hay = [
          o.customer?.name, o.customer?.phone, o.customer?.address,
          o.orderType, o.status, ccStatusLabel(o.status), o.remarks,
          branchName(o), o.createdByName, itemsText(o),
        ].join(' ').toLowerCase()
        return hay.includes(q)
      })
    }
    list.sort((a, b) => {
      const tb = new Date(b.createdAt || 0).getTime()
      const ta = new Date(a.createdAt || 0).getTime()
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0)
    })
    return list.map(o => ({
      id: String(o._id || o.id || ''),
      raw: o,
      dateTime: orderDateTime(o),
      branch: branchName(o),
      customer: o.customer?.name || '—',
      phone: o.customer?.phone || '—',
      orderType: o.orderType || '—',
      items: itemsText(o),
      total: Number(o.total || 0),
      status: o.status || '',
      statusLabel: ccStatusLabel(o.status),
      createdBy: o.createdByName || o.createdBy || '—',
      remarks: o.remarks || '',
      isAddOn: !!o.isAddOn,
    }))
  }, [orders, search, statusFilter, branchName])

  const counts = useMemo(() => {
    const remaining = orders.filter(o => ['pending', 'accepted'].includes(String(o.status || ''))).length
    const complete = orders.length - remaining
    return { all: orders.length, remaining, complete }
  }, [orders])

  const totalRefund = useMemo(() => rows.reduce((a, r) => a + Number(r.total || 0), 0), [rows])
  const total = rows.length
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1)
  const pageSafe = Math.min(page, totalPages)
  const pagedRows = rows.slice((pageSafe - 1) * limit, pageSafe * limit)

  const buildReport = () => {
    const periodFrom = fromDate || '—'
    const periodTo = toDate || '—'
    const body =
      reportSummary([
        { label: 'Orders', amount: String(rows.length) },
        { label: 'Total Amount', amount: money(totalRefund) },
        { label: 'Remaining', amount: String(counts.remaining) },
        { label: 'Complete', amount: String(counts.complete) },
      ]) +
      reportSec(`Call-center orders (${rows.length})`) +
      reportTable({
        headers: [
          'Date', 'Branch', 'Customer', 'Phone', 'Type',
          { t: 'Total', align: 'r' }, 'Status', 'Items', 'By',
        ],
        numbered: true,
        rows: rows.map(r => [
          r.dateTime,
          r.branch,
          r.customer,
          r.phone,
          r.orderType,
          { v: money(r.total), align: 'r' },
          r.statusLabel,
          r.items,
          r.createdBy,
        ]),
      })
    const fileName = `CC-Order-History-${exportDateStamp()}.pdf`
    const html = wrapReportDoc({
      settings: state?.settings || {},
      title: 'Call Center Order History',
      reportLabel: 'Call Center Orders Report',
      reportNo: `Rpt #: CC-${format(new Date(), 'yyyyMMdd-HHmm')}`,
      metaLeft: [
        ['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')],
        ['Period', `${periodFrom} to ${periodTo}`],
      ],
      metaRight: [
        ['Records', String(rows.length)],
        ['Status filter', statusFilter === 'all' ? 'All' : statusFilter],
      ],
      body,
    })
    return { html, fileName }
  }

  const openPrintPreview = async () => {
    try {
      const { html, fileName } = buildReport()
      await previewHtmlReport(html, fileName)
    } catch {
      toast.error('Print preview failed')
    }
  }

  const exportPDF = async () => {
    try {
      const { html, fileName } = buildReport()
      await downloadHtmlReport(html, fileName)
      toast.success('PDF exported')
    } catch (err) {
      toast.error('PDF export failed: ' + (err?.message || 'unknown'))
    }
  }

  const exportCSV = () => {
    const headers = ['Date', 'Branch', 'Customer', 'Phone', 'Type', 'Total', 'Status', 'Items', 'Created By', 'Remarks']
    const lines = rows.map(r => [
      r.dateTime, r.branch, r.customer, r.phone, r.orderType, r.total, r.statusLabel, r.items, r.createdBy, r.remarks,
    ].map(v => `"${String(v ?? '').replaceAll('"', '""')}"`).join(','))
    const csv = headers.join(',') + '\n' + lines.join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cc-orders-${exportDateStamp()}.csv`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('CSV exported')
  }

  return (
    <div className="space-y-4">
      <PageHero
        title="Call Center Order History"
        subtitle="All call-center orders in a table — filter by business date, print or export."
        icon={History}
      />

      <div className="filter-toolbar p-3 sm:p-4 rounded-xl bg-gradient-to-r from-indigo-100 to-purple-100 dark:from-indigo-950/40 dark:to-purple-950/40 border-2 border-indigo-300 dark:border-indigo-800">
        <div className="filter-actions flex flex-wrap gap-2">
          <button type="button" onClick={openPrintPreview} className="ui-btn ui-btn-print">Print</button>
          <button type="button" onClick={exportPDF} className="ui-btn ui-btn-pdf">PDF</button>
          <button type="button" onClick={exportCSV} className="ui-btn ui-btn-csv">CSV</button>
        </div>
        <div className="filter-field min-w-0">
          <DatePicker label="From" value={fromDate} onChange={v => { setFromDate(v); setPage(1) }} className="w-full" />
        </div>
        <div className="filter-field min-w-0">
          <DatePicker label="To" value={toDate} onChange={v => { setToDate(v); setPage(1) }} className="w-full" />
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
            <option value="pending">Pending</option>
            <option value="accepted">Accepted</option>
            <option value="kot_created">KOT created</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="filter-select min-w-0">
          <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Branch</label>
          <select
            value={branchFilter}
            onChange={e => { setBranchFilter(e.target.value); setPage(1) }}
            className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">All branches</option>
            {(branches || []).map(b => (
              <option key={String(b._id || b.id)} value={String(b._id || b.id)}>
                {b.name || b._id}
              </option>
            ))}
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

      <div className="border-2 border-indigo-300 dark:border-indigo-800 rounded-xl overflow-x-auto shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-gradient-to-r from-gray-100 to-gray-50 dark:from-gray-800 dark:to-gray-900">
            <tr>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Date</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Branch</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Customer</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Phone</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Type</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Items</th>
              <th className="text-right p-3 font-semibold text-gray-700 dark:text-gray-300">Total</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Status</th>
              <th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">By</th>
            </tr>
          </thead>
          <tbody>
            {pagedRows.map(r => (
              <tr key={r.id} className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                <td className="p-3 whitespace-nowrap text-gray-700 dark:text-gray-300">{r.dateTime}</td>
                <td className="p-3 font-medium text-indigo-700 dark:text-indigo-300">{r.branch}</td>
                <td className="p-3 text-gray-800 dark:text-gray-100">
                  {r.customer}
                  {r.isAddOn ? (
                    <span className="ml-1 inline-flex rounded-md border border-violet-400 bg-violet-100 px-1.5 py-0.5 text-[10px] font-extrabold text-violet-900 dark:border-violet-500 dark:bg-violet-900/50 dark:text-violet-100">
                      ADD-ON
                    </span>
                  ) : null}
                </td>
                <td className="p-3 text-gray-600 dark:text-gray-400">{r.phone}</td>
                <td className="p-3 text-gray-600 dark:text-gray-400">{r.orderType}</td>
                <td className="p-3 text-xs text-gray-600 dark:text-gray-400 max-w-[16rem] truncate" title={r.items}>{r.items}</td>
                <td className="p-3 text-right font-semibold text-gray-800 dark:text-gray-100 whitespace-nowrap">{money(r.total)}</td>
                <td className="p-3">
                  <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold ${ccStatusStyle(r.status)}`}>
                    {r.statusLabel}
                  </span>
                </td>
                <td className="p-3 text-gray-600 dark:text-gray-400">{r.createdBy}</td>
              </tr>
            ))}
            {!pagedRows.length && (
              <tr>
                <td colSpan={9} className="p-8 text-center text-gray-500 dark:text-gray-400">
                  {loading ? 'Loading…' : 'No call-center orders in this date range'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <Pagination
          page={pageSafe}
          pages={totalPages}
          total={total}
          limit={limit}
          onLimitChange={n => { setLimit(n); setPage(1) }}
          onPageChange={setPage}
          loading={loading}
        />
      )}
    </div>
  )
}
