import crypto from 'crypto'

const ALGO = 'aes-256-gcm'
const IV_LEN = 12
const PREFIX = 'enc1.'

function secretBytes() {
  const raw = String(process.env.LICENSE_SECRET || process.env.JWT_SECRET || 'dev_license_secret_change_me')
  return crypto.createHash('sha256').update(raw).digest()
}

/** Encrypt a UTF-8 string → enc1.<base64(iv.tag.ciphertext)> */
export function encryptLicenseValue(plain) {
  const text = String(plain ?? '')
  if (!text) return ''
  const iv = crypto.randomBytes(IV_LEN)
  const cipher = crypto.createCipheriv(ALGO, secretBytes(), iv)
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return PREFIX + Buffer.concat([iv, tag, enc]).toString('base64')
}

/** Decrypt enc1.* → UTF-8; legacy plaintext returned unchanged */
export function decryptLicenseValue(blob) {
  const raw = String(blob || '')
  if (!raw) return ''
  if (!raw.startsWith(PREFIX)) return raw // legacy plaintext
  try {
    const buf = Buffer.from(raw.slice(PREFIX.length), 'base64')
    if (buf.length < IV_LEN + 16 + 1) return ''
    const iv = buf.subarray(0, IV_LEN)
    const tag = buf.subarray(IV_LEN, IV_LEN + 16)
    const data = buf.subarray(IV_LEN + 16)
    const decipher = crypto.createDecipheriv(ALGO, secretBytes(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    return ''
  }
}

export function hashLicenseKey(key) {
  return crypto.createHash('sha256').update(String(key || '').trim().toUpperCase()).digest('hex')
}
