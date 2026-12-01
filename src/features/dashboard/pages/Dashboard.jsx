import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { format } from 'date-fns'
import { toast } from 'react-hot-toast'
import {
  RefreshCw,
  ShoppingCart,
  CheckCircle2,
  Clock,
  Wallet,
  Printer,
  FileDown,
  FileSpreadsheet,
  BarChart3,
  Users,
  UserPlus,
  Droplets,
  Zap,
  HandCoins,
  ShoppingBag,
  Receipt,
  ArrowLeftRight,
  ArrowDownCircle,
  ArrowUpCircle,
  Banknote,
  ClipboardList,
} from 'lucide-react'
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts'
import { useAuth } from '@/state/AuthContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import { useBusinessDateValue } from '@/hooks/useBusinessDateFilter.js'
import DatePicker from '@shared/components/DatePicker.jsx'
import PageHero from '@shared/components/UiPageHero.jsx'
import { createLineTotal } from '@features/sales/utils/cartUtils.js'
import { formatTime12, recordDateTime } from '@shared/utils/dateUtils.js'
import { wrapReportDoc, reportSummary, reportSec, reportTable, previewHtmlReport, downloadHtmlReport } from '@shared/utils/reportDoc.js'
import { fmtNum as fmt, fmtMoney } from '@shared/utils/numberFormat.js'

const PIE_COLORS = ['#3b82f6', '#6366f1', '#0ea5e9', '#10b981', '#f59e0b']

const ORDER_STATUS_CHIP = {
  ordered: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  new: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  preparing: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  ready: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  completed: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  held: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300',
}
const ORDER_STATUS_LABEL = {
  ordered: 'Ordered',
  new: 'KOT Sent',
  preparing: 'Preparing',
  ready: 'Ready',
  completed: 'Kitchen Done',
  held: 'Held',
}

function num(v) {
  return Number(v || 0)
}

function customerKey(s) {
  const c = s.customer
  if (!c || typeof c !== 'object') return null
  if (c.id) return `id:${c.id}`
  if (c.phone) return `ph:${String(c.phone).trim()}`
  if (c.name) return `nm:${String(c.name).trim().toLowerCase()}`
  return null
}

function tsToDateStr(ts) {
  const n = Number(ts)
  if (!n) return ''
  try {
    return format(new Date(n), 'yyyy-MM-dd')
  } catch {
    return ''
  }
}

function saleCreatedMs(s) {
  const c = s.createdAt
  if (!c) return null
  if (typeof c === 'number') return c
  const t = new Date(c).getTime()
  return Number.isFinite(t) ? t : null
}

function heldTotal(h, lineTotal) {
  if (num(h.totalAmount) > 0) return num(h.totalAmount)
  const items = Array.isArray(h.items) ? h.items : []
  return items.reduce((a, it) => a + lineTotal(null, it), 0)
}

function durationBucket(minutes) {
  if (minutes == null || minutes < 0) return '60 + mins'
  if (minutes <= 15) return '15 mins'
  if (minutes <= 30) return '30 mins'
  if (minutes <= 45) return '45 mins'
  if (minutes <= 60) return '60 mins'
  return '60 + mins'
}

function saleTenderAmt(sale, methods) {
  const want = new Set((Array.isArray(methods) ? methods : [methods]).map(m => String(m).toLowerCase()))
  const pays = Array.isArray(sale?.payments) ? sale.payments.filter(p => Number(p?.amount || 0) > 0) : []
  if (pays.length) {
    return pays
      .filter(p => want.has(String(p.method || '').toLowerCase()))
      .reduce((a, p) => a + Number(p.amount || 0), 0)
  }
  const pm = String(sale?.paymentMethod || 'cash').toLowerCase()
  return want.has(pm) ? num(sale.total ?? sale.totalAmount) : 0
}

function paymentBucket(s) {
  const pm = String(s.paymentMethod || 'cash').toLowerCase()
  const ch = String(s.bankChannel || '').toLowerCase()
  if (pm === 'split' || (Array.isArray(s.payments) && s.payments.length > 1)) return 'split'
  if (pm === 'foodpanda' || pm === 'food_panda' || pm === 'food panda') return 'foodpanda'
  if (pm === 'cash') return 'cash'
  if (pm === 'card') return 'card'
  if (pm === 'bank') {
    if (ch === 'foodpanda' || ch === 'food_panda') return 'foodpanda'
    return 'bank'
  }
  return null
}

function StatCard({ title, value, icon: Icon, iconColor = 'bg-blue-500' }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 sm:p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[var(--color-text-body)]">{title}</span>
          <div className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--color-text-primary)] truncate">{value}</div>
        </div>
        <div className={`grid h-10 w-10 sm:h-12 sm:w-12 shrink-0 place-items-center rounded-xl ${iconColor} text-white shadow-md`}>
          <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
      </div>
      <div className="absolute -bottom-6 -right-6 h-16 w-16 rounded-full bg-slate-50 opacity-50 dark:bg-slate-800" />
    </div>
  )
}

function Panel({ title, icon: Icon, children, className = '' }) {
  return (
    <div className={`dash-panel rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-3 sm:p-5 shadow-sm overflow-hidden min-w-0 ${className}`}>
      <div className="mb-3 sm:mb-4 flex items-start sm:items-center gap-2 min-w-0">
        {Icon ? <Icon className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-blue-500 mt-0.5 sm:mt-0" /> : null}
        <h3 className="dash-panel-title min-w-0 break-words leading-snug tracking-tight text-[var(--color-text-primary)]">
          {title}
        </h3>
      </div>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export default function Dashboard() {
  const { state, businessDate, dispatch } = useData()
  const { token } = useAuth()
  const API = import.meta.env.VITE_API_BASE || 'http://localhost:5000'
  const companyName = state?.settings?.companyName || 'Restaurant POS'

  const [selectedDate, setSelectedDate] = useBusinessDateValue()
  const [refreshing, setRefreshing] = useState(false)
  const [attendanceRows, setAttendanceRows] = useState([])
  const [biometricByStaff, setBiometricByStaff] = useState(() => new Map())
  const [pieIndex, setPieIndex] = useState(0)
  // Sales fetched for the selected date (source of truth for dashboard filter)
  const [daySalesOverride, setDaySalesOverride] = useState(null)
  // Expenses for selected business date (approved + pending)
  const [dayExpenses, setDayExpenses] = useState(null)
  // Pay In / Out rows for selected business date
  const [dayPayInOuts, setDayPayInOuts] = useState(null)
  // Cash staff advances (issue, not sale-linked) for selected date
  const [dayStaffAdvances, setDayStaffAdvances] = useState(null)
  // Staff pay-later purchases for selected date
  const [dayStaffPurchases, setDayStaffPurchases] = useState(null)

  const lineTotal = useMemo(() => createLineTotal(state.settings?.modifiers || {}), [state.settings?.modifiers])

  const daySales = useMemo(() => {
    if (Array.isArray(daySalesOverride)) return daySalesOverride
    return (state.sales || []).filter(s => String(s.date) === String(selectedDate))
  }, [daySalesOverride, state.sales, selectedDate])

  const saleTokenSet = useMemo(() => {
    const set = new Set()
    daySales.forEach(s => {
      if (s.tokenNo) set.add(String(s.tokenNo))
    })
    return set
  }, [daySales])

  const pendingRecalls = useMemo(() => {
    const recalls = Array.isArray(state.recalls) ? state.recalls : []
    return recalls.filter(r => {
      const d = r.date || tsToDateStr(r.createdAt)
      if (d !== selectedDate) return false
      const tok = String(r.tokenNo || '')
      if (tok && saleTokenSet.has(tok)) return false
      return true
    })
  }, [state.recalls, selectedDate, saleTokenSet])

  const pendingHelds = useMemo(() => {
    const helds = Array.isArray(state.helds) ? state.helds : []
    return helds.filter(h => tsToDateStr(h.createdAt) === selectedDate)
  }, [state.helds, selectedDate])

  const completedCount = daySales.length
  const pendingCount = pendingRecalls.length + pendingHelds.length
  const totalOrders = completedCount + pendingCount

  // Open recalls + helds currently in progress (unpaid / not settled)
  const currentOrders = useMemo(() => {
    const recalls = (Array.isArray(state.recalls) ? state.recalls : [])
      .filter(r => {
        const tok = String(r.tokenNo || '')
        if (tok && saleTokenSet.has(tok)) return false
        return true
      })
      .map(r => ({
        kind: 'recall',
        id: String(r.id || r._id || ''),
        createdAt: Number(r.createdAt || 0),
        date: r.date || tsToDateStr(r.createdAt),
        tokenNo: r.tokenNo || '',
        orderType: r.orderType || '',
        tableNo: r.tableNo || '',
        waiterName: r.waiterName || '',
        customer: r.customer?.name || '',
        status: r.orderStatus || 'ordered',
        total: num(r.totalAmount),
      }))
    const helds = (Array.isArray(state.helds) ? state.helds : []).map(h => ({
      kind: 'held',
      id: String(h.id || h._id || ''),
      createdAt: Number(h.createdAt || 0),
      date: tsToDateStr(h.createdAt),
      tokenNo: h.tokenNo || '',
      orderType: h.orderType || '',
      tableNo: h.tableNo || '',
      waiterName: h.waiterName || '',
      customer: h.customer?.name || '',
      status: 'held',
      total: heldTotal(h, lineTotal),
    }))
    return [...recalls, ...helds].sort((a, b) => b.createdAt - a.createdAt)
  }, [state.recalls, state.helds, saleTokenSet, lineTotal])

  const customerStats = useMemo(() => {
    const beforeKeys = new Set()
    ;(state.sales || []).forEach(s => {
      if (s.date >= selectedDate) return
      const k = customerKey(s)
      if (k) beforeKeys.add(k)
    })
    const newKeys = new Set()
    const oldKeys = new Set()
    daySales.forEach(s => {
      const k = customerKey(s)
      if (!k) return
      if (beforeKeys.has(k)) oldKeys.add(k)
      else newKeys.add(k)
    })
    const identified = newKeys.size + oldKeys.size
    const newPct = identified ? (newKeys.size / identified) * 100 : 0
    const oldPct = identified ? (oldKeys.size / identified) * 100 : 0
    return { newCount: newKeys.size, oldCount: oldKeys.size, newPct, oldPct }
  }, [state.sales, daySales, selectedDate])

  const salesSummary = useMemo(() => {
    const transactions = daySales.length
    let total = 0
    let tipsFromSales = 0
    let deliveryFromSales = 0
    let discount = 0
    let grossSale = 0 // items before discount (excludes delivery / tips)
    let cashSales = 0
    let cardSales = 0
    let bankSales = 0
    let foodpandaSales = 0
    let staffFood = 0
    daySales.forEach(s => {
      const delivery = Math.max(0, num(s.deliveryAmt || s.deliveryCharges))
      const tip = Math.max(0, num(s.tipAmount))
      const disc = Math.max(0, num(s.billDiscount || s.discount || 0) + num(s.itemsDiscount || 0))
      const billTotal = num(s.total) // stored bill: items after discount + delivery
      const itemsAfterDisc = Math.max(0, billTotal - delivery)
      total += billTotal
      tipsFromSales += tip
      deliveryFromSales += delivery
      discount += disc
      // Gross sale = item prices before any discount
      grossSale += itemsAfterDisc + disc
      const isFp = (() => {
        const t = String(s.orderType || '').trim().toLowerCase()
        return t === 'foodpanda' || t === 'food panda' || t === 'drive-thru' || t === 'drivethru'
          || paymentBucket(s) === 'foodpanda'
      })()
      if (isFp) foodpandaSales += billTotal
      else {
        cashSales += saleTenderAmt(s, 'cash')
        cardSales += saleTenderAmt(s, 'card')
        bankSales += saleTenderAmt(s, ['bank', 'online'])
        staffFood += saleTenderAmt(s, 'staff')
      }
    })
    // Selected-date expenses only
    const dayExp = Array.isArray(dayExpenses)
      ? dayExpenses.filter(e => String(e.date) === String(selectedDate))
      : (state.expenses || []).filter(e => String(e.date) === String(selectedDate))
    const cashExpenses = dayExp
      .filter(e => String(e.accountHead || 'cash').toLowerCase() !== 'bank')
      .reduce((a, e) => a + num(e.amount), 0)
    const ioRows = (Array.isArray(dayPayInOuts) ? dayPayInOuts : (state.payInOuts || []))
      .filter(p => String(p.date) === String(selectedDate))
    const isTipCat = (cat) => /waiter\s*tip/i.test(cat) || /^tips?$/i.test(String(cat || '').trim())
    const isDelCat = (cat) => /delivery\s*charges?/i.test(cat) || /^delivery$/i.test(String(cat || '').trim())
    const tipPayOut = ioRows
      .filter(p => String(p.type || '').toUpperCase() === 'OUT' && isTipCat(p.category))
      .reduce((a, p) => a + num(p.amount), 0)
    const deliveryPayOut = ioRows
      .filter(p => String(p.type || '').toUpperCase() === 'OUT' && isDelCat(p.category))
      .reduce((a, p) => a + num(p.amount), 0)
    const tips = tipsFromSales > 0 ? tipsFromSales : tipPayOut
    const deliveryCharges = deliveryFromSales > 0 ? deliveryFromSales : deliveryPayOut
    const payIn = ioRows
      .filter(p => String(p.type || '').toUpperCase() === 'IN')
      .reduce((a, p) => a + num(p.amount), 0)
    const payOut = ioRows
      .filter(p => {
        if (String(p.type || '').toUpperCase() !== 'OUT') return false
        const cat = String(p.category || '')
        return !isTipCat(cat) && !isDelCat(cat)
      })
      .reduce((a, p) => a + num(p.amount), 0)
    const openingCash = (() => {
      const entry = (state.cashOpenings || []).find(e => String(e.date) === String(selectedDate))
      if (entry) return num(entry.openingCash)
      if (state.daybook?.date === selectedDate) return num(state.daybook?.openingCash)
      return 0
    })()
    // Cash advances only (exclude sale-linked staff-food advances)
    const advanceRows = Array.isArray(dayStaffAdvances)
      ? dayStaffAdvances
      : []
    const staffAdvances = advanceRows
      .filter(a => {
        if (String(a.date || '') !== String(selectedDate)) return false
        const t = String(a.type || 'issue')
        if (t !== 'issue') return false
        if (a.saleId) return false
        return true
      })
      .reduce((a, r) => a + num(r.amount), 0)
    // Net = total sales − cash deductions (pay out, cash expense, delivery, tips, staff advances)
    // Staff food is tracked separately and is not subtracted from net sales
    const netSales = total - payOut - cashExpenses - deliveryCharges - tips - staffAdvances
    const grossVsNet = total - netSales
    // Cash summary net = gross cash sales − discount − delivery − tips − advances − cash expense − pay out + pay in
    const cashNetSales = cashSales - discount - deliveryCharges - tips - staffAdvances - cashExpenses - payOut + payIn
    // Gross sales: net = (gross items − discount) + delivery + tips  (same idea as Sales History net amount)
    const grossNetSales = grossSale - discount + deliveryCharges + tips
    const billSize = transactions ? total / transactions : 0
    return {
      transactions,
      total,
      grossSale,
      billSize,
      cashSales,
      cardSales,
      bankSales,
      foodpandaSales,
      staffFood,
      staffAdvances,
      tips,
      deliveryCharges,
      discount,
      cashExpenses,
      openingCash,
      payIn,
      payOut,
      netSales,
      cashNetSales,
      grossNetSales,
      grossVsNet,
    }
  }, [daySales, state.expenses, dayExpenses, dayPayInOuts, state.payInOuts, state.cashOpenings, state.daybook, selectedDate, dayStaffAdvances])

  const recallStartByToken = useMemo(() => {
    const map = new Map()
    ;(state.recalls || []).forEach(r => {
      const d = r.date || tsToDateStr(r.createdAt)
      if (d !== selectedDate) return
      const tok = String(r.tokenNo || '')
      if (!tok) return
      const t = Number(r.createdAt || 0)
      if (!map.has(tok) || t < map.get(tok)) map.set(tok, t)
    })
    return map
  }, [state.recalls, selectedDate])

  const timeBuckets = useMemo(() => {
    const labels = ['15 mins', '30 mins', '45 mins', '60 mins', '60 + mins']
    const counts = Object.fromEntries(labels.map(l => [l, 0]))
    daySales.forEach(s => {
      const tok = String(s.tokenNo || '')
      const start = tok ? recallStartByToken.get(tok) : null
      const end = saleCreatedMs(s)
      let minutes = null
      if (start && end) minutes = Math.max(0, Math.floor((end - start) / 60000))
      const bucket = durationBucket(minutes)
      counts[bucket] = (counts[bucket] || 0) + 1
    })
    const rows = labels.map(label => ({ label, count: counts[label] || 0 }))
    const total = rows.reduce((a, r) => a + r.count, 0)
    const pieData = rows
      .filter(r => r.count > 0)
      .map(r => ({ name: r.label, value: r.count, pct: total ? Math.round((r.count / total) * 100) : 0 }))
    return { rows, total, pieData }
  }, [daySales, recallStartByToken])

  useEffect(() => {
    setPieIndex(0)
  }, [selectedDate, timeBuckets.pieData.length])

  const staffById = useMemo(() => {
    const m = new Map()
    for (const s of state.staff || []) {
      const id = String(s.id || s._id || '')
      if (id) m.set(id, s)
    }
    return m
  }, [state.staff])

  const staffAdvanceRows = useMemo(() => {
    const rows = Array.isArray(dayStaffAdvances) ? dayStaffAdvances : []
    return rows
      .filter(a => String(a.date || '') === String(selectedDate) && !a.saleId)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }, [dayStaffAdvances, selectedDate])

  const staffAdvanceTotal = useMemo(
    () => staffAdvanceRows
      .filter(r => String(r.type || 'issue') === 'issue')
      .reduce((a, r) => a + num(r.amount), 0),
    [staffAdvanceRows],
  )

  const staffPurchaseRows = useMemo(() => {
    const rows = Array.isArray(dayStaffPurchases) ? dayStaffPurchases : []
    return rows
      .filter(p => String(p.date || '') === String(selectedDate))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }, [dayStaffPurchases, selectedDate])

  const staffPurchaseTotal = useMemo(
    () => staffPurchaseRows.reduce((a, r) => a + num(r.amount), 0),
    [staffPurchaseRows],
  )

  const expenseRows = useMemo(() => {
    const rows = Array.isArray(dayExpenses)
      ? dayExpenses
      : (state.expenses || []).filter(e => String(e.date) === String(selectedDate))
    return [...rows]
      .filter(e => String(e.date) === String(selectedDate))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  }, [dayExpenses, state.expenses, selectedDate])

  const expensePanel = useMemo(() => {
    const approved = expenseRows.filter(e => String(e.status || '').toLowerCase() === 'approved')
    const pending = expenseRows.filter(e => String(e.status || '').toLowerCase() !== 'approved')
    const cash = expenseRows
      .filter(e => String(e.accountHead || 'cash').toLowerCase() !== 'bank')
      .reduce((a, e) => a + num(e.amount), 0)
    const bank = expenseRows
      .filter(e => String(e.accountHead || '').toLowerCase() === 'bank')
      .reduce((a, e) => a + num(e.amount), 0)
    return {
      rows: expenseRows,
      total: expenseRows.reduce((a, e) => a + num(e.amount), 0),
      cash,
      bank,
      approvedTotal: approved.reduce((a, e) => a + num(e.amount), 0),
      pendingTotal: pending.reduce((a, e) => a + num(e.amount), 0),
      approvedCount: approved.length,
      pendingCount: pending.length,
    }
  }, [expenseRows])

  const payInOutRows = useMemo(() => {
    const rows = Array.isArray(dayPayInOuts)
      ? dayPayInOuts
      : (state.payInOuts || []).filter(p => String(p.date) === String(selectedDate))
    return [...rows]
      .filter(p => String(p.date) === String(selectedDate))
      .sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')))
  }, [dayPayInOuts, state.payInOuts, selectedDate])

  const payInOutAnalysis = useMemo(() => {
    let payIn = 0
    let payOut = 0
    payInOutRows.forEach(p => {
      const amt = num(p.amount)
      if (String(p.type || '').toUpperCase() === 'IN') payIn += amt
      else payOut += amt
    })
    return { payIn, payOut, net: payIn - payOut, rows: payInOutRows, count: payInOutRows.length }
  }, [payInOutRows])

  const paymentRows = useMemo(() => {
    const buckets = { bank: 0, cash: 0, card: 0, foodpanda: 0, staff: 0 }
    daySales.forEach(s => {
      const isFp = (() => {
        const t = String(s.orderType || '').trim().toLowerCase()
        return t === 'foodpanda' || t === 'food panda' || t === 'drive-thru' || t === 'drivethru'
          || paymentBucket(s) === 'foodpanda'
      })()
      if (isFp) {
        buckets.foodpanda += num(s.total)
        return
      }
      const pays = Array.isArray(s.payments) ? s.payments.filter(p => Number(p?.amount || 0) > 0) : []
      if (pays.length > 1 || String(s.paymentMethod || '').toLowerCase() === 'split') {
        buckets.cash += saleTenderAmt(s, 'cash')
        buckets.card += saleTenderAmt(s, 'card')
        buckets.bank += saleTenderAmt(s, ['bank', 'online'])
        buckets.foodpanda += saleTenderAmt(s, ['foodpanda', 'food_panda', 'food panda'])
        buckets.staff += saleTenderAmt(s, 'staff')
        return
      }
      const pm = String(s.paymentMethod || 'cash').toLowerCase()
      if (pm === 'staff') {
        buckets.staff += num(s.total)
        return
      }
      const b = paymentBucket(s)
      if (!b || b === 'split') return
      if (buckets[b] != null) buckets[b] += num(s.total)
    })
    return [
      { type: 'Cash', amount: buckets.cash },
      { type: 'Card', amount: buckets.card },
      { type: 'Bank', amount: buckets.bank },
      { type: 'Foodpanda', amount: buckets.foodpanda },
      { type: 'Staff Food', amount: buckets.staff },
    ]
  }, [daySales])

  const paymentTotal = useMemo(
    () => paymentRows.reduce((a, r) => a + num(r.amount), 0),
    [paymentRows]
  )

  const authHeaders = useMemo(
    () => ({ ...(token ? { Authorization: `Bearer ${token}` } : {}) }),
    [token]
  )

  const hrRows = useMemo(() => {
    const staffById = Object.fromEntries((state.staff || []).map(s => [String(s.id), s]))
    const byPos = {}
    attendanceRows.forEach(rec => {
      const st = staffById[String(rec.staffId)]
      const pos = st?.position || rec.staffName || 'Staff'
      const status = String(rec.status || '')
      const present =
        status === 'Present' ||
        status === 'Late' ||
        (rec.checkIn && status !== 'Leave' && status !== 'Absent')
      if (!present) return
      byPos[pos] = (byPos[pos] || 0) + 1
    })
    return Object.entries(byPos)
      .map(([designation, present]) => ({ designation, present }))
      .sort((a, b) => a.designation.localeCompare(b.designation))
  }, [attendanceRows, state.staff])

  // Biometric enroll IDs live in mappings, not on the staff document
  useEffect(() => {
    if (!token) {
      setBiometricByStaff(new Map())
      return undefined
    }
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(`${API}/api/biometric/mappings`, {
          headers: authHeaders,
          cache: 'no-store',
        })
        if (!res.ok || cancelled) return
        const data = await res.json().catch(() => ({}))
        const items = Array.isArray(data?.items) ? data.items : []
        const map = new Map()
        for (const m of items) {
          if (!m || m.active === false || !m.staffId || !m.enrollId) continue
          map.set(String(m.staffId), String(m.enrollId).trim())
        }
        if (!cancelled) setBiometricByStaff(map)
      } catch {
        if (!cancelled) setBiometricByStaff(new Map())
      }
    })()
    return () => { cancelled = true }
  }, [token, API, authHeaders])

  const hrAttendanceTable = useMemo(() => {
    const staffList = (state.staff || []).filter(s => {
      if (s.status === 'inactive') return false
      if (s.joinDate && selectedDate && String(s.joinDate) > String(selectedDate)) return false
      return true
    })
    const byStaff = new Map((attendanceRows || []).map(r => [String(r.staffId), r]))
    const rows = staffList.map(st => {
      const r = byStaff.get(String(st.id))
      const biometricId = biometricByStaff.get(String(st.id)) || st?.biometricId || ''
      if (r) {
        return {
          id: r.id || r._id || `${r.staffId}-${r.date}`,
          staffName: r.staffName || st?.name || '—',
          branchName: st?.branchName || '',
          biometricId,
          position: st?.position || '—',
          status: r.status || '—',
          checkIn: r.checkIn || '',
          checkOut: r.checkOut || '',
          lateMinutes: Number(r.lateMinutes || 0),
          earlyOutMinutes: Number(r.earlyOutMinutes || 0),
        }
      }
      // Not marked → Absent (for widgets + table)
      return {
        id: `absent-${st.id}-${selectedDate}`,
        staffName: st.name || '—',
        branchName: st.branchName || '',
        biometricId,
        position: st.position || '—',
        status: 'Absent',
        checkIn: '',
        checkOut: '',
        lateMinutes: 0,
        earlyOutMinutes: 0,
      }
    }).sort((a, b) => String(a.staffName).localeCompare(String(b.staffName)))
    const stats = {
      present: rows.filter(r => r.status === 'Present' || r.status === 'Late').length,
      late: rows.filter(r => r.status === 'Late').length,
      leave: rows.filter(r => r.status === 'Leave').length,
      absent: rows.filter(r => r.status === 'Absent').length,
    }
    return { rows, stats }
  }, [attendanceRows, state.staff, selectedDate, biometricByStaff])

  const hrStatusClass = (status) => {
    switch (String(status || '')) {
      case 'Present': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
      case 'Late': return 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400'
      case 'Absent': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
      case 'Leave': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
      default: return 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-400'
    }
  }

  const refreshData = useCallback(async (opts = {}) => {
    const quiet = !!opts.quiet
    if (!token || !selectedDate) return
    setRefreshing(true)
    try {
      const month = selectedDate.slice(0, 7)
      const expenseParams = new URLSearchParams({
        from: selectedDate,
        to: selectedDate,
        page: '1',
        limit: '200',
      })
      const payIoParams = new URLSearchParams({
        from: selectedDate,
        to: selectedDate,
        limit: '200',
      })
      const [salesRes, recallsRes, heldsRes, attRes, bookingsRes, expensesRes, payIoRes, advancesRes, purchasesRes, dayCloseRes] = await Promise.all([
        fetch(`${API}/api/sales?from=${selectedDate}&to=${selectedDate}`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/recalls`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/helds`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/attendance?date=${encodeURIComponent(selectedDate)}`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/advance-bookings`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/expenses?${expenseParams}`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/pay-in-outs?${payIoParams}`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/staff-advances?month=${encodeURIComponent(month)}&type=issue`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/staff-purchases?date=${encodeURIComponent(selectedDate)}`, { headers: authHeaders, cache: 'no-store' }),
        fetch(`${API}/api/day-closes?from=${selectedDate}&to=${selectedDate}`, { headers: authHeaders, cache: 'no-store' }),
      ])

      const patch = {}
      if (salesRes.ok) {
        const rows = await salesRes.json()
        const fetched = (Array.isArray(rows) ? rows : []).map(s => ({ ...s, id: s.id || s._id }))
        setDaySalesOverride(fetched)
        // Replace that date's sales in global state; keep other dates
        const others = (state.sales || []).filter(s => String(s.date) !== String(selectedDate))
        patch.sales = [...fetched, ...others]
      }
      if (recallsRes.ok) {
        const data = await recallsRes.json()
        if (Array.isArray(data)) patch.recalls = data.map(r => ({ ...r, id: r.id || r._id }))
      }
      if (heldsRes.ok) {
        const data = await heldsRes.json()
        if (Array.isArray(data)) patch.helds = data.map(h => ({ ...h, id: h.id || h._id }))
      }
      if (Object.keys(patch).length) dispatch({ type: 'HYDRATE', payload: patch })

      if (attRes.ok) {
        const docs = await attRes.json()
        setAttendanceRows(Array.isArray(docs) ? docs : [])
      } else {
        const fallback = await fetch(`${API}/api/attendance?month=${encodeURIComponent(month)}`, { headers: authHeaders })
        if (fallback.ok) {
          const docs = await fallback.json()
          setAttendanceRows((Array.isArray(docs) ? docs : []).filter(d => d.date === selectedDate))
        } else setAttendanceRows([])
      }

      if (bookingsRes.ok) {
        const rows = await bookingsRes.json()
        dispatch({
          type: 'HYDRATE',
          payload: { advanceBookings: (rows || []).map(x => ({ ...x, id: x.id || x._id })) },
        })
      }

      if (expensesRes.ok) {
        const data = await expensesRes.json()
        const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data) ? data : []
        setDayExpenses(
          rows
            .map(x => ({ ...x, id: x.id || x._id }))
            .filter(e => String(e.date) === String(selectedDate)),
        )
      } else {
        setDayExpenses([])
      }

      if (payIoRes.ok) {
        const data = await payIoRes.json()
        const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data) ? data : []
        const mapped = rows.map(x => ({ ...x, id: x.id || x._id }))
        setDayPayInOuts(mapped)
        const others = (state.payInOuts || []).filter(p => String(p.date) !== String(selectedDate))
        dispatch({ type: 'HYDRATE', payload: { payInOuts: [...mapped, ...others] } })
      } else {
        setDayPayInOuts([])
      }

      if (advancesRes.ok) {
        const data = await advancesRes.json()
        const rows = Array.isArray(data) ? data : []
        setDayStaffAdvances(
          rows
            .map(x => ({ ...x, id: x.id || x._id }))
            .filter(a => String(a.date || '') === String(selectedDate)),
        )
      } else {
        setDayStaffAdvances([])
      }

      if (purchasesRes.ok) {
        const data = await purchasesRes.json()
        const rows = Array.isArray(data) ? data : []
        setDayStaffPurchases(
          rows
            .map(x => ({ ...x, id: x.id || x._id }))
            .filter(p => String(p.date || '') === String(selectedDate)),
        )
      } else {
        setDayStaffPurchases([])
      }

      if (dayCloseRes.ok) {
        const data = await dayCloseRes.json()
        const rows = Array.isArray(data?.rows) ? data.rows : Array.isArray(data) ? data : []
        const mapped = rows.map(x => ({ ...x, id: x.id || x._id }))
        const others = (state.dayCloses || []).filter(d => String(d.date) !== String(selectedDate))
        dispatch({ type: 'HYDRATE', payload: { dayCloses: [...mapped, ...others] } })
      }

      if (!quiet) toast.success('Dashboard refreshed')
    } catch {
      toast.error('Refresh failed')
    } finally {
      setRefreshing(false)
    }
  }, [API, authHeaders, dispatch, selectedDate, state.sales, state.payInOuts, state.dayCloses, token])

  useEffect(() => {
    setDaySalesOverride(null)
    setDayExpenses(null)
    setDayPayInOuts(null)
    setDayStaffAdvances(null)
    setDayStaffPurchases(null)
    refreshData({ quiet: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate])

  const dayCloseForDate = useMemo(() => {
    const rows = Array.isArray(state.dayCloses) ? state.dayCloses : []
    return rows.find(d => String(d?.date || '') === String(selectedDate)) || null
  }, [state.dayCloses, selectedDate])

  const meterReadings = useMemo(() => {
    const water = dayCloseForDate?.waterMeterReading
    const electricity = dayCloseForDate?.electricityMeterReading
    return {
      water: water != null && water !== '' ? Number(water) : null,
      electricity: electricity != null && electricity !== '' ? Number(electricity) : null,
      closed: Boolean(dayCloseForDate),
    }
  }, [dayCloseForDate])

  const meterLabel = (v, closed) => (
    v != null && !Number.isNaN(v) ? Number(v).toLocaleString() : (closed ? '—' : 'Not closed')
  )

  const exportPayload = useMemo(
    () => ({
      date: selectedDate,
      companyName,
      totalOrders,
      completedCount,
      pendingCount,
      saleTotal: salesSummary.total,
      waterMeter: meterLabel(meterReadings.water, meterReadings.closed),
      electricityMeter: meterLabel(meterReadings.electricity, meterReadings.closed),
      customers: customerStats,
      salesSummary,
      dayClose: dayCloseForDate,
      timeBuckets: timeBuckets.rows,
      paymentRows,
      paymentTotal,
      hrRows,
      hrAttendanceRows: hrAttendanceTable.rows,
      hrStats: hrAttendanceTable.stats,
    }),
    [
      selectedDate,
      companyName,
      totalOrders,
      completedCount,
      pendingCount,
      customerStats,
      salesSummary,
      dayCloseForDate,
      meterReadings,
      timeBuckets.rows,
      paymentRows,
      paymentTotal,
      hrRows,
      hrAttendanceTable,
    ]
  )

  const buildReportHtml = () => {
    const p = exportPayload
    const fileName = `Dashboard-${p.date}.pdf`
    const ss = p.salesSummary
    const dc = p.dayClose
    const body =
        reportSec('Overview') +
        reportSummary([
          { label: 'Total orders', amount: String(p.totalOrders) },
          { label: 'Completed', amount: String(p.completedCount) },
          { label: 'Pending', amount: String(p.pendingCount) },
          { label: 'Sale total', amount: `PKR ${fmt(p.saleTotal)}` },
          { label: 'Water meter', amount: String(p.waterMeter) },
          { label: 'Electricity meter', amount: String(p.electricityMeter) },
          { label: 'New customers', amount: String(p.customers.newCount) },
          { label: 'Customers', amount: String(p.customers.oldCount) },
        ]) +
        reportSec('Sales summary') +
        reportTable({
          headers: ['Gross sales', 'Opening cash', 'Cash sales', 'Card sales', 'Bank sales', 'Foodpanda', 'Staff food'],
          rows: [[
            fmt(ss.total),
            fmt(ss.openingCash),
            fmt(ss.cashSales),
            fmt(ss.cardSales),
            fmt(ss.bankSales),
            fmt(ss.foodpandaSales),
            fmt(ss.staffFood),
          ]],
        }) +
        reportTable({
          headers: ['Staff advances', 'Delivery', 'Tips', 'Pay In', 'Pay Out', 'Expense cash', 'Net sales'],
          rows: [[
            fmt(ss.staffAdvances),
            fmt(ss.deliveryCharges),
            fmt(ss.tips),
            fmt(ss.payIn),
            fmt(ss.payOut),
            fmt(ss.cashExpenses),
            fmt(ss.netSales),
          ]],
        }) +
        reportSec('Gross sales') +
        reportTable({
          headers: ['Gross sale', 'Discount', 'Delivery', 'Tips', 'Net sales'],
          rows: [[
            fmt(ss.grossSale),
            fmt(ss.discount),
            fmt(ss.deliveryCharges),
            fmt(ss.tips),
            fmt(ss.grossNetSales),
          ]],
        }) +
        reportSec('Cash summary') +
        reportTable({
          headers: ['Gross cash sales', 'Discount', 'Delivery charges', 'Tips', 'Advance', 'Cash expense', 'Pay In', 'Pay Out', 'Net cash'],
          rows: [[
            fmt(ss.cashSales),
            fmt(ss.discount),
            fmt(ss.deliveryCharges),
            fmt(ss.tips),
            fmt(ss.staffAdvances),
            fmt(ss.cashExpenses),
            fmt(ss.payIn),
            fmt(ss.payOut),
            fmt(ss.cashNetSales),
          ]],
        }) +
        reportSec('Day closing report') +
        (dc
          ? reportTable({
              headers: ['Cash handover', 'Handover name', 'Counted cash', 'Expected cash', 'Variance', 'Left at counter', 'Closed by', 'Note'],
              rows: [[
                fmt(dc.handovers),
                String(dc.handoverTo || '').trim() || '—',
                fmt(dc.countedCash),
                fmt(dc.expectedCash),
                fmt(dc.variance),
                fmt(dc.leftAtCounter),
                String(dc.userName || '').trim() || '—',
                String(dc.note || '').trim() || '—',
              ]],
            })
          : reportSummary([{ label: 'Status', amount: 'Day not closed' }])) +
        reportSec('Time analysis') +
        reportTable({
          headers: ['Minutes', 'Invoice count'],
          rows: p.timeBuckets.map(r => [r.label, String(r.count)]),
        }) +
        reportSec('Payment analysis') +
        reportTable({
          headers: ['Payment type', 'Amount'],
          rows: [
            ...p.paymentRows.map(r => [r.type, fmt(r.amount)]),
            ...(p.paymentRows.length ? [['Total', fmt(p.paymentTotal)]] : []),
          ],
          emptyText: 'No payment breakdown',
        }) +
        reportSec('HR information — by designation') +
        reportTable({
          headers: ['Staff designation', 'Present'],
          rows: p.hrRows.map(r => [r.designation, String(r.present)]),
          emptyText: 'No attendance for this date',
        }) +
        reportSec(`Daily attendance — ${p.date}`) +
        reportTable({
          headers: ['Staff', 'Biometric ID', 'Position', 'Status', 'Check In', 'Check Out', 'Late Min', 'Early Min'],
          numbered: true,
          rows: (p.hrAttendanceRows || []).map(r => [
            r.staffName,
            r.biometricId || '—',
            r.position,
            r.status,
            r.checkIn ? formatTime12(r.checkIn) : '—',
            r.checkOut ? formatTime12(r.checkOut) : '—',
            Number(r.lateMinutes || 0) > 0 ? String(r.lateMinutes) : '—',
            Number(r.earlyOutMinutes || 0) > 0 ? String(r.earlyOutMinutes) : '—',
          ]),
          emptyText: 'No attendance records for this date',
        })

    const html = wrapReportDoc({
      settings: state?.settings || {},
      title: 'POS Dashboard',
      reportLabel: 'Dashboard Summary',
      reportNo: `Rpt #: DB-${p.date}`,
      metaLeft: [['Generated', format(new Date(), 'yyyy-MM-dd h:mm a')], ['Business date', p.date]],
      metaRight: [['Branch', p.companyName]],
      body,
    })
    return { html, fileName }
  }

  const openPrint = async () => {
    try {
      const { html, fileName } = buildReportHtml()
      await previewHtmlReport(html, fileName)
      toast.success('Print preview opened')
    } catch {
      toast.error('Print preview failed')
    }
  }

  const exportPdf = async () => {
    try {
      const { html, fileName } = buildReportHtml()
      await downloadHtmlReport(html, fileName)
      toast.success('PDF downloaded')
    } catch {
      toast.error('PDF export failed')
    }
  }

  const exportCsv = () => {
    try {
      const p = exportPayload
      const lines = [
        ['Section', 'Field', 'Value'].join(','),
        ['KPI', 'Total Orders', p.totalOrders].map(v => `"${v}"`).join(','),
        ['KPI', 'Completed', p.completedCount].map(v => `"${v}"`).join(','),
        ['KPI', 'Pending', p.pendingCount].map(v => `"${v}"`).join(','),
        ['KPI', 'Sale Total', p.saleTotal].map(v => `"${v}"`).join(','),
        ['KPI', 'Water Meter', p.waterMeter].map(v => `"${v}"`).join(','),
        ['KPI', 'Electricity Meter', p.electricityMeter].map(v => `"${v}"`).join(','),
        ['KPI', 'New Customers', p.customers.newCount].map(v => `"${v}"`).join(','),
        ['KPI', 'Customers', p.customers.oldCount].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Gross sales', p.salesSummary.total].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Opening cash', p.salesSummary.openingCash].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Cash sales', p.salesSummary.cashSales].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Card sales', p.salesSummary.cardSales].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Bank sales', p.salesSummary.bankSales].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Foodpanda', p.salesSummary.foodpandaSales].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Staff food', p.salesSummary.staffFood].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Staff advances', p.salesSummary.staffAdvances].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Delivery', p.salesSummary.deliveryCharges].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Tips', p.salesSummary.tips].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Pay In', p.salesSummary.payIn].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Pay Out', p.salesSummary.payOut].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Expense cash', p.salesSummary.cashExpenses].map(v => `"${v}"`).join(','),
        ['Sales Summary', 'Net sales', p.salesSummary.netSales].map(v => `"${v}"`).join(','),
        ['Gross Sales', 'Gross sale', p.salesSummary.grossSale].map(v => `"${v}"`).join(','),
        ['Gross Sales', 'Discount', p.salesSummary.discount].map(v => `"${v}"`).join(','),
        ['Gross Sales', 'Delivery', p.salesSummary.deliveryCharges].map(v => `"${v}"`).join(','),
        ['Gross Sales', 'Tips', p.salesSummary.tips].map(v => `"${v}"`).join(','),
        ['Gross Sales', 'Net sales', p.salesSummary.grossNetSales].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Gross cash sales', p.salesSummary.cashSales].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Discount', p.salesSummary.discount].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Delivery charges', p.salesSummary.deliveryCharges].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Tips', p.salesSummary.tips].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Advance', p.salesSummary.staffAdvances].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Cash expense', p.salesSummary.cashExpenses].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Pay In', p.salesSummary.payIn].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Pay Out', p.salesSummary.payOut].map(v => `"${v}"`).join(','),
        ['Cash Summary', 'Net cash', p.salesSummary.cashNetSales].map(v => `"${v}"`).join(','),
        ...(p.dayClose ? [
          ['Day Closing', 'Cash handover', p.dayClose.handovers].map(v => `"${v}"`).join(','),
          ['Day Closing', 'Handover name', p.dayClose.handoverTo || ''].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','),
          ['Day Closing', 'Counted cash', p.dayClose.countedCash].map(v => `"${v}"`).join(','),
          ['Day Closing', 'Expected cash', p.dayClose.expectedCash].map(v => `"${v}"`).join(','),
          ['Day Closing', 'Variance', p.dayClose.variance].map(v => `"${v}"`).join(','),
          ['Day Closing', 'Left at counter', p.dayClose.leftAtCounter].map(v => `"${v}"`).join(','),
          ['Day Closing', 'Closed by', p.dayClose.userName || ''].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','),
          ['Day Closing', 'Note', p.dayClose.note || ''].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','),
        ] : [
          ['Day Closing', 'Status', 'Not closed'].map(v => `"${v}"`).join(','),
        ]),
        ...p.paymentRows.map(r => ['Payment', r.type, r.amount].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')),
        ...(p.paymentRows.length
          ? [['Payment', 'Total', p.paymentTotal].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')]
          : []),
        ...p.hrRows.map(r => ['HR', r.designation, r.present].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')),
        ...(p.hrAttendanceRows || []).map(r => ['Attendance', r.staffName, r.status, r.checkIn || '', r.checkOut || '', r.lateMinutes || 0, r.earlyOutMinutes || 0].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')),
      ]
      const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `dashboard_${p.date}.csv`
      a.click()
      URL.revokeObjectURL(url)
      toast.success('CSV exported')
    } catch {
      toast.error('CSV export failed')
    }
  }

  const activeSlice = timeBuckets.pieData[pieIndex] || timeBuckets.pieData[0]

  const topCards = [
    { title: 'Total Orders', value: String(totalOrders), icon: ShoppingCart, iconColor: 'bg-blue-500' },
    { title: 'Completed', value: String(completedCount), icon: CheckCircle2, iconColor: 'bg-emerald-500' },
    { title: 'Pending', value: String(pendingCount), icon: Clock, iconColor: 'bg-amber-500' },
    { title: 'Sale Total', value: `PKR ${fmt(salesSummary.total)}`, icon: Wallet, iconColor: 'bg-indigo-500' },
  ]

  const heroBtn =
    'inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-bold uppercase tracking-wider transition-all active:scale-95'
  const heroBtnSolid = `${heroBtn} bg-white text-blue-700 shadow-lg hover:bg-blue-50 disabled:opacity-60`
  const heroBtnGhost = `${heroBtn} bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25`

  return (
    <div className="space-y-4 sm:space-y-6 pb-10 min-w-0 max-w-full">
      <PageHero
        icon={BarChart3}
        title="Dashboard"
        subtitle={`POS overview · Business date ${selectedDate}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative z-20 h-9 w-[11.5rem] rounded-xl bg-white shadow-lg">
              <DatePicker
                value={selectedDate}
                onChange={v => {
                  if (!v) return
                  setSelectedDate(v)
                }}
                className="h-full w-full gap-0"
                compact
                allowClear={false}
              />
            </div>
            <button type="button" onClick={() => refreshData()} disabled={refreshing} className={heroBtnSolid}>
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" onClick={openPrint} className={heroBtnGhost}>
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button type="button" onClick={exportPdf} className={heroBtnGhost}>
              <FileDown className="h-3.5 w-3.5" /> PDF
            </button>
            <button type="button" onClick={exportCsv} className={heroBtnGhost}>
              <FileSpreadsheet className="h-3.5 w-3.5" /> CSV
            </button>
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {topCards.map(card => (
          <StatCard key={card.title} {...card} />
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Water Meter"
          value={meterReadings.water != null ? meterReadings.water.toLocaleString() : (meterReadings.closed ? '—' : 'Not closed')}
          icon={Droplets}
          iconColor="bg-sky-500"
        />
        <StatCard
          title="Electricity Meter"
          value={meterReadings.electricity != null ? meterReadings.electricity.toLocaleString() : (meterReadings.closed ? '—' : 'Not closed')}
          icon={Zap}
          iconColor="bg-amber-500"
        />
        <StatCard
          title="New Customers"
          value={String(customerStats.newCount)}
          icon={UserPlus}
          iconColor="bg-emerald-500"
        />
        <StatCard
          title="Customers"
          value={String(customerStats.oldCount)}
          icon={Users}
          iconColor="bg-blue-600"
        />
      </div>
      {!meterReadings.closed && (
        <div className="text-sm text-[var(--color-text-muted)] -mt-2">
          Meter readings are entered on{' '}
          <Link to="/sales/day-close" className="font-semibold text-sky-600 dark:text-sky-400 hover:underline">
            Day Closing
          </Link>{' '}
          before you close the day.
        </div>
      )}

      <Panel title="Gross Sales" icon={Receipt}>
        <div className="space-y-3">
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  {['Gross sale', 'Discount', 'Delivery', 'Tips', 'Net sales'].map(h => (
                    <th key={h} className="col-center">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="col-center col-num font-semibold text-emerald-700 dark:text-emerald-400">{fmtMoney(salesSummary.grossSale)}</td>
                  <td className="col-center col-num text-amber-700 dark:text-amber-400">{fmtMoney(salesSummary.discount)}</td>
                  <td className="col-center col-num text-orange-600 dark:text-orange-400">{fmtMoney(salesSummary.deliveryCharges)}</td>
                  <td className="col-center col-num text-rose-600 dark:text-rose-400">{fmtMoney(salesSummary.tips)}</td>
                  <td className="col-center col-num font-bold text-blue-700 dark:text-blue-300">{fmtMoney(salesSummary.grossNetSales)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">
            Net sales = gross sale − discount + delivery + tips.
          </p>
        </div>
      </Panel>

      <Panel title="Cash Summary" icon={Banknote}>
        <div className="space-y-3">
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  {['Gross cash sales', 'Discount', 'Delivery charges', 'Tips', 'Advance', 'Cash expense', 'Pay In', 'Pay Out', 'Net cash'].map(h => (
                    <th key={h} className="col-center">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="col-center col-num font-semibold text-emerald-700 dark:text-emerald-400">{fmtMoney(salesSummary.cashSales)}</td>
                  <td className="col-center col-num text-amber-700 dark:text-amber-400">{fmtMoney(salesSummary.discount)}</td>
                  <td className="col-center col-num text-orange-600 dark:text-orange-400">{fmtMoney(salesSummary.deliveryCharges)}</td>
                  <td className="col-center col-num text-rose-600 dark:text-rose-400">{fmtMoney(salesSummary.tips)}</td>
                  <td className="col-center col-num text-indigo-600 dark:text-indigo-400">{fmtMoney(salesSummary.staffAdvances)}</td>
                  <td className="col-center col-num text-fuchsia-600 dark:text-fuchsia-400">{fmtMoney(salesSummary.cashExpenses)}</td>
                  <td className="col-center col-num text-emerald-600 dark:text-emerald-400">{fmtMoney(salesSummary.payIn)}</td>
                  <td className="col-center col-num text-red-600 dark:text-red-400">{fmtMoney(salesSummary.payOut)}</td>
                  <td className="col-center col-num font-bold text-blue-700 dark:text-blue-300">{fmtMoney(salesSummary.cashNetSales)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">
            Net cash = gross cash sales − discount − delivery − tips − advance − cash expense − pay out + pay in.
          </p>
        </div>
      </Panel>

      <Panel title={`Day Closing Report · ${selectedDate}`} icon={ClipboardList}>
        {(() => {
          const dc = dayCloseForDate
          const closed = Boolean(dc)
          const moneyOrDash = (v) => (closed ? fmtMoney(v) : '—')
          const textOrDash = (v) => {
            const s = String(v || '').trim()
            return closed ? (s || '—') : '—'
          }
          return (
            <div className="space-y-3">
              <div className="table-scroll overflow-x-auto">
                <table className="dash-tbl">
                  <thead>
                    <tr>
                      {['Cash handover', 'Handover name', 'Counted cash', 'Expected cash', 'Variance', 'Left at counter', 'Closed by', 'Status', 'Note'].map(h => (
                        <th key={h} className="col-center">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="col-center col-num font-semibold text-emerald-700 dark:text-emerald-400">{moneyOrDash(dc?.handovers)}</td>
                      <td className="col-center col-wrap">{textOrDash(dc?.handoverTo)}</td>
                      <td className="col-center col-num">{moneyOrDash(dc?.countedCash)}</td>
                      <td className="col-center col-num">{moneyOrDash(dc?.expectedCash)}</td>
                      <td className={`col-center col-num font-semibold ${!closed ? '' : num(dc?.variance) === 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>{moneyOrDash(dc?.variance)}</td>
                      <td className="col-center col-num text-amber-700 dark:text-amber-400">{moneyOrDash(dc?.leftAtCounter)}</td>
                      <td className="col-center col-wrap">{textOrDash(dc?.userName)}</td>
                      <td className={`col-center font-semibold ${closed ? 'text-sky-700 dark:text-sky-300' : 'text-amber-700 dark:text-amber-400'}`}>{closed ? 'Closed' : 'Not closed'}</td>
                      <td className="col-center col-wrap">{closed ? (String(dc?.note || '').trim() || '—') : '—'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-[var(--color-text-muted)]">
                <Link to="/sales/day-close" className="font-semibold text-sky-600 dark:text-sky-400 hover:underline">Open Day Closing</Link>
                {!closed ? ` · Values appear after day close for ${selectedDate}` : null}
              </p>
            </div>
          )
        })()}
      </Panel>

      <Panel title={`Current Orders (${currentOrders.length})`} icon={Clock}>
        <div className="table-scroll overflow-x-auto">
          <table className="dash-tbl">
            <thead>
              <tr>
                <th className="col-center">Time</th>
                <th>Token</th>
                <th>Type</th>
                <th className="col-center">Table</th>
                <th>Waiter</th>
                <th>Customer</th>
                <th className="col-center">Status</th>
                <th className="col-num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {currentOrders.map(o => (
                <tr key={`${o.kind}-${o.id}`}>
                  <td className="col-center text-xs">
                    {o.createdAt ? format(new Date(o.createdAt), 'h:mm a') : '—'}
                    {o.date && o.date !== selectedDate ? (
                      <div className="text-[var(--color-text-muted)]">({o.date})</div>
                    ) : null}
                  </td>
                  <td className="font-semibold text-blue-600 dark:text-blue-400">{o.tokenNo || '—'}</td>
                  <td className="col-wrap">{o.orderType || '—'}</td>
                  <td className="col-center">{o.tableNo || '—'}</td>
                  <td className="col-wrap">{o.waiterName || '—'}</td>
                  <td className="col-wrap">{o.customer || '—'}</td>
                  <td className="col-center">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${ORDER_STATUS_CHIP[o.status] || ORDER_STATUS_CHIP.ordered}`}>
                      {ORDER_STATUS_LABEL[o.status] || o.status || 'Ordered'}
                    </span>
                  </td>
                  <td className="col-num font-semibold">{fmtMoney(o.total)}</td>
                </tr>
              ))}
              {currentOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="col-center text-[var(--color-text-muted)] py-8">
                    No open recalls or in-process orders
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Sales Summary" icon={BarChart3}>
        <div className="space-y-4">
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  {['Gross sales', 'Opening cash', 'Cash sales', 'Card sales', 'Bank sales', 'Foodpanda', 'Staff food'].map(h => (
                    <th key={h} className="col-center">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="col-center col-num font-bold text-indigo-700 dark:text-indigo-300">{fmtMoney(salesSummary.total)}</td>
                  <td className="col-center col-num">{fmtMoney(salesSummary.openingCash)}</td>
                  <td className="col-center col-num font-semibold text-emerald-700 dark:text-emerald-400">{fmtMoney(salesSummary.cashSales)}</td>
                  <td className="col-center col-num">{fmtMoney(salesSummary.cardSales)}</td>
                  <td className="col-center col-num">{fmtMoney(salesSummary.bankSales)}</td>
                  <td className="col-center col-num">{fmtMoney(salesSummary.foodpandaSales)}</td>
                  <td className="col-center col-num text-violet-600 dark:text-violet-400">{fmtMoney(salesSummary.staffFood)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  {['Staff advances', 'Delivery', 'Tips', 'Pay In', 'Pay Out', 'Expense cash', 'Net sales'].map(h => (
                    <th key={h} className="col-center">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="col-center col-num text-fuchsia-600 dark:text-fuchsia-400">{fmtMoney(salesSummary.staffAdvances)}</td>
                  <td className="col-center col-num text-orange-600 dark:text-orange-400">{fmtMoney(salesSummary.deliveryCharges)}</td>
                  <td className="col-center col-num text-rose-600 dark:text-rose-400">{fmtMoney(salesSummary.tips)}</td>
                  <td className="col-center col-num text-emerald-600 dark:text-emerald-400">{fmtMoney(salesSummary.payIn)}</td>
                  <td className="col-center col-num text-rose-600 dark:text-rose-400">{fmtMoney(salesSummary.payOut)}</td>
                  <td className="col-center col-num text-amber-600 dark:text-amber-400">{fmtMoney(salesSummary.cashExpenses)}</td>
                  <td className="col-center col-num font-bold text-blue-700 dark:text-blue-300">{fmtMoney(salesSummary.netSales)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[var(--color-text-muted)]">
            Expense cash is for the selected date only. Net sales = total sales − pay out − cash expense − delivery − tips − staff advances.
          </p>
        </div>
      </Panel>

      <div className="flex flex-col gap-4 min-w-0">
        <Panel title={`Staff Advances · ${selectedDate}`} icon={HandCoins}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-[var(--color-text-muted)]">
              Issued <span className="font-bold text-fuchsia-600 dark:text-fuchsia-400">{fmtMoney(staffAdvanceTotal)}</span>
              <span className="mx-1">·</span>{staffAdvanceRows.length} record{staffAdvanceRows.length === 1 ? '' : 's'}
            </div>
            <Link to="/staff/advances" className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Open Advances</Link>
          </div>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Staff</th>
                  <th className="col-center">Type</th>
                  <th>Note</th>
                  <th className="col-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {staffAdvanceRows.map(r => {
                  const t = String(r.type || 'issue')
                  const staffLabel = r.staffName || staffById.get(String(r.staffId || ''))?.name || '—'
                  const typeLabel = t === 'payroll_deduct' ? 'Payroll' : t
                  const isIssue = t === 'issue'
                  return (
                    <tr key={r.id || r._id}>
                      <td className="whitespace-nowrap">{r.date || selectedDate}</td>
                      <td className="col-wrap font-medium">{staffLabel}</td>
                      <td className="col-center">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                          isIssue
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                            : t === 'repay'
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                        }`}>
                          {typeLabel}
                        </span>
                      </td>
                      <td className="col-wrap">{r.notes || r.note || '—'}</td>
                      <td className={`col-num font-bold ${isIssue ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {isIssue ? '+' : '−'} {fmtMoney(r.amount)}
                      </td>
                    </tr>
                  )
                })}
                {staffAdvanceRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="col-center py-8 text-[var(--color-text-muted)]">No staff advances for this date</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`Staff Purchases · ${selectedDate}`} icon={ShoppingBag}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-[var(--color-text-muted)]">
              Total <span className="font-bold text-violet-600 dark:text-violet-400">{fmtMoney(staffPurchaseTotal)}</span>
              <span className="mx-1">·</span>{staffPurchaseRows.length} purchase{staffPurchaseRows.length === 1 ? '' : 's'}
            </div>
          </div>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Bill</th>
                  <th className="col-num">Amount</th>
                  <th className="col-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {staffPurchaseRows.map(r => (
                  <tr key={r.id || r._id}>
                    <td className="col-wrap font-medium">{r.staffName || '—'}</td>
                    <td className="col-wrap">{r.billNo || '—'}</td>
                    <td className="col-num font-semibold text-violet-600">{fmtMoney(r.amount)}</td>
                    <td className="col-center">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                        String(r.status) === 'settled'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                      }`}>
                        {String(r.status || 'pending')}
                      </span>
                    </td>
                  </tr>
                ))}
                {staffPurchaseRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="col-center py-8 text-[var(--color-text-muted)]">No staff purchases for this date</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`Expenses · ${selectedDate}`} icon={Receipt}>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
            <span>Total <strong>{fmtMoney(expensePanel.total)}</strong></span>
            <span className="text-amber-600">Cash {fmtMoney(expensePanel.cash)}</span>
            <span className="text-blue-600">Bank {fmtMoney(expensePanel.bank)}</span>
            <span className="text-emerald-600">Approved ({expensePanel.approvedCount}) {fmtMoney(expensePanel.approvedTotal)}</span>
            <span className="text-rose-600">Pending ({expensePanel.pendingCount}) {fmtMoney(expensePanel.pendingTotal)}</span>
            <Link to="/sales/add-expense" className="sm:ml-auto text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Add Expense</Link>
          </div>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Head</th>
                  <th className="col-center">Account</th>
                  <th className="col-num">Amount</th>
                  <th className="col-center">Status</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {expensePanel.rows.map(r => (
                  <tr key={r.id || r._id}>
                    <td className="col-wrap font-medium">{r.expenseHead || r.category || '—'}</td>
                    <td className="col-center capitalize">{r.accountHead || 'cash'}</td>
                    <td className="col-num font-semibold text-amber-600">{fmtMoney(r.amount)}</td>
                    <td className="col-center">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
                        String(r.status || '').toLowerCase() === 'approved'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                      }`}>
                        {String(r.status || 'pending')}
                      </span>
                    </td>
                    <td className="col-wrap">{r.note || r.notes || '—'}</td>
                  </tr>
                ))}
                {expensePanel.rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="col-center py-8 text-[var(--color-text-muted)]">No expenses for this date</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`Pay In / Out · ${selectedDate}`} icon={ArrowLeftRight}>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-1 text-emerald-600"><ArrowDownCircle className="h-3.5 w-3.5" /> In {fmtMoney(payInOutAnalysis.payIn)}</span>
            <span className="inline-flex items-center gap-1 text-rose-600"><ArrowUpCircle className="h-3.5 w-3.5" /> Out {fmtMoney(payInOutAnalysis.payOut)}</span>
            <span className="inline-flex items-center gap-1 text-indigo-600"><Wallet className="h-3.5 w-3.5" /> Net {fmtMoney(payInOutAnalysis.net)}</span>
            <Link to="/sales/pay-in-out" className="sm:ml-auto text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">Open Pay In/Out</Link>
          </div>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="col-center">Type</th>
                  <th>Category</th>
                  <th className="col-num">Amount</th>
                  <th>Note</th>
                  <th>User</th>
                </tr>
              </thead>
              <tbody>
                {payInOutAnalysis.rows.slice(0, 20).map(r => {
                  const isIn = String(r.type || '').toUpperCase() === 'IN'
                  return (
                    <tr key={r.id || r._id}>
                      <td className="whitespace-nowrap">{recordDateTime(r)}</td>
                      <td className="col-center">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${
                          isIn
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300'
                        }`}>
                          {isIn ? 'IN' : 'OUT'}
                        </span>
                      </td>
                      <td className="col-wrap">{r.category || '—'}</td>
                      <td className={`col-num font-semibold ${isIn ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {isIn ? '+' : '−'}{fmtMoney(r.amount)}
                      </td>
                      <td className="col-wrap">{r.note || '—'}</td>
                      <td className="col-wrap">{r.userName || '—'}</td>
                    </tr>
                  )
                })}
                {payInOutAnalysis.rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="col-center py-8 text-[var(--color-text-muted)]">No pay in/out for this date</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 min-w-0">
        <Panel title="Time Analysis" icon={Clock}>
          <div className="table-scroll overflow-x-auto mb-4">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Minutes</th>
                  <th className="col-num">Invoice Count</th>
                </tr>
              </thead>
              <tbody>
                {timeBuckets.rows.map(r => (
                  <tr key={r.label}>
                    <td className="col-wrap">{r.label}</td>
                    <td className="col-num">{fmt(r.count)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="font-semibold">Total</td>
                  <td className="col-num font-semibold">{fmt(timeBuckets.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="relative h-[220px] sm:h-[260px] min-w-0">
            {timeBuckets.pieData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={timeBuckets.pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={72}
                      paddingAngle={5}
                      onClick={(_, i) => setPieIndex(i)}
                    >
                      {timeBuckets.pieData.map((_, i) => (
                        <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#0f172a' }}
                    />
                    <Legend verticalAlign="bottom" height={36} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-8">
                  <div className="text-xl sm:text-2xl font-bold text-blue-600">{activeSlice ? `${activeSlice.pct}%` : '0%'}</div>
                  <div className="text-xs text-[var(--color-text-muted)]">{activeSlice?.name || '15 mins'}</div>
                </div>
              </>
            ) : (
              <div className="h-full flex items-center justify-center text-[var(--color-text-muted)] text-sm">No invoices for this date</div>
            )}
          </div>
        </Panel>

        <Panel title="Payment Analysis" icon={Wallet}>
          <div className="table-scroll overflow-x-auto">
            <table className="dash-tbl">
              <thead>
                <tr>
                  <th>Payment Type</th>
                  <th className="col-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {paymentRows.map(r => (
                  <tr key={r.type}>
                    <td className="col-wrap">{r.type}</td>
                    <td className="col-num font-semibold">{fmtMoney(r.amount)}</td>
                  </tr>
                ))}
                {paymentRows.length > 0 && (
                  <tr className="border-t-2 border-slate-200 dark:border-slate-600">
                    <td className="col-wrap font-bold">Total</td>
                    <td className="col-num font-bold text-blue-700 dark:text-blue-300">{fmtMoney(paymentTotal)}</td>
                  </tr>
                )}
                {paymentRows.length === 0 && (
                  <tr>
                    <td colSpan={2} className="col-center py-6 text-[var(--color-text-muted)]">No payment rows</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <Panel title="HR Information" icon={Users}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="text-2xl font-bold text-green-600">{hrAttendanceTable.stats.present}</div>
              <div className="text-xs text-slate-500">Present</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="text-2xl font-bold text-orange-600">{hrAttendanceTable.stats.late}</div>
              <div className="text-xs text-slate-500">Late</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="text-2xl font-bold text-blue-600">{hrAttendanceTable.stats.leave}</div>
              <div className="text-xs text-slate-500">Leave</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
              <div className="text-2xl font-bold text-red-600">{hrAttendanceTable.stats.absent}</div>
              <div className="text-xs text-slate-500">Absent</div>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/50">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <span className="h-2 w-2 rounded-full bg-teal-500" />
                Daily Attendance — {selectedDate} ({hrAttendanceTable.rows.length})
              </h3>
            </div>
            <div className="table-scroll overflow-x-auto">
              <table className="dash-tbl">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th className="col-center">Biometric ID</th>
                    <th>Position</th>
                    <th className="col-center">Status</th>
                    <th className="col-center">Check In</th>
                    <th className="col-center">Check Out</th>
                    <th className="col-center">Late Min</th>
                    <th className="col-center">Early Min</th>
                  </tr>
                </thead>
                <tbody>
                  {hrAttendanceTable.rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="col-center py-10 text-[var(--color-text-muted)]">
                        No attendance records for {selectedDate}
                      </td>
                    </tr>
                  )}
                  {hrAttendanceTable.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="col-wrap">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-teal-400 to-blue-500 text-sm font-bold text-white">
                            {String(r.staffName || '?').charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 dark:text-slate-200 break-words">{r.staffName}</div>
                            {r.branchName ? (
                              <div className="text-xs font-medium text-indigo-600 dark:text-indigo-300 break-words">{r.branchName}</div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="col-center">
                        <span className={`font-mono text-sm ${r.biometricId ? 'text-blue-700 dark:text-blue-300' : 'text-slate-400'}`}>
                          {r.biometricId || '—'}
                        </span>
                      </td>
                      <td className="col-wrap">
                        <span className="inline-block rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                          {r.position || '—'}
                        </span>
                      </td>
                      <td className="col-center">
                        <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${hrStatusClass(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="col-center font-medium">
                        {r.checkIn ? formatTime12(r.checkIn) : '—'}
                      </td>
                      <td className="col-center font-medium">
                        {r.checkOut ? formatTime12(r.checkOut) : '—'}
                      </td>
                      <td className="col-center">
                        {r.lateMinutes > 0
                          ? <span className="font-medium text-orange-600">{fmt(r.lateMinutes)}</span>
                          : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="col-center">
                        {r.earlyOutMinutes > 0
                          ? <span className="font-medium text-blue-600">{fmt(r.earlyOutMinutes)}</span>
                          : <span className="text-slate-400">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Panel>
    </div>
  )
}
