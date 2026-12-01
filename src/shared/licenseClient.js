// Browser license bridge — same shape as Electron preload `window.license`.
// Used when the app is deployed as a web POS (no Electron IPC).

function apiBase() {
  try {
    if (typeof window !== 'undefined' && window.API_BASE) return String(window.API_BASE).replace(/\/+$/, '')
  } catch {}
  try {
    if (import.meta?.env?.VITE_API_BASE) return String(import.meta.env.VITE_API_BASE).replace(/\/+$/, '')
  } catch {}
  return 'http://localhost:5000'
}

function createBrowserLicense() {
  const listeners = new Set()
  let lastStatus = null

  const emit = (st) => {
    lastStatus = st
    listeners.forEach((cb) => {
      try { cb(st) } catch {}
    })
  }

  return {
    getStatus: async () => {
      try {
        const res = await fetch(`${apiBase()}/api/license/status`, { cache: 'no-store' })
        const st = res.ok ? await res.json() : { valid: false, error: 'License check failed', daysRemaining: -1 }
        // Vite/local: never block the UI, but still allow opening the dialog.
        if (import.meta.env.DEV && st && st.dev !== false) st.dev = true
        emit(st)
        return st
      } catch {
        const st = {
          valid: !!import.meta.env.DEV,
          error: 'License server unreachable',
          daysRemaining: import.meta.env.DEV ? Infinity : -1,
          dev: !!import.meta.env.DEV,
        }
        emit(st)
        return st
      }
    },
    onStatus: (cb) => {
      if (typeof cb === 'function') listeners.add(cb)
      if (lastStatus) {
        try { cb(lastStatus) } catch {}
      }
      return () => listeners.delete(cb)
    },
    activate: async (key) => {
      try {
        const res = await fetch(`${apiBase()}/api/license/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key }),
        })
        const data = await res.json().catch(() => ({}))
        if (data?.status) emit(data.status)
        if (data?.ok) return { ok: true, status: data.status || lastStatus }
        return { ok: false, error: data?.error || 'Invalid license key', status: data?.status }
      } catch (e) {
        return { ok: false, error: String(e?.message || e || 'Activation failed') }
      }
    },
  }
}

/** Install `window.license` when Electron did not provide one. */
export function installBrowserLicense() {
  if (typeof window === 'undefined') return
  if (window.license?.getStatus && window.license?.activate) return
  window.license = createBrowserLicense()
}
