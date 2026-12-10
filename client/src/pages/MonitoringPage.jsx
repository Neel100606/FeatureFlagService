import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import { EmptyState, ErrorNote, LoadingBlock, PageHeader, Segmented } from '../components/ui'

const REFRESH_MS = 5000

// Live view of how often each flag variant is served. The live numbers cover the last minute.
// The bars show the per-minute totals saved to the database, which lag by about a minute.
export default function MonitoringPage() {
  const { projectId } = useParams()
  const [environments, setEnvironments] = useState(null)
  const [environmentId, setEnvironmentId] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api(`/projects/${projectId}`)
      .then((res) => {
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

  const header = (actions) => (
    <PageHeader
      title="Monitoring"
      description="How often each flag variant is being served, straight from your apps' SDKs."
      actions={actions}
    />
  )

  if (error) {
    return (
      <Shell>
        {header()}
        <ErrorNote>{error}</ErrorNote>
      </Shell>
    )
  }

  if (!environments) {
    return (
      <Shell>
        {header()}
        <LoadingBlock rows={2} height="8rem" />
      </Shell>
    )
  }

  const history = data?.history ?? []
  const peak = Math.max(1, ...history.map((h) => h.total))
  const topRate = Math.max(0.0001, ...(data?.rates ?? []).map((r) => r.perSecond))

  return (
    <Shell>
      {header(
        <Segmented
          label="Environment"
          value={environmentId}
          onChange={(id) => {
            setData(null)
            setEnvironmentId(id)
          }}
          options={environments.map((e) => ({ value: e.id, label: e.name }))}
        />
      )}

      <p className="mb-5 flex items-center gap-2 text-[13px] text-muted">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-on opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-on" />
        </span>
        Live, refreshing every 5 seconds
      </p>

      {!data ? (
        <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Loading">
          <div className="skeleton h-36" />
          <div className="skeleton h-36" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card card-pad">
              <p className="text-[13px] font-medium text-muted">Evaluations per second</p>
              <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight">{data.perSecond}</p>
              <p className="hint mt-1">Average over the last minute</p>
            </div>
            <div className="card card-pad">
              <p className="text-[13px] font-medium text-muted">Variants served now</p>
              {data.rates.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No checks in the last minute.</p>
              ) : (
                <ul className="mt-3 space-y-2.5">
                  {data.rates.map((r) => (
                    <li key={`${r.flagKey}/${r.variant}`}>
                      <div className="flex items-center justify-between gap-4 text-[13px]">
                        <span className="truncate font-mono text-fg">
                          {r.flagKey} <span className="text-faint">·</span> {r.variant}
                        </span>
                        <span className="tabular-nums text-muted">{r.perSecond}/s</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-subtle">
                        <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(3, (r.perSecond / topRate) * 100)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="card card-pad mt-4">
            <div className="flex items-baseline justify-between">
              <p className="text-[13px] font-medium text-muted">Checks per minute</p>
              {history.length > 0 && <p className="text-xs text-faint tabular-nums">peak {peak.toLocaleString()}</p>}
            </div>
            {history.length === 0 ? (
              <div className="mt-4">
                <EmptyState icon="activity" title="Nothing saved yet">
                  History appears about a minute after checks start.
                </EmptyState>
              </div>
            ) : (
              <>
                <div className="mt-4 flex h-44 items-end gap-1 border-b border-line" role="img" aria-label="Checks per minute">
                  {history.map((h) => (
                    <div
                      key={h.minute}
                      title={`${new Date(h.minute).toLocaleTimeString()}: ${h.total.toLocaleString()}`}
                      className="max-w-6 flex-1 rounded-t bg-accent opacity-80 transition-opacity hover:opacity-100"
                      style={{ height: `${Math.max(2, (h.total / peak) * 100)}%` }}
                    />
                  ))}
                </div>
                <div className="mt-2 flex justify-between text-xs text-faint tabular-nums">
                  <span>{new Date(history[0].minute).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <span>
                    {new Date(history[history.length - 1].minute).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Shell>
  )
}
