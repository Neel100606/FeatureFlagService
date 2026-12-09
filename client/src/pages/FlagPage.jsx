import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'
import TargetingEditor from '../components/TargetingEditor'
import SchedulesPanel from '../components/SchedulesPanel'
import EvaluationsPanel from '../components/EvaluationsPanel'
import { Toggle } from './FlagsPage'

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'

export default function FlagPage() {
  const { projectId, flagId } = useParams()
  const navigate = useNavigate()
  const [data, setData] = useState(null)
  const [segments, setSegments] = useState([])
  const [targetEnvId, setTargetEnvId] = useState(null)
  const [edit, setEdit] = useState({ name: '', description: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    api(`/projects/${projectId}/flags`)
      .then((res) => {
        setData(res)
        setTargetEnvId(res.environments[0]?.id ?? null)
        const flag = res.flags.find((f) => f.id === flagId)
        if (flag) setEdit({ name: flag.name, description: flag.description })
      })
      .catch((err) => setError(err.message))
    api(`/projects/${projectId}/segments`)
      .then((res) => setSegments(res.segments))
      .catch(() => {})
  }, [projectId, flagId])

  const flag = data?.flags.find((f) => f.id === flagId)

  async function save(e) {
    e.preventDefault()
    setError('')
    setNotice('')
    try {
      const res = await api(`/projects/${projectId}/flags/${flagId}`, { method: 'PATCH', body: edit })
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) => (f.id === flagId ? { ...f, ...res.flag } : f)),
      }))
      setNotice('Saved')
    } catch (err) {
      setError(err.message)
    }
  }

  async function setEnabled(envId, enabled) {
    setError('')
    const previous = flag.states[envId]
    setData((prev) => ({
      ...prev,
      flags: prev.flags.map((f) =>
        f.id === flagId ? { ...f, states: { ...f.states, [envId]: { ...previous, enabled } } } : f
      ),
    }))
    try {
      const res = await api(`/projects/${projectId}/flags/${flagId}/environments/${envId}`, {
        method: 'PUT',
        body: { enabled },
      })
      mergeState(envId, res.state)
    } catch (err) {
      setError(err.message)
      setData((prev) => ({
        ...prev,
        flags: prev.flags.map((f) =>
          f.id === flagId ? { ...f, states: { ...f.states, [envId]: previous } } : f
        ),
      }))
    }
  }

  // Kill switch: turns the flag off in one environment now and cancels its pending "turn on" schedules.
  async function killSwitch(envId) {
    setError('')
    try {
      const res = await api(`/projects/${projectId}/flags/${flagId}/environments/${envId}/kill`, { method: 'POST' })
      mergeState(envId, res.state)
    } catch (err) {
      setError(err.message)
    }
  }

  // Keeps the environment's full state (rules included) after a save, without losing other fields.
  function mergeState(envId, state) {
    setData((prev) => ({
      ...prev,
      flags: prev.flags.map((f) =>
        f.id === flagId ? { ...f, states: { ...f.states, [envId]: { ...f.states[envId], ...state } } } : f
      ),
    }))
  }

  async function remove() {
    if (!window.confirm(`Delete the flag "${flag.key}"? This removes it from every environment and cannot be undone.`)) return
    try {
      await api(`/projects/${projectId}/flags/${flagId}`, { method: 'DELETE' })
      navigate(`/projects/${projectId}/flags`)
    } catch (err) {
      setError(err.message)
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

  if (!flag) {
    return (
      <Shell>
        <p className="text-sm text-slate-500 dark:text-slate-400">This flag doesn't exist.</p>
        <Link to={`/projects/${projectId}/flags`} className="mt-2 inline-block text-sm underline dark:text-slate-300">
          Back to flags
        </Link>
      </Shell>
    )
  }

  const targetEnv = data.environments.find((e) => e.id === targetEnvId)
  const targetState = flag.states[targetEnvId]

  return (
    <Shell>
      <Link to={`/projects/${projectId}/flags`} className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
        ← Flags
      </Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{flag.name}</h1>
      <p className="font-mono text-sm text-slate-500 dark:text-slate-400">
        {flag.key} · {flag.kind === 'multivariate' ? 'multivariate' : 'boolean'}
      </p>
      <ProjectTabs projectId={projectId} />

      <section className="mt-6">
        <h2 className="font-medium text-slate-900 dark:text-slate-100">Environments</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Each environment has its own on or off state. Turning a flag off here is the kill switch for that environment.
        </p>
        <ul className="mt-3 divide-y divide-slate-200 rounded-xl bg-white ring-1 ring-slate-200 dark:divide-slate-800 dark:bg-slate-900 dark:ring-slate-800">
          {data.environments.map((env) => {
            const state = flag.states[env.id] ?? { enabled: false, version: 0 }
            return (
              <li key={env.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div>
                  <p className="font-medium capitalize text-slate-900 dark:text-slate-100">{env.name}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {state.enabled ? 'On' : 'Off'} · version {state.version}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {state.enabled && (
                    <button
                      type="button"
                      onClick={() => killSwitch(env.id)}
                      className="rounded-md px-3 py-1.5 text-sm text-red-700 ring-1 ring-red-300 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950/40"
                    >
                      Kill switch
                    </button>
                  )}
                  <Toggle
                    checked={state.enabled}
                    label={`${flag.name} in ${env.name}`}
                    onChange={(value) => setEnabled(env.id, value)}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="font-medium text-slate-900 dark:text-slate-100">Targeting</h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Choose who gets which variant in each environment. Targeting only applies while the flag is on.
        </p>
        <div role="group" aria-label="Targeting environment" className="mt-3 inline-flex overflow-hidden rounded-md ring-1 ring-slate-300 dark:ring-slate-700">
          {data.environments.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={e.id === targetEnvId}
              onClick={() => setTargetEnvId(e.id)}
              className={`px-3 py-1.5 text-sm capitalize ${
                e.id === targetEnvId
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
        <div className="mt-4">
          {targetEnv && targetState && (
            <TargetingEditor
              key={targetEnvId}
              projectId={projectId}
              flagId={flagId}
              environment={targetEnv}
              flag={flag}
              state={targetState}
              segmentKeys={segments.map((s) => s.key)}
              onSaved={(state) => mergeState(targetEnvId, state)}
            />
          )}
        </div>
      </section>

      {targetEnv && (
        <section className="mt-8">
          <h2 className="font-medium text-slate-900 dark:text-slate-100">Scheduled changes in {targetEnv.name}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Turn this flag on or off at a set time. The change is recorded in the audit log as a scheduled change.
          </p>
          <div className="mt-3">
            <SchedulesPanel
              key={targetEnvId}
              projectId={projectId}
              flagId={flagId}
              environment={targetEnv}
            />
          </div>

          <h2 className="mt-8 font-medium text-slate-900 dark:text-slate-100">Checks in {targetEnv.name}</h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            How often each variant was served in the last 24 hours. This is a count of checks, not of unique users.
          </p>
          <div className="mt-3">
            <EvaluationsPanel key={`eval-${targetEnvId}`} projectId={projectId} flagKey={flag.key} environment={targetEnv} />
          </div>
        </section>
      )}

      <section className="mt-8 rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
        <h2 className="font-medium text-slate-900 dark:text-slate-100">Details</h2>
        <form onSubmit={save} className="mt-4 space-y-4">
          <label className="block text-sm">
            <span className="text-slate-700 dark:text-slate-300">Name</span>
            <input
              required
              maxLength={80}
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-700 dark:text-slate-300">Description</span>
            <textarea
              rows={3}
              maxLength={500}
              value={edit.description}
              onChange={(e) => setEdit({ ...edit, description: e.target.value })}
              className={inputClass}
            />
          </label>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            The key can't be changed, because SDK code uses it.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              Save details
            </button>
            {notice && <span className="text-sm text-emerald-700 dark:text-emerald-400">{notice}</span>}
          </div>
        </form>
      </section>

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700 dark:text-red-400">{error}</p>
      )}

      <section className="mt-8">
        <button
          type="button"
          onClick={remove}
          className="rounded-md px-3 py-2 text-sm text-red-700 ring-1 ring-red-300 hover:bg-red-50 dark:text-red-400 dark:ring-red-900 dark:hover:bg-red-950/40"
        >
          Delete flag
        </button>
      </section>
    </Shell>
  )
}
