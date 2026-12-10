import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import Shell from '../components/Shell'
import { EmptyState, ErrorNote, Icon, PageHeader } from '../components/ui'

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

  const createForm = (
    <form onSubmit={createProject} className="flex w-full max-w-md gap-2">
      <input
        type="text"
        required
        maxLength={80}
        aria-label="Project name"
        placeholder="Project name, e.g. my-portfolio-site"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="input"
      />
      <button type="submit" disabled={busy} className="btn btn-primary">
        <Icon name="plus" size={15} />
        New project
      </button>
    </form>
  )

  return (
    <Shell>
      <PageHeader
        title="Projects"
        description="A project holds your flags. Each one comes with dev, staging and prod environments."
      />

      <div className="mb-6">{createForm}</div>
      <ErrorNote>{error}</ErrorNote>

      {projects === null && !error && (
        <div className="grid gap-3 sm:grid-cols-2" role="status" aria-label="Loading projects">
          <div className="skeleton h-24" />
          <div className="skeleton h-24" />
        </div>
      )}

      {projects?.length === 0 && (
        <EmptyState icon="folder" title="Start your first project">
          Name a project above. It gets dev, staging and prod environments, each with its own SDK key.
        </EmptyState>
      )}

      {projects?.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Link
                to={`/projects/${p.id}`}
                className="card group flex items-center gap-4 p-4 transition-colors hover:border-line-strong"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-base font-semibold uppercase text-accent-fg">
                  {p.name[0]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{p.name}</span>
                  <span className="text-[13px] text-muted">{p.environmentCount} environments</span>
                </span>
                <Icon name="arrow" size={16} className="text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  )
}
