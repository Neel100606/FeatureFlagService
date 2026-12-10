import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import TargetingEditor from '../components/TargetingEditor'
import SchedulesPanel from '../components/SchedulesPanel'
import EvaluationsPanel from '../components/EvaluationsPanel'
import { EnvDot, ErrorNote, Icon, LoadingBlock, PageHeader, Section, Segmented, Toggle } from '../components/ui'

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
        <ErrorNote>{error}</ErrorNote>
      </Shell>
    )
  }

  if (!data) {
    return (
      <Shell>
        <LoadingBlock rows={3} height="5rem" />
      </Shell>
    )
  }

  if (!flag) {
    return (
      <Shell>
        <PageHeader title="Flag not found" description="This flag doesn't exist, or it was deleted." />
        <Link to={`/projects/${projectId}/flags`} className="btn">
          <Icon name="back" size={15} />
          Back to flags
        </Link>
      </Shell>
    )
  }

  const targetEnv = data.environments.find((e) => e.id === targetEnvId)
  const targetState = flag.states[targetEnvId]
  const envOptions = data.environments.map((e) => ({ value: e.id, label: e.name }))

  return (
    <Shell>
      <PageHeader
        back={{ to: `/projects/${projectId}/flags`, label: 'Flags' }}
        title={flag.name}
        meta={
          <>
            <span className="code">{flag.key}</span>
            <span className={`badge ${flag.kind === 'multivariate' ? 'badge-accent' : ''}`}>
              {flag.kind === 'multivariate' ? 'multivariate' : 'boolean'}
            </span>
          </>
        }
        description={flag.description || undefined}
      />

      <ErrorNote>{error}</ErrorNote>

      <Section
        title="Environments"
        description="Each environment has its own on or off state. The kill switch turns a flag off at once and cancels pending turn-ons."
      >
        <div className="grid gap-3 sm:grid-cols-3">
          {data.environments.map((env) => {
            const state = flag.states[env.id] ?? { enabled: false, version: 0 }
            return (
              <div key={env.id} className="card p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 font-semibold capitalize">
                    <EnvDot name={env.name} />
                    {env.name}
                  </span>
                  <Toggle
                    checked={state.enabled}
                    label={`${flag.name} in ${env.name}`}
                    onChange={(value) => setEnabled(env.id, value)}
                  />
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <span className={`badge ${state.enabled ? 'badge-ok' : ''}`}>{state.enabled ? 'On' : 'Off'}</span>
                  <span className="text-xs text-muted">version {state.version}</span>
                </div>
                {state.enabled && (
                  <button type="button" onClick={() => killSwitch(env.id)} className="btn btn-danger btn-sm mt-3 w-full">
                    <Icon name="zap" size={13} />
                    Kill switch
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </Section>

      <Section
        title="Targeting"
        description="Choose who gets which variant in each environment. Targeting only applies while the flag is on."
        actions={<Segmented label="Targeting environment" value={targetEnvId} onChange={setTargetEnvId} options={envOptions} />}
      >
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
      </Section>

      {targetEnv && (
        <>
          <Section
            title={`Scheduled changes in ${targetEnv.name}`}
            description="Turn this flag on or off at a set time. The change is recorded in the audit log as a scheduled change."
          >
            <SchedulesPanel key={targetEnvId} projectId={projectId} flagId={flagId} environment={targetEnv} />
          </Section>

          <Section
            title={`Checks in ${targetEnv.name}`}
            description="How often each variant was served in the last 24 hours. This is a count of checks, not of unique users."
          >
            <EvaluationsPanel key={`eval-${targetEnvId}`} projectId={projectId} flagKey={flag.key} environment={targetEnv} />
          </Section>
        </>
      )}

      <Section title="Details">
        <form onSubmit={save} className="card card-pad space-y-4">
          <div>
            <label htmlFor="detail-name" className="label">
              Name
            </label>
            <input
              id="detail-name"
              required
              maxLength={80}
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label htmlFor="detail-desc" className="label">
              Description
            </label>
            <textarea
              id="detail-desc"
              rows={3}
              maxLength={500}
              value={edit.description}
              onChange={(e) => setEdit({ ...edit, description: e.target.value })}
              className="textarea"
            />
            <p className="hint mt-1">The key can't be changed, because SDK code uses it.</p>
          </div>
          <div className="flex items-center gap-3">
            <button type="submit" className="btn btn-primary">
              Save details
            </button>
            {notice && <span className="text-sm text-ok-fg">{notice}</span>}
          </div>
        </form>
      </Section>

      <Section title="Danger zone">
        <div
          className="card flex flex-wrap items-center justify-between gap-4 p-4"
          style={{ borderColor: 'color-mix(in srgb, var(--danger) 35%, var(--line))' }}
        >
          <div>
            <p className="font-semibold">Delete this flag</p>
            <p className="hint">Removes it from every environment. Apps that still check it fall back to their default.</p>
          </div>
          <button type="button" onClick={remove} className="btn btn-danger">
            <Icon name="trash" size={15} />
            Delete flag
          </button>
        </div>
      </Section>
    </Shell>
  )
}
