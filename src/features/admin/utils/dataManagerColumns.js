/**
 * Data Manager columns mirror the main list/dialog UIs.
 * Values resolve to display names (staff, riders, suppliers…) — never raw ids.
 */

const dash = '-'

const idOf = (x) => String(x?.id || x?._id || '')

function buildLookups(ctx = {}) {
  const byId = (list) => {
    const m = new Map()
    for (const x of list || []) {
      const id = idOf(x)
      if (id) m.set(id, x)
    }
    return m
  }
  const staffById = byId(ctx.staff)
  const ridersById = byId(ctx.riders)
  const suppliersById = byId(ctx.suppliers)
  const menuById = byId(ctx.menu)
  const customersById = byId(ctx.customers)
  const categoriesById = byId(ctx.categories)
  const tablesByName = new Map()
  for (const t of ctx.tables || []) {
    const name = String(t?.name || t?.label || t?.code || '').trim()
    if (name) tablesByName.set(name, t)
  }
  const branchesById = byId(ctx.branches)
  const shiftsById = byId(ctx.shifts)

  const staffName = (id, fallback) => {
    if (fallback && String(fallback).trim() && !/^[a-f0-9]{24}$/i.test(String(fallback))) return String(fallback)
    const s = staffById.get(String(id || ''))
    return s?.name || (fallback && !/^[a-f0-9]{24}$/i.test(String(fallback)) ? String(fallback) : dash)
  }
  const riderName = (id, fallback) => {
    if (fallback && String(fallback).trim() && !/^[a-f0-9]{24}$/i.test(String(fallback))) return String(fallback)
    const r = ridersById.get(String(id || ''))
    if (r?.name) return r.name
    // Some installs store riders as staff with position Rider
    const s = staffById.get(String(id || ''))
    return s?.name || dash
  }
  const supplierName = (id, fallback) => {
    if (fallback && String(fallback).trim() && !/^[a-f0-9]{24}$/i.test(String(fallback))) return String(fallback)
    const s = suppliersById.get(String(id || ''))
    return s?.name || s?.company || dash
  }
  const menuName = (id, fallback) => {
    if (fallback && String(fallback).trim()) return String(fallback)
    const m = menuById.get(String(id || ''))
    return m?.name || dash
  }
  const categoryName = (id) => {
    if (!id) return 'Main'
    const c = categoriesById.get(String(id))
    return c?.name || dash
  }
  const branchName = (id, fallback) => {
    if (fallback && String(fallback).trim()) return String(fallback)
    const b = branchesById.get(String(id || ''))
    return b?.name || dash
  }
  const shiftLabel = (shiftId) => {
    if (!shiftId) return dash
    const sh = shiftsById.get(String(shiftId))
    if (!sh) return String(shiftId)
    const range = [sh.checkIn, sh.checkOut].filter(Boolean).join('–')
    return range ? `${sh.name || 'Shift'} (${range})` : (sh.name || String(shiftId))
  }
  const tableFloor = (tableNo) => {
    if (!tableNo) return dash
    const t = tablesByName.get(String(tableNo))
    const floor = t?.floor
    return floor ? `${tableNo} · ${floor}` : String(tableNo)
  }

  return {
    staffById, ridersById, suppliersById, menuById, customersById, categoriesById,
    tablesByName, branchesById, shiftsById,
    staffName, riderName, supplierName, menuName, categoryName, branchName, shiftLabel, tableFloor,
  }
}

const customerLabel = (c) => {
  if (!c) return dash
  if (typeof c === 'string') return c
  return c.name || c.phone || dash
}

const fmtTs = (v) => {
  if (v == null || v === '') return dash
  try {
    const d = typeof v === 'number' ? new Date(v) : new Date(v)
    if (Number.isNaN(d.getTime())) return String(v).slice(0, 19)
    return d.toLocaleString()
  } catch {
    return String(v).slice(0, 19)
  }
}

const fmtDate = (v) => {
  if (v == null || v === '') return dash
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  try {
    const d = typeof v === 'number' ? new Date(v) : new Date(v)
    if (Number.isNaN(d.getTime())) return s.slice(0, 10)
    return d.toLocaleDateString('en-CA')
  } catch {
    return s.slice(0, 10)
  }
}

const fmtNum = (v) => {
  if (v == null || v === '') return dash
  const n = Number(v)
  return Number.isFinite(n) ? n.toLocaleString() : String(v)
}

const fmtPkr = (v) => {
  if (v == null || v === '') return dash
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  return `PKR ${n.toLocaleString()}`
}

const billNoFromSale = (s) => {
  if (s?.tokenNo) return `${s.date || ''}_${s.tokenNo}`.replace(/^_/, '')
  if (s?.billNo != null && s.billNo !== '') return `BILL-${s.billNo}`
  if (s?.orderNo) return String(s.orderNo)
  return dash
}

const itemsSummary = (items, L, max = 4) => {
  const names = (items || [])
    .map((it) => {
      if (it?.custom?.name) return it.custom.name
      if (it?.name) return it.name
      if (it?.itemName) return it.itemName
      return L.menuName(it?.itemId, '')
    })
    .filter((n) => n && n !== dash)
  if (!names.length) return dash
  const head = names.slice(0, max).join(', ')
  return names.length > max ? `${head} (+${names.length - max})` : head
}

const expenseHeads = (e) => {
  if (Array.isArray(e?.lines) && e.lines.length) {
    const names = [...new Set(e.lines.map((l) => l.expenseHead || l.head).filter(Boolean))]
    if (names.length) return names.join(', ')
  }
  return e?.expenseHead || e?.category || dash
}

const RECALL_STATUS = {
  ordered: 'Ordered', new: 'KOT Sent', preparing: 'Preparing', ready: 'Ready', completed: 'Complete',
}

const saleAmounts = (d) => {
  const tip = Number(d.tipAmount || 0)
  const delivery = Number(d.deliveryAmt || d.deliveryCharges || 0)
  const stored = Number(d.total ?? d.totalAmount ?? 0)
  // Sales History: Sale Amount ≈ bill paid (net + tip); Net = sale − delivery − tip
  const saleTotal = stored > 0 ? stored : Number(d.subtotal || 0) - Number(d.itemsDiscount || 0) - Number(d.billDiscount || 0) + Number(d.taxAmt || 0) + Number(d.serviceAmt || 0) + delivery + tip
  const net = saleTotal - delivery - tip
  return { saleTotal, delivery, tip, net }
}

const paymentModeLabel = (d) => {
  const method = String(d.paymentMethod || d.method || 'cash').toLowerCase()
  if (method === 'bank' || method === 'online') {
    const ch = d.bankChannel ? ` (${d.bankChannel})` : ''
    return `BANK${ch}`.toUpperCase()
  }
  if (method === 'staff' || method === 'staff_purchase') {
    return d.staffName ? `STAFF (${d.staffName})` : 'STAFF'
  }
  if (method === 'split' || Array.isArray(d.payments) && d.payments.length > 1) return 'SPLIT'
  if (method === 'card') return 'CARD'
  if (method === 'foodpanda') return 'FOODPANDA'
  return method.toUpperCase() || 'CASH'
}

const stockStatus = (d) => {
  const qty = Number(d.qty || 0)
  const threshold = Number(d.lowStock || 5)
  if (qty === 0) return 'Out of Stock'
  if (qty <= threshold) return 'Low Stock'
  return 'In Stock'
}

const yesNo = (v) => (v === true || v === 'true' || v === 1 || v === '1' ? 'Yes' : v === false || v === 'false' || v === 0 ? 'No' : (v == null ? dash : String(v)))

/** Build column defs for a collection using live lookup context from DataContext. */
export function getColumnsForCollection(collectionName, sampleRows = [], ctx = {}) {
  const L = buildLookups(ctx)
  const key = String(collectionName || '').toLowerCase()

  const cols = (defs) =>
    defs.map((c) => ({
      key: c.key,
      label: c.label,
      get: c.get || ((d) => {
        const parts = String(c.key).split('.')
        let v = d
        for (const p of parts) v = v?.[p]
        return fmtCell(v)
      }),
    }))

  const map = {
    sales: cols([
      { key: 'date', label: 'Date', get: (d) => d.date || fmtDate(d.createdAt) },
      { key: 'billNo', label: 'Bill Number', get: billNoFromSale },
      { key: 'customer', label: 'Customer', get: (d) => customerLabel(d.customer) },
      { key: 'orderType', label: 'Order Type' },
      { key: 'tableNo', label: 'Table', get: (d) => (String(d.orderType || '').toLowerCase().includes('dine') ? (d.tableNo || dash) : dash) },
      { key: 'waiter', label: 'Waiter', get: (d) => (String(d.orderType || '').toLowerCase().includes('dine') ? L.staffName(d.waiterId, d.waiterName || d.waiter) : dash) },
      { key: 'rider', label: 'Rider', get: (d) => (String(d.orderType || '').toLowerCase() === 'delivery' ? L.riderName(d.riderId, d.riderName || d.rider) : dash) },
      { key: 'saleAmount', label: 'Sale Amount', get: (d) => fmtPkr(saleAmounts(d).saleTotal) },
      { key: 'deliveryAmt', label: 'Delivery Charges', get: (d) => { const n = saleAmounts(d).delivery; return n > 0 ? fmtPkr(n) : '—' } },
      { key: 'tipAmount', label: 'Waiter Tip', get: (d) => { const n = saleAmounts(d).tip; return n > 0 ? fmtPkr(n) : '—' } },
      { key: 'netAmount', label: 'Net Amount', get: (d) => fmtPkr(saleAmounts(d).net) },
      { key: 'paymentMethod', label: 'Payment Mode', get: paymentModeLabel },
      { key: 'status', label: 'Status', get: (d) => d.status || (d.returnedAt ? 'Returned' : 'Paid') },
      { key: 'deliveryDate', label: 'Delivery Date', get: (d) => d.date || fmtDate(d.createdAt) },
    ]),

    deletedsales: cols([
      { key: 'deletedAt', label: 'Deleted At', get: (d) => fmtTs(d.deletedAt) },
      { key: 'deletedDate', label: 'Deleted Date', get: (d) => d.deletedDate || fmtDate(d.deletedAt) },
      { key: 'deletedBy', label: 'Deleted By', get: (d) => d.deletedBy || d.deletedByName || 'system' },
      { key: 'date', label: 'Sale Date', get: (d) => d.date || fmtDate(d.createdAt) },
      { key: 'billNo', label: 'Bill Number', get: billNoFromSale },
      { key: 'customer', label: 'Customer', get: (d) => customerLabel(d.customer) },
      { key: 'orderType', label: 'Order Type' },
      { key: 'saleTotal', label: 'Sale Total', get: (d) => fmtPkr(saleAmounts(d).saleTotal) },
      { key: 'netAmount', label: 'Net Amount', get: (d) => fmtPkr(saleAmounts(d).net) },
      { key: 'paymentMethod', label: 'Payment Mode', get: paymentModeLabel },
    ]),

    returns: cols([
      { key: 'date', label: 'Date', get: (d) => d.date || fmtTs(d.createdAt) },
      { key: 'billNo', label: 'Bill No', get: (d) => d.billNo || billNoFromSale(d) || d.saleId || dash },
      { key: 'customer', label: 'Customer', get: (d) => customerLabel(d.customer) },
      { key: 'refund', label: 'Refund', get: (d) => fmtPkr(d.refund ?? d.amount ?? d.total) },
      { key: 'paymentMethod', label: 'Payment' },
      { key: 'reason', label: 'Reason' },
      { key: 'items', label: 'Items', get: (d) => itemsSummary(d.items, L) },
    ]),

    recalls: cols([
      { key: 'createdAt', label: 'Order Time', get: (d) => fmtTs(d.createdAt) },
      { key: 'tokenNo', label: 'Token No' },
      { key: 'customer.name', label: 'Customer Name', get: (d) => d.customer?.name || dash },
      { key: 'customer.address', label: 'Customer Address', get: (d) => d.customer?.address || dash },
      { key: 'waiter', label: 'Waiter', get: (d) => L.staffName(d.waiterId, d.waiterName || d.staffName) },
      { key: 'tableNo', label: 'Table / Floor', get: (d) => L.tableFloor(d.tableNo) },
      { key: 'orderType', label: 'Order Type' },
      { key: 'remarks', label: 'Remarks', get: (d) => d.remarks || '—' },
      { key: 'orderStatus', label: 'Status', get: (d) => RECALL_STATUS[d.orderStatus] || d.orderStatus || 'Ordered' },
      { key: 'totalAmount', label: 'Total Amount', get: (d) => fmtNum(d.totalAmount ?? d.total) },
    ]),

    kots: cols([
      { key: 'createdAt', label: 'Time', get: (d) => fmtTs(d.createdAt) },
      { key: 'tokenNo', label: 'Token' },
      { key: 'orderType', label: 'Type' },
      { key: 'tableNo', label: 'Table', get: (d) => d.tableNo || dash },
      { key: 'waiter', label: 'Waiter', get: (d) => L.staffName(d.waiterId, d.waiterName) },
      { key: 'items', label: 'Items', get: (d) => itemsSummary(d.items, L) },
      { key: 'remarks', label: 'Remarks' },
    ]),

    voids: cols([
      { key: 'createdAt', label: 'Time', get: (d) => fmtTs(d.createdAt) },
      { key: 'tokenNo', label: 'Token' },
      { key: 'orderType', label: 'Type' },
      { key: 'tableNo', label: 'Table', get: (d) => d.tableNo || dash },
      { key: 'waiter', label: 'Waiter', get: (d) => L.staffName(d.waiterId, d.waiterName) },
      { key: 'reason', label: 'Reason' },
      { key: 'items', label: 'Items', get: (d) => itemsSummary(d.items, L) },
    ]),

    helds: cols([
      { key: 'createdAt', label: 'Created', get: (d) => fmtTs(d.createdAt) },
      { key: 'customer', label: 'Customer', get: (d) => d.customer?.name || customerLabel(d.customer) },
      { key: 'address', label: 'Address', get: (d) => d.customer?.address || dash },
      { key: 'tableNo', label: 'Table', get: (d) => d.tableNo || dash },
      { key: 'orderType', label: 'Order Type' },
      { key: 'items', label: 'Items', get: (d) => String((d.items || []).length) },
    ]),

    ingredients: cols([
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category' },
      { key: 'qty', label: 'Qty', get: (d) => fmtNum(d.qty) },
      { key: 'stockStatus', label: 'Stock Status', get: stockStatus },
      { key: 'lowStock', label: 'Threshold', get: (d) => String(d.lowStock ?? 5) },
      { key: 'unit', label: 'Unit' },
      { key: 'expiry', label: 'Expiry', get: (d) => (d.expiry ? fmtDate(d.expiry) : dash) },
      { key: 'price', label: 'Price/Unit', get: (d) => fmtPkr(d.price) },
      { key: 'value', label: 'Value', get: (d) => fmtPkr(Number(d.qty || 0) * Number(d.price || 0)) },
      { key: 'supplier', label: 'Supplier', get: (d) => L.supplierName(d.supplierId, d.supplier || d.supplierName) },
    ]),

    supplies: cols([
      { key: 'date', label: 'Date', get: (d) => d.date || fmtTs(d.createdAt) },
      { key: 'supplier', label: 'Supplier', get: (d) => L.supplierName(d.supplierId, d.supplier || d.supplierName) },
      { key: 'invoiceNo', label: 'Invoice', get: (d) => d.invoiceNo || '—' },
      { key: 'items', label: 'Items', get: (d) => {
        const list = d.items || []
        if (!list.length) return '—'
        const names = list.map((i) => i.name || i.itemName || L.menuName(i.itemId, '')).filter(Boolean)
        const head = names.slice(0, 2).join(', ')
        return `${list.length} item(s)${head ? `: ${head}` : ''}`
      } },
      { key: 'cost', label: 'Total', get: (d) => fmtPkr(d.cost ?? d.total) },
    ]),

    expenses: cols([
      { key: 'date', label: 'Date / Time', get: (d) => {
        const day = d.date || fmtDate(d.createdAt)
        const t = d.createdAt ? fmtTs(d.createdAt).replace(/^.*,\s*/, '') : ''
        return t && t !== dash ? `${day} · ${t}` : day
      } },
      { key: 'heads', label: 'Head(s)', get: expenseHeads },
      { key: 'accountHead', label: 'Account', get: (d) => (String(d.accountHead || d.account || '').toLowerCase() === 'bank' ? 'Bank' : 'Cash') },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'userName', label: 'Added by', get: (d) => d.userName || d.createdByName || dash },
      { key: 'status', label: 'Status', get: (d) => d.status || dash },
    ]),

    expenseheads: cols([
      { key: 'name', label: 'Name' },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
      { key: 'sortOrder', label: 'Sort Order' },
    ]),

    staffs: cols([
      { key: 'name', label: 'Staff' },
      { key: 'position', label: 'Position' },
      { key: 'phone', label: 'Phone' },
      { key: 'biometricId', label: 'Biometric', get: (d) => d.biometricId || dash },
      { key: 'shift', label: 'Shift', get: (d) => L.shiftLabel(d.shiftId) },
      { key: 'salary', label: 'Salary', get: (d) => fmtPkr(d.salary) },
      { key: 'status', label: 'Status' },
    ]),

    attendances: cols([
      { key: 'date', label: 'Date' },
      { key: 'staff', label: 'Staff', get: (d) => L.staffName(d.staffId, d.staffName) },
      { key: 'biometricId', label: 'Biometric ID', get: (d) => {
        const s = L.staffById.get(String(d.staffId || ''))
        return s?.biometricId || d.biometricId || dash
      } },
      { key: 'position', label: 'Position', get: (d) => {
        const s = L.staffById.get(String(d.staffId || ''))
        return s?.position || d.position || dash
      } },
      { key: 'shift', label: 'Shift', get: (d) => {
        const s = L.staffById.get(String(d.staffId || ''))
        return L.shiftLabel(s?.shiftId || d.shiftId)
      } },
      { key: 'status', label: 'Status' },
      { key: 'checkIn', label: 'Check In' },
      { key: 'checkOut', label: 'Check Out' },
      { key: 'lateMinutes', label: 'Late Min' },
      { key: 'earlyOutMinutes', label: 'Early Min' },
    ]),

    staffadvances: cols([
      { key: 'date', label: 'Date' },
      { key: 'staff', label: 'Staff', get: (d) => L.staffName(d.staffId, d.staffName) },
      { key: 'type', label: 'Type' },
      { key: 'notes', label: 'Note', get: (d) => d.notes || d.note || dash },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
    ]),

    staffearnings: cols([
      { key: 'date', label: 'Date' },
      { key: 'staff', label: 'Staff', get: (d) => L.staffName(d.staffId, d.staffName) },
      { key: 'category', label: 'Category' },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'notes', label: 'Notes' },
    ]),

    staffpurchases: cols([
      { key: 'date', label: 'Date' },
      { key: 'staff', label: 'Staff', get: (d) => L.staffName(d.staffId, d.staffName) },
      { key: 'billNo', label: 'Bill' },
      { key: 'settlement', label: 'Settlement', get: (d) => d.settledVia || d.staffSettlement || d.settlement || dash },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'status', label: 'Status' },
    ]),

    payrollruns: cols([
      { key: 'period', label: 'Period' },
      { key: 'staff', label: 'Employee', get: (d) => L.staffName(d.staffId, d.staffName) },
      { key: 'position', label: 'Position' },
      { key: 'basicSalary', label: 'Basic', get: (d) => fmtPkr(d.basicSalary) },
      { key: 'grossPay', label: 'Gross', get: (d) => fmtPkr(d.grossPay) },
      { key: 'totalDeductions', label: 'Deduct.', get: (d) => fmtPkr(d.totalDeductions) },
      { key: 'netPay', label: 'Net', get: (d) => fmtPkr(d.netPay) },
      { key: 'status', label: 'Status' },
    ]),

    daycloses: cols([
      { key: 'date', label: 'Date' },
      { key: 'openingCash', label: 'Opening', get: (d) => fmtPkr(d.openingCash) },
      { key: 'cashSales', label: 'Cash', get: (d) => fmtPkr(d.cashSales) },
      { key: 'onlineSales', label: 'Bank', get: (d) => fmtPkr(d.onlineSales) },
      { key: 'cardSales', label: 'Card', get: (d) => fmtPkr(d.cardSales) },
      { key: 'foodpandaSales', label: 'Foodpanda', get: (d) => fmtPkr(d.foodpandaSales) },
      { key: 'returns', label: 'Returns', get: (d) => fmtPkr(d.returns) },
      { key: 'handovers', label: 'Handover', get: (d) => fmtPkr(d.handovers) },
      { key: 'payIns', label: 'Pay In', get: (d) => fmtPkr(d.payIns) },
      { key: 'payOuts', label: 'Pay Out', get: (d) => fmtPkr(d.payOuts) },
      { key: 'expenses', label: 'Expense cash', get: (d) => fmtPkr(d.expenses) },
      { key: 'tips', label: 'Tips', get: (d) => fmtPkr(d.tips) },
      { key: 'deliveryCharges', label: 'Delivery', get: (d) => fmtPkr(d.deliveryCharges) },
      { key: 'expectedCash', label: 'Closing cash', get: (d) => fmtPkr(d.expectedCash) },
      { key: 'countedCash', label: 'Counted', get: (d) => fmtPkr(d.countedCash) },
      { key: 'variance', label: 'Variance', get: (d) => fmtPkr(d.variance) },
      { key: 'waterMeterReading', label: 'Water' },
      { key: 'electricityMeterReading', label: 'Electricity' },
      { key: 'note', label: 'Note' },
      { key: 'userName', label: 'User' },
    ]),

    cashopenings: cols([
      { key: 'date', label: 'Date' },
      { key: 'openingCash', label: 'Opening Cash', get: (d) => fmtPkr(d.openingCash ?? d.amount) },
      { key: 'userName', label: 'User' },
    ]),

    payinouts: cols([
      { key: 'date', label: 'Date', get: (d) => d.date || fmtTs(d.createdAt) },
      { key: 'type', label: 'Type' },
      { key: 'category', label: 'Category' },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'note', label: 'Note' },
      { key: 'userName', label: 'User' },
    ]),

    cashcounts: cols([
      { key: 'date', label: 'Date' },
      { key: 'time', label: 'Time', get: (d) => fmtTs(d.createdAt) },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'fromUser', label: 'From' },
      { key: 'receiver', label: 'Receiver' },
      { key: 'note', label: 'Note' },
      { key: 'userName', label: 'User' },
    ]),

    advancebookings: cols([
      { key: 'date', label: 'Date' },
      { key: 'time', label: 'Time' },
      { key: 'customer', label: 'Customer', get: (d) => (typeof d.customer === 'object' ? customerLabel(d.customer) : d.customer || dash) },
      { key: 'phone', label: 'Phone' },
      { key: 'deposit', label: 'Deposit', get: (d) => fmtPkr(d.deposit) },
      { key: 'status', label: 'Status' },
      { key: 'note', label: 'Note' },
      { key: 'userName', label: 'User' },
    ]),

    tables: cols([
      { key: 'name', label: 'Table' },
      { key: 'floor', label: 'Floor' },
      { key: 'totalOrders', label: 'Orders' },
      { key: 'lastOrderDate', label: 'Last Order Date' },
      { key: 'lastWaiter', label: 'Last Waiter', get: (d) => L.staffName(d.lastWaiterId, d.lastWaiter) },
      { key: 'totalAmount', label: 'Total Bill', get: (d) => fmtPkr(d.totalAmount) },
    ]),

    demands: cols([
      { key: 'date', label: 'Date' },
      { key: 'status', label: 'Status' },
      {
        key: 'items',
        label: 'Items',
        get: (d) =>
          (d.items || [])
            .map((i) => `${i.name || i.itemName || '?'}: ${i.quantity ?? i.qty ?? ''} ${i.unit || ''}`.trim())
            .join('; ') || dash,
      },
      { key: 'note', label: 'Note' },
      { key: 'createdByName', label: 'Created By', get: (d) => d.createdByName || d.createdBy || dash },
    ]),

    callcenterorders: cols([
      { key: 'createdAt', label: 'Date', get: (d) => fmtTs(d.createdAt) },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.branchId, d.branchName) },
      { key: 'customer', label: 'Customer', get: (d) => d.customer?.name || dash },
      { key: 'phone', label: 'Phone', get: (d) => d.customer?.phone || dash },
      { key: 'orderType', label: 'Type' },
      {
        key: 'items',
        label: 'Items',
        get: (d) => (d.items || []).map((i) => `${i.name || L.menuName(i.itemId, '?')}×${i.qty ?? i.quantity ?? 1}`).join(', ') || dash,
      },
      { key: 'total', label: 'Total', get: (d) => fmtPkr(d.total ?? d.totalAmount) },
      { key: 'status', label: 'Status' },
      { key: 'createdByName', label: 'By', get: (d) => d.createdByName || d.createdBy || dash },
    ]),

    riders: cols([
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'vehicle', label: 'Vehicle' },
      { key: 'isActive', label: 'Active', get: (d) => yesNo(d.isActive ?? d.active) },
      { key: 'note', label: 'Note' },
    ]),

    ridercashes: cols([
      { key: 'date', label: 'Date', get: (d) => d.date || fmtTs(d.createdAt) },
      { key: 'tokenNo', label: 'Token No' },
      { key: 'rider', label: 'Rider', get: (d) => L.riderName(d.riderId, d.riderName) },
      { key: 'deliveries', label: 'Deliveries' },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'method', label: 'Method', get: (d) => {
        const m = String(d.method || '').toLowerCase()
        if (m === 'cod' || m === 'cash') return 'Cash on Delivery'
        if (m) return 'Paid to Owner'
        return dash
      } },
      { key: 'settled', label: 'Settled', get: (d) => (d.settled ? 'Settled' : 'Unsettled') },
      { key: 'note', label: 'Note' },
    ]),

    riderlivelocations: cols([
      { key: 'rider', label: 'Rider', get: (d) => L.riderName(d.riderId, d.riderName) },
      { key: 'lat', label: 'Lat' },
      { key: 'lng', label: 'Lng' },
      { key: 'updatedAt', label: 'Updated', get: (d) => fmtTs(d.updatedAt || d.at) },
    ]),

    suppliers: cols([
      { key: 'name', label: 'Name' },
      { key: 'company', label: 'Company' },
      { key: 'phone', label: 'Phone' },
      { key: 'address', label: 'Address' },
      { key: 'status', label: 'Status' },
    ]),

    customers: cols([
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'address', label: 'Address' },
      { key: 'isRegular', label: 'Regular', get: (d) => yesNo(d.isRegular) },
      { key: 'totalVisits', label: 'Visits' },
      { key: 'totalSpent', label: 'Spent', get: (d) => fmtPkr(d.totalSpent) },
    ]),

    menuitems: cols([
      { key: 'sortOrder', label: 'Order' },
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category' },
      { key: 'price', label: 'Price', get: (d) => fmtPkr(d.price) },
      { key: 'priceFoodpanda', label: 'Foodpanda', get: (d) => fmtPkr(d.priceFoodpanda) },
      { key: 'discount', label: 'Discount' },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
    ]),

    categories: cols([
      { key: 'sortOrder', label: 'Order' },
      { key: 'name', label: 'Name' },
      { key: 'parent', label: 'Parent', get: (d) => L.categoryName(d.parentCategoryId) },
      { key: 'showOnPos', label: 'Display on POS', get: (d) => yesNo(d.showOnPos) },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
      { key: 'price', label: 'Price', get: (d) => (d.price != null ? fmtPkr(d.price) : dash) },
      { key: 'minMax', label: 'Min/Max', get: (d) => `${d.minItems ?? '—'} / ${d.maxItems ?? '—'}` },
    ]),

    branchmenuoverrides: cols([
      { key: 'menuItem', label: 'Menu Item', get: (d) => L.menuName(d.menuItemId, d.name) },
      { key: 'name', label: 'Name Override', get: (d) => d.name || dash },
      { key: 'price', label: 'Price', get: (d) => fmtPkr(d.price) },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
    ]),

    branchcategoryoverrides: cols([
      { key: 'category', label: 'Category', get: (d) => L.categoryName(d.categoryId) },
      { key: 'name', label: 'Name Override', get: (d) => d.name || dash },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
    ]),

    users: cols([
      { key: 'username', label: 'User' },
      { key: 'role', label: 'Role' },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.homeBranchId, d.branchName) },
      { key: 'isHq', label: 'HQ', get: (d) => yesNo(d.isHq) },
      { key: 'staff', label: 'Staff', get: (d) => L.staffName(d.staffId, d.staffName) },
    ]),

    roles: cols([
      { key: 'name', label: 'Role' },
      { key: 'description', label: 'Description' },
    ]),

    audits: cols([
      { key: 'at', label: 'Time', get: (d) => fmtTs(d.at || d.createdAt) },
      { key: 'type', label: 'Type' },
      { key: 'userName', label: 'User' },
      { key: 'action', label: 'Action' },
    ]),

    counters: cols([
      { key: 'name', label: 'Name', get: (d) => d.name || d.key || dash },
      { key: 'value', label: 'Value', get: (d) => fmtNum(d.value ?? d.seq) },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.branchId) },
    ]),

    biometricconfigs: cols([
      { key: 'name', label: 'Name' },
      { key: 'host', label: 'Host' },
      { key: 'port', label: 'Port' },
      { key: 'enabled', label: 'Enabled', get: (d) => yesNo(d.enabled) },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.branchId) },
    ]),

    synccursors: cols([
      { key: 'collection', label: 'Collection', get: (d) => d.collection || d.name || d.key || dash },
      { key: 'updatedAt', label: 'Updated', get: (d) => fmtTs(d.updatedAt) },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.branchId) },
    ]),

    settings: cols([
      { key: 'businessName', label: 'Business Name', get: (d) => d.businessName || d.companyName || d.name || dash },
      { key: 'branch', label: 'Branch', get: (d) => L.branchName(d.branchId) },
      { key: 'updatedAt', label: 'Updated', get: (d) => fmtTs(d.updatedAt) },
    ]),

    warehouseitems: cols([
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category' },
      { key: 'qty', label: 'Qty', get: (d) => fmtNum(d.qty) },
      { key: 'unit', label: 'Unit' },
      { key: 'price', label: 'Price', get: (d) => fmtPkr(d.price) },
    ]),

    warehousepurchases: cols([
      { key: 'date', label: 'Date' },
      { key: 'supplier', label: 'Supplier', get: (d) => L.supplierName(d.supplierId, d.supplier || d.supplierName) },
      { key: 'invoiceNo', label: 'Invoice' },
      { key: 'cost', label: 'Total', get: (d) => fmtPkr(d.cost ?? d.total) },
    ]),

    warehousetransfers: cols([
      { key: 'date', label: 'Date' },
      { key: 'status', label: 'Status' },
      { key: 'from', label: 'From', get: (d) => L.branchName(d.fromBranchId, d.fromBranch) },
      { key: 'to', label: 'To', get: (d) => L.branchName(d.toBranchId, d.toBranch) },
      { key: 'items', label: 'Items', get: (d) => itemsSummary(d.items, L) },
    ]),

    warehousepayments: cols([
      { key: 'date', label: 'Date' },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'method', label: 'Method' },
      { key: 'note', label: 'Note' },
    ]),

    warehouseledgers: cols([
      { key: 'date', label: 'Date' },
      { key: 'type', label: 'Type' },
      { key: 'amount', label: 'Amount', get: (d) => fmtPkr(d.amount) },
      { key: 'balance', label: 'Balance', get: (d) => fmtPkr(d.balance) },
      { key: 'note', label: 'Note' },
    ]),

    warehouseaccountheads: cols([
      { key: 'name', label: 'Name' },
      { key: 'active', label: 'Active', get: (d) => yesNo(d.active) },
    ]),

    physicalcounts: cols([
      { key: 'date', label: 'Date' },
      { key: 'ingredient', label: 'Ingredient', get: (d) => d.ingredientName || d.name || dash },
      { key: 'unit', label: 'Unit' },
      { key: 'physicalQty', label: 'Physical', get: (d) => fmtNum(d.physicalQty ?? d.qty ?? d.physical) },
      { key: 'closingQty', label: 'Closing', get: (d) => fmtNum(d.closingQty) },
      { key: 'variance', label: 'Variance', get: (d) => fmtNum(d.variance) },
    ]),

    inventorysnapshots: cols([
      { key: 'date', label: 'Date' },
      { key: 'ingredient', label: 'Ingredient', get: (d) => d.ingredientName || d.name || dash },
      { key: 'openingQty', label: 'Opening', get: (d) => fmtNum(d.openingQty ?? d.opening) },
      { key: 'closingQty', label: 'Closing', get: (d) => fmtNum(d.closingQty ?? d.closing) },
      { key: 'unit', label: 'Unit' },
    ]),
  }

  if (map[key]?.length) return map[key]

  // Fallback: prefer human name fields, never show *Id columns
  const PREFERRED = [
    'name', 'title', 'username', 'userName', 'customerName', 'staffName', 'supplierName', 'riderName',
    'waiterName', 'itemName', 'phone', 'email', 'amount', 'total', 'totalAmount', 'status', 'type',
    'category', 'method', 'paymentMethod', 'date', 'invoiceNo', 'billNo', 'orderNo', 'tokenNo',
    'tableNo', 'orderType', 'role', 'note', 'notes', 'reason', 'remarks', 'description',
  ]
  const ID_KEY = /(^|_)(id|_id)$/i
  const keys = new Set()
  for (const k of PREFERRED) {
    if (sampleRows.some((r) => r?.[k] !== undefined && r[k] !== null && r[k] !== '')) keys.add(k)
    if (keys.size >= 10) break
  }
  if (keys.size < 10) {
    for (const r of sampleRows) {
      for (const [k, v] of Object.entries(r || {})) {
        if (keys.size >= 10) break
        if (k === '_id' || k === '__v' || k === 'branchId' || ID_KEY.test(k) || keys.has(k)) continue
        if (v == null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') keys.add(k)
      }
      if (keys.size >= 10) break
    }
  }
  return Array.from(keys).map((k) => ({
    key: k,
    label: k.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase()),
    get: (d) => fmtCell(d[k]),
  }))
}

function fmtCell(v) {
  if (v == null) return dash
  if (typeof v === 'number') return v.toLocaleString()
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'object') {
    if (v.$date) return String(v.$date).slice(0, 19)
    if (v.name) return String(v.name)
    return JSON.stringify(v).slice(0, 60)
  }
  const s = String(v)
  // Hide raw ObjectId-looking values in fallback
  if (/^[a-f0-9]{24}$/i.test(s)) return dash
  return s.length > 80 ? `${s.slice(0, 80)}…` : s
}

export function cellValue(col, doc) {
  try {
    const v = col.get ? col.get(doc) : doc?.[col.key]
    if (v == null || v === '') return dash
    if (typeof v === 'boolean') return v ? 'Yes' : 'No'
    return String(v)
  } catch {
    return dash
  }
}
