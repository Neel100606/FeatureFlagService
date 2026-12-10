import { useState } from 'react'
import { api } from '../api'
import ConditionsEditor from './ConditionsEditor'
import { fromApi, newCondition, toApi } from '../conditions'
import SplitEditor from './SplitEditor'
import { ErrorNote, Icon } from './ui'

function Panel({ title, description, children }) {
  return (
    <section className="card card-pad">
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      {description && <p className="hint mt-0.5">{description}</p>}
      <div className="mt-4">{children}</div>
    </section>
  )
}

// Edits the rules, default split and off variant for one flag in one environment.
// Saves the whole config at once; the server validates all of it together.
export default function TargetingEditor({ projectId, flagId, environment, flag, state, segmentKeys, onSaved }) {
  const variants = flag.variants
  const [offVariant, setOffVariant] = useState(state.offVariant)
  const [fallthrough, setFallthrough] = useState(state.fallthrough)
  const [rules, setRules] = useState(() =>
    state.rules.map((r) => ({
      id: r.id,
      conditions: r.conditions.map(fromApi),
      serve: r.serve.variant !== undefined ? { mode: 'variant', variant: r.serve.variant } : { mode: 'split', split: r.serve.rollout },
    }))
  )
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // Preview: which variant would this user get right now?
  const [previewUser, setPreviewUser] = useState('')
  const [previewAttrs, setPreviewAttrs] = useState('{}')
  const [preview, setPreview] = useState(null)

  const updateRule = (index, patch) => setRules(rules.map((r, i) => (i === index ? { ...r, ...patch } : r)))

  function addRule() {
    setRules([
      ...rules,
      { id: crypto.randomUUID(), conditions: [newCondition('attribute')], serve: { mode: 'variant', variant: variants[0].key } },
    ])
  }

  async function save() {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const body = {
        offVariant,
        fallthrough,
        rules: rules.map((r, i) => {
          if (r.conditions.length === 0) throw new Error(`Rule ${i + 1} needs at least one condition`)
          return {
            id: r.id,
            conditions: r.conditions.map(toApi),
            serve: r.serve.mode === 'variant' ? { variant: r.serve.variant } : { rollout: r.serve.split },
          }
        }),
      }
      const res = await api(`/projects/${projectId}/flags/${flagId}/environments/${environment.id}/targeting`, {
        method: 'PUT',
        body,
      })
      onSaved(res.state)
      setNotice('Saved')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function runPreview() {
    setError('')
    setPreview(null)
    try {
      let attributes
      try {
        attributes = JSON.parse(previewAttrs || '{}')
      } catch {
        throw new Error('Attributes must be valid JSON, for example {"plan": "pro"}')
      }
      const res = await api(`/projects/${projectId}/flags/${flagId}/environments/${environment.id}/evaluate`, {
        method: 'POST',
        body: { userId: previewUser, attributes },
      })
      setPreview(res.result)
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="space-y-4">
      <Panel title="When the flag is off" description="Users get this variant while the flag is switched off.">
        <select
          aria-label="Off variant"
          value={offVariant}
          onChange={(e) => setOffVariant(e.target.value)}
          className="select input-sm w-auto"
        >
          {variants.map((v) => (
            <option key={v.key} value={v.key}>{v.key}</option>
          ))}
        </select>
      </Panel>

      <Panel
        title="Rules"
        description="Rules run from top to bottom. The first rule whose conditions all match decides the user's variant."
      >
        <div className="space-y-3">
          {rules.length === 0 && (
            <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-center text-sm text-muted">
              No rules. Everyone gets the default split below.
            </p>
          )}
          {rules.map((rule, index) => (
            <div key={rule.id} className="rounded-xl border border-line p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-fg">
                    {index + 1}
                  </span>
                  Rule {index + 1}
                </span>
                <button
                  type="button"
                  onClick={() => setRules(rules.filter((_, i) => i !== index))}
                  className="btn btn-ghost btn-sm hover:text-danger-fg"
                >
                  <Icon name="trash" size={13} />
                  Delete rule
                </button>
              </div>

              <p className="eyebrow mb-2">If all of these match</p>
              <ConditionsEditor
                value={rule.conditions}
                onChange={(conditions) => updateRule(index, { conditions })}
                segmentKeys={segmentKeys}
              />

              <p className="eyebrow mb-2 mt-4">Then serve</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Serve"
                  value={rule.serve.mode}
                  onChange={(e) =>
                    updateRule(index, {
                      serve:
                        e.target.value === 'variant'
                          ? { mode: 'variant', variant: variants[0].key }
                          : { mode: 'split', split: Object.fromEntries(variants.map((v, i) => [v.key, i === 0 ? 100 : 0])) },
                    })
                  }
                  className="select input-sm w-auto"
                >
                  <option value="variant">a single variant</option>
                  <option value="split">a percentage split</option>
                </select>
                {rule.serve.mode === 'variant' && (
                  <select
                    aria-label="Variant"
                    value={rule.serve.variant}
                    onChange={(e) => updateRule(index, { serve: { mode: 'variant', variant: e.target.value } })}
                    className="select input-sm w-auto"
                  >
                    {variants.map((v) => (
                      <option key={v.key} value={v.key}>{v.key}</option>
                    ))}
                  </select>
                )}
              </div>
              {rule.serve.mode === 'split' && (
                <div className="mt-3">
                  <SplitEditor
                    variants={variants}
                    weights={rule.serve.split}
                    onChange={(split) => updateRule(index, { serve: { mode: 'split', split } })}
                  />
                </div>
              )}
            </div>
          ))}
        </div>

        <button type="button" onClick={addRule} className="btn btn-sm mt-4">
          <Icon name="plus" size={14} />
          Add rule
        </button>
      </Panel>

      <Panel
        title="Everyone else"
        description="Users who match no rule get this split. Each user always lands in the same bucket, so raising a percentage only adds users."
      >
        <SplitEditor variants={variants} weights={fallthrough} onChange={setFallthrough} />
      </Panel>

      <Panel
        title="Preview a user"
        description="Shows what this user would get right now, using the same rules as the SDK. Save first to preview changes."
      >
        <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
          <input
            aria-label="Preview user id"
            placeholder="user id, e.g. u_123"
            value={previewUser}
            onChange={(e) => setPreviewUser(e.target.value)}
            className="input input-sm"
          />
          <input
            aria-label="Preview attributes"
            placeholder='attributes as JSON, e.g. {"plan": "pro"}'
            value={previewAttrs}
            onChange={(e) => setPreviewAttrs(e.target.value)}
            className="input input-sm font-mono"
          />
          <button type="button" onClick={runPreview} disabled={!previewUser.trim()} className="btn btn-sm">
            Check
          </button>
        </div>
        {preview && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Gets</span>
            <span className="badge badge-accent font-mono">{preview.variant}</span>
            <span className="text-muted">
              ({preview.reason === 'fallthrough' ? 'default split' : preview.reason === 'off' ? 'flag is off' : preview.reason.replace('rule:', 'rule ')})
            </span>
          </p>
        )}
      </Panel>

      <ErrorNote>{error}</ErrorNote>

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="btn btn-primary">
          {busy ? 'Saving...' : `Save targeting for ${environment.name}`}
        </button>
        {notice && <span className="text-sm text-ok-fg">{notice}</span>}
      </div>
    </div>
  )
}
