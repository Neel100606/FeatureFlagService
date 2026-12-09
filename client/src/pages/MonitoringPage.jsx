import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'

const REFRESH_MS = 5000

// Live view of how often each flag variant is served. The live numbers cover the last minute.
// The bars show the per-minute totals saved to the database, which lag by about a minute.
export default function MonitoringPage() {
  const { projectId } = useParams()
  const [project, setProject] = useState(null)
  const [environments, setEnvironments] = useState(null)
  const [environmentId, setEnvironmentId] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api(`/projects/${projectId}`)
      .then((res) => {
        setProject(res.project)
        setEnvironments(res.environments)
        setEnvironmentId((current) => current || res.environments[0]?.id || '')
      })
      .catch((err) => setError(err.message))
  }, [projectId])

  useEffect(() => {
    if (!environmentId) return
    let cancelled = false
    const load = () =>
      api(`/projects/${projectId}/monitoring?environmentId=${environmentId}`)
        .then((res) => {
          if (!cancelled) setData(res)
        })
        .catch((err) => {
          if (!cancelled) setError(err.message)
        })
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [projectId, environmentId])

  if (error) {
    return (
      <Shell>
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>
      </Shell>
    )
  }

  if (!environments) {
    return (
      <Shell>
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
      </Shell>
    )
  }

  const peak = Math.max(1, ...(data?.history ?? []).map((h) => h.total))

  return (
    <Shell>
      <Link to={`/projects/${projectId}`} className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">← Projects</Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{project?.name ?? 'Project'}</h1>
      <ProjectTabs projectId={projectId} />

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <label className="text-sm text-slate-600 dark:text-slate-400" htmlFor="monitor-env">Environment</label>
        <select
          id="monitor-env"
          value={environmentId}
          onChange={(e) => setEnvironmentId(e.target.value)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm capitalize dark:border-slate-700 dark:bg-slate-900"
        >
          {environments.map((env) => (
            <option key={env.id} value={env.id}>{env.name}</option>
          ))}
        </select>
        <span className="text-sm text-slate-500 dark:text-slate-400">Updates every 5 seconds</span>
      </div>

      {data && (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <p className="text-sm text-slate-500 dark:text-slate-400">Evaluations per second (last minute)</p>
              <p className="mt-1 text-3xl font-semibold text-slate-900 dark:text-slate-100">{data.perSecond}</p>
            </div>
            <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
              <p className="text-sm text-slate-500 dark:text-slate-400">Variants served now</p>
              {data.rates.length === 0 ? (
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">No checks in the last minute.</p>
              ) : (
                <ul className="mt-2 space-y-1 text-sm">
                  {data.rates.map((r) => (
                    <li key={`${r.flagKey}/${r.variant}`} className="flex justify-between gap-4">
                      <span className="font-mono text-xs text-slate-700 dark:text-slate-300">{r.flagKey} · {r.variant}</span>
                      <span className="text-slate-900 dark:text-slate-100">{r.perSecond}/s</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="mt-6 rounded-xl bg-white p-5 ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <p className="text-sm text-slate-500 dark:text-slate-400">Checks per minute (saved history)</p>
            {data.history.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">Nothing saved yet. History appears about a minute after checks start.</p>
            ) : (
              <div className="mt-4 flex h-40 items-end gap-1" role="img" aria-label="Checks per minute">
                {data.history.map((h) => (
                  <div
                    key={h.minute}
                    title={`${new Date(h.minute).toLocaleTimeString()}: ${h.total}`}
                    className="flex-1 rounded-t bg-slate-900 dark:bg-slate-100"
                    style={{ height: `${Math.max(2, (h.total / peak) * 100)}%` }}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Shell>
  )
}
