import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'

export default function ProjectsPage() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/projects')
      .then((data) => setProjects(data.projects))
      .catch((err) => setError(err.message))
  }, [])

  async function createProject(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const data = await api('/projects', { method: 'POST', body: { name } })
      // The SDK keys are passed to the project page once, so they can be shown and copied.
      navigate(`/projects/${data.project.id}`, { state: { newKeys: data.environments } })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Shell>
      <h1 className="text-xl font-semibold text-slate-900">Projects</h1>

      <form onSubmit={createProject} className="mt-4 flex gap-2">
        <input
          type="text"
          required
          maxLength={80}
          placeholder="Project name, for example my-portfolio-site"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="flex-1 rounded-md border border-slate-300 px-3 py-2 focus:border-slate-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-60"
        >
          New project
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="mt-6">
        {projects === null && !error && <p className="text-sm text-slate-500">Loading...</p>}

        {projects?.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center">
            <p className="font-medium text-slate-900">Start your first project</p>
            <p className="mt-1 text-sm text-slate-500">
              A project gets dev, staging and prod environments, each with its own SDK key.
            </p>
          </div>
        )}

        {projects?.length > 0 && (
          <ul className="divide-y divide-slate-200 rounded-xl bg-white ring-1 ring-slate-200">
            {projects.map((p) => (
              <li key={p.id}>
                <Link
                  to={`/projects/${p.id}`}
                  className="flex items-center justify-between px-5 py-4 hover:bg-slate-50"
                >
                  <span className="font-medium text-slate-900">{p.name}</span>
                  <span className="text-sm text-slate-500">{p.environmentCount} environments</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Shell>
  )
}
