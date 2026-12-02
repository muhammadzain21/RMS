/**
 * Split-aware tender helpers (server copy — keep in sync with src/shared/utils/saleTenders.js).
 */

export function normalizeTenderMethod(method) {
  const m = String(method || '').trim().toLowerCase()
  if (!m) return ''
  if (m === 'online' || m === 'transfer' || m === 'bank_transfer') return 'bank'
  if (m === 'food_panda' || m === 'food panda' || m === 'food-panda') return 'foodpanda'
  if (m === 'personal') return 'complimentary'
  return m
}

function saleBillTotal(sale) {
  const n = Number(sale?.total ?? sale?.totalAmount ?? 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function saleTipTotal(sale) {
  const n = Number(sale?.tipAmount || 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function getSalePayments(sale) {
  const raw = Array.isArray(sale?.payments) ? sale.payments : []
  const pays = raw
    .map((p) => {
      const method = normalizeTenderMethod(p?.method || p?.paymentMethod || p?.type)
      const amount = Math.max(0, Number(p?.amount ?? p?.amt ?? p?.value ?? 0))
      return {
        method,
        amount,
        bankChannel: p?.bankChannel || '',
        bankLast4: p?.bankLast4 || '',
        staffId: p?.staffId || '',
        staffName: p?.staffName || '',
      }
    })
    .filter((p) => p.method && p.amount > 0)

  if (pays.length) return pays

  const pm = normalizeTenderMethod(sale?.paymentMethod || '')
  if (!pm || pm === 'split') return []

  const bill = saleBillTotal(sale)
  const tip = ['cash', 'card', 'bank', 'foodpanda'].includes(pm) ? saleTipTotal(sale) : 0
  const amount = bill + tip
  if (amount <= 0 && pm !== 'cash') return []
  return [{
    method: pm,
    amount: Math.max(0, amount),
    bankChannel: sale?.bankChannel || '',
    bankLast4: sale?.bankLast4 || '',
    staffId: sale?.staffId || '',
    staffName: sale?.staffName || '',
  }]
}

const TIPPABLE = new Set(['cash', 'card', 'bank', 'foodpanda'])

export function getSalePaymentsBillOnly(sale) {
  const pays = getSalePayments(sale).map((p) => ({ ...p }))
  let tipLeft = saleTipTotal(sale)
  if (tipLeft <= 0) {
    const collected = pays.reduce((a, p) => a + p.amount, 0)
    const bill = saleBillTotal(sale)
    tipLeft = Math.max(0, collected - bill)
  }
  if (tipLeft <= 0) return pays

  for (let i = pays.length - 1; i >= 0 && tipLeft > 0; i -= 1) {
    if (!TIPPABLE.has(pays[i].method)) continue
    const take = Math.min(tipLeft, pays[i].amount)
    pays[i].amount -= take
    tipLeft -= take
  }
  return pays.filter((p) => p.amount > 0)
}

function wantSet(methods) {
  return new Set((Array.isArray(methods) ? methods : [methods]).map(normalizeTenderMethod).filter(Boolean))
}

export function saleTenderAmt(sale, methods) {
  const want = wantSet(methods)
  if (!want.size) return 0
  return getSalePayments(sale)
    .filter((p) => want.has(p.method))
    .reduce((a, p) => a + p.amount, 0)
}

export function saleTenderBillAmt(sale, methods) {
  const want = wantSet(methods)
  if (!want.size) return 0
  return getSalePaymentsBillOnly(sale)
    .filter((p) => want.has(p.method))
    .reduce((a, p) => a + p.amount, 0)
}

export function saleTenderTipAmt(sale, methods = 'cash') {
  const want = wantSet(methods)
  return Math.max(0, saleTenderAmt(sale, [...want]) - saleTenderBillAmt(sale, [...want]))
}

export function hasSaleTender(sale, methods) {
  return saleTenderAmt(sale, methods) > 0
}

/** Canonical tender buckets — keep in sync with src/shared/utils/saleTenders.js */
export function sumSalesByTender(sales) {
  const list = Array.isArray(sales) ? sales : []
  let cash = 0
  let card = 0
  let bank = 0
  let foodpanda = 0
  let staff = 0
  let cashTips = 0
  for (const s of list) {
    cash += saleTenderAmt(s, 'cash')
    card += saleTenderAmt(s, 'card')
    bank += saleTenderAmt(s, ['bank', 'online'])
    staff += saleTenderBillAmt(s, ['staff', 'complimentary', 'personal'])
    cashTips += saleTenderTipAmt(s, 'cash')
    const fp = saleTenderAmt(s, 'foodpanda')
    if (fp > 0) foodpanda += fp
    else if (isFoodpandaSale(s)) {
      const bill = Number(s?.total ?? s?.totalAmount ?? 0)
      foodpanda += Number.isFinite(bill) && bill > 0 ? bill : 0
    }
  }
  return { cash, card, bank, foodpanda, staff, cashTips }
}

export function formatSalePaymentMode(sale) {
  const pays = getSalePayments(sale)
  if (pays.length > 1 || normalizeTenderMethod(sale?.paymentMethod) === 'split') {
    return pays.length
      ? `SPLIT (${pays.map(p => `${String(p.method || '').toUpperCase()} ${Number(p.amount || 0)}`).join(' + ')})`
      : 'SPLIT'
  }
  const pm = (pays[0]?.method || normalizeTenderMethod(sale?.paymentMethod) || 'cash').toUpperCase()
  if (pm === 'BANK') {
    const ch = {
      ubl: 'UBL',
      mcb: 'MCB',
      bank_account: 'BANK ACCOUNT',
      jazzcash: 'JAZZCASH',
      easypaisa: 'EASYPAISA',
      sadapay: 'SADAPAY',
      nayapay: 'NAYAPAY',
      raast: 'RAAST',
      upaisa: 'UPAISA',
      zindigi: 'ZINDIGI',
    }[String(sale?.bankChannel || pays[0]?.bankChannel || '').toLowerCase()] || 'TRANSFER'
    const last4 = sale?.bankLast4 || pays[0]?.bankLast4 || ''
    return `BANK (${ch}${last4 ? ` ····${last4}` : ''})`
  }
  if (pm === 'CARD') {
    const last4 = sale?.bankLast4 || pays[0]?.bankLast4 || ''
    return `CARD${last4 ? ` ····${last4}` : ''}`
  }
  if (pm === 'STAFF') {
    return `STAFF (${sale?.staffName || pays[0]?.staffName || 'Member'})`
  }
  if (pm === 'COMPLIMENTARY' || pm === 'PERSONAL') return 'PERSONAL'
  if (pm === 'FOODPANDA') return 'FOODPANDA'
  return pm || 'CASH'
}

export function isFoodpandaOrderType(sale) {
  const t = String(sale?.orderType || '').trim().toLowerCase()
  return t === 'foodpanda' || t === 'food panda' || t === 'drive-thru' || t === 'drivethru'
}

/** Foodpanda sales bucket = Foodpanda tender (not merely Foodpanda order type). */
export function isFoodpandaSale(sale) {
  if (hasSaleTender(sale, ['foodpanda'])) return true
  if (!isFoodpandaOrderType(sale)) return false
  const pays = Array.isArray(sale?.payments) ? sale.payments : []
  if (pays.length) return false
  const pm = normalizeTenderMethod(sale?.paymentMethod || '')
  return pm === 'foodpanda'
}
