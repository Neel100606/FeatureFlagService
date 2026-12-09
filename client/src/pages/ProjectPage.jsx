import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'

export default function ProjectPage() {
  const { projectId } = useParams()
  const location = useLocation()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  // Keys are shown once: right after creation (passed in router state) or after a rotation.
  const [revealedKeys, setRevealedKeys] = useState(location.state?.newKeys ?? null)
  const [copiedId, setCopiedId] = useState(null)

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

  async function copy(key) {
    await navigator.clipboard.writeText(key.sdkKey)
    setCopiedId(key.id)
    setTimeout(() => setCopiedId(null), 1500)
  }

  if (error && !data) {
    return (
      <Shell>
        <p role="alert" className="text-sm text-red-700">{error}</p>
        <Link to="/" className="mt-4 inline-block text-sm underline">Back to projects</Link>
      </Shell>
    )
  }

  if (!data) {
    return (
      <Shell>
        <p className="text-sm text-slate-500">Loading...</p>
      </Shell>
    )
  }

  return (
    <Shell>
      <Link to="/" className="text-sm text-slate-500 hover:text-slate-900">← Projects</Link>
      <h1 className="mt-2 text-xl font-semibold text-slate-900">{data.project.name}</h1>

      {revealedKeys && (
        <section className="mt-6 rounded-xl bg-amber-50 p-5 ring-1 ring-amber-200">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="font-medium text-amber-900">Copy your SDK key now</h2>
              <p className="mt-1 text-sm text-amber-800">
                This is the only time the full key is shown. Store it in your website's configuration.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRevealedKeys(null)}
              className="text-sm text-amber-900 underline"
            >
              I've saved them
            </button>
          </div>
          <ul className="mt-4 space-y-2">
            {revealedKeys.map((key) => (
              <li key={key.id} className="flex items-center gap-3">
                <span className="w-20 text-sm font-medium capitalize text-slate-700">{key.name}</span>
                <code className="flex-1 overflow-x-auto rounded bg-white px-3 py-2 text-sm text-slate-900 ring-1 ring-amber-200">
                  {key.sdkKey}
                </code>
                <button
                  type="button"
                  onClick={() => copy(key)}
                  className="rounded-md bg-white px-3 py-2 text-sm ring-1 ring-slate-300 hover:bg-slate-50"
                >
                  {copiedId === key.id ? 'Copied' : 'Copy'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
      )}

      <section className="mt-8">
        <h2 className="font-medium text-slate-900">Environments</h2>
        <ul className="mt-3 divide-y divide-slate-200 rounded-xl bg-white ring-1 ring-slate-200">
          {data.environments.map((env) => (
            <li key={env.id} className="flex items-center justify-between px-5 py-4">
              <div>
                <p className="font-medium capitalize text-slate-900">{env.name}</p>
                <p className="mt-0.5 font-mono text-sm text-slate-500">{env.keyPrefix}…</p>
              </div>
              <button
                type="button"
                onClick={() => rotate(env)}
                className="rounded-md px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
              >
                Rotate key
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  )
}
