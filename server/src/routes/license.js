import { Router } from 'express'
import License from '../models/License.js'
import { authRequired } from '../middleware/auth.js'
import {
  normalizeKey,
  parsePrefixDays,
  validateLegacyKey,
  statusFromDoc,
  isLicenseDevMode,
} from '../utils/licenseLogic.js'
import {
  encryptLicenseValue,
  decryptLicenseValue,
  hashLicenseKey,
} from '../utils/licenseCrypto.js'

const router = Router()

async function getOrCreateDoc() {
  let doc = await License.findOne().sort({ updatedAt: -1 })
  if (!doc) doc = await License.create({})
  return doc
}

function plainKeyFromDoc(doc) {
  if (doc.keyEnc) return decryptLicenseValue(doc.keyEnc)
  return String(doc.key || '')
}

function docToStatusInput(doc) {
  const o = doc.toObject ? doc.toObject() : { ...doc }
  o.key = plainKeyFromDoc(doc)
  return o
}

function withMeta(status) {
  return {
    ...status,
    expiryDate: status.expiryDate ? new Date(status.expiryDate).toISOString() : null,
    grantedDays: status.grantedDays ?? null,
    installDate: status.installDate || null,
    dev: isLicenseDevMode(),
    source: 'server',
  }
}

async function applyTimedLicense(doc, { days, prefix = 'ES', key = '' }) {
  const n = Math.max(1, Math.min(3650, parseInt(String(days), 10) || 30))
  const p = String(prefix || 'ES').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'ES'
  const install = new Date().toISOString().slice(0, 10)
  const plainKey = key ? normalizeKey(key) : `${p}-${n}`
  doc.keyEnc = encryptLicenseValue(plainKey)
  doc.keyHash = hashLicenseKey(plainKey)
  doc.key = '' // wipe legacy plaintext
  doc.prefix = p
  doc.days = n
  doc.installDate = install
  doc.permanent = false
  await doc.save()
  return doc
}

async function applyPermanent(doc, key = 'EPICSPIRE-PERMANENT') {
  const plainKey = normalizeKey(key) || 'EPICSPIRE-PERMANENT'
  doc.keyEnc = encryptLicenseValue(plainKey)
  doc.keyHash = hashLicenseKey(plainKey)
  doc.key = ''
  doc.prefix = ''
  doc.days = null
  doc.installDate = ''
  doc.permanent = true
  await doc.save()
  return doc
}

// Public — needed for the blocking gate before login
router.get('/status', async (_req, res) => {
  try {
    const doc = await getOrCreateDoc()
    const input = docToStatusInput(doc)
    const st = statusFromDoc(input)
    st.grantedDays = doc.permanent ? null : (Number.isFinite(Number(doc.days)) ? Number(doc.days) : null)
    st.installDate = doc.installDate || null
    return res.json(withMeta(st))
  } catch (e) {
    return res.status(500).json({ valid: false, error: String(e?.message || e), daysRemaining: -1, dev: isLicenseDevMode() })
  }
})

// Public activate by key (PREFIX-DAYS e.g. ES-30, or permanent / legacy keys)
router.post('/activate', async (req, res) => {
  try {
    const k = normalizeKey(req.body?.key)
    if (!k) return res.status(400).json({ ok: false, error: 'Enter a license key' })

    const doc = await getOrCreateDoc()
    const prefixDays = parsePrefixDays(k)

    if (prefixDays) {
      await applyTimedLicense(doc, { days: prefixDays.days, prefix: prefixDays.prefix, key: prefixDays.key })
    } else {
      const v = validateLegacyKey(k)
      if (!v.valid) return res.status(400).json({ ok: false, error: v.error || 'Invalid license key' })
      if (v.permanent) await applyPermanent(doc, k)
      else {
        // dated legacy key — store as permanent-style valid key without day counter
        doc.keyEnc = encryptLicenseValue(k)
        doc.keyHash = hashLicenseKey(k)
        doc.key = ''
        doc.prefix = ''
        doc.days = null
        doc.installDate = ''
        doc.permanent = false
        await doc.save()
      }
    }

    const status = withMeta(statusFromDoc(docToStatusInput(doc)))
    if (!status.valid) return res.status(400).json({ ok: false, error: status.error || 'License expired or invalid', status })
    return res.json({ ok: true, status })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) })
  }
})

// SuperAdmin: set / edit subscription days (Save License)
router.post('/grant', authRequired, async (req, res) => {
  try {
    if (req.user?.role !== 'SuperAdmin') {
      return res.status(403).json({ ok: false, error: 'SuperAdmin only' })
    }
    const permanent = !!req.body?.permanent
    const days = Math.max(1, Math.min(3650, parseInt(String(req.body?.days ?? 30), 10) || 30))
    const prefix = String(req.body?.prefix || 'ES').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5) || 'ES'

    const doc = await getOrCreateDoc()
    if (permanent) await applyPermanent(doc)
    else await applyTimedLicense(doc, { days, prefix })

    const status = withMeta(statusFromDoc(docToStatusInput(doc)))
    status.grantedDays = permanent ? null : days
    status.installDate = doc.installDate || null
    return res.json({ ok: true, status })
  } catch (e) {
    return res.status(500).json({ ok: false, error: String(e?.message || e) })
  }
})

export default router
