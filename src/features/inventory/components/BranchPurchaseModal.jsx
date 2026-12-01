import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'
import { Plus, Trash2, PackagePlus, X } from 'lucide-react'
import { useAuth } from '@/state/AuthContext.jsx'
import { useData } from '@/state/DataContext.jsx'
import DatePicker from '@shared/components/DatePicker.jsx'

function money(n) {
  return Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })
}

const UNIT_OPTIONS = [
  { value: 'g', label: 'g' },
  { value: 'kg', label: 'kg' },
  { value: 'pcs', label: 'pcs' },
  { value: 'ltr', label: 'ltr' },
  { value: 'ml', label: 'ml' },
  { value: 'box', label: 'box' },
  { value: 'pack', label: 'pack' },
]

function emptyLine() {
  return {
    ingredientId: '',
    name: '',
    category: '',
    unit: 'kg',
    qty: '',
    price: '',
    lowStock: '',
    expiry: '',
    isNew: false,
  }
}

/**
 * Multi-line branch purchase invoice.
 * Pick inventory items from dropdowns; fields stay visible and easy to verify.
 */
export default function BranchPurchaseModal({
  open,
  onClose,
  items = [],
  suppliers = [],
  initial = null,
  businessDate = '',
}) {
  const { token } = useAuth()
  const { dispatch } = useData()
  const API = import.meta.env.VITE_API_BASE || 'http://localhost:5000'
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    supplierId: '',
    invoiceNo: '',
    date: '',
    notes: '',
  })
  const [lines, setLines] = useState([emptyLine()])

  const inventoryOptions = useMemo(() => {
    return [...(items || [])]
      .map(i => ({
        id: String(i.id || i._id || ''),
        name: String(i.name || ''),
        category: String(i.category || ''),
        unit: String(i.unit || ''),
        price: Number(i.price || 0),
        lowStock: Number(i.lowStock || 0),
        expiry: i.expiry ? String(i.expiry).slice(0, 10) : '',
        qty: Number(i.qty || 0),
        supplierId: i.supplierId || '',
      }))
      .filter(i => i.id && i.name)
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [items])

  const categoryOptions = useMemo(() => {
    const set = new Set()
    for (const i of inventoryOptions) {
      const c = String(i.category || '').trim()
      if (c) set.add(c)
    }
    for (const l of lines) {
      const c = String(l.category || '').trim()
      if (c) set.add(c)
    }
    return [...set].sort((a, b) => a.localeCompare(b))
  }, [inventoryOptions, lines])

  useEffect(() => {
    if (!open) return
    if (initial?.id || initial?._id) {
      setForm({
        supplierId: initial.supplierId || '',
        invoiceNo: initial.invoiceNo || '',
        date: initial.date || '',
        notes: initial.notes || '',
      })
      setLines((initial.items || []).length
        ? initial.items.map(l => ({
          ingredientId: l.ingredientId || '',
          name: l.name || '',
          category: l.category || '',
          unit: l.unit || 'kg',
          qty: l.qty ?? '',
          price: l.price ?? '',
          lowStock: l.lowStock ?? '',
          expiry: l.expiry ? String(l.expiry).slice(0, 10) : '',
          isNew: !l.ingredientId,
        }))
        : [emptyLine()])
    } else {
      setForm({
        supplierId: '',
        invoiceNo: '',
        date: String(businessDate || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
        notes: '',
      })
      setLines([emptyLine()])
    }
  }, [open, initial, businessDate])

  const invoiceTotal = useMemo(
    () => lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.price) || 0), 0),
    [lines],
  )

  const updateLine = (idx, patch) => {
    setLines(ls => ls.map((l, i) => (i === idx ? { ...l, ...patch } : l)))
  }

  const selectItem = (idx, ingredientId) => {
    if (ingredientId === '__new__') {
      updateLine(idx, {
        ingredientId: '',
        isNew: true,
        name: '',
        category: '',
        unit: 'kg',
        price: '',
        lowStock: '',
        expiry: '',
        qty: lines[idx]?.qty || '',
      })
      return
    }
    if (!ingredientId) {
      updateLine(idx, emptyLine())
      return
    }
    const item = inventoryOptions.find(i => i.id === String(ingredientId))
    if (!item) return
    updateLine(idx, {
      ingredientId: item.id,
      name: item.name,
      category: item.category,
      unit: item.unit || 'kg',
      price: item.price || '',
      lowStock: item.lowStock || '',
      expiry: item.expiry || '',
      isNew: false,
      qty: lines[idx]?.qty || '',
    })
    if (item.supplierId) {
      setForm(f => (f.supplierId ? f : { ...f, supplierId: item.supplierId }))
    }
  }

  const save = async (e) => {
    e.preventDefault()
    if (!form.supplierId) return toast.error('Select a supplier')
    if (!form.date) return toast.error('Date is required')
    const payloadItems = lines
      .filter(l => String(l.name || '').trim() && Number(l.qty) > 0)
      .map(l => ({
        ingredientId: l.ingredientId || undefined,
        name: String(l.name).trim(),
        qty: Number(l.qty),
        unit: l.unit || '',
        price: Number(l.price) || 0,
        category: l.category || '',
        lowStock: Number(l.lowStock) || 0,
        expiry: l.expiry || '',
      }))
    if (!payloadItems.length) return toast.error('Select at least one item with quantity')

    const supplier = (suppliers || []).find(s => String(s.id || s._id) === String(form.supplierId))
    setBusy(true)
    try {
      const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }
      const id = initial?.id || initial?._id
      const url = id ? `${API}/api/supplies/${id}` : `${API}/api/supplies`
      const res = await fetch(url, {
        method: id ? 'PATCH' : 'POST',
        headers,
        body: JSON.stringify({
          date: form.date,
          supplierId: form.supplierId,
          supplier: supplier?.name || supplier?.company || '',
          invoiceNo: form.invoiceNo || '',
          notes: form.notes || '',
          items: payloadItems,
          cost: Number(invoiceTotal.toFixed(2)),
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(j.error || 'Save failed')

      try {
        const [sRes, iRes] = await Promise.all([
          fetch(`${API}/api/supplies`, { headers }),
          fetch(`${API}/api/ingredients`, { headers }),
        ])
        const patch = {}
        if (sRes.ok) {
          const rows = await sRes.json()
          patch.supplies = (rows || []).map(x => ({ ...x, id: x.id || x._id }))
        }
        if (iRes.ok) {
          const rows = await iRes.json()
          patch.ingredients = (rows || []).map(x => ({ ...x, id: x.id || x._id }))
        }
        if (Object.keys(patch).length) dispatch({ type: 'HYDRATE', payload: patch })
      } catch { /* ignore refresh errors */ }

      toast.success(id ? 'Purchase updated' : 'Purchase saved — inventory updated')
      onClose(true)
    } catch (err) {
      toast.error(err.message || 'Failed')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return null
  const editing = !!(initial?.id || initial?._id)

  const fieldClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100'
  const labelClass = 'mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400'

  return (
    <div
      data-user-busy="1"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4 backdrop-blur-[2px]"
      onClick={(ev) => { if (ev.target === ev.currentTarget && !busy) onClose(false) }}
    >
      <form
        onSubmit={save}
        className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-emerald-50 to-white px-5 py-4 dark:border-slate-700 dark:from-emerald-950/40 dark:to-slate-900">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-sm">
              <PackagePlus size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit purchase' : 'Add inventory'}
              </h3>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Select items from dropdown, enter qty &amp; price, then save
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onClose(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {/* Invoice meta */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-700 dark:bg-slate-950/40">
            <div className="sm:col-span-2">
              <label className={labelClass}>Supplier *</label>
              <select
                required
                className={fieldClass}
                value={form.supplierId}
                onChange={e => setForm({ ...form, supplierId: e.target.value })}
              >
                <option value="">Select supplier…</option>
                {(suppliers || []).map(s => (
                  <option key={s.id || s._id} value={s.id || s._id}>{s.name || s.company}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Invoice #</label>
              <input
                className={fieldClass}
                value={form.invoiceNo}
                onChange={e => setForm({ ...form, invoiceNo: e.target.value })}
                placeholder="Optional"
              />
            </div>
            <div>
              <label className={labelClass}>Date *</label>
              <DatePicker value={form.date} onChange={v => setForm({ ...form, date: v || '' })} />
            </div>
          </div>

          {/* Items header */}
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Purchase items</div>
            <button
              type="button"
              onClick={() => setLines(ls => [...ls, emptyLine()])}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
            >
              <Plus size={14} /> Add item
            </button>
          </div>

          {/* Item rows */}
          <div className="space-y-3">
            {lines.map((line, idx) => {
              const lineTotal = (Number(line.qty) || 0) * (Number(line.price) || 0)
              const selectValue = line.isNew ? '__new__' : (line.ingredientId || '')
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-950/50"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      Item {idx + 1}
                      {line.isNew ? (
                        <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">
                          New
                        </span>
                      ) : line.ingredientId ? (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          Existing
                        </span>
                      ) : null}
                    </div>
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setLines(ls => ls.filter((_, i) => i !== idx))}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    )}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-12">
                    <div className="lg:col-span-4 sm:col-span-2">
                      <label className={labelClass}>Item *</label>
                      <select
                        className={fieldClass}
                        value={selectValue}
                        onChange={e => selectItem(idx, e.target.value)}
                      >
                        <option value="">Select item…</option>
                        <option value="__new__">+ Create new item</option>
                        {inventoryOptions.map(it => (
                          <option key={it.id} value={it.id}>
                            {it.name}{it.category ? ` · ${it.category}` : ''} · stock {Number(it.qty || 0).toLocaleString()} {it.unit}
                          </option>
                        ))}
                      </select>
                    </div>

                    {line.isNew && (
                      <div className="lg:col-span-3 sm:col-span-2">
                        <label className={labelClass}>New item name *</label>
                        <input
                          className={fieldClass}
                          value={line.name}
                          onChange={e => updateLine(idx, { name: e.target.value })}
                          placeholder="e.g. Chicken breast"
                          required={line.isNew}
                        />
                      </div>
                    )}

                    <div className="lg:col-span-2">
                      <label className={labelClass}>Qty *</label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        className={fieldClass}
                        value={line.qty}
                        onChange={e => updateLine(idx, { qty: e.target.value })}
                        placeholder="0"
                      />
                    </div>

                    <div className="lg:col-span-1">
                      <label className={labelClass}>Unit</label>
                      <select
                        className={fieldClass}
                        value={line.unit || ''}
                        onChange={e => updateLine(idx, { unit: e.target.value })}
                      >
                        <option value="">—</option>
                        {UNIT_OPTIONS.map(u => (
                          <option key={u.value} value={u.value}>{u.label}</option>
                        ))}
                        {line.unit && !UNIT_OPTIONS.some(u => u.value === line.unit) && (
                          <option value={line.unit}>{line.unit}</option>
                        )}
                      </select>
                    </div>

                    <div className="lg:col-span-2">
                      <label className={labelClass}>Price / unit</label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={fieldClass}
                        value={line.price}
                        onChange={e => updateLine(idx, { price: e.target.value })}
                        placeholder="0"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className={labelClass}>Category</label>
                      <input
                        list={`purchase-cat-${idx}`}
                        className={fieldClass}
                        value={line.category}
                        onChange={e => updateLine(idx, { category: e.target.value })}
                        placeholder="Select or type…"
                      />
                      <datalist id={`purchase-cat-${idx}`}>
                        {categoryOptions.map(c => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </div>

                    <div className="lg:col-span-2">
                      <label className={labelClass}>Low stock</label>
                      <input
                        type="number"
                        min="0"
                        className={fieldClass}
                        value={line.lowStock}
                        onChange={e => updateLine(idx, { lowStock: e.target.value })}
                        placeholder="0"
                      />
                    </div>

                    <div className="lg:col-span-3">
                      <label className={labelClass}>Expiry</label>
                      <DatePicker value={line.expiry || ''} onChange={v => updateLine(idx, { expiry: v || '' })} />
                    </div>

                    <div className="lg:col-span-4 flex items-end">
                      <div className="w-full rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm dark:border-emerald-800 dark:bg-emerald-950/30">
                        <span className="text-xs font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Line total</span>
                        <div className="font-extrabold tabular-nums text-emerald-900 dark:text-emerald-100">
                          PKR {money(lineTotal)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <input
              className={fieldClass}
              value={form.notes}
              onChange={e => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional notes for this purchase"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-700 dark:bg-slate-950/50">
          <div className="text-sm">
            <span className="font-medium text-slate-500">Invoice total</span>
            <div className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
              PKR {money(invoiceTotal)}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onClose(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold hover:bg-white dark:border-slate-600 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              disabled={busy}
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <PackagePlus size={16} />
              {busy ? 'Saving…' : (editing ? 'Update purchase' : 'Save purchase')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
