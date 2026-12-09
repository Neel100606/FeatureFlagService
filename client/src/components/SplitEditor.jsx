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
    <div className="space-y-2">
      {variants.map((v) => (
        <div key={v.key} className="flex items-center gap-3">
          <span className="w-32 truncate font-mono text-sm text-slate-700 dark:text-slate-300">{v.key}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={Number(weights[v.key]) || 0}
            aria-label={`${v.key} percent`}
            onChange={(e) => setWeight(v.key, e.target.value)}
            className="flex-1 accent-slate-900 dark:accent-slate-100"
          />
          <input
            type="number"
            min={0}
            max={100}
            aria-label={`${v.key} weight`}
            value={Number(weights[v.key]) || 0}
            onChange={(e) => setWeight(v.key, e.target.value)}
            className="w-16 rounded-md border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <span className="text-sm text-slate-500 dark:text-slate-400">%</span>
        </div>
      ))}
      <p className={`text-sm ${total === 100 ? 'text-slate-500 dark:text-slate-400' : 'text-red-700 dark:text-red-400'}`}>
        Total: {total}%{total === 100 ? '' : ' (must be 100%)'}
      </p>
    </div>
  )
}
