import { isListOperator, newCondition, OPERATORS } from '../conditions'
import { Icon } from './ui'

// Edits a list of conditions. Each condition is either an attribute check or a segment check.
export default function ConditionsEditor({ value, onChange, segmentKeys = [], allowSegments = true }) {
  const update = (index, patch) =>
    onChange(value.map((c, i) => (i === index ? { ...c, ...patch } : c)))
  const remove = (index) => onChange(value.filter((_, i) => i !== index))

  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="hint">No conditions yet.</p>}
      {value.map((c, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-subtle p-2">
          {index > 0 && <span className="badge">and</span>}
          {c.kind === 'segment' ? (
            <>
              <select
                aria-label="Segment"
                value={c.segment}
                onChange={(e) => update(index, { segment: e.target.value })}
                className="select input-sm w-auto"
              >
                <option value="">Choose a segment</option>
                {segmentKeys.map((key) => (
                  <option key={key} value={key}>{key}</option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-[13px] text-muted">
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
                className="input input-sm w-40 font-mono"
              />
              <select
                aria-label="Operator"
                value={c.operator}
                onChange={(e) => update(index, { operator: e.target.value })}
                className="select input-sm w-auto"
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
                className="input input-sm w-44"
              />
            </>
          )}
          <button
            type="button"
            onClick={() => remove(index)}
            className="btn btn-ghost btn-icon btn-sm ml-auto"
            aria-label="Remove condition"
            title="Remove condition"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => onChange([...value, newCondition('attribute')])} className="btn btn-sm">
          <Icon name="plus" size={13} />
          Add attribute condition
        </button>
        {allowSegments && (
          <button type="button" onClick={() => onChange([...value, newCondition('segment')])} className="btn btn-sm">
            <Icon name="plus" size={13} />
            Add segment condition
          </button>
        )}
      </div>
    </div>
  )
}
