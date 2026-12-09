import { useEffect, useState } from 'react'
import { api } from '../api'

// Local time as the value a datetime-local input expects, e.g. 2026-12-09T15:30.
function toLocalInput(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const STATUS_LABEL = { pending: 'Scheduled', done: 'Done', cancelled: 'Cancelled', failed: 'Failed' }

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

  const field =
    'rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <label className="text-sm">
          <span className="block text-slate-600 dark:text-slate-400">Action</span>
          <select aria-label="Scheduled action" value={action} onChange={(e) => setAction(e.target.value)} className={field}>
            <option value="true">Turn on</option>
            <option value="false">Turn off</option>
          </select>
        </label>
        <label className="text-sm">
          <span className="block text-slate-600 dark:text-slate-400">At (your local time)</span>
          <input
            type="datetime-local"
            required
            aria-label="Run at"
            min={earliest}
            value={when}
            onChange={(e) => setWhen(e.target.value)}
            className={field}
          />
        </label>
        <button
          type="submit"
          disabled={busy || !when}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900"
        >
          Schedule in {environment.name}
        </button>
      </form>

      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}

      {pending.length === 0 && recent.length === 0 && (
        <p className="text-sm text-slate-500 dark:text-slate-400">No scheduled changes in {environment.name}.</p>
      )}

      {pending.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg ring-1 ring-slate-200 dark:divide-slate-800 dark:ring-slate-800">
          {pending.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="text-slate-900 dark:text-slate-100">
                Turn {s.enabled ? 'on' : 'off'} at {new Date(s.runAt).toLocaleString()}
              </span>
              <button type="button" onClick={() => cancel(s)} className="text-slate-600 hover:text-red-700 dark:text-slate-300 dark:hover:text-red-400">
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}

      {recent.length > 0 && (
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Recent</p>
          <ul className="mt-1 space-y-1 text-sm text-slate-600 dark:text-slate-400">
            {recent.map((s) => (
              <li key={s.id}>
                {STATUS_LABEL[s.status]}: turn {s.enabled ? 'on' : 'off'} at {new Date(s.runAt).toLocaleString()}
                {s.error ? ` (${s.error})` : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
