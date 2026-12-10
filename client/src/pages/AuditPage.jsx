import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import { EmptyState, EnvDot, ErrorNote, LoadingBlock, PageHeader } from '../components/ui'

const ACTION_LABELS = {
  'flag.created': 'Created flag',
  'flag.updated': 'Edited flag',
  'flag.toggled': 'Changed state',
  'flag.scheduled': 'Scheduled change',
  'flag.killed': 'Kill switch',
  'flag.targeting_updated': 'Changed targeting',
  'flag.rolled_back': 'Rolled back',
  'flag.deleted': 'Deleted flag',
  'segment.created': 'Created segment',
  'segment.updated': 'Edited segment',
  'segment.deleted': 'Deleted segment',
}

// Colour only hints at the kind of change: green for creation, red for the risky ones.
const ACTION_BADGES = {
  'flag.created': 'badge-ok',
  'segment.created': 'badge-ok',
  'flag.killed': 'badge-danger',
  'flag.deleted': 'badge-danger',
  'segment.deleted': 'badge-danger',
  'flag.rolled_back': 'badge-warn',
  'flag.scheduled': 'badge-accent',
  'flag.targeting_updated': 'badge-accent',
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
  const [entries, setEntries] = useState(null)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [notice, setNotice] = useState(null)

  const loadEntries = () =>
    api(`/projects/${projectId}/audit-log?limit=100`)
      .then((res) => setEntries(res.entries))
      .catch((err) => setError(err.message))

  useEffect(() => {
    loadEntries()
    // loadEntries only depends on projectId, so it's safe to leave out of the dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  async function restore(entry) {
    const when = new Date(entry.createdAt).toLocaleString()
    if (!window.confirm(`Restore ${entry.flagKey} in ${entry.environmentName} to how it was at ${when}? This replaces its current on/off state, targeting and default split.`)) return
    setBusyId(entry.id)
    setNotice(null)
    try {
      await api(`/projects/${projectId}/audit/${entry.id}/rollback`, { method: 'POST' })
      setNotice({ ok: true, text: `Restored ${entry.flagKey} in ${entry.environmentName}.` })
      await loadEntries()
    } catch (err) {
      setNotice({ ok: false, text: err.message })
    } finally {
      setBusyId(null)
    }
  }

  const header = (
    <PageHeader
      title="Audit log"
      description="Every flag change, with who made it and when. Restore puts an environment back to how it was at that moment."
    />
  )

  if (error) {
    return (
      <Shell>
        {header}
        <ErrorNote>{error}</ErrorNote>
      </Shell>
    )
  }

  if (!entries) {
    return (
      <Shell>
        {header}
        <LoadingBlock rows={5} height="3rem" />
      </Shell>
    )
  }

  return (
    <Shell>
      {header}

      {notice && (
        <p role="status" className={`alert mb-4 ${notice.ok ? 'alert-ok' : 'alert-danger'}`}>
          {notice.text}
        </p>
      )}

      {entries.length === 0 ? (
        <EmptyState icon="clock" title="No changes yet">
          Every flag change appears here, with who made it and when.
        </EmptyState>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Flag</th>
                  <th>Environment</th>
                  <th>Change</th>
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap text-muted" title={new Date(entry.createdAt).toLocaleString()}>
                      {new Date(entry.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="max-w-[9rem] truncate text-muted" title={entry.userEmail ?? undefined}>
                      {entry.userEmail ?? 'Deleted user'}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className={`badge ${ACTION_BADGES[entry.action] ?? ''}`}>
                        {ACTION_LABELS[entry.action] ?? entry.action}
                      </span>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="code">{entry.flagKey}</span>
                    </td>
                    <td className="whitespace-nowrap">
                      {entry.environmentName ? (
                        <span className="inline-flex items-center gap-1.5 capitalize">
                          <EnvDot name={entry.environmentName} />
                          {entry.environmentName}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="min-w-[10rem] text-muted">{describeChange(entry)}</td>
                    <td className="whitespace-nowrap text-right">
                      {canRestore(entry) && (
                        <button type="button" onClick={() => restore(entry)} disabled={busyId !== null} className="btn btn-sm">
                          {busyId === entry.id ? 'Restoring...' : 'Restore'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Shell>
  )
}
