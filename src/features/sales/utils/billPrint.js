import { groupItemsByCategory, getCategoryPackagePrice, dealGroupHeaderLabel, resolveMenuUnitPrice } from '@features/sales/utils/cartUtils.js'
import { THERMAL_SLIP_CSS, PROFESSIONAL_SLIP_CSS } from '@features/sales/utils/thermalCss.js'
import { openSlipPreviewDialog } from '@features/sales/utils/slipPreview.js'
import { printThermalInPage, trySilentPrint, tryElectronPrintDialog, fmt, escapeHtml } from '@features/sales/utils/shared.js'

/** Only the official bank/Raast QR image works with payment apps — plain IBAN QR is invalid. */
function resolveBankQrDataUrl(settings = {}) {
  if (!settings?.printBankQrOnBill) return ''
  return String(settings.bankQrImage || '').trim()
}

const slipImageCache = new Map()

/** Thermal slips only show a tiny logo/QR. Full settings images are hundreds of KB and slow both the dialog and PDF print. */
function shrinkImageForSlip(src, maxPx = 160) {
  const raw = String(src || '')
  if (!raw.startsWith('data:image')) return Promise.resolve(raw)
  const key = `${maxPx}:${raw.length}:${raw.slice(0, 64)}`
  if (slipImageCache.has(key)) return Promise.resolve(slipImageCache.get(key))
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const nw = img.naturalWidth || maxPx
        const nh = img.naturalHeight || maxPx
        const scale = Math.min(1, maxPx / Math.max(nw, nh))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(nw * scale))
        canvas.height = Math.max(1, Math.round(nh * scale))
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
        const out = canvas.toDataURL('image/jpeg', 0.72)
        slipImageCache.set(key, out)
        resolve(out)
      } catch {
        resolve(raw)
      }
    }
    img.onerror = () => resolve(raw)
    img.src = raw
  })
}

// Core: Sale receipt printer (used on payment and reprint)
export async function printSaleReceiptUtil(opts = {}) {
  try {
    const state = opts.state || {}
    const menu = Array.isArray(state.menu) ? state.menu : []
    const items = Array.isArray(opts.items) ? opts.items : []
    const company = state?.settings?.companyName || 'Restaurant POS'
    // Logo source preference: prefer settings-provided logo first, then any explicit override.
    // This avoids trying a non-existent public file first (which would 404 in packaged Electron).
    const logoCandidates = [
      state?.settings?.receiptLogo,
      state?.settings?.logo,
      state?.settings?.logoUrl,
      opts.logoUrl,
    ]
    .filter(Boolean)
    // Drop known missing fallback used in some flows
    .filter(u => !/receipt-logo\.png\.jpg$/i.test(String(u||'')))
    const logoUrl = logoCandidates[0] || ''
    const phone = state?.settings?.phone || ''
    const titleText = (opts.title || 'Sale Receipt')
    const address = state?.settings?.address || ''
    // Use provided createdAt for reprint, otherwise current time for new sale
    const saleDate = opts.createdAt ? new Date(opts.createdAt) : new Date()
    const dateStr = saleDate.toLocaleDateString()
    const timeStr = saleDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
    // Track if this is a reprint (has original timestamp)
    const isReprint = !!opts.createdAt

    const categories = Array.isArray(state.categories) ? state.categories : []
    const orderType = opts.orderType || 'Take-away'
    const getMenuItem = (id) => menu.find(m => m.id === id)
    const getRate = (m, it) => {
      if (typeof it?.price === 'number' && Number.isFinite(it.price)) return Number(it.price || 0)
      // Foodpanda / custom / menu — same rules as cart (priceFoodpanda when set)
      return resolveMenuUnitPrice(m, orderType, it)
    }
    const getSizeCode = (it) => String(it?.mods?.size || it?.size || '').trim().toUpperCase()
    const getName = (m, it) => it?.custom?.name || m?.name || it?.name || it?.itemName || 'Item'
    const buildDisplayName = (it) => {
      const m = getMenuItem(it.itemId)
      const size = getSizeCode(it)
      const ids = Array.isArray(it?.mods?.flavours) ? it.mods.flavours : []
      if (ids.length) {
        const names = ids.map(id => (getMenuItem(id)?.name || '')).filter(Boolean)
        const title = names.join(' + ') || getName(m, it)
        return size ? `${title} (${size})` : title
      }
      const base = getName(m, it)
      return size ? `${base} (${size})` : base
    }
    const qty = (it) => Number(it?.qty || 0)

    // Totals — category package price (when set) ignores item prices
    const groups = groupItemsByCategory(items, menu, categories)
    let subtotal = 0
    for (const g of groups) {
      const pkg = Number(g.packagePrice || 0) || getCategoryPackagePrice(g.category, g.items[0]?.it)
      if (pkg > 0) {
        const dealQty = Math.max(1, Number(g.dealQty || g.items[0]?.it?.mods?.dealQty || 1))
        subtotal += pkg * dealQty
      } else {
        for (const { it, menuItem } of g.items) {
          subtotal += getRate(menuItem, it) * qty(it)
        }
      }
    }
    const itemsDiscount = Number(opts.itemsDiscount || 0)
    const billDiscount = Number(opts.billDiscount || 0)
    const taxAmt = Number(opts.taxAmt || 0)
    const serviceAmt = Number(opts.serviceAmt || 0)
    const deliveryAmt = Number(opts.deliveryAmt || 0)
    const total = Math.max(0, subtotal - itemsDiscount - billDiscount + taxAmt + serviceAmt + deliveryAmt)
    const tipAmt = Math.max(0, Number(opts.tipAmount || 0))

    const BANK_CHANNELS = { ubl: 'UBL', mcb: 'MCB', bank_account: 'Bank Account', jazzcash: 'JazzCash', easypaisa: 'EasyPaisa', sadapay: 'SadaPay', nayapay: 'NayaPay', raast: 'Raast', upaisa: 'UPaisa', zindigi: 'Zindigi' }
    const payMethodLabel = (p) => {
      const m = String(p?.method || '').toLowerCase()
      if (m === 'bank') {
        return `Bank (${BANK_CHANNELS[p.bankChannel] || p.bankChannel || 'Transfer'}${p.bankLast4 ? ` ····${p.bankLast4}` : ''})`
      }
      if (m === 'card') return `Card${p.bankLast4 ? ` ····${p.bankLast4}` : ''}`
      if (m === 'staff') return `Staff (${p.staffName || opts.staffName || 'Member'})`
      if (m === 'cash') return 'Cash'
      return m ? m.charAt(0).toUpperCase() + m.slice(1) : 'Pay'
    }
    const splitPays = Array.isArray(opts.payments) ? opts.payments.filter(p => Number(p?.amount || 0) > 0) : []
    const isSplit = splitPays.length > 1 || String(opts.paymentMethod || '').toLowerCase() === 'split'
    const cashPaidFromTenders = splitPays
      .filter(p => String(p.method || '').toLowerCase() === 'cash')
      .reduce((s, p) => s + Number(p.amount || 0), 0)
    const nonCashPaid = splitPays
      .filter(p => String(p.method || '').toLowerCase() !== 'cash')
      .reduce((s, p) => s + Number(p.amount || 0), 0)
    // Cash paid = what the cashier actually collected (includes waiter tip).
    // Prefer stored cashReceived; otherwise tender cash + tip (payments store bill portion only).
    const cashReceivedOpt = Math.max(0, Number(opts.cashReceived || 0))
    const cashPaid = cashReceivedOpt > 0
      ? cashReceivedOpt
      : (splitPays.length
        ? cashPaidFromTenders + tipAmt
        : total + tipAmt)
    // Change only against the cash portion of a split bill
    const cashDue = splitPays.length ? Math.max(0, total - nonCashPaid) : total
    const balance = tipAmt > 0 ? 0 : Math.max(0, cashPaid - cashDue)

    const pmRaw = (opts.paymentMethod || 'Cash').toString()
    const pmLower = pmRaw.toLowerCase()
    const paymentType = isSplit && splitPays.length
      ? `Split (${splitPays.map(payMethodLabel).join(' + ')})`
      : splitPays.length === 1
        ? payMethodLabel(splitPays[0])
        : pmLower === 'bank'
          ? `Bank (${BANK_CHANNELS[opts.bankChannel] || opts.bankChannel || 'Transfer'}${opts.bankLast4 ? ` ····${opts.bankLast4}` : ''})`
          : pmLower === 'card'
            ? `Card${opts.bankLast4 ? ` ····${opts.bankLast4}` : ''}`
          : pmLower === 'staff'
            ? `Staff (${opts.staffName || 'Member'})`
            : pmLower === 'split'
              ? 'Split'
              : pmRaw.charAt(0).toUpperCase() + pmRaw.slice(1)

    const paidLabel = (() => {
      if (isSplit) return 'Total paid'
      const m = String(splitPays[0]?.method || pmLower || 'cash').toLowerCase()
      if (m === 'card') return 'Card paid'
      if (m === 'bank') return 'Bank paid'
      if (m === 'foodpanda') return 'Foodpanda paid'
      if (m === 'staff') return 'Staff charged'
      return 'Cash paid'
    })()
    // Method totals include tip when collected on that tender
    const collectedTotal = Math.max(
      cashPaid,
      total + tipAmt,
      splitPays.reduce((s, p) => s + Number(p.amount || 0), 0),
    )
    const paymentBreakdownHtml =
      (splitPays.length
        ? splitPays.map(p =>
            `<div class="kv"><span>${escapeHtml(payMethodLabel(p))} paid</span><span>${fmt(Number(p.amount || 0))}</span></div>`,
          ).join('')
        : `<div class="kv"><span>${escapeHtml(paidLabel)}</span><span>${fmt(collectedTotal)}</span></div>`)
      + (tipAmt > 0 ? `<div class="kv"><span>Waiter tip (included)</span><span>${fmt(tipAmt)}</span></div>` : '')
      + (!splitPays.length && tipAmt <= 0 && cashPaidFromTenders >= 0
        ? `<div class="kv"><span>Cash balance</span><span>${fmt(balance)}</span></div>`
        : '')
    const waiter = opts.waiter || (opts.waiterId ? (state.staff||[]).find(s=>s.id===opts.waiterId)?.name : '') || '-'
    const rider = opts.rider || (opts.riderId ? (state.riders||[]).find(r=>r.id===opts.riderId)?.name : '') || ''
    const tableNo = opts.tableNo || ''
    const floor = opts.floor || opts.tableFloor || ''
    const tokenNo = opts.tokenNo || opts.token || ''
    const billNo = opts.billNoOverride || opts.billNo || ''
    const orderNo = opts.receiptOrderNo || opts.orderNo || ''
    const customer = opts.customer || { name: '', address: '', phone: '' }

    const rowsHtml = groups.map((g) => {
      const pkg = Number(g.packagePrice || 0) || getCategoryPackagePrice(g.category, g.items[0]?.it)
      const dealQty = Math.max(1, Number(g.dealQty || g.items[0]?.it?.mods?.dealQty || 1))
      const showHead = g.showHeader !== false && !!String(g.categoryName || '').trim()
      const headLabel = showHead ? dealGroupHeaderLabel({ ...g, dealQty }) : ''
      const head = showHead
        ? `<tr class="cat-head"><td class="desc" colspan="4">${escapeHtml(headLabel)}</td></tr>`
        : ''
      const itemRows = g.items.map(({ it, menuItem }) => {
        const name = buildDisplayName(it)
        if (pkg > 0) {
          return `<tr class="${showHead ? 'cat-item' : ''}">
            <td class="desc">${escapeHtml(name)}</td>
            <td class="qty">${qty(it)}</td>
            <td class="rate"></td>
            <td class="amount"></td>
          </tr>`
        }
        const rate = getRate(menuItem, it)
        const amount = rate * qty(it)
        return `<tr class="${showHead ? 'cat-item' : ''}">
          <td class="desc">${escapeHtml(name)}</td>
          <td class="qty">${qty(it)}</td>
          <td class="rate">${fmt(rate)}</td>
          <td class="amount">${fmt(amount)}</td>
        </tr>`
      }).join('')
      const priceRow = pkg > 0 && showHead
        ? `<tr class="cat-price">
            <td class="desc">${escapeHtml(g.categoryName)} price</td>
            <td class="qty">${dealQty}</td>
            <td class="rate">${fmt(pkg)}</td>
            <td class="amount">${fmt(pkg * dealQty)}</td>
          </tr>`
        : ''
      return head + itemRows + priceRow
    }).join('')

    // Prefer silent printing when a Bill/Customer Bill printer is configured
    const deviceName = opts.deviceName || state?.settings?.billPrinterName || ''
    const auto = opts.autoPrint !== false
    const toAbsolute = (u)=>{
      try {
        if (!u) return ''
        if (/^(data:|https?:|file:)/i.test(u)) return u
        const isFileProto = String(window.location.protocol).startsWith('file')
        // Under file://, leading slash points to filesystem root and will fail; make it relative
        if (u.startsWith('/')) {
          if (isFileProto) {
            return new URL('.' + u, window.location.href).href
          }
          return window.location.origin + u
        }
        return new URL(u, window.location.href).href
      } catch { return u }
    }
    const logoAbs = await shrinkImageForSlip(toAbsolute(logoUrl), 160)
    const bankQrSrc = await shrinkImageForSlip(resolveBankQrDataUrl(state?.settings || {}), 180)
    const bankQrLabel = String(state?.settings?.bankQrLabel || 'Scan to pay').trim() || 'Scan to pay'
    const bankQrHint = String(state?.settings?.bankQrPayload || '').trim()
    const showBankPay = Boolean(state?.settings?.printBankQrOnBill) && (bankQrSrc || bankQrHint)
    const bankQrHtml = showBankPay
      ? `<div class="pay-qr">
    <div class="pay-qr-label">${escapeHtml(bankQrLabel)}</div>
    ${bankQrSrc ? `<img alt="Pay QR" src="${escapeHtml(bankQrSrc)}" />` : ''}
    ${bankQrHint ? `<div class="pay-qr-hint">${escapeHtml(bankQrHint)}</div>` : ''}
  </div>`
      : ''
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Sale Receipt</title>
  <base href="${escapeHtml(window.location.href)}" />
  <style>
    ${THERMAL_SLIP_CSS}
    ${PROFESSIONAL_SLIP_CSS}
  </style>
</head>
<body>
  <div class="brand">
    <img id="receiptLogo" alt="logo" src="${escapeHtml(logoAbs)}" onerror="this.style.display='none'" />
    ${company ? `<div class="brand-name">${escapeHtml(company)}</div>` : ''}
    ${phone ? `<div class="brand-meta">Contact : ${escapeHtml(phone)}</div>` : ''}
    ${address ? `<div class="brand-meta">${escapeHtml(address)}</div>` : ''}
  </div>

  <div class="chip">${escapeHtml(titleText)}</div>
  ${tokenNo ? `<div class="chip chip-token">Token No: <span class="token-num">${escapeHtml(String(tokenNo))}</span></div>` : ''}

  <div class="block">
    <table class="kvtable"><tbody>
      ${billNo ? `<tr><td>Bill No</td><td class="val">${escapeHtml(String(billNo))}</td></tr>` : ''}
      <tr><td>Date &amp; Time</td><td class="val">${dateStr} ${timeStr}</td></tr>
      ${isReprint ? `<tr><td>Reprint</td><td class="val">REPRINT</td></tr>` : ''}
      <tr><td>Payment Type</td><td class="val">${escapeHtml(paymentType)}</td></tr>
      ${opts.deliveryDate ? `<tr><td>Delivery Date</td><td class="val">${escapeHtml(String(opts.deliveryDate))}</td></tr>` : ''}
      ${customer?.name ? `<tr><td>Name</td><td class="val">${escapeHtml(customer.name)}</td></tr>` : ''}
      ${customer?.address ? `<tr><td>Address</td><td class="val">${escapeHtml(customer.address)}</td></tr>` : ''}
      ${customer?.phone ? `<tr><td>Phone</td><td class="val">${escapeHtml(customer.phone)}</td></tr>` : ''}
      ${opts.userName ? `<tr><td>User</td><td class="val">${escapeHtml(String(opts.userName))}</td></tr>` : ''}
      ${orderType ? `<tr><td>Channel</td><td class="val">${escapeHtml(orderType)}</td></tr>` : ''}
      ${tableNo ? `<tr><td>Table</td><td class="val">${escapeHtml(String(tableNo))}${floor ? ` / ${escapeHtml(floor)}` : ''}</td></tr>` : ''}
      ${rider ? `<tr><td>Rider</td><td class="val">${escapeHtml(rider)}</td></tr>` : ''}
    </tbody></table>
  </div>

  <table class="items">
    <colgroup>
      <col style="width:46%" />
      <col style="width:14%" />
      <col style="width:20%" />
      <col style="width:20%" />
    </colgroup>
    <thead>
      <tr><th class="desc">Item</th><th class="qty">Qty</th><th class="rate">Rate</th><th class="amount">Amt</th></tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="hr"></div>
  <div class="totals">
    <div class="kv"><span>Total amount</span><span>${fmt(subtotal)}</span></div>
    <div class="kv"><span>Discount</span><span>${fmt(itemsDiscount + billDiscount)}</span></div>
    ${serviceAmt ? `<div class="kv"><span>Service charges</span><span>${fmt(serviceAmt)}</span></div>` : ''}
    ${deliveryAmt ? `<div class="kv"><span>Delivery charges</span><span>${fmt(deliveryAmt)}</span></div>` : ''}
    ${taxAmt ? `<div class="kv"><span>Tax</span><span>${fmt(taxAmt)}</span></div>` : ''}
    <div class="kv total"><span>Net total</span><span>${fmt(total)}</span></div>
    ${paymentBreakdownHtml}
  </div>

  ${bankQrHtml}
  ${state?.settings?.billingFooter ? `<div class="footer">${escapeHtml(state.settings.billingFooter)}</div>` : ''}
</body>
</html>`

    // If auto print mode and printer configured, try silent/server print first (no dialog)
    if (auto && deviceName) {
      if (await trySilentPrint(html, 'bill', deviceName)) return
    }

    if (opts.previewInApp !== false) {
      openSlipPreviewDialog({
        html,
        printType: 'bill',
        deviceName,
        auto,
        title: 'Sale receipt',
        printBtnClass: 'receipt-print-btn',
        closeBtnClass: 'receipt-close-btn',
      })
      return
    }

    if (await tryElectronPrintDialog(html, deviceName)) return
    printThermalInPage(html)
  } catch {}
}

export function printReceiptUtil(_opts = {}) {}
export function printCustomerBillUtil(opts = {}) { return printSaleReceiptUtil(opts) }
export function printUnpaidCustomerBillUtil(_opts = {}) {}
export function printRiderSlipUtil(_opts = {}) {}
