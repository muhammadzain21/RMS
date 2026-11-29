import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBusinessDateFilter } from '@/hooks/useBusinessDateFilter.js'
import { useData } from '@/state/DataContext.jsx'
import { useAuth } from '@/state/AuthContext.jsx'
import { useLiveRefresh } from '@/hooks/useLiveRefresh.js'
import { toast } from 'react-hot-toast'
import DatePicker from '@shared/components/DatePicker.jsx'

export default function ReturnNew() {
  const { state, dispatch, businessDate } = useData()
  const { token } = useAuth()
  const { from: fromDate, setFrom: setFromDate, to: toDate, setTo: setToDate } = useBusinessDateFilter()
  const [saleId, setSaleId] = useState('')
  const [reason, setReason] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('cash')
  const [saleSearch, setSaleSearch] = useState('')
  const [showReturnDialog, setShowReturnDialog] = useState(false)

  const API = ((typeof window !== 'undefined' && window.API_BASE) || import.meta.env.VITE_API_BASE || 'http://localhost:5000')
  const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }

  const closedDates = useMemo(() => new Set((state.dayCloses || []).map(d => d.date)), [state.dayCloses])
  // Return posts to the operational business day (same idea as sales history “today”)
  const returnDate = String(businessDate || toDate || fromDate || '').slice(0, 10)
  const isReturnDateClosed = !!returnDate && closedDates.has(returnDate)
  const isFilterDateClosed = !!fromDate && closedDates.has(fromDate)

  // Load sales for the From/To range (same pattern as Sales History)
  const refreshSales = useCallback(async () => {
    try {
      const params = []
      if (fromDate) params.push(`from=${encodeURIComponent(fromDate)}`)
      if (toDate) params.push(`to=${encodeURIComponent(toDate)}`)
      const qs = params.length ? `?${params.join('&')}` : `?from=0000-00-00&to=9999-12-31`
      const res = await fetch(`${API}/api/sales${qs}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      })
      if (!res.ok) return
      const rows = await res.json()
      const mapId = (x) => ({ ...x, id: x.id || x._id })
      dispatch({ type: 'HYDRATE', payload: { sales: (rows || []).map(mapId) } })
    } catch {}
  }, [API, token, fromDate, toDate, dispatch])

  useEffect(() => { refreshSales() }, [refreshSales])
  useLiveRefresh(refreshSales)

  const sale = useMemo(() => (saleId ? state.sales.find(s => s.id === saleId) : null), [saleId, state.sales])

  const saleItems = useMemo(() => {
    if (!sale || !Array.isArray(sale.items)) return []
    return sale.items.map(si => {
      let unitPrice = Number(si.price ?? si.custom?.price ?? 0)
      if (!unitPrice) {
        const lineTotal = Number(si.total ?? si.lineTotal ?? 0)
        const q = Number(si.qty || 0)
        if (lineTotal > 0 && q > 0) unitPrice = lineTotal / q
      }
      const m = state.menu.find(mm => mm.id === si.itemId)
      return {
        itemId: si.itemId,
        name: si.name || si.custom?.name || m?.name || si.itemId,
        originalQty: Number(si.qty || 0),
        unitPrice: unitPrice || m?.price || 0,
      }
    })
  }, [sale, state.menu])

  const priorReturnsMap = useMemo(() => {
    if (!sale) return {}
    const map = {}
    ;(state.returns || []).filter(r => r.saleId === sale.id).forEach(r => {
      r.items.forEach(it => { map[it.itemId] = (map[it.itemId] || 0) + Number(it.qty || 0) })
    })
    return map
  }, [sale, state.returns])

  const [returnQtys, setReturnQtys] = useState({})

  const maxReturnQty = (itemId, originalQty) => {
    const returned = priorReturnsMap[itemId] || 0
    return Math.max(0, originalQty - returned)
  }

  const updateReturnQty = (itemId, val, originalQty) => {
    const max = maxReturnQty(itemId, originalQty)
    const qty = Math.max(0, Math.min(Number(val) || 0, max))
    setReturnQtys(prev => ({ ...prev, [itemId]: qty }))
  }

  const selectedItems = useMemo(() => {
    return saleItems
      .filter(si => (returnQtys[si.itemId] || 0) > 0)
      .map(si => ({ itemId: si.itemId, qty: returnQtys[si.itemId] }))
  }, [saleItems, returnQtys])

  const refund = useMemo(() => selectedItems.reduce((sum, it) => {
    const si = saleItems.find(s => s.itemId === it.itemId)
    return sum + (si?.unitPrice || 0) * it.qty
  }, 0), [selectedItems, saleItems])

  const customerText = (c) => {
    if (!c) return '-'
    if (typeof c === 'string') return c
    return c.name || c.phone || '-'
  }

  const formatCurrency = (amount) => `PKR ${Number(amount || 0).toLocaleString()}`

  const isFullyReturned = (id, s) => {
    if (!s || !Array.isArray(s.items)) return false
    const priorReturns = (state.returns || []).filter(r => r.saleId === id)
    const returnedMap = {}
    priorReturns.forEach(r => {
      r.items.forEach(it => { returnedMap[it.itemId] = (returnedMap[it.itemId] || 0) + Number(it.qty || 0) })
    })
    return s.items.every(si => (returnedMap[si.itemId] || 0) >= Number(si.qty || 0))
  }

  const allSales = useMemo(() => {
    let list = [...(state.sales || [])]
      .filter(s => !isFullyReturned(s.id, s))
    if (fromDate) list = list.filter(s => s.date >= fromDate)
    if (toDate) list = list.filter(s => s.date <= toDate)
    list.sort((a, b) => (b.date || '').localeCompare(a.date || '') || String(b.billNo || '').localeCompare(String(a.billNo || '')))
    if (!saleSearch) return list
    const t = saleSearch.toLowerCase()
    return list.filter(s => {
      const bill = s.billNo ? `BILL-${s.billNo}` : s.id
      const cust = customerText(s.customer)
      return (
        String(s.date || '').toLowerCase().includes(t) ||
        String(bill || '').toLowerCase().includes(t) ||
        String(cust || '').toLowerCase().includes(t)
      )
    })
  }, [state.sales, state.returns, saleSearch, fromDate, toDate])

  const closeReturnDialog = () => {
    setShowReturnDialog(false)
    setSaleId('')
    setReturnQtys({})
  }

  const submit = async () => {
    if (isReturnDateClosed) { toast.error('Business day is closed. Recording returns is disabled.'); return }
    if (!saleId) { toast.error('Please select an original sale.'); return }
    if (selectedItems.length === 0) { toast.error('Please enter return quantity for at least one item.'); return }
    for (const it of selectedItems) {
      const si = saleItems.find(s => s.itemId === it.itemId)
      const max = maxReturnQty(it.itemId, si?.originalQty || 0)
      if (it.qty > max) { toast.error('Qty exceeds allowed for one or more items.'); return }
    }
    try {
      const customer = sale?.customer ? customerText(sale.customer) : undefined
      const body = {
        date: returnDate || sale?.date,
        saleId,
        customer,
        items: selectedItems,
        refund: Number(refund.toFixed(2)),
        reason,
        paymentMethod,
      }
      const res = await fetch(`${API}/api/returns`, { method: 'POST', headers, body: JSON.stringify(body) })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        toast.error(err?.error || 'Failed to record return')
        return
      }
      const q = new URLSearchParams()
      if (fromDate) q.set('from', fromDate)
      if (toDate) q.set('to', toDate)
      if (!fromDate && !toDate && returnDate) q.set('date', returnDate)
      const rs = await fetch(`${API}/api/returns?${q.toString()}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' })
      if (rs.ok) {
        const list = await rs.json()
        const mapId = (x) => ({ ...x, id: x.id || x._id })
        dispatch({ type: 'HYDRATE', payload: { returns: (list || []).map(mapId) } })
      }
      await refreshSales()
      setSaleId('')
      setReturnQtys({})
      setReason('')
      setPaymentMethod('cash')
      setSaleSearch('')
      setShowReturnDialog(false)
      toast.success('Return recorded successfully')
    } catch {
      toast.error('Error recording return')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">New Return</h1>
      </div>

      {isReturnDateClosed && (
        <div className="px-4 py-3 rounded-xl bg-amber-50 border-2 border-amber-200 text-amber-900 text-sm">
          Business day is closed. Recording returns is disabled.
        </div>
      )}
      {isFilterDateClosed && (
        <div className="px-4 py-3 rounded-xl bg-yellow-50 border-2 border-yellow-200 text-yellow-900 text-sm">
          Selected From date is closed. You can still view sales; new returns post to the open business day.
        </div>
      )}

      <div className="filter-toolbar p-3 sm:p-4 rounded-xl bg-gradient-to-r from-indigo-100 to-purple-100 dark:from-indigo-950/40 dark:to-purple-950/40 border-2 border-indigo-300 dark:border-indigo-800">
        <div className="filter-field min-w-0">
          <DatePicker label="From" value={fromDate} onChange={v => setFromDate(v)} className="w-full" />
        </div>
        <div className="filter-field min-w-0">
          <DatePicker label="To" value={toDate} onChange={v => setToDate(v)} className="w-full" />
        </div>
        <div className="filter-search min-w-0 flex-1 basis-full sm:basis-auto">
          <label className="mb-1 block text-xs font-semibold text-indigo-700 dark:text-indigo-300 sm:sr-only">Search</label>
          <input
            value={saleSearch}
            onChange={e => setSaleSearch(e.target.value)}
            placeholder="Search by date, bill, customer…"
            className="w-full px-4 py-2.5 border-2 border-indigo-200 dark:border-indigo-700 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      </div>

      <p className="text-xs text-gray-500 dark:text-gray-400">
        Showing sales from <span className="font-semibold text-gray-700 dark:text-gray-300">{fromDate || '—'}</span> to <span className="font-semibold text-gray-700 dark:text-gray-300">{toDate || '—'}</span>
        {returnDate ? <> · Returns post to business date <span className="font-semibold text-gray-700 dark:text-gray-300">{returnDate}</span></> : null}
      </p>

      <div className="overflow-x-auto border-2 border-indigo-300 dark:border-indigo-800 rounded-xl shadow-sm">
        <table className="min-w-full text-sm">
          <thead className="bg-gradient-to-r from-gray-100 to-gray-50 dark:from-gray-800 dark:to-gray-900">
            <tr>
              <th className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">Date</th>
              <th className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">Bill No</th>
              <th className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">Customer</th>
              <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Total</th>
              <th className="px-3 py-2 text-center font-semibold text-gray-700 dark:text-gray-300">Action</th>
            </tr>
          </thead>
          <tbody>
            {allSales.map(s => {
              const bill = s.billNo ? `BILL-${s.billNo}` : s.id.slice(0, 6)
              const isSelected = saleId === s.id
              return (
                <tr
                  key={s.id}
                  className={`border-t border-gray-200 dark:border-gray-700 cursor-pointer transition-colors ${isSelected ? 'bg-blue-50 dark:bg-blue-900/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'}`}
                  onClick={() => { setSaleId(s.id); setReturnQtys({}); setShowReturnDialog(true) }}
                >
                  <td className="px-3 py-2 text-gray-700 dark:text-gray-300 whitespace-nowrap">{s.date}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{bill}</td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-400">{customerText(s.customer)}</td>
                  <td className="px-3 py-2 text-right text-gray-700 dark:text-gray-300">{formatCurrency(s.total)}</td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      className={`px-3 py-1 rounded-lg text-xs font-medium ${isSelected ? 'bg-blue-500 text-white' : 'bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300'}`}
                    >
                      {isSelected ? 'Selected' : 'Select'}
                    </button>
                  </td>
                </tr>
              )
            })}
            {allSales.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-8 text-center text-gray-500 dark:text-gray-400">
                  No orders in this date range (or all are fully returned)
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showReturnDialog && sale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4" onClick={closeReturnDialog}>
          <div
            className="w-full max-w-3xl rounded-2xl bg-white dark:bg-gray-900 border-2 border-rose-200 dark:border-rose-800 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Return Items</h3>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  <span className="font-medium text-gray-700 dark:text-gray-300">{sale.billNo ? `BILL-${sale.billNo}` : sale.id?.slice(0, 6)}</span>
                  {' • '}Sale Total: {formatCurrency(sale.total)}
                  {' • '}Payment: {sale.paymentMethod || 'cash'}
                  {' • '}Customer: {customerText(sale.customer)}
                  {returnDate ? <> {' • '}Post date: {returnDate}</> : null}
                </p>
              </div>
              <button type="button" onClick={closeReturnDialog} className="px-3 py-1.5 rounded-lg bg-slate-500 text-white text-xs font-medium hover:bg-slate-600">Close</button>
            </div>

            <div className="overflow-x-auto border border-gray-200 dark:border-gray-700 rounded-lg">
              <table className="min-w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">Item</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Unit Price</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Sold Qty</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Already Returned</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Can Return</th>
                    <th className="px-3 py-2 text-right font-semibold text-gray-700 dark:text-gray-300">Return Qty</th>
                    <th className="px-3 py-2 text-left font-semibold text-gray-700 dark:text-gray-300">Refund</th>
                  </tr>
                </thead>
                <tbody>
                  {saleItems.map(si => {
                    const returned = priorReturnsMap[si.itemId] || 0
                    const canReturn = Math.max(0, si.originalQty - returned)
                    const returnQty = returnQtys[si.itemId] || 0
                    const lineRefund = returnQty * si.unitPrice
                    return (
                      <tr key={si.itemId} className="border-t border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                        <td className="px-3 py-2 text-gray-800 dark:text-gray-200 font-medium">{si.name}</td>
                        <td className="px-3 py-2 text-right text-gray-700 dark:text-gray-300">{formatCurrency(si.unitPrice)}</td>
                        <td className="px-3 py-2 text-right text-gray-600 dark:text-gray-400">{si.originalQty}</td>
                        <td className="px-3 py-2 text-right text-orange-600 dark:text-orange-400">{returned}</td>
                        <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400 font-medium">{canReturn}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            max={canReturn}
                            value={returnQty}
                            onChange={e => updateReturnQty(si.itemId, e.target.value, si.originalQty)}
                            className="w-20 px-2 py-1 border rounded bg-white dark:bg-gray-700 dark:text-white dark:border-gray-600 text-right focus:ring-2 focus:ring-blue-500"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {lineRefund > 0 ? formatCurrency(lineRefund) : '-'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
                <tfoot className="bg-gray-50 dark:bg-gray-800 font-semibold border-t">
                  <tr>
                    <td className="px-3 py-2 text-gray-700 dark:text-gray-300" colSpan={6}>Total Refund</td>
                    <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400">{formatCurrency(refund)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wide">Reason</span>
                <input
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="Damaged, wrong item, customer changed mind, etc."
                  className="mt-1 px-3 py-2 border-2 border-gray-200 dark:border-gray-600 rounded-lg w-full bg-white dark:bg-gray-800 dark:text-white focus:border-rose-400 outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase tracking-wide">Refund Method</span>
                <select
                  value={paymentMethod}
                  onChange={e => setPaymentMethod(e.target.value)}
                  className="mt-1 px-3 py-2 border-2 border-gray-200 dark:border-gray-600 rounded-lg w-full bg-white dark:bg-gray-800 dark:text-white focus:border-rose-400 outline-none"
                >
                  <option value="cash">Cash</option>
                  <option value="bank">Bank</option>
                  <option value="online">Online (old)</option>
                </select>
              </label>
            </div>

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={closeReturnDialog} className="flex-1 px-3 py-2.5 rounded-lg border-2 border-gray-200 dark:border-gray-600 text-sm font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">Cancel</button>
              <button
                type="button"
                onClick={submit}
                disabled={isReturnDateClosed || selectedItems.length === 0}
                className="flex-1 px-3 py-2.5 rounded-lg bg-gradient-to-r from-rose-500 to-rose-600 text-white text-sm font-semibold hover:from-rose-600 hover:to-rose-700 shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Save — {formatCurrency(refund)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
