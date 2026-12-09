import { useEffect, useState } from 'react'
import { api } from '../api'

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

  if (error) return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>
  if (!totals) return <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
  if (totals.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">No checks in {environment.name} in the last 24 hours.</p>
  }

  const grand = totals.reduce((sum, t) => sum + t.total, 0)
  return (
    <ul className="divide-y divide-slate-200 rounded-lg ring-1 ring-slate-200 dark:divide-slate-800 dark:ring-slate-800">
      {totals.map((t) => (
        <li key={t.variant} className="flex items-center justify-between px-4 py-2 text-sm">
          <span className="font-mono text-slate-900 dark:text-slate-100">{t.variant}</span>
          <span className="text-slate-600 dark:text-slate-400">
            {t.total.toLocaleString()} ({Math.round((t.total / grand) * 100)}%)
          </span>
        </li>
      ))}
    </ul>
  )
}
