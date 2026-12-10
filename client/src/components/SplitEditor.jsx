// Bar colours for the variants, in order. Only used to tell variants apart in the split bar.
const SWATCHES = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316', '#64748b', '#84cc16']

// Edits a percentage split across variants. For two variants the second balances to 100 automatically,
// so a boolean flag is one slider: "percent on".
export default function SplitEditor({ variants, weights, onChange }) {
  const total = variants.reduce((sum, v) => sum + (Number(weights[v.key]) || 0), 0)
  const linked = variants.length === 2

  function setWeight(key, raw) {
    const next = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)))
    if (linked) {
      const other = variants.find((v) => v.key !== key).key
      onChange({ ...weights, [key]: next, [other]: 100 - next })
    } else {
      onChange({ ...weights, [key]: next })
    }
  }

  return (
    <div className="space-y-3">
      {/* The whole split at a glance. */}
      <div className="flex h-2 overflow-hidden rounded-full bg-subtle" role="img" aria-label="Split between variants">
        {variants.map((v, i) => (
          <div
            key={v.key}
            title={`${v.key}: ${Number(weights[v.key]) || 0}%`}
            style={{ width: `${Number(weights[v.key]) || 0}%`, background: SWATCHES[i % SWATCHES.length] }}
          />
        ))}
      </div>

      <div className="space-y-2">
        {variants.map((v, i) => (
          <div key={v.key} className="flex items-center gap-3">
            <span className="flex w-36 items-center gap-2 truncate font-mono text-[13px] text-fg">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: SWATCHES[i % SWATCHES.length] }} />
              <span className="truncate">{v.key}</span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Number(weights[v.key]) || 0}
              aria-label={`${v.key} percent`}
              onChange={(e) => setWeight(v.key, e.target.value)}
              className="min-w-0 flex-1"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={100}
                aria-label={`${v.key} weight`}
                value={Number(weights[v.key]) || 0}
                onChange={(e) => setWeight(v.key, e.target.value)}
                className="input input-sm w-16 text-right tabular-nums"
              />
              <span className="text-[13px] text-muted">%</span>
            </div>
          </div>
        ))}
      </div>

      <p className={`text-[13px] ${total === 100 ? 'text-muted' : 'font-medium text-danger-fg'}`}>
        Total: {total}%{total === 100 ? '' : ' (must be 100%)'}
      </p>
    </div>
  )
}
