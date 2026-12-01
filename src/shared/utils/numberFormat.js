/** App-wide money / amount display: always exactly 2 digits after the decimal. */
export const NUM_FRAC = Object.freeze({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Round to 2 decimal places (avoids 2.150000000000002). Never calls toFixed/toLocaleString (those may call round2). */
export function round2(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  const scaled = Math.round((v + Number.EPSILON) * 100)
  // Integer cents → decimal; parseFloat keeps String()/JSX from showing float tails
  return parseFloat(`${scaled / 100}`)
}

/** Display helper for JSX: always a clean 2-decimal string. */
export function disp2(n) {
  const v = round2(n)
  const sign = v < 0 ? '-' : ''
  const abs = Math.abs(v)
  const int = Math.floor(abs + 1e-9)
  const frac = Math.round((abs - int) * 100 + 1e-9)
  return `${sign}${int}.${String(frac).padStart(2, '0')}`
}

export function fmtNum(n) {
  // Prefer disp2 path so we never recurse through patched toLocaleString during install edge cases
  try {
    return round2(n).toLocaleString(undefined, NUM_FRAC)
  } catch {
    return disp2(n)
  }
}

export function fmtMoney(n, prefix = 'PKR ') {
  return `${prefix}${fmtNum(n)}`
}

/**
 * Force Number display to 2 decimal places app-wide:
 * - toLocaleString always min/max 2
 * - toString / template literals round float noise (2.150000000000002 → 2.15)
 */
export function installTwoDecimalLocale() {
  if (typeof Number === 'undefined') return
  if (Number.prototype.__twoDecimalLocaleInstalled) return

  const origLocale = Number.prototype.toLocaleString
  const origToString = Number.prototype.toString
  const origToFixed = Number.prototype.toFixed

  Number.prototype.toLocaleString = function toLocaleStringTwoDecimals(locales, options) {
    const opts = options && typeof options === 'object' ? { ...options } : {}
    opts.minimumFractionDigits = 2
    opts.maximumFractionDigits = 2
    const rounded = round2(this)
    return origLocale.call(rounded, locales, opts)
  }

  Number.prototype.toFixed = function toFixedTwoDecimals(digits) {
    const d = digits == null ? 2 : Number(digits)
    if (!Number.isFinite(d)) return origToFixed.call(round2(this), 2)
    const places = Math.max(0, d)
    // Money / UI amounts: round to 2. Higher precision (GPS, etc.) kept as requested.
    if (places <= 2) return origToFixed.call(round2(this), places)
    return origToFixed.call(this, places)
  }

  Number.prototype.toString = function toStringRounded(radix) {
    if (arguments.length > 0 && radix !== 10) return origToString.call(this, radix)
    const n = Number(this)
    if (!Number.isFinite(n)) return origToString.call(this)
    const rounded = round2(n)
    if (Object.is(rounded, -0) || rounded === 0) return '0'
    // Keep whole numbers clean (order counts, etc.)
    if (Number.isInteger(rounded)) return String(rounded)
    return origToFixed.call(rounded, 2)
  }

  Object.defineProperty(Number.prototype, '__twoDecimalLocaleInstalled', {
    value: true,
    enumerable: false,
    configurable: false,
  })
}
