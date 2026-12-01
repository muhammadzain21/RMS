import { useEffect, useState } from 'react'

// Blocking license gate for packaged Electron + browser/VPS deploys.
// When expired/missing (non-dev), blocks the POS with a contact-admin dialog.
export default function LicenseGate() {
  const [status, setStatus] = useState(null)
  const [manualOpen, setManualOpen] = useState(false)

  const hasLicenseApi = typeof window !== 'undefined' && !!window.license

  useEffect(() => {
    if (!hasLicenseApi) return
    let mounted = true
    window.license.getStatus?.().then(s => { if (mounted && s) setStatus(s) }).catch(() => {})
    const unsub = window.license.onStatus?.(s => { if (mounted && s) setStatus(s) })
    const onManualOpen = () => setManualOpen(true)
    window.addEventListener('app:open-license-dialog', onManualOpen)
    return () => {
      mounted = false
      try { unsub && unsub() } catch {}
      window.removeEventListener('app:open-license-dialog', onManualOpen)
    }
  }, [hasLicenseApi])

  const blocking = !!(status && !status.dev && !status.valid)
  // Manual open only while still valid (renew reminder) — expired uses blocking dialog only
  const showManual = !!(status && manualOpen && status.valid)
  const show = hasLicenseApi && status && (blocking || showManual)
  if (!show) return null

  const expired = status.expired || (status.daysRemaining != null && status.daysRemaining < 0)
  const expiryText = status.expiryDate ? new Date(status.expiryDate).toLocaleDateString() : ''

  // Expired / missing — app must not work; contact administrator
  if (blocking) {
    return (
      <div className="app-full-bleed fixed inset-0 z-[100] bg-gray-950/95 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white dark:bg-gray-900 border-2 border-rose-500/50 rounded-2xl shadow-2xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600 text-xl font-bold">!</div>
          <div className="text-xl font-bold text-gray-900 dark:text-gray-100">
            {expired ? 'License Expired' : 'License Required'}
          </div>
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            {expired
              ? `Your license expired${expiryText ? ` on ${expiryText}` : ''}. Contact administrator.`
              : 'No valid license found. Contact administrator.'}
          </p>
          <p className="mt-4 text-xs text-gray-400 dark:text-gray-500">
            The application is locked until the license is renewed.
          </p>
        </div>
      </div>
    )
  }

  // Valid license — optional renew reminder dialog (header click)
  return (
    <div className="app-full-bleed fixed inset-0 z-[100] bg-gray-950/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-gray-900 border border-amber-300/50 rounded-2xl shadow-2xl p-6">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="text-xl font-bold text-gray-900 dark:text-gray-100">License reminder</div>
          <button
            onClick={() => setManualOpen(false)}
            className="px-2 py-0.5 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 text-lg leading-none"
            title="Close"
          >×</button>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {status.daysRemaining === Infinity
            ? 'Your license is permanent.'
            : `Your license expires in ${Number(status.daysRemaining)} day${Number(status.daysRemaining) === 1 ? '' : 's'}${expiryText ? ` (${expiryText})` : ''}. Contact administrator to renew.`}
        </p>
        <button
          type="button"
          onClick={() => setManualOpen(false)}
          className="mt-4 w-full px-4 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700"
        >
          OK
        </button>
      </div>
    </div>
  )
}
