import { NavLink } from 'react-router-dom'

// Section tabs shown under a project's name.
export default function ProjectTabs({ projectId }) {
  const tabs = [
    { to: `/projects/${projectId}`, label: 'Overview', end: true },
    { to: `/projects/${projectId}/flags`, label: 'Flags' },
    { to: `/projects/${projectId}/segments`, label: 'Segments' },
    { to: `/projects/${projectId}/monitoring`, label: 'Monitoring' },
    { to: `/projects/${projectId}/audit`, label: 'Audit log' },
  ]

  return (
    <nav className="mt-4 flex gap-1 border-b border-slate-200 dark:border-slate-800">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            `-mb-px border-b-2 px-3 py-2 text-sm ${
              isActive
                ? 'border-slate-900 font-medium text-slate-900 dark:border-slate-100 dark:text-slate-100'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
