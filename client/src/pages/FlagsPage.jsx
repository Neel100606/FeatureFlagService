import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'

const inputClass =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

const emptyForm = { key: '', name: '', description: '', kind: 'boolean', variants: '' }

export default function FlagsPage() {
  const { projectId } = useParams()
  const [data, setData] = useState(null)
  const [envId, setEnvId] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api(`/projects/${projectId}/flags`)
      .then((res) => {
        setData(res)
        setEnvId(res.environments[0]?.id ?? null)
      })
      .catch((err) => setError(err.message))
  }, [projectId])

  // Flipping a toggle updates the screen first, then saves. If the save fails, the change is undone.
  async function setEnabled(flag, enabled) {
    const previous = flag.states[envId]
    setError('')
    setData((prev) => ({
      ...prev,
      flags: prev.flags.map((f) =>
        f.id === flag.id ? { ...f, states: { ...f.states, [envId]: { ...previous, enabled } } } : f
      ),
    }))
    try {
      const res = await api(`/projects/${projectId}/flags/${flag.id}/environments/${envId}`, {
        method: 'PUT',
        body: { enabled },
      })
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) =>
          f.id === flag.id ? { ...f, states: { ...f.states, [envId]: { ...f.states[envId], ...res.state } } } : f
        ),
      }))
    } catch (err) {
      setError(err.message)
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) =>
          f.id === flag.id ? { ...f, states: { ...f.states, [envId]: previous } } : f
        ),
      }))
    }
  }

  async function createFlag(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const body = {
        key: form.key,
        name: form.name,
        description: form.description,
        kind: form.kind,
      }
      if (form.kind === 'multivariate') {
        body.variantKeys = form.variants.split(',').map((v) => v.trim()).filter(Boolean)
      }
      const res = await api(`/projects/${projectId}/flags`, { method: 'POST', body })
      // A new flag starts off in every environment, with the default split from the server.
      const states = Object.fromEntries(
        data.environments.map((env) => [
          env.id,
          { enabled: false, version: 1, offVariant: res.flag.kind === 'boolean' ? 'off' : res.flag.variants[0].key, rules: [], fallthrough: res.flag.kind === 'boolean' ? { on: 100 } : { [res.flag.variants[0].key]: 100 } },
        ])
      )
      setData((prev) => ({
        ...prev,
        flags: [...prev.flags, { ...res.flag, states }].sort((a, b) => a.key.localeCompare(b.key)),
      }))
      setForm(emptyForm)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) {
    return (
      <Shell>
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>
      </Shell>
    )
  }

  if (!data) {
    return (
      <Shell>
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
      </Shell>
    )
  }

  const env = data.environments.find((e) => e.id === envId)

  return (
    <Shell>
      <Link to="/" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">← Projects</Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{data.project.name}</h1>
      <ProjectTabs projectId={projectId} />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium text-slate-900 dark:text-slate-100">Flags</h2>
        {/* Environment switch: the toggles below show this environment's state. */}
        <div role="group" aria-label="Environment" className="inline-flex overflow-hidden rounded-md ring-1 ring-slate-300 dark:ring-slate-700">
          {data.environments.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={e.id === envId}
              onClick={() => setEnvId(e.id)}
              className={`px-3 py-1.5 text-sm capitalize ${
                e.id === envId
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={createFlag} className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
        <input
          required
          placeholder="key, e.g. new-checkout"
          value={form.key}
          onChange={(e) => setForm({ ...form, key: e.target.value })}
          className={`${inputClass} font-mono lg:col-span-1`}
        />
        <input
          required
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className={inputClass}
        />
        <select
          aria-label="Flag type"
          value={form.kind}
          onChange={(e) => setForm({ ...form, kind: e.target.value })}
          className={inputClass}
        >
          <option value="boolean">On or off</option>
          <option value="multivariate">Multiple variants</option>
        </select>
        {form.kind === 'multivariate' ? (
          <input
            required
            aria-label="Variants"
            placeholder="variants, e.g. control, variant-a"
            value={form.variants}
            onChange={(e) => setForm({ ...form, variants: e.target.value })}
            className={`${inputClass} font-mono`}
          />
        ) : (
          <input
            placeholder="Description (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className={inputClass}
          />
        )}
        {form.kind === 'multivariate' && (
          <input
            placeholder="Description (optional)"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className={inputClass}
          />
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
        >
          New flag
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>
      )}

      <div className="mt-6">
        {data.flags.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
            <p className="font-medium text-slate-900 dark:text-slate-100">No flags yet</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Create a flag above, then turn it on in one environment at a time.
            </p>
          </div>
        )}

        {data.flags.length > 0 && (
          <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Flag</th>
                  <th className="px-5 py-3 font-medium">On in</th>
                  <th className="px-5 py-3 text-right font-medium">{env?.name}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.flags.map((flag) => {
                  const state = flag.states[envId] ?? { enabled: false }
                  const onIn = data.environments.filter((e) => flag.states[e.id]?.enabled).map((e) => e.name)
                  return (
                    <tr key={flag.id}>
                      <td className="px-5 py-3">
                        <Link
                          to={`/projects/${projectId}/flags/${flag.id}`}
                          className="font-medium text-slate-900 hover:underline dark:text-slate-100"
                        >
                          {flag.name}
                        </Link>
                        <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {flag.key}
                          {flag.kind === 'multivariate' && ' · multivariate'}
                        </p>
                      </td>
                      <td className="px-5 py-3 text-slate-500 dark:text-slate-400">
                        {onIn.length ? onIn.join(', ') : 'Off everywhere'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Toggle
                          checked={state.enabled}
                          label={`${flag.name} in ${env?.name}`}
                          onChange={(value) => setEnabled(flag, value)}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Shell>
  )
}

export function Toggle({ checked, label, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
        checked ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      />
    </button>
  )
}
