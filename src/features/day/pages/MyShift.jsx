import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import {
  RefreshCw, Wallet, Moon, ArrowLeftRight, Receipt,
  TrendingUp, ArrowDownLeft,
  Printer, FileText, ClipboardList, CreditCard, Landmark, Bike, Users, ShoppingBag, HandCoins, Truck,
} from 'lucide-react'
import { useAuth } from '@/state/AuthContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { useBusinessDateValue } from '@/hooks/useBusinessDateFilter.js'
import DatePicker from '@shared/components/DatePicker.jsx'
import PageHero from '@shared/components/UiPageHero.jsx'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport } from '@shared/utils/reportDoc.js'
import { THERMAL_SLIP_CSS, PROFESSIONAL_SLIP_CSS, openSlipPreviewDialog, printSaleReceiptUtil } from '@features/sales/utils/printUtils.js'
import OrderViewDialog from '@features/sales/components/OrderViewDialog.jsx'
import { recordDateTime } from '@shared/utils/dateUtils.js'
import { formatSalePaymentMode } from '@shared/utils/saleTenders.js'

function api() {
  return (typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000'
}

function money(n) {
  return Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function timeLabel(iso) {
  if (!iso) return '—'
  try {
    return format(new Date(iso), 'h:mm a')
  } catch {
    return String(iso).slice(11, 16) || '—'
  }
}

function StatCard({ title, value, icon: Icon, iconColor = 'bg-blue-500' }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-body)]">{title}</span>
          <div className="truncate text-xl sm:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] tabular-nums">{value}</div>
        </div>
        <div className={`grid h-11 w-11 sm:h-12 sm:w-12 shrink-0 place-items-center rounded-xl ${iconColor} text-white shadow-md`}>
          <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
      </div>
    </div>
  )
}

/** Responsive detail table. */
function SectionTable({ title, icon: Icon, headers, rows, footer, emptyText }) {
  const hasRows = Array.isArray(rows) && rows.length > 0
  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-4 sm:p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2 font-semibold text-[var(--color-text-primary)]">
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-blue-500" /> : null}
        <span className="truncate">{title}</span>
        <span className="ml-auto shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {hasRows ? rows.length : 0}
        </span>
      </div>
      {!hasRows ? (
        <div className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-500 dark:border-slate-700">
          {emptyText || 'No entries'}
        </div>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-300">
              <tr>
                {headers.map(h => (
                  <th
                    key={h.key || h.label}
                    className={`px-3 py-2.5 break-words whitespace-normal align-top ${h.align === 'r' ? 'text-right' : 'text-left'}`}
                    style={h.width ? { width: h.width } : undefined}
                  >
                    {h.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((cells, i) => (
                <tr key={i} className="border-t border-slate-100 dark:border-slate-800">
                  {cells.map((c, j) => (
                    <td
                      key={j}
                      className={`px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-100 break-words whitespace-normal align-top ${
                        c?.align === 'r' ? 'text-right tabular-nums' : ''
                      }`}
                      title={typeof (c?.v ?? c) === 'string' ? (c?.v ?? c) : undefined}
                    >
                      {c?.node ?? c?.v ?? c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {footer ? (
              <tfoot>
                <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50">
                  {footer.map((c, j) => (
                    <td
                      key={j}
                      className={`px-3 py-2.5 font-bold text-slate-900 dark:text-slate-100 break-words whitespace-normal ${
                        c?.align === 'r' ? 'text-right tabular-nums' : ''
                      }`}
                    >
                      {c?.v ?? c}
                    </td>
                  ))}
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
    </div>
  )
}

const SALE_HEADERS = [
  { key: 'date', label: 'Date' },
  { key: 'bill', label: 'Bill Number' },
  { key: 'cust', label: 'Customer' },
  { key: 'ot', label: 'Order Type' },
  { key: 'table', label: 'Table' },
  { key: 'waiter', label: 'Waiter' },
  { key: 'rider', label: 'Rider' },
  { key: 'saleTotal', label: 'Sale Total', align: 'r' },
  { key: 'delivery', label: 'Delivery Charges', align: 'r' },
  { key: 'tip', label: 'Waiter Tip', align: 'r' },
  { key: 'net', label: 'Net Amount', align: 'r' },
  { key: 'pm', label: 'Payment Mode' },
  { key: 'status', label: 'Status' },
  { key: 'dd', label: 'Delivery Date' },
  { key: 'actions', label: 'Actions' },
]

function billLabel(r, fallbackDate) {
  if (r?.tokenNo) return `${r.date || fallbackDate || ''}_${r.tokenNo}`
  if (r?.billNo) return String(r.billNo).startsWith('BILL-') ? r.billNo : `BILL-${r.billNo}`
  return '—'
}

function mapSaleRows(list, { date, staff = [], onView, onPrint } = {}) {
  return (list || []).map(r => {
    const orderType = r.orderType || '—'
    const waiter = orderType === 'Dine-in'
      ? (r.waiterName
        || (r.waiterId ? (staff.find(s => String(s.id) === String(r.waiterId))?.name || '') : '')
        || '—')
      : '—'
    const rider = orderType === 'Delivery' ? (r.riderName || '—') : '—'
    const table = orderType === 'Dine-in' ? (r.tableNo || '—') : '—'
    return [
      recordDateTime(r) || r.date || date || timeLabel(r.at),
      billLabel(r, date),
      r.customer || '—',
      orderType,
      table,
      waiter,
      rider,
      { v: `PKR ${money(r.saleTotal ?? r.total)}`, align: 'r' },
      { v: Number(r.deliveryAmt || 0) > 0 ? `PKR ${money(r.deliveryAmt)}` : '—', align: 'r' },
      { v: Number(r.tipAmount || 0) > 0 ? `PKR ${money(r.tipAmount)}` : '—', align: 'r' },
      { v: `PKR ${money(r.netAmount ?? r.total)}`, align: 'r' },
      r.paymentMethod || '—',
      {
        v: r.status || 'Paid',
        node: (
          <span className="px-2 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300">
            {r.status || 'Paid'}
          </span>
        ),
      },
      r.deliveryDate || r.date || date || '—',
      {
        v: 'View / Print',
        node: (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onView?.(r)}
              className="px-2 py-1 text-xs rounded bg-indigo-500 text-white hover:bg-indigo-600"
              title="View Order Details"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => onPrint?.(r)}
              className="px-2 py-1 text-xs rounded bg-emerald-500 text-white hover:bg-emerald-600"
              title="Print receipt"
            >
              Print
            </button>
          </div>
        ),
      },
    ]
  })
}

function saleFooter(list) {
  const saleTotal = (list || []).reduce((s, r) => s + Number((r.saleTotal ?? r.total) || 0), 0)
  const deliveryTotal = (list || []).reduce((s, r) => s + Number(r.deliveryAmt || 0), 0)
  const tipTotal = (list || []).reduce((s, r) => s + Number(r.tipAmount || 0), 0)
  const netTotal = (list || []).reduce((s, r) => s + Number((r.netAmount ?? r.total) || 0), 0)
  return [
    { v: 'Total' },
    '', '', '', '', '', '',
    { v: `PKR ${money(saleTotal)}`, align: 'r' },
    { v: deliveryTotal > 0 ? `PKR ${money(deliveryTotal)}` : '—', align: 'r' },
    { v: tipTotal > 0 ? `PKR ${money(tipTotal)}` : '—', align: 'r' },
    { v: `PKR ${money(netTotal)}`, align: 'r' },
    '', '', '', '',
  ]
}

export default function MyShift() {
  const { token, user } = useAuth()
  const { businessDate, state } = useData()
  const [date, setDate] = useBusinessDateValue()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [viewSale, setViewSale] = useState(null)
  const [printingId, setPrintingId] = useState('')
  const staff = state?.staff || []
  const menu = state?.menu || []
  const tablesList = Array.isArray(state?.tables) && state.tables.length
    ? state.tables
    : (Array.isArray(state?.settings?.tables) ? state.settings.tables : [])

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!token || !date) return
    if (!quiet) setLoading(true)
    try {
      const res = await fetch(`${api()}/api/my-shift?date=${encodeURIComponent(date)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Failed to load day')
      setData(j)
    } catch (e) {
      if (!quiet) {
        toast.error(e.message || 'Could not load My Day')
        setData(null)
      }
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [token, date])

  useEffect(() => { load() }, [load])
  useLiveRefresh(() => load({ quiet: true }))

  const summary = data?.summary || {}
  const tables = data?.tables || {}
  const who = user?.name || user?.username || data?.user?.name || 'User'
  const company = state?.settings?.companyName || 'Restaurant POS'

  // Exactly 8 cards → 2 rows × 4 (Pay In/Out combined)
  const widgets = useMemo(() => ([
    { title: 'Cash opening', value: `PKR ${money(summary.openingCash)}`, icon: Wallet, iconColor: 'bg-sky-500' },
    { title: 'Cash sales', value: `PKR ${money(summary.salesCash)}`, icon: Wallet, iconColor: 'bg-teal-500' },
    { title: 'Card sales', value: `PKR ${money(summary.salesCard)}`, icon: CreditCard, iconColor: 'bg-indigo-500' },
    { title: 'Bank sales', value: `PKR ${money(summary.salesBank)}`, icon: Landmark, iconColor: 'bg-blue-600' },
    { title: 'Foodpanda', value: `PKR ${money(summary.salesFoodpanda)}`, icon: Bike, iconColor: 'bg-pink-500' },
    { title: 'Staff', value: `PKR ${money(summary.salesStaff)}`, icon: Users, iconColor: 'bg-violet-500' },
    {
      title: 'Pay In / Out',
      value: `IN ${money(summary.payIn)} · OUT ${money(summary.payOut)}`,
      icon: ArrowLeftRight,
      iconColor: 'bg-cyan-600',
    },
    { title: 'Closing cash', value: `PKR ${money(summary.expectedDrawer)}`, icon: TrendingUp, iconColor: 'bg-slate-700' },
  ]), [summary])

  // Utilization row — also 4 across
  const chargeWidgets = useMemo(() => ([
    { title: 'Tips', value: `PKR ${money(summary.cashTips ?? summary.tips)}`, icon: HandCoins, iconColor: 'bg-rose-600' },
    { title: 'Charges', value: `PKR ${money(summary.deliveryCharges)}`, icon: Truck, iconColor: 'bg-orange-500' },
    { title: 'Expense cash', value: `PKR ${money(summary.expensesCash ?? summary.expenses)}`, icon: Receipt, iconColor: 'bg-amber-500' },
    {
      title: 'Cash utilized',
      value: `PKR ${money((Number(summary.cashTips ?? summary.tips) || 0) + (Number(summary.deliveryCharges) || 0) + (Number(summary.expensesCash ?? summary.expenses) || 0) + (Number(summary.payOut) || 0))}`,
      icon: TrendingUp,
      iconColor: 'bg-slate-600',
    },
  ]), [summary])

  const utilization = summary.utilization || {
    cashCollected: summary.cashCollected,
    tips: summary.tips,
    deliveryCharges: summary.deliveryCharges,
    cashExpenses: summary.expensesCash ?? summary.expenses,
    payOut: summary.payOut,
    remainingInDrawer: summary.expectedDrawer,
  }

  const onViewSale = useCallback((r) => {
    setViewSale({
      id: r.id,
      date: r.date || date,
      tokenNo: r.tokenNo,
      billNo: r.billNo,
      orderType: r.orderType,
      customer: r.customer,
      tableNo: r.tableNo,
      waiterId: r.waiterId,
      waiterName: r.waiterName,
      riderName: r.riderName,
      paymentMethod: r.paymentMethodRaw || r.paymentMethod,
      total: r.netAmount ?? r.total,
      totalAmount: r.netAmount ?? r.total,
      status: r.status || 'Paid',
    })
  }, [date])

  const onPrintSale = useCallback(async (r) => {
    if (!r?.id) {
      toast.error('Sale not found')
      return
    }
    if (printingId) return
    setPrintingId(String(r.id))
    try {
      const res = await fetch(`${api()}/api/sales/${encodeURIComponent(r.id)}/timeline`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to load sale')
      const sale = payload.sale || {}
      const orderType = sale.orderType || r.orderType || 'Take-away'
      const tableNo = sale.tableNo || r.tableNo || ''
      const tableObj = orderType === 'Dine-in' && tableNo
        ? tablesList.find(t => (t.name || t.label || t.code || String(t)) === tableNo)
        : null
      const lineTotal = (saleItem) => {
        if (typeof saleItem?.price === 'number') return Number(saleItem.price || 0) * Number(saleItem.qty || 0)
        const menuItem = (menu || []).find(m => String(m.id) === String(saleItem?.itemId))
        if (!menuItem) return 0
        return Number(menuItem.price || 0) * Number(saleItem.qty || 0)
      }
      printSaleReceiptUtil({
        state,
        items: Array.isArray(sale.items) ? sale.items : [],
        orderType,
        waiterId: sale.waiterId || r.waiterId || '',
        tableNo,
        floor: tableObj?.floor || '',
        paymentMethod: sale.paymentMethod || r.paymentMethodRaw || 'Cash',
        payments: Array.isArray(sale.payments) ? sale.payments : (Array.isArray(r.payments) ? r.payments : []),
        bankChannel: sale.bankChannel || '',
        bankLast4: sale.bankLast4 || '',
        bankRef: sale.bankRef || '',
        tipAmount: Number(sale.tipAmount || r.tipAmount || 0),
        deliveryAmt: Number(sale.deliveryAmt || sale.deliveryCharges || r.deliveryAmt || 0),
        staffId: sale.staffId || '',
        staffName: sale.staffName || '',
        staffSettlement: sale.staffSettlement || '',
        cashReceived: (() => {
          const tip = Math.max(0, Number(sale.tipAmount || r.tipAmount || 0))
          const stored = Math.max(0, Number(sale.cashReceived || 0))
          const bill = Math.max(0, Number(sale.total ?? sale.totalAmount ?? r.netAmount ?? 0))
          if (stored > 0) return stored
          return bill + tip
        })(),
        changeDue: sale.changeDue || 0,
        payRemarks: sale.payRemarks || '',
        lineTotal,
        tokenNo: sale.tokenNo || r.tokenNo || '',
        billNoOverride: sale.billNo || r.billNo || '',
        customer: sale.customer || { name: r.customer || '', address: '', phone: '' },
        itemsDiscount: sale.itemsDiscount || 0,
        billDiscount: sale.billDiscount || sale.discount || 0,
        taxAmt: sale.taxAmt || 0,
        serviceAmt: sale.serviceAmt || 0,
        createdAt: sale.createdAt || sale.date || null,
        autoPrint: false,
        previewInApp: true,
      })
    } catch (err) {
      console.error(err)
      toast.error(err?.message || 'Print failed')
    } finally {
      setPrintingId('')
    }
  }, [printingId, token, state, menu, tablesList])

  const sections = useMemo(() => {
    const openings = tables.openings || []
    const customerText = (c) => {
      if (!c) return ''
      if (typeof c === 'string') return c
      return c.name || c.phone || ''
    }
    const localSaleRows = (state?.sales || [])
      .filter(s => String(s?.date || '') === String(date))
      .map(s => ({
        id: String(s.id || s._id || ''),
        at: s.createdAt,
        date: s.date || date,
        tokenNo: s.tokenNo || '',
        billNo: s.billNo || '',
        customer: customerText(s.customer),
        orderType: s.orderType || '',
        tableNo: s.orderType === 'Dine-in' ? (s.tableNo || '') : '',
        waiterId: s.waiterId || '',
        waiterName: s.waiterName || s.waiter || '',
        riderName: s.riderName || s.rider || '',
        saleTotal: Number(s.subtotal || s.total || s.totalAmount || 0),
        netAmount: Number(s.total ?? s.totalAmount ?? 0),
        total: Number(s.total ?? s.totalAmount ?? 0),
        deliveryAmt: Number(s.deliveryAmt || s.deliveryCharges || 0),
        tipAmount: Number(s.tipAmount || 0),
        paymentMethod: formatSalePaymentMode(s),
        paymentMethodRaw: s.paymentMethod || 'cash',
        payments: Array.isArray(s.payments) ? s.payments : [],
        status: 'Paid',
        deliveryDate: s.deliveryDate || s.date || date,
      }))
    // Union API rows with local sales so a missed sync response still lists every bill
    const allSales = (() => {
      const byId = new Map()
      const apiRows = Array.isArray(tables.sales) && tables.sales.length
        ? tables.sales
        : [
            ...(tables.cashSales || []),
            ...(tables.cardSales || []),
            ...(tables.bankSales || []),
            ...(tables.foodpandaSales || []),
            ...(tables.staffSales || []),
          ]
      // Local first, API second — keep detailed payment labels if either side has them
      for (const r of [...localSaleRows, ...apiRows]) {
        const id = String(r?.id || '')
        if (!id) {
          byId.set(`tmp-${byId.size}`, r)
          continue
        }
        const prev = byId.get(id) || {}
        const merged = { ...prev, ...r }
        const prevLabel = String(prev.paymentMethod || '')
        const nextLabel = String(r.paymentMethod || '')
        // Prefer richer label (e.g. SPLIT (BANK … + CASH …) over raw "split")
        if (prevLabel.length > nextLabel.length) merged.paymentMethod = prevLabel
        if (!merged.paymentMethodRaw) merged.paymentMethodRaw = r.paymentMethodRaw || prev.paymentMethodRaw
        byId.set(id, merged)
      }
      return [...byId.values()].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
    })()
    const payIn = tables.payIn || []
    const payOut = tables.payOut || []
    const expenses = tables.expenses || []
    const saleOpts = { date, staff, onView: onViewSale, onPrint: onPrintSale }

    return [
      {
        key: 'openings',
        title: 'Cash Opening',
        icon: Wallet,
        headers: [
          { key: 't', label: 'Time', width: '16%' },
          { key: 'u', label: 'User', width: '24%' },
          { key: 'a', label: 'Opening cash', align: 'r', width: '28%' },
          { key: 'n', label: 'Note', width: '32%' },
        ],
        rows: openings.map(r => [
          timeLabel(r.at),
          r.userName || '—',
          { v: `PKR ${money(r.openingCash)}`, align: 'r' },
          r.note || '—',
        ]),
        footer: openings.length ? [
          { v: 'Total' },
          '',
          { v: `PKR ${money(openings.reduce((s, r) => s + Number(r.openingCash || 0), 0))}`, align: 'r' },
          '',
        ] : null,
      },
      {
        key: 'sales',
        title: 'Sales',
        icon: ShoppingBag,
        headers: SALE_HEADERS,
        rows: mapSaleRows(allSales, saleOpts),
        footer: allSales.length ? saleFooter(allSales) : null,
        alwaysShow: true,
      },
      {
        key: 'payIn',
        title: 'Pay In',
        icon: ArrowDownLeft,
        headers: [
          { key: 't', label: 'Time', width: '12%' },
          { key: 'c', label: 'Category', width: '22%' },
          { key: 'n', label: 'Note', width: '28%' },
          { key: 'u', label: 'User', width: '16%' },
          { key: 'a', label: 'Amount', align: 'r', width: '22%' },
        ],
        rows: payIn.map(r => [
          timeLabel(r.at),
          r.category || '—',
          r.note || '—',
          r.userName || '—',
          { v: `PKR ${money(r.amount)}`, align: 'r' },
        ]),
        footer: payIn.length ? [
          { v: 'Total' }, '', '', '',
          { v: `PKR ${money(payIn.reduce((s, r) => s + Number(r.amount || 0), 0))}`, align: 'r' },
        ] : null,
      },
      {
        key: 'payOut',
        title: 'Pay Out',
        icon: Receipt,
        headers: [
          { key: 't', label: 'Time', width: '12%' },
          { key: 'c', label: 'Category', width: '22%' },
          { key: 'n', label: 'Note', width: '28%' },
          { key: 'u', label: 'User', width: '16%' },
          { key: 'a', label: 'Amount', align: 'r', width: '22%' },
        ],
        rows: payOut.map(r => [
          timeLabel(r.at),
          r.category || '—',
          r.note || '—',
          r.userName || '—',
          { v: `PKR ${money(r.amount)}`, align: 'r' },
        ]),
        footer: payOut.length ? [
          { v: 'Total' }, '', '', '',
          { v: `PKR ${money(payOut.reduce((s, r) => s + Number(r.amount || 0), 0))}`, align: 'r' },
        ] : null,
      },
      {
        key: 'expenses',
        title: 'Expenses (cash + bank)',
        icon: Receipt,
        headers: [
          { key: 't', label: 'Time' },
          { key: 'c', label: 'Head' },
          { key: 'n', label: 'Description' },
          { key: 'acc', label: 'Account' },
          { key: 'st', label: 'Status' },
          { key: 'u', label: 'Added by' },
          { key: 'img', label: 'Image' },
          { key: 'a', label: 'Amount', align: 'r' },
        ],
        rows: expenses.map(r => [
          timeLabel(r.at),
          r.expenseHead || r.category || '—',
          r.description || r.note || '—',
          r.accountHead === 'bank' ? 'Bank' : 'Cash',
          {
            v: r.status === 'approved' ? 'Approved' : 'Pending',
            node: (
              <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${r.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {r.status === 'approved' ? 'Approved' : 'Pending'}
              </span>
            ),
          },
          r.userName || '—',
          {
            v: r.imageUrl ? 'Yes' : '—',
            node: r.imageUrl
              ? <img src={r.imageUrl} alt="" className="h-8 w-8 rounded object-cover border" />
              : '—',
          },
          { v: `PKR ${money(r.amount)}`, align: 'r' },
        ]),
        footer: expenses.length ? [
          { v: 'Total' }, '', '', '', '', '', '',
          { v: `PKR ${money(expenses.reduce((s, r) => s + Number(r.amount || 0), 0))}`, align: 'r' },
        ] : null,
        alwaysShow: true,
      },
    ].filter(s => s.alwaysShow || s.rows.length > 0)
  }, [tables, date, staff, onViewSale, onPrintSale, state?.sales])

  const printA4 = async () => {
    if (!data) { toast.error('Nothing to print'); return }
    try {
      const summaryItems = [
        { label: 'Cash opening', amount: `PKR ${money(summary.openingCash)}` },
        { label: 'Cash sales', amount: `PKR ${money(summary.salesCash)}` },
        { label: 'Card sales', amount: `PKR ${money(summary.salesCard)}` },
        { label: 'Bank sales', amount: `PKR ${money(summary.salesBank)}` },
        { label: 'Foodpanda', amount: `PKR ${money(summary.salesFoodpanda)}` },
        { label: 'Staff', amount: `PKR ${money(summary.salesStaff)}` },
        { label: 'Pay In', amount: `PKR ${money(summary.payIn)}` },
        { label: 'Pay Out', amount: `PKR ${money(summary.payOut)}` },
        { label: 'Tips', amount: `PKR ${money(summary.tips)}` },
        { label: 'Charges', amount: `PKR ${money(summary.deliveryCharges)}` },
        { label: 'Expense cash', amount: `PKR ${money(summary.expensesCash ?? summary.expenses)}` },
        { label: 'Closing cash', amount: `PKR ${money(summary.expectedDrawer)}` },
      ]

      const flattenCell = (c) => {
        if (c == null) return ''
        if (typeof c === 'object' && c.v != null) return c.align === 'r' ? { v: c.v, align: 'r' } : c.v
        if (typeof c === 'object' && c.node) return ''
        return c
      }
      let body = reportSummary(summaryItems)
      for (const sec of sections) {
        body += reportSec(`${sec.title} (${sec.rows.length})`)
        body += reportTable({
          headers: sec.headers.map(h => (h.align === 'r' ? { t: h.label, align: 'r' } : h.label)),
          numbered: true,
          rows: sec.rows.map(row => row.map(flattenCell)),
        })
      }

      const html = wrapReportDoc({
        settings: state?.settings || {},
        title: 'My Day Report',
        reportLabel: 'Day Activity',
        reportNo: `Rpt #: MD-${format(new Date(), 'yyyyMMdd-HHmm')}`,
        metaLeft: [
          ['User', who],
          ['Date', date],
          ['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')],
        ],
        metaRight: [
          ['Day status', data.dayClosed ? 'Closed' : data.dayOpen ? 'Open' : '—'],
          ['Detail tables', String(sections.length)],
        ],
        body,
      })
      await previewHtmlReport(html, `My-Day-${date}.pdf`)
    } catch {
      toast.error('A4 print failed')
    }
  }

  const printThermalSummary = () => {
    if (!data) { toast.error('Nothing to print'); return }
    const phone = state?.settings?.phone || state?.settings?.contact || ''
    const address = state?.settings?.address || ''
    const logo = state?.settings?.receiptLogo || state?.settings?.logo || state?.settings?.logoUrl || ''

    const row = (label, value) =>
      `<div class="kvrow"><span>${escapeHtml(label)}</span><span class="v">PKR ${money(value)}</span></div>`

    const html = `<!doctype html>
<html><head><meta charset="utf-8" /><title>My Day</title>
<style>${THERMAL_SLIP_CSS}${PROFESSIONAL_SLIP_CSS}
  .kvrow{display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px solid #e5e7eb;font-size:12px;font-weight:700}
  .kvrow .v{text-align:right}
  .big{font-size:14px;font-weight:900;border-top:1px solid #94a3b8;margin-top:4px;padding-top:6px}
  .sec{margin:8px 0 4px;font-size:11px;font-weight:900;letter-spacing:0.04em;text-transform:uppercase}
</style></head><body>
  <div class="brand">
    ${logo ? `<img src="${escapeHtml(logo)}" alt="logo" onerror="this.style.display='none'" />` : ''}
    <div class="brand-name">${escapeHtml(company)}</div>
    ${phone ? `<div class="brand-meta">Contact : ${escapeHtml(phone)}</div>` : ''}
    ${address ? `<div class="brand-meta">${escapeHtml(address)}</div>` : ''}
  </div>
  <div class="chip">My Day Summary</div>
  <div class="block">
    <table class="kvtable"><tbody>
      <tr><td>User</td><td class="val">${escapeHtml(who)}</td></tr>
      <tr><td>Date</td><td class="val">${escapeHtml(date)}</td></tr>
      <tr><td>Printed</td><td class="val">${escapeHtml(format(new Date(), 'yyyy-MM-dd h:mm a'))}</td></tr>
      <tr><td>Status</td><td class="val">${escapeHtml(data.dayClosed ? 'Closed' : data.dayOpen ? 'Open' : '—')}</td></tr>
    </tbody></table>
  </div>
  <div class="block">
    <div class="sec">Summary</div>
    ${row('Cash opening', summary.openingCash)}
    ${row('Cash sales', summary.salesCash)}
    ${row('Card sales', summary.salesCard)}
    ${row('Bank sales', summary.salesBank)}
    ${row('Foodpanda', summary.salesFoodpanda)}
    ${row('Staff', summary.salesStaff)}
    ${row('Pay In', summary.payIn)}
    ${row('Pay Out', summary.payOut)}
    ${row('Tips', summary.tips)}
    ${row('Charges', summary.deliveryCharges)}
    ${row('Expense cash', summary.expensesCash ?? summary.expenses)}
    <div class="kvrow big"><span>Closing cash</span><span class="v">PKR ${money(summary.expectedDrawer)}</span></div>
  </div>
  <div class="block">
    <div class="sec">Cash utilization</div>
    ${row('Cash in (opening + sales + pay in)', utilization.cashCollected)}
    ${row('→ Tips', utilization.tips)}
    ${row('→ Charges', utilization.deliveryCharges)}
    ${row('→ Expense cash', utilization.cashExpenses)}
    ${row('→ Pay Out', utilization.payOut)}
    <div class="kvrow big"><span>Left in drawer</span><span class="v">PKR ${money(utilization.remainingInDrawer)}</span></div>
  </div>
  <div class="endline">END OF DAY SUMMARY</div>
</body></html>`
    openSlipPreviewDialog({
      html,
      title: 'My Day · thermal',
      printType: 'bill',
    })
  }

  const heroBtn =
    'inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-bold uppercase tracking-wider transition-all active:scale-95'
  const heroBtnSolid = `${heroBtn} bg-white text-blue-700 shadow-lg hover:bg-blue-50 disabled:opacity-60`
  const heroBtnGhost = `${heroBtn} bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25`

  return (
    <div className="space-y-6 pb-10">
      <PageHero
        title="My Day"
        subtitle={`${who} · ${date}${data?.dayClosed ? ' · Day closed' : data?.dayOpen ? ' · Day open' : ''}`}
        icon={ClipboardList}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative z-20 h-9 w-[11.5rem] rounded-xl bg-white shadow-lg">
              <DatePicker value={date} onChange={v => { if (v) setDate(v) }} allowClear={false} className="h-full w-full gap-0" compact />
            </div>
            <button type="button" onClick={load} disabled={loading} className={heroBtnSolid}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={printA4} className={heroBtnGhost}>
              <Printer className="h-3.5 w-3.5" /> Print A4
            </button>
            <button type="button" onClick={printThermalSummary} className={heroBtnGhost}>
              <FileText className="h-3.5 w-3.5" /> Thermal
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Link to="/sales/cash-opening" className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100">
          <Wallet size={16} /> Day Opening
        </Link>
        <Link to="/sales/pay-in-out" className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-900 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-100">
          <ArrowLeftRight size={16} /> Pay In/Out
        </Link>
        <Link to="/sales/add-expense" className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <Receipt size={16} /> Add Expense
        </Link>
        <Link to="/sales/day-close" className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100">
          <Moon size={16} /> Day Closing
        </Link>
        <button
          type="button"
          onClick={printA4}
          className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
        >
          <Printer size={16} /> Print
        </button>
        <button
          type="button"
          onClick={printThermalSummary}
          className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <FileText size={16} /> Thermal
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {widgets.map(w => (
          <StatCard key={w.title} title={w.title} value={w.value} icon={w.icon} iconColor={w.iconColor} />
        ))}
      </div>

      <div>
        <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          Cash utilization · Tips / Charges / Expense cash
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {chargeWidgets.map(w => (
            <StatCard key={w.title} title={w.title} value={w.value} icon={w.icon} iconColor={w.iconColor} />
          ))}
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-slate-500">Loading day…</div>
      )}

      {!loading && sections.map(sec => (
        <SectionTable
          key={sec.key}
          title={sec.title}
          icon={sec.icon}
          headers={sec.headers}
          rows={sec.rows}
          footer={sec.footer}
          emptyText={
            sec.key === 'expenses'
              ? 'No expenses for this business date'
              : sec.key === 'sales'
                ? 'No sales for this date'
                : 'No entries'
          }
        />
      ))}

      {!loading && !sections.some(s => s.rows.length > 0) && !sections.some(s => s.alwaysShow) && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-12 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900">
          No detail entries for this day yet. Summary widgets above stay available whether the day is open or closed.
        </div>
      )}

      <OrderViewDialog
        open={!!viewSale}
        sale={viewSale}
        API={api()}
        token={token}
        menu={menu}
        onClose={() => setViewSale(null)}
      />
    </div>
  )
}
