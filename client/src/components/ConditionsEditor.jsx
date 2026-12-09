import { isListOperator, newCondition, OPERATORS } from '../conditions'

// Edits a list of conditions. Each condition is either an attribute check or a segment check.
export default function ConditionsEditor({ value, onChange, segmentKeys = [], allowSegments = true }) {
  const update = (index, patch) =>
    onChange(value.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  const remove = (index) => onChange(value.filter((_, i) => i !== index))

  const field =
    'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'

  return (
    <div className="space-y-2">
      {value.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">No conditions yet.</p>
      )}
      {value.map((c, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2 rounded-md bg-slate-50 p-2 dark:bg-slate-950">
          {c.kind === 'segment' ? (
            <>
              <select
                aria-label="Segment"
                value={c.segment}
                onChange={(e) => update(index, { segment: e.target.value })}
                className={field}
              >
                <option value="">Choose a segment</option>
                {segmentKeys.map((key) => (
                  <option key={key} value={key}>{key}</option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={c.negate}
                  onChange={(e) => update(index, { negate: e.target.checked })}
                />
                not in it
              </label>
            </>
          ) : (
            <>
              <input
                aria-label="Attribute"
                placeholder="attribute, e.g. plan"
                value={c.attribute}
                onChange={(e) => update(index, { attribute: e.target.value })}
                className={`${field} w-36 font-mono`}
              />
              <select
                aria-label="Operator"
                value={c.operator}
                onChange={(e) => update(index, { operator: e.target.value })}
                className={field}
              >
                {OPERATORS.map((op) => (
                  <option key={op.value} value={op.value}>{op.label}</option>
                ))}
              </select>
              <input
                aria-label="Value"
                placeholder={isListOperator(c.operator) ? 'a, b, c' : 'value'}
                value={c.valueText}
                onChange={(e) => update(index, { valueText: e.target.value })}
                className={`${field} w-44`}
              />
            </>
          )}
          <button
            type="button"
            onClick={() => remove(index)}
            className="ml-auto text-sm text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400"
          >
            Remove
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChange([...value, newCondition('attribute')])}
          className="rounded-md px-2 py-1 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
        >
          Add attribute condition
        </button>
        {allowSegments && (
          <button
            type="button"
            onClick={() => onChange([...value, newCondition('segment')])}
            className="rounded-md px-2 py-1 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
          >
            Add segment condition
          </button>
        )}
      </div>
    </div>
  )
}
