/** App-wide money / amount display: always exactly 2 digits after the decimal. */
export const NUM_FRAC = Object.freeze({
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function fmtNum(n) {
  const v = Number(n)
  const x = Number.isFinite(v) ? v : 0
  return x.toLocaleString(undefined, NUM_FRAC)
}

export function fmtMoney(n, prefix = 'PKR ') {
  return `${prefix}${fmtNum(n)}`
}

/**
 * Force Number#toLocaleString to always use 2 fraction digits.
 * Covers bare `.toLocaleString()` and helpers that pass other fraction options.
 */
export function installTwoDecimalLocale() {
  if (typeof Number === 'undefined') return
  if (Number.prototype.__twoDecimalLocaleInstalled) return

  const orig = Number.prototype.toLocaleString
  Number.prototype.toLocaleString = function toLocaleStringTwoDecimals(locales, options) {
    const opts = options && typeof options === 'object' ? { ...options } : {}
    opts.minimumFractionDigits = 2
    opts.maximumFractionDigits = 2
    return orig.call(this, locales, opts)
  }
  Object.defineProperty(Number.prototype, '__twoDecimalLocaleInstalled', {
    value: true,
    enumerable: false,
    configurable: false,
  })
}
