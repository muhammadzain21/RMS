import { useData } from '@/state/DataContext.jsx'
import { exportDateStamp } from '@shared/utils/listReportExport.js'
import { useAuth } from '@/state/AuthContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { useBusinessDateFilter } from '@/hooks/useBusinessDateFilter.js'
import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import { printSaleReceiptUtil } from '@features/sales/utils/printUtils.js'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js'
import DatePicker from '@shared/components/DatePicker.jsx'
import Pagination from '@shared/components/Pagination.jsx'
import OrderViewDialog from '@features/sales/components/OrderViewDialog.jsx'
import { recordDateTime } from '@shared/utils/dateUtils.js'
import { createLineTotal, computeCategoryAwareSubtotal } from '@features/sales/utils/cartUtils.js'
import { saleTenderAmt, saleTenderBillAmt, saleTenderTipAmt, hasSaleTender } from '@shared/utils/saleTenders.js'

 export default function SalesHistory() {
 const { state, dispatch, businessDate } = useData()
 const { token, user } = useAuth()
 const canDeleteSale = user?.role === 'Admin' || user?.role === 'SuperAdmin' || !!user?.isHq
 const { from: fromDate, setFrom: setFromDate, to: toDate, setTo: setToDate } = useBusinessDateFilter()
 const [search, setSearch] = useState('')
 const [paymentFilter, setPaymentFilter] = useState('')
 const [orderTypeFilter, setOrderTypeFilter] = useState('')
 const [waiterFilter, setWaiterFilter] = useState('')
 const [riderFilter, setRiderFilter] = useState('')
 const [drawerOpen, setDrawerOpen] = useState(false)
 const [selected, setSelected] = useState(null)
 const [deleteOpen, setDeleteOpen] = useState(false)
 const [deleteKey, setDeleteKey] = useState('')
 const [deleteTarget, setDeleteTarget] = useState(null) // { id, date, billNo }
 const [deleteBusy, setDeleteBusy] = useState(false)
 const [deleteErr, setDeleteErr] = useState('')
 const [page, setPage] = useState(1)
 const [limit, setLimit] = useState(100)
 const [jump, setJump] = useState(1)
 const [viewSale, setViewSale] = useState(null) // row passed to OrderViewDialog

 // Tables can come either from state.tables or settings.tables
 const tables = Array.isArray(state.tables) && state.tables.length
 ? state.tables
 : (Array.isArray(state.settings?.tables) ? state.settings.tables.map(t => (typeof t === 'string' ? { name: t } : t)) : [])

 // Confirm delete via API using the provided key
 const handleConfirmDelete = async () => {
 if (!deleteTarget) { setDeleteErr('Nothing selected'); return }
 if (!deleteKey) { setDeleteErr('Enter the delete key'); return }
 try {
 setDeleteBusy(true)
 setDeleteErr('')
 const API = ((typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000')
 const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'X-Delete-Key': deleteKey }
 const res = await fetch(`${API}/api/sales/${deleteTarget.id}`, { method: 'DELETE', headers })
 if (!res.ok) {
 let msg = 'Failed to delete sale (invalid key or server error)'
 try { const j = await res.json(); if (j?.error) msg = j.error } catch {}
 setDeleteErr(msg)
 setDeleteBusy(false)
 return
 }
 // Update UI and restore inventory locally
 dispatch({ type: 'DELETE_SALE', payload: { id: deleteTarget.id } })
 // Refresh ingredients from server so inventory reflects the restoration
 try {
   const ingRes = await fetch(`${API}/api/ingredients`, { headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) }, cache: 'no-store' })
   if (ingRes.ok) {
     const ingRows = await ingRes.json()
     const mapId = (x) => ({ ...x, id: x.id || x._id })
     dispatch({ type: 'HYDRATE', payload: { ingredients: (ingRows||[]).map(mapId) } })
   }
 } catch {}
 setDeleteBusy(false)
 setDeleteOpen(false)
 setDeleteTarget(null)
 setDeleteKey('')
 } catch {
 setDeleteErr('Network error')
 setDeleteBusy(false)
 }
 }

 // Ensure sales are hydrated from backend on mount and when date filter changes
 useEffect(() => {
 const API = ((typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000')
 const headers = token ? { Authorization: `Bearer ${token}` } : {}
 let cancelled = false
 ;(async () => {
 try {
 const params = []
 if (fromDate) params.push(`from=${encodeURIComponent(fromDate)}`)
 if (toDate) params.push(`to=${encodeURIComponent(toDate)}`)
 const qs = params.length ? `?${params.join('&')}` : `?from=0000-00-00&to=9999-12-31`
 const res = await fetch(`${API}/api/sales${qs}`, { headers, cache: 'no-store' })
 if (!res.ok) return
 const rows = await res.json()
 if (cancelled) return
 const mapId = (x) => ({ ...x, id: x.id || x._id })
 dispatch({ type: 'HYDRATE', payload: { sales: (rows||[]).map(mapId) } })
 } catch {}
 })()
 return () => { cancelled = true }
 }, [token, fromDate, toDate, dispatch])

 // Event-driven refresh (branch / sync / visibility) — no quiet poll on this form-heavy list
 useLiveRefresh(async () => {
  try {
   const API = ((typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000')
   const headers = token ? { Authorization: `Bearer ${token}` } : {}
   const params = []
   if (fromDate) params.push(`from=${encodeURIComponent(fromDate)}`)
   if (toDate) params.push(`to=${encodeURIComponent(toDate)}`)
   const qs = params.length ? `?${params.join('&')}` : `?from=0000-00-00&to=9999-12-31`
   const res = await fetch(`${API}/api/sales${qs}`, { headers, cache: 'no-store' })
   if (!res.ok) return
   const rows = await res.json()
   const mapId = (x) => ({ ...x, id: x.id || x._id })
   dispatch({ type: 'HYDRATE', payload: { sales: (rows || []).map(mapId) } })
  } catch {}
 })

 // lock edits for closed dates
 const closedDates = useMemo(() => new Set((state.dayCloses||[]).map(d => d.date)), [state.dayCloses])
 const isFilterDateClosed = !!fromDate && closedDates.has(fromDate)
 const isTodayClosed = closedDates.has(businessDate)

 const itemsToText = (s) => s.items.map(it => `${state.menu.find(m => m.id===it.itemId)?.name || 'Item'} x${it.qty}`).join(', ')
 const customerText = (c) => {
 if (!c) return '-'
 if (typeof c === 'string') return c
 return c.name || c.phone || '-'
 }

 const rows = useMemo(() => {
 let list = state.sales
 if (fromDate) list = list.filter(s => s.date >= fromDate)
 if (toDate) list = list.filter(s => s.date <= toDate)
 if (paymentFilter) {
  const want = String(paymentFilter).toLowerCase()
  list = list.filter(s => {
   // Foodpanda can be a tender and/or order type
   if (want === 'foodpanda') {
    const ot = String(s.orderType || '').trim().toLowerCase()
    if (ot === 'foodpanda' || ot === 'food panda' || ot === 'drive-thru' || ot === 'drivethru') return true
   }
   const pays = Array.isArray(s.payments) ? s.payments.filter(p => Number(p?.amount || 0) > 0) : []
   if (pays.length) return pays.some(p => String(p.method || '').toLowerCase() === want)
   return String(s.paymentMethod || 'cash').toLowerCase() === want
  })
 }
 if (orderTypeFilter) {
  const wantOt = String(orderTypeFilter).trim().toLowerCase()
  list = list.filter(s => {
   const ot = String(s.orderType || '').trim().toLowerCase()
   if (wantOt === 'take-away') return ot === 'take-away' || ot === 'takeaway' || ot === 'take away'
   if (wantOt === 'foodpanda') return ot === 'foodpanda' || ot === 'food panda' || ot === 'drive-thru' || ot === 'drivethru'
   return ot === wantOt
  })
 }
 if (waiterFilter) list = list.filter(s => String(s.waiterId || '') === String(waiterFilter))
 if (riderFilter) list = list.filter(s => String(s.riderId || '') === String(riderFilter))
 let mapped = list.map((s, idx) => {
 const deliveryAmt = Math.max(0, Number(s.deliveryAmt || s.deliveryCharges || 0))
 const tipAmount = Math.max(0, Number(s.tipAmount || 0))
 // Bill slip "Net total" (amount charged on the sale)
 const billNet = (() => {
  const direct = Number(s.total)
  if (Number.isFinite(direct) && direct > 0) return direct
  const alt = Number(s.totalAmount || 0)
  if (Number.isFinite(alt) && alt > 0) return alt
  // Fallback: rebuild like the bill when totals were not stored
  const items = Array.isArray(s.items) ? s.items : []
  const storedSub = Number(s.subtotal)
  const lineTotalFn = createLineTotal(state.settings?.modifiers || {}, () => s.orderType || '')
  const recomputedSub = computeCategoryAwareSubtotal(
   items,
   state.menu || [],
   state.categories || [],
   (m, it) => {
    if (typeof it?.price === 'number' && Number.isFinite(it.price)) {
     return Number(it.price) * Number(it.qty || 0)
    }
    return lineTotalFn(m, it)
   },
  )
  const subtotal = (Number.isFinite(storedSub) && storedSub > 0) ? storedSub : recomputedSub
  const itemsDiscount = Number(s.itemsDiscount || 0)
  const billDiscount = Number(s.billDiscount || s.discount || 0)
  const taxAmt = Number(s.taxAmt || 0)
  const serviceAmt = Number(s.serviceAmt || 0)
  return Math.max(0, subtotal - itemsDiscount - billDiscount + taxAmt + serviceAmt + deliveryAmt)
 })()
 // Sale Amount = items bill only (stored total includes delivery; tip is separate)
 let saleTotal = Math.max(0, billNet - deliveryAmt)
 // Net Amount = sale amount + delivery + tips
 let netAmount = Math.max(0, saleTotal + deliveryAmt + tipAmount)
 let rowDelivery = deliveryAmt
 let rowTip = tipAmount
 // When filtered by tender, show only that method's share (split cash = cash leg only)
 const tenderFilter = String(paymentFilter || '').toLowerCase()
 if (tenderFilter === 'cash' || tenderFilter === 'card' || tenderFilter === 'bank' || tenderFilter === 'foodpanda' || tenderFilter === 'staff') {
  const methods = tenderFilter === 'bank' ? ['bank', 'online'] : tenderFilter
  const billShare = saleTenderBillAmt(s, methods)
  const tipShare = tenderFilter === 'cash' ? saleTenderTipAmt(s, 'cash') : 0
  const collected = saleTenderAmt(s, methods)
  saleTotal = billShare
  rowDelivery = 0
  rowTip = tipShare
  netAmount = collected > 0 ? collected : billShare
 }
 // Check if this sale has a return recorded
 const hasReturn = (state.returns || []).some(r => r.saleId === s.id)
 return ({
 id: s.id,
 date: s.date, // business date (filters / day-close checks)
 dateTime: recordDateTime(s),
 // Show token in the Bill Number column as: <businessDate>_<tokenNo>
 billNo: (s?.tokenNo || s?.detail?.tokenNo)
 ? `${s.date || businessDate}_${s.tokenNo || s?.detail?.tokenNo}`
 : (s.billNo ? `BILL-${s.billNo}` : `BILL-${String(state.sales.length - idx).padStart(5,'0')}`),
 soldBy: s.soldBy ?? '-',
 customer: customerText(s.customer),
 // Sale Amount = items price (no delivery / tips); tender filter → that leg only
 saleTotal,
 // Net Amount = sale amount + delivery + tips; tender filter → that leg only
 netAmount,
 deliveryAmt: rowDelivery,
 tipAmount: rowTip,
 paymentMethod: (() => {
 const pays = Array.isArray(s.payments) ? s.payments.filter(p => Number(p?.amount || 0) > 0) : []
 if (pays.length > 1 || String(s.paymentMethod || '').toLowerCase() === 'split') {
  return pays.length
   ? `SPLIT (${pays.map(p => `${String(p.method || '').toUpperCase()} ${Number(p.amount || 0)}`).join(' + ')})`
   : 'SPLIT'
 }
 const pm = (s.paymentMethod || 'cash').toString().toUpperCase()
 if (pm === 'BANK') {
 const ch = { ubl: 'UBL', mcb: 'MCB', bank_account: 'BANK ACCOUNT', jazzcash: 'JAZZCASH', easypaisa: 'EASYPAISA', sadapay: 'SADAPAY', nayapay: 'NAYAPAY', raast: 'RAAST', upaisa: 'UPAISA', zindigi: 'ZINDIGI' }[String(s.bankChannel||'').toLowerCase()] || 'TRANSFER'
 return `BANK (${ch}${s.bankLast4 ? ` ····${s.bankLast4}` : ''})`
 }
 if (pm === 'CARD') {
 return `CARD${s.bankLast4 ? ` ····${s.bankLast4}` : ''}`
 }
 if (pm === 'STAFF') {
 return `STAFF (${s.staffName || 'Member'})`
 }
 return pm
 })(),
 deliveryDate: s.date,
 orderType: s.orderType || '-',
 tableNo: s.orderType === 'Dine-in' ? (s.tableNo || '-') : '-',
 waiterName: s.orderType === 'Dine-in' ? (s.waiterId ? (state.staff||[]).find(st=>st.id===s.waiterId)?.name || s.waiter || '-' : (s.waiter || '-')) : '-',
 riderName: s.orderType === 'Delivery' ? (s.riderId ? (state.riders||[]).find(r=>r.id===s.riderId)?.name || s.riderName || s.rider || '-' : (s.riderName || s.rider || '-')) : '-',
 status: hasReturn ? 'Returned' : 'Paid',
 detail: s, // keep full sale for drawer
 offlineBillNo: s.offlineBillNo ?? '-',
 })})
 if (search) {
 const t = search.toLowerCase()
 mapped = mapped.filter(r => Object.values(r).some(v => String(v).toLowerCase().includes(t)))
 }
 return mapped
 }, [state.sales, state.menu, state.categories, state.settings?.modifiers, state.returns, fromDate, toDate, search, paymentFilter, orderTypeFilter, waiterFilter, riderFilter, businessDate])

 // Summary stats from filtered rows
 const stats = useMemo(() => {
 const list = rows
 const totalSales = list.length
 const totalRevenue = list.reduce((s, r) => s + Number(r.netAmount || 0), 0)
 const totalSaleAmount = list.reduce((s, r) => s + Number(r.saleTotal || 0), 0)
 const totalDiscount = Math.max(0, totalSaleAmount - totalRevenue + list.reduce((s, r) => {
 const d = r.detail
 return s + Number(d?.taxAmt || 0) + Number(d?.serviceAmt || 0)
 }, 0))
 // By payment method — split bills count each tender leg separately
 const cashSales = list.filter(r => hasSaleTender(r.detail, 'cash'))
 const cardSales = list.filter(r => hasSaleTender(r.detail, 'card'))
 const bankSales = list.filter(r => hasSaleTender(r.detail, ['bank', 'online']))
 const personalSales = list.filter(r => {
 const p = (r.detail?.paymentMethod || '').toUpperCase()
 return p === 'COMPLIMENTARY' || p === 'PERSONAL' || hasSaleTender(r.detail, 'complimentary')
 })
 const staffSales = list.filter(r => hasSaleTender(r.detail, 'staff'))
 // By order type
 const dineInCount = list.filter(r => (r.orderType || '').toLowerCase() === 'dine-in').length
 const takeAwayCount = list.filter(r => (r.orderType || '').toLowerCase() === 'take-away' || (r.orderType || '').toLowerCase() === 'takeaway').length
 const deliveryCount = list.filter(r => (r.orderType || '').toLowerCase() === 'delivery').length
 return {
 totalSales,
 totalRevenue,
 totalDiscount: Math.max(0, totalSaleAmount - list.reduce((s, r) => s + Number(r.netAmount || 0) - Number(r.detail?.taxAmt || 0) - Number(r.detail?.serviceAmt || 0), 0)),
 cashCount: cashSales.length,
 cashAmount: list.reduce((s, r) => s + saleTenderAmt(r.detail, 'cash'), 0),
 cardCount: cardSales.length,
 cardAmount: list.reduce((s, r) => s + saleTenderBillAmt(r.detail, 'card'), 0),
 bankCount: bankSales.length,
 bankAmount: list.reduce((s, r) => s + saleTenderBillAmt(r.detail, ['bank', 'online']), 0),
 personalCount: personalSales.length,
 personalAmount: personalSales.reduce((s, r) => s + Number(r.netAmount || 0), 0),
 staffCount: staffSales.length,
 staffAmount: list.reduce((s, r) => s + saleTenderBillAmt(r.detail, 'staff'), 0),
 dineInCount,
 takeAwayCount,
 deliveryCount,
 }
 }, [rows])

 const pages = Math.ceil(rows.length / limit) || 1
 const paginatedRows = rows.slice((page - 1) * limit, page * limit)

 const columnTotals = useMemo(() => ({
  saleTotal: rows.reduce((a, r) => a + Number(r.saleTotal || 0), 0),
  deliveryAmt: rows.reduce((a, r) => a + Number(r.deliveryAmt || 0), 0),
  tipAmount: rows.reduce((a, r) => a + Number(r.tipAmount || 0), 0),
  netAmount: rows.reduce((a, r) => a + Number(r.netAmount || 0), 0),
 }), [rows])

 // Function to reprint a sale receipt
 const reprintSale = async (sale) => {
 try {
 // Look up floor information from tables array for Dine-in orders
 const tableObj = sale.detail.orderType === 'Dine-in' && sale.detail.tableNo
 ? tables.find(t => (t.name || t.label || t.code || String(t)) === sale.detail.tableNo)
 : null
 const floor = tableObj?.floor || ''
 const orderType = sale.detail.orderType || 'Take-away'
 // Match bill slip pricing (snapshotted line price / Foodpanda menu price)
 const lineTotal = createLineTotal(state.settings?.modifiers || {}, () => orderType)
 // Reconstruct the sale data for printing
 const saleData = {
 state,
 items: sale.detail.items || [],
 orderType,
 waiterId: sale.detail.waiterId || '',
 tableNo: sale.detail.tableNo || '',
 floor,
 paymentMethod: sale.detail.paymentMethod || 'Cash',
 payments: Array.isArray(sale.detail.payments) ? sale.detail.payments : [],
 bankChannel: sale.detail.bankChannel || '',
 bankLast4: sale.detail.bankLast4 || '',
 bankRef: sale.detail.bankRef || '',
 staffId: sale.detail.staffId || '',
 staffName: sale.detail.staffName || '',
 staffSettlement: sale.detail.staffSettlement || '',
 tipAmount: sale.detail.tipAmount || sale.tipAmount || 0,
 deliveryAmt: sale.detail.deliveryAmt || sale.detail.deliveryCharges || sale.deliveryAmt || 0,
 // What cashier collected = stored cashReceived, or bill total + tip
 cashReceived: (() => {
  const tip = Math.max(0, Number(sale.detail.tipAmount || sale.tipAmount || 0))
  const stored = Math.max(0, Number(sale.detail.cashReceived || 0))
  const bill = Math.max(0, Number(sale.detail.total ?? sale.detail.totalAmount ?? sale.netAmount ?? 0))
  if (stored > 0) return stored
  return bill + tip
 })(),
 changeDue: sale.detail.changeDue || 0,
 payRemarks: sale.detail.payRemarks || '',
 lineTotal,
 tokenNo: sale.detail.tokenNo || '',
 billNoOverride: sale.billNo || '',
 customer: sale.detail.customer || { name: '', address: '', phone: '' },
 itemsDiscount: sale.detail.itemsDiscount || 0,
 billDiscount: sale.detail.billDiscount || sale.detail.discount || 0,
 taxAmt: sale.detail.taxAmt || 0,
 serviceAmt: sale.detail.serviceAmt || 0,
 createdAt: sale.detail.createdAt || sale.detail.date || null,
 }
 
 // Bill print shrinks the logo itself — don't re-encode the full image before the dialog opens
 printSaleReceiptUtil({ ...saleData, autoPrint: false, previewInApp: true })
 } catch (error) {
 console.error(' Error reprinting sale:', error)
 toast.error('Error reprinting receipt. Please try again.')
 }
 }

 const cols = [
 { label: 'Date', key: 'dateTime', render: r => <span className="whitespace-nowrap font-medium">{r.dateTime || r.date}</span> },
 { label: 'Bill Number', key: 'billNo' },
 { label: 'Customer', key: 'customer', hideBelow: 'md' },
 { label: 'Order Type', key: 'orderType', hideBelow: 'lg' },
 { label: 'Table', key: 'tableNo', hideBelow: 'lg' },
 { label: 'Waiter', key: 'waiterName', hideBelow: 'lg' },
 { label: 'Rider', key: 'riderName', hideBelow: 'lg' },
 { label: 'Sale Amount', key: 'saleTotal', hideBelow: 'md', render: r => `PKR ${Number(r.saleTotal).toLocaleString()}` },
 { label: 'Delivery Charges', key: 'deliveryAmt', render: r => Number(r.deliveryAmt || 0) > 0 ? `PKR ${Number(r.deliveryAmt).toLocaleString()}` : '—' },
 { label: 'Waiter Tip', key: 'tipAmount', render: r => Number(r.tipAmount || 0) > 0 ? `PKR ${Number(r.tipAmount).toLocaleString()}` : '—' },
 { label: 'Net Amount', key: 'netAmount', render: r => `PKR ${Number(r.netAmount).toLocaleString()}` },
 { label: 'Payment Mode', key: 'paymentMethod' },
 { label: 'Status', key: 'status', render: r => (
 <span className={`px-2 py-1 rounded-full text-xs font-medium ${r.status === 'Returned' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'}`}>{r.status}</span>
 ) },
 { label: 'Delivery Date', key: 'deliveryDate', hideBelow: 'lg' },
 { label: 'View', key: 'view', render: r => (
 <button
 onClick={() => setViewSale(r)}
 className="px-2 py-1 text-xs rounded bg-indigo-500 text-white hover:bg-indigo-600"
 title="View Order Details"
 >
 View
 </button>
 ) },
 { label: 'Print', key: 'print', render: r => (
 <button
 onClick={() => reprintSale(r)}
 className="px-2 py-1 text-xs rounded bg-blue-500 text-white hover:bg-blue-600"
 title="Reprint Receipt"
 >
 Print
 </button>
 ) },
 ...(canDeleteSale ? [{ label: 'Delete', key: 'actions', render: r => (
 <button
 onClick={() => {
 if (closedDates.has(r.date)) return
 setDeleteTarget({ id: r.id, date: r.date, billNo: r.billNo })
 setDeleteKey('')
 setDeleteErr('')
 setDeleteOpen(true)
 }}
 disabled={closedDates.has(r.date)}
 className="px-2 py-1 text-xs rounded bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-50"
 >Delete</button>
 ) }] : []),
 ]

 const buildSalesHistoryReport = () => {
 const money = (n) => Math.round(Number(n || 0)).toLocaleString()
 const dash = (v) => {
  const s = String(v ?? '').trim()
  return s && s !== '-' ? s : '—'
 }
 const shortDate = (v) => {
  const s = String(v || '').trim()
  if (!s) return '—'
  // "2026-11-29 10:29 PM" → "29-11 10:29p"
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM))?/i)
  if (!m) return s
  const day = `${m[3]}-${m[2]}`
  if (!m[4]) return day
  const ap = String(m[6] || '').toLowerCase().startsWith('p') ? 'p' : 'a'
  return `${day} ${Number(m[4])}:${m[5]}${ap}`
 }
 const shortBill = (v) => {
  const s = String(v || '').trim()
  if (!s) return '—'
  // "2026-11-29_3" → "29-11_3"
  return s.replace(/^(\d{4})-(\d{2})-(\d{2})/, (_, y, mo, d) => `${d}-${mo}`)
 }
 const body =
 reportSummary([
 { label: 'Total Sales', amount: String(stats.totalSales) },
 { label: 'Total Revenue', amount: 'PKR ' + money(stats.totalRevenue) },
 { label: 'Total Discount', amount: 'PKR ' + money(stats.totalDiscount) },
 { label: 'Cash Sales', amount: `${stats.cashCount} / PKR ${money(stats.cashAmount)}` },
 { label: 'Card Sales', amount: `${stats.cardCount} / PKR ${money(stats.cardAmount)}` },
 { label: 'Bank Sales', amount: `${stats.bankCount} / PKR ${money(stats.bankAmount)}` },
 { label: 'Personal', amount: `${stats.personalCount} / PKR ${money(stats.personalAmount)}` },
 { label: 'Staff', amount: `${stats.staffCount} / PKR ${money(stats.staffAmount)}` },
 { label: 'Dine-in', amount: String(stats.dineInCount) },
 { label: 'Take-away', amount: String(stats.takeAwayCount) },
 { label: 'Delivery', amount: String(stats.deliveryCount) },
 ]) +
 reportSec(`Sales (${rows.length}) — amounts in PKR`) +
 reportTable({
 headers: [
  'Date', 'Bill#', 'Customer', 'Type', 'Tbl', 'Waiter', 'Rider',
  { t: 'Sale', align: 'r' }, { t: 'Del', align: 'r' }, { t: 'Tip', align: 'r' }, { t: 'Net', align: 'r' },
  'Pay', 'St',
 ],
 numbered: true,
 tableClass: 'compact',
 colWidths: ['11%', '9%', '9%', '8%', '4%', '7%', '5%', '7%', '5%', '5%', '7%', '5%', '5%'],
 rows: rows.map(r => [
 shortDate(r.dateTime || r.date),
 shortBill(r.billNo),
 dash(r.customer),
 dash(r.orderType),
 dash(r.tableNo),
 dash(r.waiterName),
 dash(r.riderName),
 { v: money(r.saleTotal), align: 'r' },
 { v: Number(r.deliveryAmt || 0) > 0 ? money(r.deliveryAmt) : '—', align: 'r' },
 { v: Number(r.tipAmount || 0) > 0 ? money(r.tipAmount) : '—', align: 'r' },
 { v: money(r.netAmount), align: 'r' },
 dash(r.paymentMethod),
 dash(r.status),
 ]),
 emptyText: 'No sales found',
 })
 const fileName = `Sales-History-${fromDate || 'all'}-${toDate || 'all'}.pdf`
 const html = wrapReportDoc({
 settings: state?.settings || {},
 title: 'Sales History',
 reportLabel: 'Sales History Report',
 reportNo: `Rpt #: SH-${fromDate || 'all'}-${toDate || 'all'}`,
 metaLeft: [
 ['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')],
 ['Period', `${fromDate || '...'} to ${toDate || '...'}`],
 ],
 metaRight: [
 ['Records', String(rows.length)],
 ['Revenue', 'PKR ' + money(stats.totalRevenue)],
 ],
 body,
 landscape: true,
 dense: true,
 })
 return { html, fileName }
 }

 const exportPDF = async () => {
 try {
 const { html, fileName } = buildSalesHistoryReport()
 await downloadHtmlReport(html, fileName)
 toast.success('PDF exported successfully')
 } catch (err) {
 console.error('PDF export error:', err)
 toast.error('Failed to export PDF: ' + (err?.message || 'unknown error'))
 }
 }

 const exportCSV = () => {
 const headers = ['Date','Bill Number','Customer','Order Type','Table','Waiter','Rider','Sale Amount (PKR)','Delivery Charges (PKR)','Waiter Tip (PKR)','Net Amount (PKR)','Payment Mode','Status','Delivery Date']
 const lines = rows.map(r => [r.dateTime || r.date,r.billNo,r.customer,r.orderType,r.tableNo,r.waiterName,r.riderName,r.saleTotal,r.deliveryAmt || 0,r.tipAmount || 0,r.netAmount,r.paymentMethod,r.status,r.deliveryDate]
 .map(v => '"' + String(v ?? '').replaceAll('"','""') + '"').join(',')).join('\n')
 const csv = headers.join(',') + '\n' + lines
 const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
 const url = URL.createObjectURL(blob)
 const a = document.createElement('a')
 a.href = url
 a.download = `sales_${exportDateStamp(fromDate, toDate, businessDate)}.csv`
 a.click()
 URL.revokeObjectURL(url)
 toast.success('CSV exported successfully')
 }

 const openPrintPreview = async () => {
 try {
 const { html, fileName } = buildSalesHistoryReport()
 await previewHtmlReport(html, fileName)
 } catch (err) {
 console.error('Print preview failed:', err)
 toast.error('Print preview failed')
 }
 }

 return (
 <div className="space-y-4"><div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"><h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">Sales History
 </h1></div>
 {isTodayClosed && (
 <div className="px-4 py-3 rounded-xl bg-amber-50 border-2 border-amber-200 text-amber-900 text-sm flex items-center gap-2">Today is closed. Edits for today are locked.
 </div>
 )}
 {isFilterDateClosed && (
 <div className="px-4 py-3 rounded-xl bg-yellow-50 border-2 border-yellow-200 text-yellow-900 text-sm flex items-center gap-2">Selected date is closed. Deleting sales for this date is disabled.
 </div>
 )}
 <div className="filter-toolbar p-3 sm:p-4 rounded-xl bg-gradient-to-r from-indigo-100 to-purple-100 dark:from-indigo-950/40 dark:to-purple-950/40 border-2 border-indigo-300 dark:border-indigo-800">
  <div className="filter-actions flex flex-wrap gap-2">
    <button type="button" onClick={openPrintPreview} className="ui-btn ui-btn-print">Print</button>
    <button type="button" onClick={exportPDF} className="ui-btn ui-btn-pdf">PDF</button>
    <button type="button" onClick={exportCSV} className="ui-btn ui-btn-csv">CSV</button>
  </div>
  <div className="filter-field min-w-0">
    <DatePicker label="From" value={fromDate} onChange={v => { setFromDate(v); setPage(1); }} className="w-full" />
  </div>
  <div className="filter-field min-w-0">
    <DatePicker label="To" value={toDate} onChange={v => { setToDate(v); setPage(1); }} className="w-full" />
  </div>
  <div className="filter-select min-w-0">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Mode</label>
    <select value={paymentFilter} onChange={e => { setPaymentFilter(e.target.value); setPage(1); }} className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500">
      <option value="">All Modes</option>
      <option value="cash">Cash</option>
      <option value="card">Card</option>
      <option value="bank">Bank</option>
      <option value="foodpanda">Foodpanda</option>
      <option value="staff">Staff food</option>
    </select>
  </div>
  <div className="filter-select min-w-0">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Order Type</label>
    <select value={orderTypeFilter} onChange={e => { setOrderTypeFilter(e.target.value); setPage(1); }} className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500">
      <option value="">All Order Types</option>
      <option value="Dine-in">Dine-in</option>
      <option value="Take-away">Take-away</option>
      <option value="Delivery">Delivery</option>
      <option value="Foodpanda">Foodpanda</option>
    </select>
  </div>
  <div className="filter-select min-w-0">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Waiter</label>
    <select value={waiterFilter} onChange={e => { setWaiterFilter(e.target.value); setPage(1); }} className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500">
      <option value="">All Waiters</option>
      {(state.staff||[]).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  </div>
  <div className="filter-select min-w-0">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300">Rider</label>
    <select value={riderFilter} onChange={e => { setRiderFilter(e.target.value); setPage(1); }} className="w-full px-3 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500">
      <option value="">All Riders</option>
      {(state.riders||[]).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
    </select>
  </div>
  <div className="filter-search min-w-0 flex-1 basis-full sm:basis-auto">
    <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300 sm:sr-only">Search</label>
    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className="w-full px-4 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500" />
  </div>
 </div><div className="border-2 border-indigo-300 dark:border-indigo-800 rounded-xl overflow-x-auto shadow-sm"><table className="min-w-full text-sm"><thead className="bg-gradient-to-r from-gray-100 to-gray-50 dark:from-gray-800 dark:to-gray-900"><tr><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Date</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Bill Number</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Customer</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Order Type</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Table</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Waiter</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Rider</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Sale Amount</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Delivery Charges</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Waiter Tip</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Net Amount</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Payment Mode</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Status</th><th className="text-left p-3 font-semibold text-gray-700 dark:text-gray-300">Delivery Date</th><th className="text-center p-3 font-semibold text-gray-700 dark:text-gray-300">Actions</th></tr></thead><tbody>
 {paginatedRows.map(r => (
 <tr key={r.id} className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"><td className="p-3 text-gray-700 dark:text-gray-300 whitespace-nowrap">{r.dateTime || r.date}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.billNo}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.customer}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.orderType}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.tableNo}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.waiterName}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.riderName}</td><td className="p-3 text-gray-700 dark:text-gray-300">PKR {Number(r.saleTotal).toLocaleString()}</td><td className="p-3 text-gray-700 dark:text-gray-300">{Number(r.deliveryAmt || 0) > 0 ? `PKR ${Number(r.deliveryAmt).toLocaleString()}` : '—'}</td><td className="p-3 text-gray-700 dark:text-gray-300">{Number(r.tipAmount || 0) > 0 ? `PKR ${Number(r.tipAmount).toLocaleString()}` : '—'}</td><td className="p-3 text-gray-700 dark:text-gray-300">PKR {Number(r.netAmount).toLocaleString()}</td><td className="p-3 text-gray-600 dark:text-gray-400">{r.paymentMethod}</td><td className="p-3"><span className={`px-2 py-1 rounded-full text-xs font-medium ${r.status === 'Returned' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'}`}>{r.status}</span></td><td className="p-3 text-gray-600 dark:text-gray-400">{r.deliveryDate}</td> <td className="p-3 text-center"><div className="flex items-center justify-center gap-2"><button onClick={() => setViewSale(r)} className="px-2 py-1 text-xs rounded bg-indigo-500 text-white hover:bg-indigo-600" title="View Order Details">View</button><button onClick={() => reprintSale(r)} className="px-2 py-1 text-xs rounded bg-blue-500 text-white hover:bg-blue-600" title="Reprint Receipt">Print</button>{canDeleteSale && (<button onClick={() => {
 if (closedDates.has(r.date)) return
 setDeleteTarget({ id: r.id, date: r.date, billNo: r.billNo })
 setDeleteKey('')
 setDeleteErr('')
 setDeleteOpen(true)
 }} disabled={closedDates.has(r.date)} className="px-2 py-1 text-xs rounded bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-50">Delete</button>)}</div></td></tr>
 ))}
 {!rows.length && (
 <tr><td colSpan={15} className="p-8 text-center text-gray-500 dark:text-gray-400"><div className="text-4xl mb-2"></div><div>No sales found</div></td></tr>
 )}
 </tbody>
 {rows.length > 0 && (
 <tfoot>
  <tr className="border-t-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/40 font-bold">
   <td className="p-3 text-gray-800 dark:text-gray-100" colSpan={7}>Total ({rows.length})</td>
   <td className="p-3 text-gray-900 dark:text-gray-100 whitespace-nowrap">PKR {Number(columnTotals.saleTotal).toLocaleString()}</td>
   <td className="p-3 text-gray-900 dark:text-gray-100 whitespace-nowrap">PKR {Number(columnTotals.deliveryAmt).toLocaleString()}</td>
   <td className="p-3 text-gray-900 dark:text-gray-100 whitespace-nowrap">PKR {Number(columnTotals.tipAmount).toLocaleString()}</td>
   <td className="p-3 text-gray-900 dark:text-gray-100 whitespace-nowrap">PKR {Number(columnTotals.netAmount).toLocaleString()}</td>
   <td className="p-3" colSpan={4} />
  </tr>
 </tfoot>
 )}
 </table></div>

 {/* Pagination controls */}
 <Pagination page={page} pages={pages} total={rows.length} limit={limit} onLimitChange={n=>{ setLimit(n); setJump(1) }} onPageChange={setPage} />

 {drawerOpen && selected && (
 <><div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40" onClick={() => setDrawerOpen(false)} /><div className="fixed right-0 top-0 h-full w-full max-w-md z-50 bg-gradient-to-br from-white to-gray-50 dark:from-gray-900 dark:to-gray-950 shadow-2xl flex flex-col border-l-4 border-indigo-500"><div className="p-4 border-b border-indigo-200 dark:border-indigo-800 flex items-center justify-between bg-gradient-to-r from-indigo-100 to-indigo-50 dark:from-indigo-950/30 dark:to-gray-900"><div className="font-bold text-lg text-indigo-900 dark:text-indigo-100 flex items-center gap-2"><span></span> Bill {selected.billNo ? `BILL-${selected.billNo}` : ''}
 </div><button onClick={() => setDrawerOpen(false)} className="px-3 py-1.5 text-sm rounded-lg border-2 border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all">Close</button></div><div className="p-4 space-y-4 overflow-auto"><div className="p-3 rounded-xl bg-gradient-to-r from-blue-50 to-blue-100/50 dark:from-blue-950/30 dark:to-blue-900/20 border border-blue-200 dark:border-blue-800"><div className="text-sm text-gray-600 dark:text-gray-400 mb-1"> Date</div><div className="font-semibold text-gray-900 dark:text-gray-100">{selected.dateTime || selected.date}</div></div><div className="grid grid-cols-2 gap-3"><div className="p-3 rounded-xl bg-gradient-to-r from-purple-50 to-purple-100/50 dark:from-purple-950/30 dark:to-purple-900/20 border border-purple-200 dark:border-purple-800"><div className="text-sm text-gray-600 dark:text-gray-400 mb-1"> Sold By</div><div className="font-semibold text-gray-900 dark:text-gray-100">{selected.soldBy || '-'}</div></div><div className="p-3 rounded-xl bg-gradient-to-r from-emerald-50 to-emerald-100/50 dark:from-emerald-950/30 dark:to-emerald-900/20 border border-emerald-200 dark:border-emerald-800"><div className="text-sm text-gray-600 dark:text-gray-400 mb-1"> Customer</div><div className="font-semibold text-gray-900 dark:text-gray-100">{selected.customer || '-'}</div></div></div><div className="p-3 rounded-xl bg-gradient-to-r from-amber-50 to-amber-100/50 dark:from-amber-950/30 dark:to-amber-900/20 border border-amber-200 dark:border-amber-800"><div className="text-sm text-gray-600 dark:text-gray-400 mb-1"> Order Type</div><div className="grid grid-cols-2 gap-2 text-sm"><div>Date & Time : {format(new Date(), 'd-M-yyyy h:mm a')}</div></div></div>
 {selected.orderType === 'Dine-in' && (
 <div className="text-sm text-gray-600">Table / Waiter: <span className="text-gray-900 dark:text-gray-100 font-medium">{`${selected.tableNo || '-'} • ${selected.waiter || '-'}`}</span></div>
 )}
 {selected.orderType === 'Delivery' && (
 <div className="text-sm text-gray-600">Rider: <span className="text-gray-900 dark:text-gray-100 font-medium">{(state.riders||[]).find(r=>r.id===selected.riderId)?.name || '-'}</span></div>
 )}
 {selected.orderType === 'Take-away' && (
 <div className="text-sm text-gray-600">Take-away Customer: <span className="text-gray-900 dark:text-gray-100 font-medium">{selected.customer || '-'}</span></div>
 )}
 <div><div className="font-medium mb-2">Items</div><table className="w-full text-sm border"><thead className="bg-gray-50 dark:bg-gray-800"><tr><th className="p-2 text-left">Item</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Rate</th><th className="p-2 text-right">Amount</th></tr></thead><tbody>
 {selected.items.map((it, i) => {
 const m = state.menu.find(mm => mm.id === it.itemId)
 const rate = m?.price || 0
 const amount = rate * it.qty
 return (
 <tr key={i} className="border-t"><td className="p-2">{m?.name || 'Item'}</td><td className="p-2 text-right">{it.qty}</td><td className="p-2 text-right">{rate.toLocaleString()}</td><td className="p-2 text-right">{amount.toLocaleString()}</td></tr>
 )
 })}
 </tbody></table></div><div className="flex justify-end gap-6 text-sm"><div>Discount: <span className="font-medium">{Number(selected.discount||0).toLocaleString()}</span></div><div>Total: <span className="font-medium">{Number(selected.total||0).toLocaleString()}</span></div><div>Net: <span className="font-semibold">{Math.max(0, Number(selected.total||0) - Number(selected.discount||0)).toLocaleString()}</span></div></div></div></div></>
 )}
 {/* Order view dialog */}
 <OrderViewDialog
 open={!!viewSale}
 sale={viewSale}
 API={(typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'}
 token={token}
 menu={state.menu || []}
 onClose={() => setViewSale(null)}
 />

 {/* Delete Sale Modal (admin only) */}
 {canDeleteSale && deleteOpen && (
 <><div className="fixed inset-0 bg-black/40 z-50" onClick={() => { if (!deleteBusy) setDeleteOpen(false) }} /><div className="fixed inset-0 z-50 flex items-center justify-center"><div className="w-full max-w-md bg-white dark:bg-gray-900 border rounded shadow-xl p-4"><div className="text-lg font-semibold mb-1">Delete Sale</div><div className="text-sm text-gray-600 mb-3">This will restore inventory. Bill: <span className="font-medium">{deleteTarget?.billNo || '-'}</span></div><label className="block text-sm"><span>Sale Delete Key</span><input
 type="password"
 value={deleteKey}
 onChange={e=>setDeleteKey(e.target.value)}
 onKeyDown={e=>{ if(e.key==='Enter' && deleteKey && !deleteBusy) handleConfirmDelete() }}
 className="mt-1 w-full px-3 py-2 border rounded bg-white text-gray-900"
 placeholder="Enter key"
 autoFocus
 /></label>
 {deleteErr && <div className="mt-2 text-sm text-red-600">{deleteErr}</div>}
 <div className="mt-4 flex justify-end gap-2"><button disabled={deleteBusy} onClick={()=>setDeleteOpen(false)} className="px-3 py-2 border rounded">Cancel</button><button disabled={!deleteKey || deleteBusy} onClick={handleConfirmDelete} className="px-3 py-2 rounded bg-rose-600 text-white disabled:opacity-50">{deleteBusy ? 'Deleting…' : 'Delete'}</button></div></div></div></>
 )}
 </div>
 )
}
