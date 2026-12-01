const PERMANENT_KEYS = new Set([
  'PIZZA-PERMANENT-LICENSE-KEY0',
  'EPICSPIRE-PERMANENT',
  'EPIC-PERMANENT',
])

export function normalizeKey(key) {
  return String(key || '').trim().toUpperCase().replace(/\s+/g, '')
}

export function parsePrefixDays(key) {
  const up = normalizeKey(key)
  const m = up.match(/^([A-Z]{2,5})[-:](\d{1,4})$/)
  if (!m) return null
  return { prefix: m[1], days: parseInt(m[2], 10), key: up }
}

export function validateLegacyKey(key) {
  try {
    if (!key || typeof key !== 'string') return { valid: false, error: 'No license key' }
    const up = normalizeKey(key)
    if (PERMANENT_KEYS.has(up) || up.length === 24) {
      return { valid: true, expiryDate: null, daysRemaining: Infinity, permanent: true }
    }
    const parts = up.split('-')
    if (parts.length === 5 && parts[0] === 'PIZZA') {
      const year = parts[1]
      const monthDay = parts[2]
      if (year && monthDay && year.length === 4 && monthDay.length === 4) {
        const expiryDate = new Date(`${year}-${monthDay.slice(0, 2)}-${monthDay.slice(2, 4)}T23:59:59`)
        const now = new Date()
        if (now > expiryDate) return { valid: false, error: 'License expired', expired: true, expiryDate }
        const daysRemaining = Math.ceil((expiryDate - now) / (1000 * 60 * 60 * 24))
        return { valid: true, expiryDate, daysRemaining }
      }
    }
    return { valid: false, error: 'Invalid key' }
  } catch {
    return { valid: false, error: 'Invalid key' }
  }
}

function remainingFromInstall(installDate, days) {
  const [y, m, d] = String(installDate).split('-').map(n => parseInt(n, 10))
  const start = new Date(y, (m || 1) - 1, d || 1, 0, 0, 0)
  const expiry = new Date(start.getTime() + Number(days) * 24 * 60 * 60 * 1000)
  const now = new Date()
  const remaining = Math.ceil((expiry - now) / (1000 * 60 * 60 * 24))
  const valid = remaining >= 0
  return {
    valid,
    expiryDate: expiry,
    daysRemaining: valid ? remaining : -1,
    expired: !valid,
    error: valid ? undefined : 'License expired',
  }
}

/** Compute status from a stored license document (plain object). */
export function statusFromDoc(doc) {
  if (!doc) return { valid: false, error: 'No license key', daysRemaining: -1 }

  if (doc.permanent) {
    return { valid: true, expiryDate: null, daysRemaining: Infinity, permanent: true }
  }

  const k = normalizeKey(doc.key)
  if (!k && !(Number(doc.days) > 0 && doc.installDate)) {
    return { valid: false, error: 'No license key', daysRemaining: -1 }
  }

  if (k) {
    const legacy = validateLegacyKey(k)
    if (legacy.valid && legacy.permanent) return legacy
  }

  let days = Number(doc.days)
  let installStr = doc.installDate ? String(doc.installDate).slice(0, 10) : ''

  if (!Number.isFinite(days) || days <= 0) {
    const prefixDays = parsePrefixDays(k)
    if (prefixDays) days = prefixDays.days
  }

  if (Number.isFinite(days) && days > 0 && installStr) {
    return remainingFromInstall(installStr, days)
  }

  if (k) {
    const legacy = validateLegacyKey(k)
    return legacy.valid ? legacy : { valid: false, error: legacy.error || 'Invalid key', daysRemaining: -1 }
  }

  return { valid: false, error: 'No license key', daysRemaining: -1 }
}

export function isLicenseDevMode() {
  if (String(process.env.LICENSE_ENFORCE || '').toLowerCase() === 'true') return false
  if (String(process.env.LICENSE_SKIP || '').toLowerCase() === 'true') return true
  return process.env.NODE_ENV !== 'production'
}

export { PERMANENT_KEYS }
