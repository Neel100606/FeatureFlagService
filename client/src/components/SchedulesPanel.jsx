import { useEffect, useState } from 'react'
import { api } from '../api'
import { ErrorNote, Icon } from './ui'

// Local time as the value a datetime-local input expects, e.g. 2026-12-09T15:30.
function toLocalInput(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const STATUS_LABEL = { pending: 'Scheduled', done: 'Done', cancelled: 'Cancelled', failed: 'Failed' }
const STATUS_BADGE = { pending: 'badge-accent', done: 'badge-ok', cancelled: '', failed: 'badge-danger' }

// Scheduled changes for one flag in one environment: turn it on or off at a chosen time.
export default function SchedulesPanel({ projectId, flagId, environment }) {
  // Captured once per mount, so the render itself stays free of Date calls.
  const [earliest] = useState(() => toLocalInput(new Date()))
  const [schedules, setSchedules] = useState([])
  const [action, setAction] = useState('true')
  const [when, setWhen] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const base = `/projects/${projectId}/flags/${flagId}`

  // Loads the list. Used after changes; the first load happens in the effect below.
  async function load() {
    const res = await api(`${base}/schedules`)
    setSchedules(res.schedules)
  }

  // The panel is keyed by environment on the page, so it loads once for each environment it shows.
  useEffect(() => {
    let cancelled = false
    api(`/projects/${projectId}/flags/${flagId}/schedules`)
      .then((res) => !cancelled && setSchedules(res.schedules))
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [projectId, flagId])

  const mine = schedules.filter((s) => s.environmentId === environment.id)
  const pending = mine.filter((s) => s.status === 'pending')
  const recent = mine.filter((s) => s.status !== 'pending').slice(0, 5)

  async function create(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await api(`${base}/environments/${environment.id}/schedules`, {
        method: 'POST',
        body: { enabled: action === 'true', runAt: new Date(when).toISOString() },
      })
      setWhen('')
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function cancel(schedule) {
    setError('')
    try {
      await api(`/projects/${projectId}/schedules/${schedule.id}`, { method: 'DELETE' })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div className="card">
      <form onSubmit={create} className="flex flex-wrap items-end gap-3 p-5">
        <div>
          <label htmlFor="sched-action" className="label">
            Action
          </label>
          <select id="sched-action" value={action} onChange={(e) => setAction(e.target.value)} className="select w-auto">
            <option value="true">Turn on</option>
            <option value="false">Turn off</option>
          </select>
        </div>
        <div>
          <label htmlFor="sched-when" className="label">
            At (your local time)
          </label>
          <input
            id="sched-when"
            type="datetime-local"
            required
            min={earliest}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className="input w-auto"
          />
        </div>
        <button type="submit" disabled={busy || !when} className="btn btn-primary">
          <Icon name="clock" size={15} />
          Schedule in {environment.name}
        </button>
      </form>

      {error && (
        <div className="px-5 pb-4">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}

      {pending.length === 0 && recent.length === 0 && (
        <p className="border-t border-line px-5 py-5 text-center text-sm text-muted">
          No scheduled changes in {environment.name}.
        </p>
      )}

      {pending.length > 0 && (
        <ul className="divided border-t border-line">
          {pending.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="badge badge-accent">Scheduled</span>
                <span className="font-medium text-fg">Turn {s.enabled ? 'on' : 'off'}</span>
                <span className="text-muted">at {new Date(s.runAt).toLocaleString()}</span>
              </span>
              <button type="button" onClick={() => cancel(s)} className="btn btn-ghost btn-sm hover:text-danger-fg">
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}

      {recent.length > 0 && (
        <div className="border-t border-line px-5 py-4">
          <p className="eyebrow">Recent</p>
          <ul className="mt-2 space-y-2 text-sm">
            {recent.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 text-muted">
                <span className={`badge ${STATUS_BADGE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                <span>
                  turn {s.enabled ? 'on' : 'off'} at {new Date(s.runAt).toLocaleString()}
                  {s.error ? ` (${s.error})` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
