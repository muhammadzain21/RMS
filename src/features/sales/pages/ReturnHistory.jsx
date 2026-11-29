import { useData } from '@/state/DataContext.jsx'
import { useMemo, useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/state/AuthContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { useBusinessDateFilter } from '@/hooks/useBusinessDateFilter.js'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import { useConfirm } from '@shared/components/useConfirm.jsx'
import DatePicker from '@shared/components/DatePicker.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js'
import { exportDateStamp } from '@shared/utils/listReportExport.js'
import { recordDateTime } from '@shared/utils/dateUtils.js'

export default function ReturnHistory() {
 const { state, dispatch, businessDate } = useData()
 const { token } = useAuth()
 const { confirm, ConfirmDialog } = useConfirm()
 const { from: fromDate, setFrom: setFromDate, to: toDate, setTo: setToDate } = useBusinessDateFilter()
 const [search, setSearch] = useState('')
 const [page, setPage] = useState(1)
 const [limit, setLimit] = useState(100)

 const API = import.meta.env.VITE_API_BASE || 'http://localhost:5000'
 const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}

 const closedDates = useMemo(() => new Set((state.dayCloses||[]).map(d => d.date)), [state.dayCloses])
 const isTodayClosed = closedDates.has(businessDate)
 const isFilterDateClosed = !!fromDate && closedDates.has(fromDate)

 // Show only item name(s) for the Items column (no qty)
 const itemsToText = (r) => r.items.map(it => `${state.menu.find(m => m.id===it.itemId)?.name || 'Item'}`).join(', ')

 const refreshReturns = useCallback(async () => {
 try {
 const q = new URLSearchParams()
 if (fromDate) q.set('from', fromDate)
 if (toDate) q.set('to', toDate)
 const headers = token ? { Authorization: `Bearer ${token}` } : {}
 const res = await fetch(`${API}/api/returns?${q.toString()}`, { headers, cache: 'no-store' })
 if (!res.ok) return
 const list = await res.json()
 const mapId = (x) => ({ ...x, id: x.id || x._id })
 dispatch({ type: 'HYDRATE', payload: { returns: (list || []).map(mapId) } })
 } catch {}
 }, [API, token, fromDate, toDate, dispatch])

 useEffect(() => { refreshReturns() }, [refreshReturns])
 useLiveRefresh(refreshReturns)

 const rows = useMemo(() => {
 let list = state.returns || []
 if (fromDate) list = list.filter(s => s.date >= fromDate)
 if (toDate) list = list.filter(s => s.date <= toDate)
 let mapped = list.map((r) => ({
 id: r.id,
 date: r.date,
 dateTime: recordDateTime(r),
 billNo: r.saleId ? (state.sales.find(s => s.id===r.saleId)?.billNo || '-') : '-',
 // Prefer customer.name when customer is an object, otherwise use string; fallback to linked sale's customer name
 customer: (typeof r.customer === 'object' && r.customer !== null ? (r.customer.name || '-') : (r.customer || state.sales.find(s => s.id===r.saleId)?.customer?.name || '-')),
 refund: Number(r.refund || 0),
 paymentMethod: r.paymentMethod || 'cash',
 reason: r.reason || '-',
 itemsText: itemsToText(r),
 }))
 if (search) {
 const t = search.toLowerCase()
 mapped = mapped.filter(row => Object.values(row).some(v => String(v).toLowerCase().includes(t)))
 }
 return mapped
 }, [state.returns, state.sales, state.menu, fromDate, toDate, search])

 const cols = [
 { label: 'Date', key: 'dateTime', render: r =><span className="font-medium whitespace-nowrap">{r.dateTime || r.date}</span> },
 { label: 'Bill No', key: 'billNo', render: r =><span className="text-blue-600 dark:text-blue-400">{r.billNo}</span> },
 { label: 'Customer', key: 'customer', render: r =><span className="text-gray-700 dark:text-gray-300">{r.customer}</span> },
 { label: 'Refund', key: 'refund', render: r =><span className="font-semibold text-emerald-600 dark:text-emerald-400">PKR {Number(r.refund).toLocaleString()}</span> },
 { label: 'Payment', key: 'paymentMethod', render: r =><span className="px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200">{r.paymentMethod}</span> },
 { label: 'Reason', key: 'reason', render: r =><span className="text-gray-600 dark:text-gray-400 text-sm">{r.reason}</span> },
 { label: 'Items', key: 'itemsText', render: r =><span className="text-sm text-gray-700 dark:text-gray-300">{r.itemsText}</span> },
 { label: 'Actions', key: 'actions', render: r => (
 <button
 onClick={async () => {
 if (closedDates.has(r.date)) return
 const confirmed = await confirm({ title: 'Delete Return', message: 'Delete this return? This may impact related reports.' })
 if (!confirmed) return
 try {
 await fetch(`${API}/api/returns/${r.id}`, { method: 'DELETE', headers: authHeaders })
 await refreshReturns()
 toast.success('Return deleted')
 } catch {
 toast.error('Failed to delete return')
 }
 }}
 disabled={closedDates.has(r.date)}
 className="px-3 py-1.5 text-sm rounded-lg bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/50 transition-colors font-medium disabled:opacity-50 disabled:cursor-not-allowed"
 >Delete</button>
 ) },
 ]

 const buildReturnHistoryReport = () => {
 const money = (n) => 'PKR ' + Number(n || 0).toLocaleString()
 const totalRefund = rows.reduce((a, r) => a + Number(r.refund || 0), 0)
 const periodFrom = fromDate || '—'
 const periodTo = toDate || '—'
 const body =
 reportSummary([
 { label: 'Total Refunds', amount: money(totalRefund) },
 { label: 'Record Count', amount: String(rows.length) },
 ]) +
 reportSec(`Returns (${rows.length})`) +
 reportTable({
 headers: ['Date', 'Bill No', 'Customer', { t: 'Refund', align: 'r' }, 'Payment', 'Reason', 'Items'],
 numbered: true,
 rows: rows.map(r => [r.dateTime || r.date, r.billNo, r.customer, { v: money(r.refund), align: 'r' }, r.paymentMethod, r.reason, r.itemsText]),
 })
 const fileName = `Return-History-${exportDateStamp()}.pdf`
 const html = wrapReportDoc({
 settings: state?.settings || {},
 title: 'Return History',
 reportLabel: 'Returns Report',
 reportNo: `Rpt #: RET-${format(new Date(), 'yyyyMMdd-HHmm')}`,
 metaLeft: [['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')], ['Period', `${periodFrom} to ${periodTo}`]],
 metaRight: [['Records', String(rows.length)]],
 body,
 })
 return { html, fileName }
 }

 const exportPDF = async () => {
 try {
 const { html, fileName } = buildReturnHistoryReport()
 await downloadHtmlReport(html, fileName)
 toast.success('PDF exported successfully')
 } catch (err) {
 console.error('PDF export error:', err)
 toast.error('Failed to export PDF: ' + (err?.message || 'unknown error'))
 }
 }

 const exportCSV = () => {
 const headers = ['Date','Bill No','Customer','Refund (PKR)','Payment','Reason','Items']
 const lines = rows.map(r => [r.dateTime || r.date,r.billNo,r.customer,r.refund,r.paymentMethod,r.reason,r.itemsText]
 .map(v => '"' + String(v ?? '').replaceAll('"','""') + '"').join(',')).join('\n')
 const csv = headers.join(',') + '\n' + lines
 const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = `returns-${exportDateStamp()}.csv`
 a.click()
 URL.revokeObjectURL(url)
 toast.success('CSV exported')
 }

 const total = rows.length
 const totalPages = Math.max(1, Math.ceil(total / limit)) || 1
 const start = (page - 1) * limit
 const pagedRows = rows.slice(start, start + limit)

 const openPrintPreview = async () => {
 try {
 const { html, fileName } = buildReturnHistoryReport()
 await previewHtmlReport(html, fileName)
 } catch {
 toast.error('Print preview failed')
 }
 }

 // Reset to first page when the business-date range changes
 useEffect(() => { setPage(1) }, [fromDate, toDate])

 return (
 <div className="space-y-4"><div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"><h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">Return History
 </h1></div>

 {isTodayClosed && (
 <div className="px-4 py-3 rounded-xl bg-amber-50 border-2 border-amber-200 text-amber-900 text-sm">Today is closed. Edits for today are locked.</div>
 )}
 {isFilterDateClosed && (
 <div className="px-4 py-3 rounded-xl bg-yellow-50 border-2 border-yellow-200 text-yellow-900 text-sm">Selected date is closed. Deleting returns for this date is disabled.</div>
 )}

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
  <div className="filter-search min-w-0 flex-1 basis-full sm:basis-auto">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300 sm:sr-only">Search</label>
    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="w-full px-4 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500" />
  </div>
 </div>
 <div className="border-2 border-indigo-300 dark:border-indigo-800 rounded-xl overflow-x-auto shadow-sm"><table className="min-w-full text-sm"><thead className="bg-gradient-to-r from-gray-100 to-gray-50 dark:from-gray-800 dark:to-gray-900"><tr>
 {cols.map(c => (
 <th key={c.key} className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">{c.label}</th>
 ))}
 </tr></thead><tbody>
 {pagedRows.map(r => (
 <tr key={r.id} className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
 {cols.map(c => (
 <td key={c.key} className="p-3">{c.render ? c.render(r) : r[c.key]}</td>
 ))}
 </tr>
 ))}
 {pagedRows.length === 0 && (
 <tr><td colSpan={cols.length} className="p-8 text-center text-gray-500 dark:text-gray-400">No returns found</td></tr>
 )}
 </tbody></table></div>

 {total > 0 && (
 <Pagination page={page} pages={totalPages} total={total} limit={limit} onLimitChange={n=>{ setLimit(n); setPage(1) }} onPageChange={setPage} />
 )}

 {ConfirmDialog}
 </div>
 )
}
