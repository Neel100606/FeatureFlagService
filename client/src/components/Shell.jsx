import { useEffect, useState } from 'react'
import { Link, NavLink, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../AuthContext'
import { getTheme, toggleTheme } from '../theme'
import { Icon, Logo } from './ui'

// Project names already loaded, so moving between pages doesn't flash an empty sidebar.
const projectNames = new Map()

function useProjectName(projectId) {
  const [name, setName] = useState(() => projectNames.get(projectId) ?? '')
  useEffect(() => {
    if (!projectId || projectNames.has(projectId)) return
    let cancelled = false
    api(`/projects/${projectId}`)
      .then((res) => {
        projectNames.set(projectId, res.project.name)
        if (!cancelled) setName(res.project.name)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [projectId])
  return projectId ? name : ''
}

function NavItem({ to, icon, end, children, onNavigate }) {
  return (
    <NavLink to={to} end={end} onClick={onNavigate} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
      <Icon name={icon} size={16} />
      {children}
    </NavLink>
  )
}

// App frame for the signed-in pages: sidebar on wide screens, a top bar and drawer on narrow ones.
export default function Shell({ children }) {
  const { user, logout } = useAuth()
  const { projectId } = useParams()
  const projectName = useProjectName(projectId)
  const [theme, setTheme] = useState(getTheme)
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)

  const sidebar = (
    <div className="flex h-full flex-col">
      <Link to="/" onClick={close} className="flex items-center gap-2.5 px-2 py-1">
        <Logo />
        <span className="text-[15px] font-semibold tracking-tight text-fg">Flagship</span>
      </Link>

      <nav className="mt-6 space-y-0.5" aria-label="Main">
        <NavItem to="/" icon="folder" end onNavigate={close}>
          Projects
        </NavItem>
      </nav>

      {projectId && (
        <nav className="mt-6" aria-label="Project">
          <p className="eyebrow truncate px-2.5">{projectName || 'Project'}</p>
          <div className="mt-2 space-y-0.5">
            <NavItem to={`/projects/${projectId}`} icon="grid" end onNavigate={close}>
              Overview
            </NavItem>
            <NavItem to={`/projects/${projectId}/flags`} icon="flag" onNavigate={close}>
              Flags
            </NavItem>
            <NavItem to={`/projects/${projectId}/segments`} icon="users" onNavigate={close}>
              Segments
            </NavItem>
            <NavItem to={`/projects/${projectId}/monitoring`} icon="activity" onNavigate={close}>
              Monitoring
            </NavItem>
            <NavItem to={`/projects/${projectId}/audit`} icon="clock" onNavigate={close}>
              Audit log
            </NavItem>
          </div>
        </nav>
      )}

      <div className="mt-auto border-t border-line pt-3">
        <div className="flex items-center gap-2.5 px-1.5">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold uppercase text-accent-fg">
            {user.email[0]}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-muted" title={user.email}>
            {user.email}
          </span>
          <button
            type="button"
            onClick={() => setTheme(toggleTheme())}
            className="btn btn-ghost btn-icon btn-sm"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
          </button>
          <button type="button" onClick={logout} className="btn btn-ghost btn-icon btn-sm" aria-label="Log out" title="Log out">
            <Icon name="logout" size={15} />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-app">
      {/* Wide screens: fixed sidebar. */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 border-r border-line bg-surface p-3 lg:block">{sidebar}</aside>

      {/* Narrow screens: top bar that opens the same sidebar as a drawer. */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface px-4 py-2.5 lg:hidden">
        <Link to="/" className="flex items-center gap-2.5">
          <Logo size={26} />
          <span className="text-[15px] font-semibold tracking-tight">Flagship</span>
        </Link>
        <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost btn-icon" aria-label="Open menu">
          <Icon name="menu" size={18} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close menu" onClick={close} className="absolute inset-0 bg-black/50" />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-surface p-3" style={{ boxShadow: 'var(--shadow-lg)' }}>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="lg:pl-60">
        <div className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-10">{children}</div>
      </main>
    </div>
  )
}
