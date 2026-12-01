import mongoose from 'mongoose'

// Singleton license document for this installation (browser / VPS deploy).
// Sensitive fields (key) are stored AES-encrypted at rest; keyHash is SHA-256.
const LicenseSchema = new mongoose.Schema({
  keyEnc: { type: String, default: '' }, // AES-256-GCM ciphertext of license key
  keyHash: { type: String, default: '' }, // SHA-256 of normalized key
  // Legacy plaintext key — migrated away on next save
  key: { type: String, default: '' },
  prefix: { type: String, default: '' },
  days: { type: Number, default: null },
  installDate: { type: String, default: '' }, // YYYY-MM-DD
  permanent: { type: Boolean, default: false },
}, { timestamps: true, collection: 'licenses' })

export default mongoose.model('License', LicenseSchema)
