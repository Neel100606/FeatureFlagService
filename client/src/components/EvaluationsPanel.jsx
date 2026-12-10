import { useEffect, useState } from 'react'
import { api } from '../api'
import { ErrorNote } from './ui'

// How often each variant was served in one environment over the last 24 hours.
// Counts arrive from the SDKs in batches, and are saved about once a minute, so the numbers lag a little.
export default function EvaluationsPanel({ projectId, flagKey, environment }) {
  const [totals, setTotals] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    // The endpoint returns every flag in the environment. Keep only this flag's rows.
    api(`/projects/${projectId}/evaluations?environmentId=${environment.id}&hours=24`)
      .then((res) => {
        if (!cancelled) setTotals(res.totals.filter((t) => t.flagKey === flagKey))
      })
      .catch((err) => !cancelled && setError(err.message))
    return () => {
      cancelled = true
    }
  }, [projectId, flagKey, environment.id])

  if (error) return <ErrorNote>{error}</ErrorNote>
  if (!totals) return <div className="skeleton h-20" role="status" aria-label="Loading" />
  if (totals.length === 0) {
    return (
      <p className="card px-5 py-6 text-center text-sm text-muted">No checks in {environment.name} in the last 24 hours.</p>
    )
  }

  const grand = totals.reduce((sum, t) => sum + t.total, 0)
  return (
    <ul className="card divided">
      {totals.map((t) => {
        const pct = Math.round((t.total / grand) * 100)
        return (
          <li key={t.variant} className="px-5 py-3.5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-mono font-medium text-fg">{t.variant}</span>
              <span className="tabular-nums text-muted">
                <span className="font-medium text-fg">{t.total.toLocaleString()}</span> · {pct}%
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-subtle">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
