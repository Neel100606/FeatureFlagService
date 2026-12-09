import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import ProjectTabs from '../components/ProjectTabs'

const ACTION_LABELS = {
  'flag.created': 'Created flag',
  'flag.updated': 'Edited flag',
  'flag.toggled': 'Changed state',
  'flag.scheduled': 'Scheduled change',
  'flag.killed': 'Kill switch',
  'flag.targeting_updated': 'Changed targeting',
  'flag.rolled_back': 'Rolled back',
  'flag.deleted': 'Deleted flag',
}

// Only these actions store the full environment state, so only they can be restored.
const RESTORABLE = ['flag.toggled', 'flag.scheduled', 'flag.killed', 'flag.targeting_updated', 'flag.rolled_back']

function canRestore(entry) {
  const s = entry.after
  return (
    RESTORABLE.includes(entry.action) &&
    s &&
    typeof s.enabled === 'boolean' &&
    typeof s.offVariant === 'string' &&
    Array.isArray(s.rules) &&
    s.fallthrough &&
    typeof s.fallthrough === 'object'
  )
}

// Turns a stored before/after pair into a short sentence for people to read.
function describeChange(entry) {
  const { before, after } = entry
  switch (entry.action) {
    case 'flag.toggled':
    case 'flag.scheduled':
    case 'flag.killed':
      return `${after.enabled ? 'Turned on' : 'Turned off'} (was ${before.enabled ? 'on' : 'off'})`
    case 'flag.targeting_updated':
      return `Targeting changed (${after.rules?.length ?? 0} rule${after.rules?.length === 1 ? '' : 's'})`
    case 'flag.rolled_back':
      return `Restored to ${after.enabled ? 'on' : 'off'} with ${after.rules?.length ?? 0} rule${after.rules?.length === 1 ? '' : 's'}`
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
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState('')

  const loadEntries = () =>
    api(`/projects/${projectId}/audit-log?limit=100`)
      .then((res) => setEntries(res.entries))
      .catch((err) => setError(err.message))

  useEffect(() => {
    loadEntries()
    api(`/projects/${projectId}`)
      .then((res) => setProject(res.project))
      .catch(() => {})
    // loadEntries only depends on projectId, so it's safe to leave out of the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  async function restore(entry) {
    const when = new Date(entry.createdAt).toLocaleString()
    if (!window.confirm(`Restore ${entry.flagKey} in ${entry.environmentName} to how it was at ${when}? This replaces its current on/off state, targeting and default split.`)) return
    setBusyId(entry.id)
    setNotice('')
    try {
      await api(`/projects/${projectId}/audit/${entry.id}/rollback`, { method: 'POST' })
      setNotice(`Restored ${entry.flagKey} in ${entry.environmentName}.`)
      await loadEntries()
    } catch (err) {
      setNotice(err.message)
    } finally {
      setBusyId(null)
    }
  }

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

      {notice && (
        <p role="status" className="mt-4 text-sm text-slate-700 dark:text-slate-300">{notice}</p>
      )}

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
                  <th className="px-4 py-3 font-medium"><span className="sr-only">Actions</span></th>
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
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {canRestore(entry) && (
                        <button
                          type="button"
                          onClick={() => restore(entry)}
                          disabled={busyId !== null}
                          className="rounded-md px-2 py-1 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50 disabled:opacity-50 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800"
                        >
                          {busyId === entry.id ? 'Restoring...' : 'Restore'}
                        </button>
                      )}
                    </td>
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
