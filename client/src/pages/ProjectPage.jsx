import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import { CopyButton, EnvDot, ErrorNote, Icon, LoadingBlock, PageHeader, Section } from '../components/ui'

const INSTALL = 'npm install flagship-feature-flags'

function snippet(envName) {
  return `import { FlagshipClient } from 'flagship-feature-flags'

const flags = new FlagshipClient({
  sdkKey: 'YOUR_${envName.toUpperCase()}_SDK_KEY',
  baseUrl: 'https://your-flagship-api.example.com',
})
await flags.ready()

if (flags.isEnabled('new-checkout', { userId: 'user-42' })) {
  // show the new checkout
}`
}

export default function ProjectPage() {
  const { projectId } = useParams()
  const location = useLocation()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  // Keys are shown once: right after creation (passed in router state) or after a rotation.
  const [revealedKeys, setRevealedKeys] = useState(location.state?.newKeys ?? null)

  useEffect(() => {
    api(`/projects/${projectId}`)
      .then(setData)
      .catch((err) => setError(err.message))
  }, [projectId])

  async function rotate(env) {
    if (!window.confirm(`Rotate the ${env.name} key? The current key stops working immediately.`)) return
    setError('')
    try {
      const res = await api(`/projects/${projectId}/environments/${env.id}/rotate-key`, { method: 'POST' })
      setRevealedKeys([res.environment])
      setData((prev) => ({
        ...prev,
        environments: prev.environments.map((e) =>
          e.id === env.id ? { ...e, keyPrefix: res.environment.keyPrefix } : e
        ),
      }))
    } catch (err) {
      setError(err.message)
    }
  }

  if (error && !data) {
    return (
      <Shell>
        <ErrorNote>{error}</ErrorNote>
        <Link to="/" className="btn mt-4">
          Back to projects
        </Link>
      </Shell>
    )
  }

  if (!data) {
    return (
      <Shell>
        <LoadingBlock />
      </Shell>
    )
  }

  return (
    <Shell>
      <PageHeader
        title={data.project.name}
        description="Environments keep dev, staging and prod flag settings separate. Each has its own SDK key."
        actions={
          <Link to={`/projects/${projectId}/flags`} className="btn btn-primary">
            <Icon name="flag" size={15} />
            Manage flags
          </Link>
        }
      />

      {revealedKeys && (
        <section className="mb-8 rounded-xl border border-line p-5" style={{ background: 'var(--warn-soft)' }}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-[15px] font-semibold text-warn-fg">Copy your SDK key now</h2>
              <p className="mt-1 text-[13px] text-warn-fg">
                This is the only time the full key is shown. Store it in your website's configuration.
              </p>
            </div>
            <button type="button" onClick={() => setRevealedKeys(null)} className="btn btn-sm">
              I've saved {revealedKeys.length > 1 ? 'them' : 'it'}
            </button>
          </div>
          <ul className="mt-4 space-y-2">
            {revealedKeys.map((key) => (
              <li key={key.id} className="flex flex-wrap items-center gap-3">
                <span className="flex w-20 items-center gap-2 text-[13px] font-medium capitalize text-fg">
                  <EnvDot name={key.name} />
                  {key.name}
                </span>
                <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-line bg-surface px-3 py-2 font-mono text-[13px] text-fg">
                  {key.sdkKey}
                </code>
                <CopyButton text={key.sdkKey} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ErrorNote>{error}</ErrorNote>

      <Section title="Environments" description="Rotate a key if it leaks. The old key stops working immediately.">
        <ul className="card divided">
          {data.environments.map((env) => (
            <li key={env.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="flex items-center gap-3">
                <EnvDot name={env.name} />
                <div>
                  <p className="font-semibold capitalize text-fg">{env.name}</p>
                  <p className="mt-0.5 font-mono text-[13px] text-muted">{env.keyPrefix}…</p>
                </div>
              </div>
              <button type="button" onClick={() => rotate(env)} className="btn btn-sm">
                <Icon name="rotate" size={14} />
                Rotate key
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Connect your app" description="Install the SDK, then use an environment's key. Flags are checked locally, so checks are instant.">
        <div className="card card-pad space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <code className="code">{INSTALL}</code>
            <CopyButton text={INSTALL} />
          </div>
          <pre className="pre">{snippet(data.environments[0]?.name ?? 'dev')}</pre>
        </div>
      </Section>
    </Shell>
  )
}
