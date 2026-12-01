import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import { getAPI } from '../utils/api.js'

export default function LicensePage({ saToken }) {
  const [status, setStatus] = useState(null)
  const [days, setDays] = useState(30)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [dirty, setDirty] = useState(false)

  const applyStatusToForm = (st) => {
    setStatus(st)
    if (st?.permanent || st?.daysRemaining === Infinity) {
      setDays(30)
    } else if (st?.valid && Number.isFinite(Number(st.daysRemaining)) && Number(st.daysRemaining) >= 0) {
      setDays(Number(st.daysRemaining))
    } else if (Number.isFinite(Number(st?.grantedDays))) {
      setDays(Number(st.grantedDays))
    } else {
      setDays(30)
    }
    setDirty(false)
  }

  const refresh = async () => {
    try {
      setLoading(true)
      const res = await fetch(`${getAPI()}/api/license/status`, { cache: 'no-store' })
      if (res.ok) applyStatusToForm(await res.json())
      else setStatus(null)
    } catch {
      setStatus(null)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])

  const saveLicense = async (opts = {}) => {
    const permanent = !!opts.permanent
    const n = Math.max(1, Math.min(3650, parseInt(String(opts.days ?? days), 10) || 30))
    try {
      setBusy(true)
      const res = await fetch(`${getAPI()}/api/license/grant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${saToken}`,
        },
        body: JSON.stringify({ days: n, permanent, prefix: 'ES' }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.ok) {
        toast.error(data?.error || 'Could not save license')
        return
      }
      applyStatusToForm(data.status || null)
      try { await window.license?.getStatus?.() } catch {}
      toast.success(permanent ? 'Permanent license saved' : `License saved — ${n} day${n === 1 ? '' : 's'} from today`)
    } catch {
      toast.error('Could not save license')
    } finally {
      setBusy(false)
    }
  }

  const expiryText = status?.expiryDate ? new Date(status.expiryDate).toLocaleDateString() : ''
  const remainingLabel = (() => {
    if (loading) return 'Loading…'
    if (!status) return 'Unavailable'
    if (status.permanent || status.daysRemaining === Infinity) return 'Permanent'
    if (status.valid) return `${Number(status.daysRemaining)} day${Number(status.daysRemaining) === 1 ? '' : 's'}`
    if (status.expired) return 'Expired'
    return 'Not activated'
  })()

  return (
    <div className="w-full space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">License</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          View remaining days, edit the period, then save. Stored encrypted in MongoDB <span className="font-mono text-slate-700 dark:text-slate-300">licenses</span>.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-gray-900/50 border border-slate-100 dark:border-gray-700 px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Currently available</div>
            <div className="mt-1 text-lg font-bold text-slate-900 dark:text-white tabular-nums">{remainingLabel}</div>
            {expiryText && status?.valid && !(status.permanent || status.daysRemaining === Infinity) ? (
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Expires {expiryText}</div>
            ) : null}
          </div>
          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 px-4 py-3">
            <div className="text-[11px] font-bold uppercase tracking-wide text-blue-700/80 dark:text-blue-300">Granted period</div>
            <div className="mt-1 text-lg font-bold text-blue-900 dark:text-blue-100 tabular-nums">
              {status?.permanent || status?.daysRemaining === Infinity
                ? 'Permanent'
                : Number.isFinite(Number(status?.grantedDays))
                  ? `${Number(status.grantedDays)} days`
                  : '—'}
            </div>
            {status?.installDate ? (
              <div className="mt-0.5 text-xs text-blue-700/70 dark:text-blue-300/70">Started {status.installDate}</div>
            ) : null}
          </div>
        </div>

        <div className="space-y-2">
          <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Days to allow</label>
          <input
            type="number"
            min={1}
            max={3650}
            value={days}
            onChange={(e) => { setDays(e.target.value); setDirty(true) }}
            className="w-full max-w-[12rem] rounded-xl border border-slate-200 dark:border-gray-600 bg-slate-50 dark:bg-gray-900 px-4 py-3 text-[15px] text-slate-900 dark:text-white outline-none focus:border-blue-400 focus:bg-white dark:focus:bg-gray-900 focus:ring-4 focus:ring-blue-100 dark:focus:ring-blue-900/40"
          />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Edit the number above, then click Save License. Saving starts a new period from today for that many days.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => saveLicense({ days })}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-bold shadow-md hover:brightness-105 disabled:opacity-50"
          >
            {busy ? 'Saving…' : 'Save License'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setDays(30); setDirty(true) }}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-gray-600 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            30 days
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => { setDays(90); setDirty(true) }}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-gray-600 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            90 days
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => saveLicense({ permanent: true })}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-gray-600 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            Set permanent
          </button>
          <button
            type="button"
            onClick={refresh}
            className="ml-auto text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Refresh
          </button>
        </div>
      </div>
    </div>
  )
}
