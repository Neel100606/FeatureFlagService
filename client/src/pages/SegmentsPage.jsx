import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'
import ConditionsEditor from '../components/ConditionsEditor'
import { fromApi, newCondition, OPERATORS, toApi } from '../conditions'

const inputClass =
  'rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

// Plain-language summary of a stored condition, shown in the segment list.
function describe(condition) {
  if (condition.segment !== undefined) return `${condition.negate ? 'not in' : 'in'} segment ${condition.segment}`
  const op = OPERATORS.find((o) => o.value === condition.operator)?.label ?? condition.operator
  const value = Array.isArray(condition.value) ? condition.value.join(', ') : String(condition.value)
  return `${condition.attribute} ${op} ${value}`
}

export default function SegmentsPage() {
  const { projectId } = useParams()
  const [project, setProject] = useState(null)
  const [segments, setSegments] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ key: '', name: '', conditions: [newCondition('attribute')] })
  const [editing, setEditing] = useState(null) // { id, name, conditions }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api(`/projects/${projectId}`)
      .then((res) => setProject(res.project))
      .catch(() => {})
    api(`/projects/${projectId}/segments`)
      .then((res) => setSegments(res.segments))
      .catch((err) => setError(err.message))
  }, [projectId])

  async function createSegment(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const conditions = form.conditions.map(toApi)
      const res = await api(`/projects/${projectId}/segments`, {
        method: 'POST',
        body: { key: form.key, name: form.name, conditions },
      })
      setSegments((prev) => [...prev, res.segment].sort((a, b) => a.key.localeCompare(b.key)))
      setForm({ key: '', name: '', conditions: [newCondition('attribute')] })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit(segment) {
    setError('')
    setBusy(true)
    try {
      const conditions = editing.conditions.map(toApi)
      const res = await api(`/projects/${projectId}/segments/${segment.id}`, {
        method: 'PATCH',
        body: { name: editing.name, conditions },
      })
      setSegments((prev) => prev.map((s) => (s.id === segment.id ? res.segment : s)))
      setEditing(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function remove(segment) {
    if (!window.confirm(`Delete the segment "${segment.key}"?`)) return
    setError('')
    try {
      await api(`/projects/${projectId}/segments/${segment.id}`, { method: 'DELETE' })
      setSegments((prev) => prev.filter((s) => s.id !== segment.id))
    } catch (err) {
      setError(err.message)
    }
  }

  const card = 'rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800'

  return (
    <Shell>
      <Link to="/" className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">← Projects</Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{project?.name ?? 'Project'}</h1>
      <ProjectTabs projectId={projectId} />

      <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
        A segment is a named group of users, such as beta testers. Flag rules can use segments by name, so you change
        the group once instead of every rule.
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>
      )}

      <section className="mt-6 space-y-3">
        {segments === null && <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>}
        {segments?.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
            <p className="font-medium text-slate-900 dark:text-slate-100">No segments yet</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Create one below, for example beta testers.</p>
          </div>
        )}

        {segments?.map((segment) => (
          <div key={segment.id} className={card}>
            {editing?.id === segment.id ? (
              <div className="space-y-4">
                <input
                  aria-label="Segment name"
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className={`${inputClass} w-full`}
                />
                <ConditionsEditor
                  value={editing.conditions}
                  onChange={(conditions) => setEditing({ ...editing, conditions })}
                  allowSegments={false}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => saveEdit(segment)}
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-sm text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="rounded-md px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 dark:text-slate-300 dark:ring-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900 dark:text-slate-100">{segment.name}</p>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400">{segment.key}</p>
                  <ul className="mt-2 list-disc pl-5 text-sm text-slate-600 dark:text-slate-400">
                    {segment.conditions.map((c, i) => (
                      <li key={i}>{describe(c)}</li>
                    ))}
                  </ul>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({ id: segment.id, name: segment.name, conditions: segment.conditions.map(fromApi) })
                    }
                    className="rounded-md px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(segment)}
                    className="rounded-md px-3 py-1.5 text-sm text-red-700 ring-1 ring-red-300 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950/40"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>

      <section className={`${card} mt-8`}>
        <h2 className="font-medium text-slate-900 dark:text-slate-100">New segment</h2>
        <form onSubmit={createSegment} className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              required
              placeholder="key, e.g. beta-testers"
              value={form.key}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              className={`${inputClass} font-mono`}
            />
            <input
              required
              placeholder="Name, e.g. Beta testers"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <ConditionsEditor
            value={form.conditions}
            onChange={(conditions) => setForm({ ...form, conditions })}
            allowSegments={false}
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Create segment
          </button>
        </form>
      </section>
    </Shell>
  )
}
