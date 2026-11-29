import { useEffect, useMemo, useState } from 'react'
import { X, Plus, PackagePlus } from 'lucide-react'

function emptyLine() {
  return { name: '', qty: '', unit: '', transferPrice: '', warehouseItemId: '' }
}

function toEditableLines(items = []) {
  const list = Array.isArray(items) ? items : []
  if (!list.length) return [emptyLine()]
  return list.map((i) => ({
    warehouseItemId: String(i.warehouseItemId || ''),
    name: String(i.name || i.itemName || ''),
    qty: String(Number(i.qty || 0) || ''),
    unit: String(i.unit || ''),
    transferPrice: String(Number(i.transferPrice || i.unitCost || 0) || ''),
  }))
}

/** Verify / adjust warehouse transfer lines before adding to branch inventory */
export default function ReceiveTransferModal({
  open,
  transfer,
  busy = false,
  onClose,
  onConfirm,
}) {
  const [lines, setLines] = useState([emptyLine()])
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!open || !transfer) return
    setLines(toEditableLines(transfer.items))
    setNotes(String(transfer.notes || ''))
  }, [open, transfer])

  const totalQty = useMemo(
    () => lines.reduce((s, l) => s + Math.max(0, Number(l.qty) || 0), 0),
    [lines],
  )

  if (!open || !transfer) return null

  const setLine = (idx, patch) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)))
  }

  const removeLine = (idx) => {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)))
  }

  const submit = (e) => {
    e.preventDefault()
    const items = lines
      .map((l) => ({
        warehouseItemId: String(l.warehouseItemId || ''),
        name: String(l.name || '').trim(),
        qty: Math.max(0, Number(l.qty) || 0),
        unit: String(l.unit || '').trim(),
        unitCost: Math.max(0, Number(l.transferPrice) || 0),
        transferPrice: Math.max(0, Number(l.transferPrice) || 0),
      }))
      .filter((l) => l.name && l.qty > 0)
    onConfirm?.({ items, notes: String(notes || '').trim() })
  }

  return (
    <div
      data-user-busy="1"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-6"
      onClick={(ev) => { if (ev.target === ev.currentTarget && !busy) onClose?.() }}
    >
      <div className="w-full max-w-6xl max-h-[94dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl p-4 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-gray-900 dark:text-gray-100">Verify Add to Inventory</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
              Transfer · {String(transfer.date || '').slice(0, 10) || '—'} · review quantities before saving
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onClose?.()}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">Line items</span>
              <button
                type="button"
                onClick={() => setLines((prev) => [...prev, emptyLine()])}
                className="text-xs font-bold text-blue-600 inline-flex items-center gap-1"
              >
                <Plus className="h-3.5 w-3.5" /> Add row
              </button>
            </div>
            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end rounded-lg border border-gray-200 dark:border-gray-700 p-2">
                  <div className="col-span-12 sm:col-span-5">
                    <label className="text-[10px] font-bold uppercase text-gray-500">Name</label>
                    <input
                      value={line.name}
                      onChange={(e) => setLine(idx, { name: e.target.value })}
                      className="input mt-0.5 w-full text-sm"
                      required
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-gray-500">Qty</label>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={line.qty}
                      onChange={(e) => setLine(idx, { qty: e.target.value })}
                      className="input mt-0.5 w-full text-sm"
                      required
                    />
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-gray-500">Unit</label>
                    <input
                      value={line.unit}
                      onChange={(e) => setLine(idx, { unit: e.target.value })}
                      className="input mt-0.5 w-full text-sm"
                      placeholder="kg / pcs"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-gray-500">Price</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.transferPrice}
                      onChange={(e) => setLine(idx, { transferPrice: e.target.value })}
                      className="input mt-0.5 w-full text-sm"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end pb-0.5">
                    {lines.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLine(idx)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                        title="Remove row"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 text-right text-sm font-extrabold text-gray-800 dark:text-gray-100">
              Total qty: {totalQty.toLocaleString()}
            </div>
          </div>

          <label className="block text-sm text-gray-800 dark:text-gray-200">
            Notes
            <textarea
              rows={2}
              className="mt-1 input w-full"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note"
            />
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" disabled={busy} onClick={() => onClose?.()} className="ui-btn ui-btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || totalQty <= 0}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              <PackagePlus size={16} />
              {busy ? 'Saving…' : 'Save to inventory'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
