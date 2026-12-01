import { useEffect, useState } from 'react'
import { Eye, EyeOff, ArrowRight, ShieldCheck, X, Check, Sparkles } from 'lucide-react'
import { getAPI } from '../utils/api.js'

export default function LoginPage({ onSuccess, onClose }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const id = 'login-fonts'
    if (document.getElementById(id)) return
    const link = document.createElement('link')
    link.id = id
    link.rel = 'stylesheet'
    link.href = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Fraunces:opsz,wght@9..144,600;9..144,700&display=swap'
    document.head.appendChild(link)
  }, [])

  const login = async (e) => {
    e.preventDefault()
    setError('')
    if (!username || !password) {
      setError('Username and password are required')
      return
    }
    try {
      setLoading(true)
      const res = await fetch(`${getAPI()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      })
      const data = res.ok ? await res.json() : null
      if (!res.ok || !data?.token) {
        setError(data?.error || 'Invalid credentials')
        return
      }
      if (data.user?.role !== 'SuperAdmin') {
        setError('This portal is restricted to the superadmin account')
        return
      }
      onSuccess?.({ token: data.token, user: data.user })
    } catch {
      setError('Login failed. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className="relative box-border flex flex-1 min-h-0 w-full items-center justify-center overflow-x-hidden overflow-y-auto text-slate-900"
      style={{
        fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
        paddingTop: 'max(12px, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))',
        paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
        paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
        background: 'linear-gradient(180deg, #f4f8ff 0%, #eef4ff 40%, #ffffff 100%)',
      }}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-24 -top-24 h-[28rem] w-[28rem] rounded-full bg-blue-400/20 blur-3xl" />
        <div className="absolute -right-20 top-1/3 h-[24rem] w-[24rem] rounded-full bg-sky-300/25 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-indigo-300/15 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(37,99,235,0.08) 1px, transparent 0)',
            backgroundSize: '22px 22px',
          }}
        />
      </div>

      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 z-20 w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-800 hover:bg-white/80 border border-transparent hover:border-slate-200 transition"
        title="Close"
      >
        <X size={18} />
      </button>

      <div className="relative z-10 flex w-full max-w-5xl items-center justify-center p-2 sm:p-4">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-[0_30px_80px_-40px_rgba(37,99,235,0.35)] min-[960px]:grid-cols-2 min-[960px]:rounded-[2rem]">
          {/* Brand half — same language as POS login */}
          <section className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#1d4ed8] via-[#2563eb] to-[#0ea5e9] px-5 py-5 text-white sm:px-8 sm:py-8 min-[960px]:min-h-[560px] min-[960px]:px-10 min-[960px]:py-10">
            <div className="pointer-events-none absolute inset-0">
              <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
              <div className="absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-sky-300/20 blur-2xl" />
              <div
                className="absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.12) 1px, transparent 1px)',
                  backgroundSize: '36px 36px',
                }}
              />
            </div>

            <div className="relative">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/95 backdrop-blur">
                <Sparkles size={12} /> EpicSpire RMS
              </div>

              <div className="mt-4 flex items-center gap-3 sm:mt-6 sm:gap-4 min-[960px]:mt-10 min-[960px]:flex-col min-[960px]:items-start min-[960px]:gap-6">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white shadow-xl shadow-blue-950/20 ring-4 ring-white/25 sm:h-16 sm:w-16 min-[960px]:h-24 min-[960px]:w-24">
                  <ShieldCheck size={36} className="text-blue-600" />
                </div>
                <div className="min-w-0">
                  <h1
                    className="text-xl font-bold leading-[1.1] tracking-tight text-white sm:text-2xl min-[960px]:text-4xl"
                    style={{ fontFamily: '"Fraunces", "Plus Jakarta Sans", serif' }}
                  >
                    SuperAdmin
                  </h1>
                  <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-blue-50/90 sm:text-sm min-[960px]:mt-3 min-[960px]:text-base">
                    Owner console for feature access and software licenses on this installation.
                  </p>
                </div>
              </div>

              <ul className="mt-8 hidden space-y-3 min-[960px]:block">
                {[
                  'Toggle which POS pages are enabled',
                  'Grant or renew subscription days',
                  'Hidden from restaurant staff accounts',
                ].map((line) => (
                  <li key={line} className="flex items-center gap-3 text-sm text-white/95">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-white">
                      <Check size={13} strokeWidth={3} />
                    </span>
                    {line}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative mt-4 hidden border-t border-white/20 pt-4 text-[11px] text-blue-100/70 sm:block">
              Open with Ctrl+Alt+S · Exit anytime to return to POS
              <p className="pt-1">&copy; {new Date().getFullYear()} EpicSpire</p>
            </div>
          </section>

          {/* Form half */}
          <section className="flex items-center bg-white px-4 py-6 sm:px-8 sm:py-8 min-[960px]:px-10">
            <div className="mx-auto w-full max-w-md">
              <div className="mb-6">
                <h2
                  className="text-2xl font-bold tracking-tight text-slate-900"
                  style={{ fontFamily: '"Fraunces", serif' }}
                >
                  Welcome back
                </h2>
                <p className="mt-1 text-sm text-slate-500">Sign in with your SuperAdmin account</p>
              </div>

              <form onSubmit={login} className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoFocus
                    autoComplete="username"
                    placeholder="Enter username"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-[15px] text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-slate-500">Password</label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      placeholder="Enter password"
                      className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 pr-12 text-[15px] text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                {error && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</div>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-sky-500 px-4 py-3.5 text-sm font-bold text-white shadow-[0_14px_30px_-12px_rgba(37,99,235,0.7)] transition hover:brightness-105 disabled:opacity-60"
                >
                  {loading ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <>Sign in <ArrowRight className="h-4 w-4" /></>
                  )}
                </button>
              </form>

              <p className="mt-5 text-center text-xs text-slate-400 sm:hidden">
                Open with Ctrl+Alt+S · Exit to return to POS
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
