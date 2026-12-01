import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'
import { sidebarItems } from '@/layout/navConfig.js'
import { getAPI } from '../utils/api.js'

export default function FeaturesPage({ saToken, dispatch }) {
  const items = useMemo(() => sidebarItems.filter(i => !i.hidden), [])
  const [enabled, setEnabled] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        setLoading(true)
        const res = await fetch(`${getAPI()}/api/settings`)
        const s = res.ok ? await res.json() : null
        const paths = s?.enabledPaths
        const map = {}
        items.forEach(i => {
          map[i.path] = !Array.isArray(paths) || paths.length === 0 ? true : paths.includes(i.path)
        })
        if (mounted) setEnabled(map)
      } catch {
        toast.error('Failed to load feature access')
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [items])

  const toggle = (path) => setEnabled(prev => ({ ...prev, [path]: !prev[path] }))

  const grouped = useMemo(() => {
    const g = {}
    items.forEach(i => {
      const s = i.section || 'Dashboard'
      if (!g[s]) g[s] = []
      g[s].push(i)
    })
    Object.keys(g).forEach(k => g[k].sort((a, b) => a.order - b.order))
    return g
  }, [items])

  const setSectionEnabled = (section, on) => {
    setEnabled(prev => {
      const next = { ...prev }
      ;(grouped[section] || []).forEach(i => { next[i.path] = on })
      return next
    })
  }

  const sectionState = (section) => {
    const rows = grouped[section] || []
    if (!rows.length) return 'off'
    const on = rows.filter(i => enabled[i.path]).length
    if (on === 0) return 'off'
    if (on === rows.length) return 'on'
    return 'mixed'
  }

  const save = async () => {
    const enabledPaths = items.filter(i => enabled[i.path]).map(i => i.path)
    if (enabledPaths.length === 0) {
      toast.error('At least one page must stay enabled')
      return
    }
    try {
      setSaving(true)
      const res = await fetch(`${getAPI()}/api/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${saToken}` },
        body: JSON.stringify({ enabledPaths }),
      })
      if (res.ok) {
        const s = await res.json()
        dispatch?.({ type: 'UPDATE_SETTINGS', payload: { enabledPaths: s.enabledPaths } })
        try {
          window.dispatchEvent(new CustomEvent('live_refresh', { detail: { source: 'enabledPaths' } }))
        } catch {}
        toast.success('Feature access updated — applies to Admin and all users')
      } else {
        const body = await res.json().catch(() => ({}))
        toast.error(body?.error || 'Failed to save feature access')
      }
    } catch {
      toast.error('Failed to save feature access')
    } finally {
      setSaving(false)
    }
  }

  const enableAll = () => {
    const map = {}
    items.forEach(i => { map[i.path] = true })
    setEnabled(map)
  }

  const disableAll = () => {
    const map = {}
    items.forEach(i => { map[i.path] = i.path === '/' })
    setEnabled(map)
  }

  const enabledCount = items.filter(i => enabled[i.path]).length

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Feature Access</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Choose which pages are available on this installation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={enableAll} className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline px-2 py-1">
            Enable all
          </button>
          <button type="button" onClick={disableAll} className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:underline px-2 py-1">
            Disable all
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || loading}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-slate-900 dark:text-white">{enabledCount}</span> of {items.length} pages enabled — hidden pages are removed for Admin and every user
      </div>

      <div className="space-y-4">
        {loading ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-12">Loading…</p>
        ) : (
          Object.keys(grouped).map(section => {
            const st = sectionState(section)
            const sectionOn = st === 'on'
            return (
              <div key={section} className="rounded-xl border border-slate-200 dark:border-gray-700 overflow-hidden bg-white dark:bg-gray-800">
                <div className="px-4 py-3 bg-slate-50 dark:bg-gray-900/50 flex items-center justify-between gap-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    {section}
                    {st === 'mixed' ? (
                      <span className="ml-2 normal-case tracking-normal font-medium text-amber-600 dark:text-amber-400">partial</span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sectionOn}
                    title={sectionOn ? `Disable entire ${section} section` : `Enable entire ${section} section`}
                    onClick={() => setSectionEnabled(section, !sectionOn)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors flex-shrink-0 ${
                      sectionOn ? 'bg-blue-600' : st === 'mixed' ? 'bg-blue-400' : 'bg-slate-300 dark:bg-gray-600'
                    }`}
                  >
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      sectionOn || st === 'mixed' ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
                  {grouped[section].map(item => (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => toggle(item.path)}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-all text-left ${
                        enabled[item.path]
                          ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-700'
                          : 'bg-slate-50 dark:bg-gray-900/40 border-slate-200 dark:border-gray-600 hover:bg-slate-100 dark:hover:bg-gray-700'
                      }`}
                    >
                      <span className={`text-sm font-medium ${enabled[item.path] ? 'text-blue-900 dark:text-blue-200' : 'text-slate-600 dark:text-slate-400'}`}>
                        {item.label}
                      </span>
                      <span className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors flex-shrink-0 ${
                        enabled[item.path] ? 'bg-blue-600' : 'bg-slate-300 dark:bg-gray-600'
                      }`}>
                        <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                          enabled[item.path] ? 'translate-x-4' : 'translate-x-1'
                        }`} />
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
