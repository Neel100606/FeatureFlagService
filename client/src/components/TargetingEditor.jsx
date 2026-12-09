import { useState } from 'react'
import { api } from '../api'
import ConditionsEditor from './ConditionsEditor'
import { fromApi, newCondition, toApi } from '../conditions'
import SplitEditor from './SplitEditor'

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

  const field =
    'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
  const button =
    'rounded-md px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800'
  const card = 'rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'

  return (
    <div className="space-y-6">
      <section className={card}>
        <h3 className="font-medium text-slate-900 dark:text-slate-100">When the flag is off</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Users get this variant while the flag is switched off.</p>
        <select value={offVariant} onChange={(e) => setOffVariant(e.target.value)} className={`${field} mt-3`}>
          {variants.map((v) => (
            <option key={v.key} value={v.key}>{v.key}</option>
          ))}
        </select>
      </section>

      <section className={card}>
        <h3 className="font-medium text-slate-900 dark:text-slate-100">Rules</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Rules run from top to bottom. The first rule whose conditions all match decides the user's variant.
        </p>

        <div className="mt-4 space-y-4">
          {rules.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400">No rules. Everyone gets the default split below.</p>
          )}
          {rules.map((rule, index) => (
            <div key={rule.id} className="rounded-lg ring-1 ring-slate-200 p-4 dark:ring-slate-800">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">Rule {index + 1}</span>
                <button
                  type="button"
                  onClick={() => setRules(rules.filter((_, i) => i !== index))}
                  className="text-sm text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400"
                >
                  Delete rule
                </button>
              </div>

              <p className="mb-2 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">If all of these match</p>
              <ConditionsEditor
                value={rule.conditions}
                onChange={(conditions) => updateRule(index, { conditions })}
                segmentKeys={segmentKeys}
              />

              <p className="mb-2 mt-4 text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Then serve</p>
              <div className="flex flex-wrap items-center gap-3">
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
                  className={field}
                >
                  <option value="variant">a single variant</option>
                  <option value="split">a percentage split</option>
                </select>
                {rule.serve.mode === 'variant' && (
                  <select
                    aria-label="Variant"
                    value={rule.serve.variant}
                    onChange={(e) => updateRule(index, { serve: { mode: 'variant', variant: e.target.value } })}
                    className={field}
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

        <button type="button" onClick={addRule} className={`${button} mt-4`}>
          Add rule
        </button>
      </section>

      <section className={card}>
        <h3 className="font-medium text-slate-900 dark:text-slate-100">Everyone else</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Users who match no rule get this split. Each user always lands in the same bucket, so raising a percentage
          only adds users.
        </p>
        <div className="mt-4">
          <SplitEditor variants={variants} weights={fallthrough} onChange={setFallthrough} />
        </div>
      </section>

      <section className={card}>
        <h3 className="font-medium text-slate-900 dark:text-slate-100">Preview a user</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Shows what this user would get right now, using the same rules as the SDK. Save first to preview changes.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
          <input
            aria-label="Preview user id"
            placeholder="user id, e.g. u_123"
            value={previewUser}
            onChange={(e) => setPreviewUser(e.target.value)}
            className={field}
          />
          <input
            aria-label="Preview attributes"
            placeholder='attributes as JSON, e.g. {"plan": "pro"}'
            value={previewAttrs}
            onChange={(e) => setPreviewAttrs(e.target.value)}
            className={`${field} font-mono`}
          />
          <button type="button" onClick={runPreview} disabled={!previewUser.trim()} className={button}>
            Check
          </button>
        </div>
        {preview && (
          <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
            Gets <span className="font-mono font-medium">{preview.variant}</span>{' '}
            <span className="text-slate-500 dark:text-slate-400">
              ({preview.reason === 'fallthrough' ? 'default split' : preview.reason === 'off' ? 'flag is off' : preview.reason.replace('rule:', 'rule ')})
            </span>
          </p>
        )}
      </section>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          {busy ? 'Saving...' : `Save targeting for ${environment.name}`}
        </button>
        {notice && <span className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</span>}
      </div>
    </div>
  )
}
