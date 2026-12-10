import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import { EmptyState, EnvDot, ErrorNote, Icon, LoadingBlock, PageHeader, Segmented, Toggle } from '../components/ui'

const emptyForm = { key: '', name: '', description: '', kind: 'boolean', variants: '' }

export default function FlagsPage() {
  const { projectId } = useParams()
  const [data, setData] = useState(null)
  const [envId, setEnvId] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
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
      setCreating(false)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (error && !data) {
    return (
      <Shell>
        <ErrorNote>{error}</ErrorNote>
      </Shell>
    )
  }

  if (!data) {
    return (
      <Shell>
        <LoadingBlock rows={4} height="3.25rem" />
      </Shell>
    )
  }

  const env = data.environments.find((e) => e.id === envId)
  const q = query.trim().toLowerCase()
  const shown = q
    ? data.flags.filter((f) => f.key.toLowerCase().includes(q) || f.name.toLowerCase().includes(q))
    : data.flags

  return (
    <Shell>
      <PageHeader
        title="Flags"
        description="Turn features on or off per environment. The switch applies to the environment selected here."
        actions={
          <>
            {/* Environment switch: the toggles below show this environment's state. */}
            <Segmented
              label="Environment"
              value={envId}
              onChange={setEnvId}
              options={data.environments.map((e) => ({ value: e.id, label: e.name }))}
            />
            <button type="button" onClick={() => setCreating((v) => !v)} className="btn btn-primary">
              <Icon name={creating ? 'x' : 'plus'} size={15} />
              {creating ? 'Cancel' : 'New flag'}
            </button>
          </>
        }
      />

      {creating && (
        <form onSubmit={createFlag} className="card card-pad mb-6">
          <h2 className="text-[15px] font-semibold">Create a flag</h2>
          <p className="hint mt-0.5">A new flag starts switched off in every environment.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="flag-key" className="label">
                Key
              </label>
              <input
                id="flag-key"
                required
                autoFocus
                placeholder="new-checkout"
                value={form.key}
                onChange={(e) => setForm({ ...form, key: e.target.value })}
                className="input font-mono"
              />
              <p className="hint mt-1">Lowercase letters, numbers and dashes. Your code uses this, so it can't change later.</p>
            </div>
            <div>
              <label htmlFor="flag-name" className="label">
                Name
              </label>
              <input
                id="flag-name"
                required
                placeholder="New checkout"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="flag-kind" className="label">
                Type
              </label>
              <select
                id="flag-kind"
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
                className="select"
              >
                <option value="boolean">On or off</option>
                <option value="multivariate">Multiple variants</option>
              </select>
            </div>
            {form.kind === 'multivariate' ? (
              <div>
                <label htmlFor="flag-variants" className="label">
                  Variants
                </label>
                <input
                  id="flag-variants"
                  required
                  placeholder="control, variant-a, variant-b"
                  value={form.variants}
                  onChange={(e) => setForm({ ...form, variants: e.target.value })}
                  className="input font-mono"
                />
                <p className="hint mt-1">Separate with commas. At least two.</p>
              </div>
            ) : (
              <div className="hidden sm:block" />
            )}
            <div className="sm:col-span-2">
              <label htmlFor="flag-desc" className="label">
                Description <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="flag-desc"
                placeholder="What does this flag control?"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="input"
              />
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={busy} className="btn btn-primary">
              {busy ? 'Creating...' : 'Create flag'}
            </button>
            <button type="button" onClick={() => setCreating(false)} className="btn">
              Cancel
            </button>
          </div>
        </form>
      )}

      <ErrorNote>{error}</ErrorNote>

      {data.flags.length === 0 ? (
        <EmptyState
          title="No flags yet"
          action={
            <button type="button" onClick={() => setCreating(true)} className="btn btn-primary">
              <Icon name="plus" size={15} />
              Create your first flag
            </button>
          }
        >
          Create a flag, then turn it on in one environment at a time.
        </EmptyState>
      ) : (
        <div className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="relative w-full max-w-xs">
              <Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
              <input
                type="search"
                aria-label="Search flags"
                placeholder="Search flags"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="input input-sm"
                style={{ paddingLeft: '2rem' }}
              />
            </div>
            <span className="text-[13px] text-muted">
              {shown.length} of {data.flags.length} flag{data.flags.length === 1 ? '' : 's'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Flag</th>
                  <th className="hidden sm:table-cell">Environments</th>
                  <th className="text-right">
                    <span className="capitalize">{env?.name}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((flag) => {
                  const state = flag.states[envId] ?? { enabled: false }
                  return (
                    <tr key={flag.id}>
                      <td>
                        <Link to={`/projects/${projectId}/flags/${flag.id}`} className="font-semibold text-fg hover:text-accent-fg">
                          {flag.name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-muted">{flag.key}</span>
                          {flag.kind === 'multivariate' && <span className="badge badge-accent">multivariate</span>}
                        </div>
                        {/* Narrow screens: the Environments column is hidden, so show compact dots here. */}
                        <div className="mt-1.5 flex items-center gap-1.5 sm:hidden">
                          {data.environments.map((e) => (
                            <EnvDot key={e.id} name={e.name} on={Boolean(flag.states[e.id]?.enabled)} />
                          ))}
                        </div>
                      </td>
                      <td className="hidden sm:table-cell">
                        <div className="flex items-center gap-3" aria-label="Environments where this flag is on">
                          {data.environments.map((e) => {
                            const on = Boolean(flag.states[e.id]?.enabled)
                            return (
                              <span key={e.id} className={`inline-flex items-center gap-1.5 text-xs capitalize ${on ? 'text-fg' : 'text-faint'}`}>
                                <EnvDot name={e.name} on={on} />
                                {e.name}
                              </span>
                            )
                          })}
                        </div>
                      </td>
                      <td className="text-right">
                        <Toggle
                          checked={state.enabled}
                          label={`${flag.name} in ${env?.name}`}
                          onChange={(value) => setEnabled(flag, value)}
                        />
                      </td>
                    </tr>
                  )
                })}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={3} className="!py-10 text-center text-muted">
                      No flags match "{query}".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Shell>
  )
}
