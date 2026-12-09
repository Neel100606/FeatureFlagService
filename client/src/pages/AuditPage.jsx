import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'

const ACTION_LABELS = {
  'flag.created': 'Created flag',
  'flag.updated': 'Edited flag',
  'flag.toggled': 'Changed state',
  'flag.deleted': 'Deleted flag',
}

// Turns a stored before/after pair into a short sentence for people to read.
function describeChange(entry) {
  const { before, after } = entry
  switch (entry.action) {
    case 'flag.toggled':
      return `${after.enabled ? 'Turned on' : 'Turned off'} (was ${before.enabled ? 'on' : 'off'})`
    case 'flag.updated': {
      const changes = []
      if (before.name !== after.name) changes.push(`name "${before.name}" → "${after.name}"`)
      if (before.description !== after.description) changes.push('description')
      return changes.length ? `Changed ${changes.join(', ')}` : 'No visible change'
    }
    case 'flag.created':
      return `Named "${after.name}"`
    case 'flag.deleted':
      return `Removed "${before.name}"`
    default:
      return ''
  }
}

export default function AuditPage() {
  const { projectId } = useParams()
  const [project, setProject] = useState(null)
  const [entries, setEntries] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    api(`/projects/${projectId}/audit-log?limit=100`)
      .then((res) => setEntries(res.entries))
      .catch((err) => setError(err.message))
    api(`/projects/${projectId}`)
      .then((res) => setProject(res.project))
      .catch(() => {})
  }, [projectId])

  if (error) {
    return (
      <Shell>
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>
      </Shell>
    )
  }

  if (!entries) {
    return (
      <Shell>
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
      </Shell>
    )
  }

  return (
    <Shell>
      <Link to={`/projects/${projectId}`} className="text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">← Projects</Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900 dark:text-slate-100">{project?.name ?? 'Project'}</h1>
      <ProjectTabs projectId={projectId} />

      <div className="mt-6">
        {entries.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
            <p className="font-medium text-slate-900 dark:text-slate-100">No changes yet</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Every flag change appears here, with who made it and when.
            </p>
          </div>
        )}

        {entries.length > 0 && (
          <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Who</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Flag</th>
                  <th className="px-4 py-3 font-medium">Environment</th>
                  <th className="px-4 py-3 font-medium">Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-500 dark:text-slate-400">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">{entry.userEmail ?? 'Deleted user'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-900 dark:text-slate-100">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">{entry.flagKey}</td>
                    <td className="px-4 py-3 capitalize text-slate-700 dark:text-slate-300">{entry.environmentName ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{describeChange(entry)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Shell>
  )
}
