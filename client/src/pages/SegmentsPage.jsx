import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ConditionsEditor from '../components/ConditionsEditor'
import { EmptyState, ErrorNote, Icon, LoadingBlock, PageHeader } from '../components/ui'
import { fromApi, newCondition, OPERATORS, toApi } from '../conditions'

// Plain-language summary of a stored condition, shown in the segment list.
function describe(condition) {
  if (condition.segment !== undefined) return `${condition.negate ? 'not in' : 'in'} segment ${condition.segment}`
  const op = OPERATORS.find((o) => o.value === condition.operator)?.label ?? condition.operator
  const value = Array.isArray(condition.value) ? condition.value.join(', ') : String(condition.value)
  return `${condition.attribute} ${op} ${value}`
}

const blankForm = () => ({ key: '', name: '', conditions: [newCondition('attribute')] })

export default function SegmentsPage() {
  const { projectId } = useParams()
  const [segments, setSegments] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(blankForm)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(null) // { id, name, conditions }
  const [busy, setBusy] = useState(false)

  useEffect(() => {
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
      setForm(blankForm())
      setCreating(false)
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

  const newButton = (
    <button type="button" onClick={() => setCreating((v) => !v)} className="btn btn-primary">
      <Icon name={creating ? 'x' : 'plus'} size={15} />
      {creating ? 'Cancel' : 'New segment'}
    </button>
  )

  return (
    <Shell>
      <PageHeader
        title="Segments"
        description="A segment is a named group of users, such as beta testers. Flag rules can use segments by name, so you change the group once instead of every rule."
        actions={newButton}
      />

      <ErrorNote>{error}</ErrorNote>

      {creating && (
        <form onSubmit={createSegment} className="card card-pad mb-6">
          <h2 className="text-[15px] font-semibold">New segment</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="seg-key" className="label">
                Key
              </label>
              <input
                id="seg-key"
                required
                autoFocus
                placeholder="beta-testers"
                value={form.key}
                onChange={(e) => setForm({ ...form, key: e.target.value })}
                className="input font-mono"
              />
            </div>
            <div>
              <label htmlFor="seg-name" className="label">
                Name
              </label>
              <input
                id="seg-name"
                required
                placeholder="Beta testers"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="input"
              />
            </div>
          </div>
          <p className="eyebrow mb-2 mt-5">Users who match all of these</p>
          <ConditionsEditor
            value={form.conditions}
            onChange={(conditions) => setForm({ ...form, conditions })}
            allowSegments={false}
          />
          <div className="mt-5 flex gap-2">
            <button type="submit" disabled={busy} className="btn btn-primary">
              Create segment
            </button>
            <button type="button" onClick={() => setCreating(false)} className="btn">
              Cancel
            </button>
          </div>
        </form>
      )}

      {segments === null && !error && <LoadingBlock rows={2} height="5rem" />}

      {segments?.length === 0 && !creating && (
        <EmptyState icon="users" title="No segments yet" action={newButton}>
          Create one, for example beta testers, and reuse it across flag rules.
        </EmptyState>
      )}

      <div className="space-y-3">
        {segments?.map((segment) => (
          <div key={segment.id} className="card card-pad">
            {editing?.id === segment.id ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor={`seg-edit-${segment.id}`} className="label">
                    Name
                  </label>
                  <input
                    id={`seg-edit-${segment.id}`}
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    className="input"
                  />
                </div>
                <ConditionsEditor
                  value={editing.conditions}
                  onChange={(conditions) => setEditing({ ...editing, conditions })}
                  allowSegments={false}
                />
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => saveEdit(segment)} className="btn btn-primary btn-sm">
                    Save
                  </button>
                  <button type="button" onClick={() => setEditing(null)} className="btn btn-sm">
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-fg">{segment.name}</p>
                    <span className="code">{segment.key}</span>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {segment.conditions.map((c, i) => (
                      <li key={i} className="badge text-[13px]">
                        {describe(c)}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing({ id: segment.id, name: segment.name, conditions: segment.conditions.map(fromApi) })}
                    className="btn btn-sm"
                  >
                    Edit
                  </button>
                  <button type="button" onClick={() => remove(segment)} className="btn btn-danger btn-sm">
                    <Icon name="trash" size={13} />
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </Shell>
  )
}
