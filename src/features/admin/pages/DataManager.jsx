import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import DatePicker from '@shared/components/DatePicker.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import { useConfirm } from '@shared/components/useConfirm.jsx'
import { useAuth } from '@/state/AuthContext.jsx'
import { useBranch } from '@/state/BranchContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js'
import { exportDateStamp } from '@shared/utils/listReportExport.js'
import { getColumnsForCollection, cellValue } from '@features/admin/utils/dataManagerColumns.js'

const btnPrint = 'ui-btn ui-btn-print'
const btnPdf = 'ui-btn ui-btn-pdf'
const btnCsv = 'ui-btn ui-btn-csv'

/** Human label for mongo collection names */
function collectionLabel(name) {
  const map = {
    menuitems: 'Menu Items',
    categories: 'Categories',
    branchmenuoverrides: 'Menu Overrides',
    branchcategoryoverrides: 'Category Overrides',
    ingredients: 'Branch Inventory',
    supplies: 'Branch Purchases',
    inventorysnapshots: 'Inventory Snapshots',
    physicalcounts: 'Physical Counts',
    customers: 'Customers',
    staffs: 'Staff',
    attendances: 'Attendance',
    staffadvances: 'Staff Advances',
    staffearnings: 'Staff Earnings',
    staffpurchases: 'Staff Purchases',
    payrollruns: 'Payroll Runs',
    riders: 'Riders',
    ridercashes: 'Rider Cash',
    riderlivelocations: 'Rider Locations',
    suppliers: 'Suppliers',
    expenseheads: 'Expense Heads',
    expenses: 'Expenses',
    sales: 'Sales',
    deletedsales: 'Deleted Sales',
    returns: 'Returns',
    kots: 'KOTs',
    recalls: 'Recalls',
    voids: 'Voids',
    helds: 'Held Orders',
    cashopenings: 'Cash Openings',
    payinouts: 'Pay In/Out',
    daycloses: 'Day Closes',
    cashcounts: 'Cash Counts',
    advancebookings: 'Advance Bookings',
    tables: 'Tables',
    demands: 'Demands',
    callcenterorders: 'Call Center Orders',
    audits: 'Audit Log',
    users: 'Users',
    roles: 'Roles',
    counters: 'Counters',
    biometricconfigs: 'Biometric Config',
    biometricevents: 'Biometric Events',
    biometricmappings: 'Biometric Mappings',
    biometricsyncstates: 'Biometric Sync',
    synccursors: 'Sync Cursors',
    settings: 'Settings',
    branches: 'Branches',
    warehouseitems: 'Warehouse Items',
    warehousepurchases: 'Warehouse Purchases',
    warehousetransfers: 'Warehouse Transfers',
    warehousepayments: 'Warehouse Payments',
    warehouseledgers: 'Warehouse Ledgers',
    warehouseaccountheads: 'Warehouse Account Heads',
  }
  if (map[name]) return map[name]
  return String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function DataManager() {
  const { state } = useData()
  const { token } = useAuth()
  const { activeBranch, activeBranchId, isAllBranches, branches } = useBranch()
  const { confirm, ConfirmDialog } = useConfirm()
  const API = import.meta.env.VITE_API_BASE || 'http://localhost:5000'
  const headers = useMemo(() => ({ ...(token ? { Authorization: `Bearer ${token}` } : {}) }), [token])

  const lookupCtx = useMemo(() => ({
    staff: state?.staff || [],
    riders: state?.riders || [],
    suppliers: state?.suppliers || [],
    menu: state?.menu || [],
    customers: state?.customers || [],
    categories: state?.categories || [],
    tables: state?.settings?.tables || state?.tables || [],
    branches: branches || [],
    shifts: state?.staffSettings?.shifts || state?.shifts || [],
  }), [state, branches])

  const [collections, setCollections] = useState([])
  const [collection, setCollection] = useState('')
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [colsLoading, setColsLoading] = useState(false)
  const today = useMemo(() => new Date().toLocaleDateString('en-CA'), [])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  const [branchOnly, setBranchOnly] = useState(true)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)

  const appendBranchFilter = (params) => {
    if (branchOnly && activeBranchId && !isAllBranches) params.set('branchOnly', '1')
  }

  const pages = Math.max(1, Math.ceil(total / limit))

  const loadCollections = async () => {
    if (!token) return
    setColsLoading(true)
    try {
      const res = await fetch(`${API}/api/data-manager/collections`, { headers, cache: 'no-store' })
      if (res.ok) {
        const list = await res.json()
        setCollections(list)
        if (!collection && list.length) setCollection(list[0].name)
      } else {
        const j = await res.json().catch(() => ({}))
        toast.error(j?.error || 'Failed to load collections')
      }
    } catch { toast.error('Failed to load collections') }
    setColsLoading(false)
  }

  const loadDocs = async (pageNum = page) => {
    if (!token || !collection) return
    setLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('collection', collection)
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      if (q.trim()) params.set('q', q.trim())
      appendBranchFilter(params)
      params.set('page', String(pageNum))
      params.set('limit', String(limit))
      const res = await fetch(`${API}/api/data-manager/docs?${params.toString()}`, { headers, cache: 'no-store' })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j?.error || `Failed (${res.status})`)
      }
      const data = await res.json()
      setRows(data.rows || [])
      setTotal(data.total || 0)
      setPage(data.page || pageNum)
    } catch (err) { toast.error(String(err?.message || 'Failed to load documents')) }
    setLoading(false)
  }

  useEffect(() => { loadCollections() }, [token])
  useEffect(() => { if (collection) { setPage(1); loadDocs(1) } }, [collection, branchOnly, activeBranchId])

  const onApply = () => { setPage(1); loadDocs(1) }
  const onReset = () => { setFrom(''); setTo(''); setQ(''); setPage(1); setTimeout(() => loadDocs(1), 0) }
  const onPageChange = (p) => loadDocs(p)

  const displayCols = useMemo(
    () => getColumnsForCollection(collection, rows, lookupCtx),
    [collection, rows, lookupCtx],
  )

  const confirmLabel = (doc) => {
    const bits = displayCols.slice(0, 4).map(c => cellValue(c, doc)).filter(v => v && v !== '-')
    return bits.length ? bits.join(' · ') : 'this entry'
  }

  const onDeleteDoc = async (doc) => {
    const id = String(doc._id)
    const label = confirmLabel(doc)
    const ok = await confirm({
      title: 'Delete Document',
      message: `Delete this ${collectionLabel(collection)} entry?\n\n${label}\n\nThis cannot be undone.`,
      confirmText: 'Delete',
      confirmStyle: 'danger',
    })
    if (!ok) return
    try {
      const res = await fetch(`${API}/api/data-manager/docs/${collection}/${id}`, { method: 'DELETE', headers })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j?.error || `Failed (${res.status})`)
      }
      toast.success('Document deleted')
      setTotal(t => Math.max(0, t - 1))
      await loadDocs(page)
      loadCollections()
    } catch (err) { toast.error(String(err?.message || 'Failed to delete')) }
  }

  const onDeleteFiltered = async () => {
    const hasFilter = from || to || q.trim() || (branchOnly && activeBranchId && !isAllBranches)
    const scopeNote = (branchOnly && activeBranchId && !isAllBranches)
      ? ` for branch ${activeBranch?.name || activeBranchId}`
      : ' (GLOBAL — all branches)'
    const label = hasFilter ? `${total.toLocaleString()} filtered document(s)` : `ALL ${total.toLocaleString()} document(s)`
    const ok = await confirm({
      title: hasFilter ? 'Delete Filtered Documents' : 'Delete ENTIRE Collection',
      message: `Permanently delete ${label} from "${collectionLabel(collection)}"${scopeNote}?\n\nThis cannot be undone.`,
      confirmText: 'Delete',
      confirmStyle: 'danger',
    })
    if (!ok) return
    const ok2 = await confirm({
      title: 'Are you absolutely sure?',
      message: `This will permanently remove ${label} from "${collectionLabel(collection)}"${scopeNote}. Continue?`,
      confirmText: 'Yes, Delete',
      confirmStyle: 'danger',
    })
    if (!ok2) return
    try {
      const params = new URLSearchParams()
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      if (q.trim()) params.set('q', q.trim())
      appendBranchFilter(params)
      const res = await fetch(`${API}/api/data-manager/docs/${collection}?${params.toString()}`, { method: 'DELETE', headers })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j?.error || `Failed (${res.status})`)
      }
      const j = await res.json()
      toast.success(`Deleted ${j?.deleted ?? 0} document(s)`)
      setPage(1)
      await loadDocs(1)
      loadCollections()
    } catch (err) { toast.error(String(err?.message || 'Failed to delete')) }
  }

  const selectedMeta = collections.find(c => c.name === collection)

  const fetchFilteredRows = async () => {
    if (!token || !collection) return []
    const cap = Math.min(Math.max(total, 1), 5000)
    const params = new URLSearchParams()
    params.set('collection', collection)
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (q.trim()) params.set('q', q.trim())
    appendBranchFilter(params)
    params.set('page', '1')
    params.set('limit', String(cap))
    const res = await fetch(`${API}/api/data-manager/docs?${params.toString()}`, { headers, cache: 'no-store' })
    if (!res.ok) throw new Error('Failed to load export rows')
    const data = await res.json()
    return data.rows || []
  }

  const buildDataManagerReport = async () => {
    const exportRows = await fetchFilteredRows()
    const cols = getColumnsForCollection(collection, exportRows, lookupCtx)
    const body =
      reportSummary([
        { label: 'Collection', amount: collection },
        { label: 'Matching docs', amount: String(total) },
        { label: 'Exported rows', amount: String(exportRows.length) },
      ]) +
      reportSec('Documents') +
      reportTable({
        headers: cols.map(c => c.label),
        numbered: false,
        rows: exportRows.map((r) => cols.map(c => cellValue(c, r))),
        emptyText: 'No documents match filters',
      })
    const fileName = `DataManager-${collection}.pdf`
    const html = wrapReportDoc({
      settings: state?.settings || {},
      title: 'Data Manager Export',
      reportLabel: 'Data Export',
      reportNo: `Col: ${collection}`,
      metaLeft: [['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')], ['From', from || '—'], ['To', to || '—']],
      metaRight: [['Search', q.trim() || '—'], ['Rows', String(exportRows.length)]],
      body,
      footNote: exportRows.length < total ? `Showing first ${exportRows.length} of ${total} matching documents (cap 5000).` : '',
    })
    return { html, fileName }
  }

  const openPrintPreview = async () => {
    if (!collection) { toast.error('Select a collection'); return }
    try {
      toast.loading('Preparing export…', { id: 'dm-export' })
      const { html, fileName } = await buildDataManagerReport()
      await previewHtmlReport(html, fileName)
      toast.success('Print preview opened', { id: 'dm-export' })
    } catch (err) {
      toast.error(String(err?.message || 'Print preview failed'), { id: 'dm-export' })
    }
  }

  const exportPDF = async () => {
    if (!collection) { toast.error('Select a collection'); return }
    try {
      toast.loading('Preparing PDF…', { id: 'dm-pdf' })
      const { html, fileName } = await buildDataManagerReport()
      await downloadHtmlReport(html, fileName)
      toast.success('PDF downloaded', { id: 'dm-pdf' })
    } catch (err) {
      toast.error(String(err?.message || 'PDF export failed'), { id: 'dm-pdf' })
    }
  }

  const exportCSV = async () => {
    if (!collection) { toast.error('Select a collection'); return }
    try {
      toast.loading('Preparing CSV…', { id: 'dm-csv' })
      const exportRows = await fetchFilteredRows()
      const cols = getColumnsForCollection(collection, exportRows, lookupCtx)
      const header = cols.map(c => c.label)
      const lines = exportRows.map(r =>
        cols.map(c => cellValue(c, r))
          .map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')
      )
      const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `datamanager_${collection}_${exportDateStamp()}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('CSV exported', { id: 'dm-csv' })
    } catch (err) {
      toast.error(String(err?.message || 'CSV export failed'), { id: 'dm-csv' })
    }
  }

  const colSpan = displayCols.length + 1

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <h1 className="page-title">Data Manager</h1>
        <span className="text-xs px-2 py-1 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300 font-semibold">Admin only — deletions are permanent</span>
      </div>

      {/* Collection tabs */}
      <div className="p-4 rounded-xl border-2 border-indigo-300 dark:border-indigo-800 bg-gradient-to-br from-indigo-100 to-indigo-50 dark:from-indigo-950/40 dark:to-gray-900 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="text-sm font-bold text-indigo-900 dark:text-indigo-100">Collections</div>
          {colsLoading && <span className="text-xs text-indigo-600 dark:text-indigo-300">Loading…</span>}
        </div>
        <div className="flex flex-wrap gap-2 max-h-[14rem] overflow-y-auto pr-1">
          {collections.map((c) => {
            const active = collection === c.name
            return (
              <button
                key={c.name}
                type="button"
                onClick={() => setCollection(c.name)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-semibold border transition-all whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                    : 'bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-indigo-200 dark:border-indigo-700 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-gray-750'
                }`}
                title={c.name}
              >
                <span>{collectionLabel(c.name)}</span>
                <span className={`text-[11px] px-1.5 py-0.5 rounded-md font-bold ${
                  active ? 'bg-white/25 text-white' : 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
                }`}>
                  {Number(c.count || 0).toLocaleString()}
                </span>
              </button>
            )
          })}
          {!collections.length && !colsLoading && (
            <div className="text-sm text-gray-500 dark:text-gray-400 py-2">No collections found</div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="p-5 rounded-xl border-2 border-indigo-300 dark:border-indigo-800 bg-gradient-to-br from-indigo-100 to-indigo-50 dark:from-indigo-950/40 dark:to-gray-900 shadow-sm">
        <div className="text-sm font-bold text-indigo-900 dark:text-indigo-100 mb-4">
          Filters{collection ? ` · ${collectionLabel(collection)}` : ''}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-shrink-0"><DatePicker label="From" value={from} onChange={v => setFrom(v)} max={to || today} /></div>
          <div className="flex-shrink-0"><DatePicker label="To" value={to} onChange={v => setTo(v)} min={from || ''} max={today} /></div>
          <label className="flex-shrink-0 inline-flex items-center gap-2 self-end px-3 py-2 rounded-lg border border-indigo-200 dark:border-indigo-700 bg-white dark:bg-gray-800 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 rounded"
              checked={branchOnly && !isAllBranches}
              disabled={isAllBranches || !activeBranchId}
              onChange={e => setBranchOnly(e.target.checked)}
            />
            This branch only{activeBranch?.name ? ` (${activeBranch.name})` : ''}
          </label>
          <div className="flex flex-col gap-1 flex-1 min-w-0 basis-full sm:basis-auto">
            <label className="text-xs font-semibold text-[var(--color-text-muted)] tracking-wide">Search</label>
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder="Name, note, status, invoice no..."
              className="w-full px-3 py-2 rounded-lg border-2 border-indigo-200 dark:border-indigo-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500 transition-all"
            />
          </div>
          <div className="flex flex-wrap gap-3 flex-shrink-0 items-end">
            <button onClick={onApply} disabled={loading || !collection}
              className="px-4 py-2 rounded-lg ui-btn ui-btn-primary disabled:opacity-50 whitespace-nowrap">
              {loading ? 'Loading...' : 'Apply'}
            </button>
            <button onClick={onReset}
              className="px-4 py-2 rounded-lg bg-gradient-to-br from-gray-500 to-gray-600 text-white font-semibold shadow-md hover:shadow-lg transition-all hover:scale-105 active:scale-95 whitespace-nowrap">
              Reset
            </button>
            <button type="button" onClick={openPrintPreview} disabled={!collection || total === 0} className={`${btnPrint} disabled:opacity-50`}>Print</button>
            <button type="button" onClick={exportPDF} disabled={!collection || total === 0} className={`${btnPdf} disabled:opacity-50`}>PDF</button>
            <button type="button" onClick={exportCSV} disabled={!collection || total === 0} className={`${btnCsv} disabled:opacity-50`}>CSV</button>
          </div>
        </div>
      </div>

      {/* Danger zone */}
      {collection && (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border-2 border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/20">
          <div className="text-sm text-red-700 dark:text-red-300">
            <span className="font-semibold">{collectionLabel(collection)}</span>
            {selectedMeta ? ` • ${selectedMeta.count.toLocaleString()} total docs` : ''}
            {` • ${total.toLocaleString()} matching filter`}
          </div>
          <button
            onClick={onDeleteFiltered}
            disabled={loading || total === 0}
            className="px-4 py-2 rounded-lg ui-btn ui-btn-pdf font-semibold shadow-md hover:shadow-lg transition-all hover:scale-105 active:scale-95 disabled:opacity-50 whitespace-nowrap"
          >
            Delete {(from || to || q.trim()) ? 'Filtered' : 'All'} ({total.toLocaleString()})
          </button>
        </div>
      )}

      {/* Documents table */}
      <div className="border-2 border-gray-200 dark:border-gray-700 rounded-xl overflow-x-auto shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-800 dark:to-gray-900">
            <tr>
              {displayCols.map(c => (
                <th key={c.key} className="p-3 text-left font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">
                  {c.label}
                </th>
              ))}
              <th className="p-3 text-center font-semibold text-gray-700 dark:text-gray-300 whitespace-nowrap">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r._id)} className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                {displayCols.map(c => {
                  const val = cellValue(c, r)
                  return (
                    <td key={c.key} className="p-3 text-gray-600 dark:text-gray-400 max-w-[16rem] truncate" title={val}>
                      {val}
                    </td>
                  )
                })}
                <td className="p-3 text-center">
                  <button onClick={() => onDeleteDoc(r)}
                    className="px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/30 dark:text-red-300 dark:hover:bg-red-900/50 transition-colors font-medium text-sm border border-red-200 dark:border-red-700">
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr>
                <td colSpan={colSpan} className="p-8 text-center text-gray-500 dark:text-gray-400">
                  <div className="text-4xl mb-2">📄</div>
                  <div>{collection ? 'No documents match the filters.' : 'Select a collection.'}</div>
                </td>
              </tr>
            )}
            {loading && (
              <tr><td colSpan={colSpan} className="p-8 text-center text-gray-500 dark:text-gray-400">Loading...</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <Pagination page={page} pages={pages} total={total} limit={limit}
          onLimitChange={n => { setLimit(n); }} onPageChange={onPageChange} loading={loading} />
      )}

      {ConfirmDialog}
    </div>
  )
}
