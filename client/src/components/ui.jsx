import { useState } from 'react'
import { Link } from 'react-router-dom'

// Small icon set (24px grid, 1.75 stroke). Paths follow the Lucide style.
const PATHS = {
  flag: 'M4 22V4M4 5c4-2.5 7 2.500 12 0 1.500-.8 3-1 4-1v10c-1 0-2.500.2-4 1-5 2.500-8-2.500-12 0',
  folder: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.900a2 2 0 0 1-1.690-.9L9.600 3.900A2 2 0 0 0 7.930 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.220 4.220l1.420 1.420M18.360 18.360l1.420 1.420M1 12h2M21 12h2M4.220 19.780l1.420-1.420M18.360 5.640l1.420-1.420',
  moon: 'M21 12.790A9 9 0 1 1 11.210 3 7 7 0 0 0 21 12.790z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  plus: 'M12 5v14M5 12h14',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2',
  check: 'M20 6 9 17l-5-5',
  search: 'M21 21l-4.300-4.300M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  x: 'M18 6 6 18M6 6l12 12',
  back: 'M19 12H5M12 19l-7-7 7-7',
  zap: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
  rotate: 'M3 12a9 9 0 0 1 15-6.700L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.700L3 16M3 21v-5h5',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',
  arrow: 'M5 12h14M12 5l7 7-7 7',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  bolt: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
}

export function Icon({ name, size = 16, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export function Logo({ size = 28 }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-lg bg-accent text-white"
      style={{ width: size, height: size }}
    >
      <Icon name="flag" size={Math.round(size * 0.58)} />
    </span>
  )
}

// Title block at the top of every page: optional back link, title, description and actions.
export function PageHeader({ title, description, back, meta, actions }) {
  return (
    <header className="mb-6">
      {back && (
        <Link to={back.to} className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-muted hover:text-fg">
          <Icon name="back" size={14} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {meta && <div className="mt-1.5 flex flex-wrap items-center gap-2">{meta}</div>}
          {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  )
}

export function Section({ title, description, actions, children }) {
  return (
    <section className="mt-9">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
          {description && <p className="mt-0.5 max-w-2xl text-[13px] text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function ErrorNote({ children }) {
  if (!children) return null
  return (
    <p role="alert" className="alert alert-danger">
      {children}
    </p>
  )
}

export function EmptyState({ icon = 'flag', title, children, action }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center" style={{ borderStyle: 'dashed' }}>
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent-fg">
        <Icon name={icon} size={18} />
      </span>
      <p className="font-semibold text-fg">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

// Placeholder blocks shown while a page loads, so the layout doesn't jump.
export function LoadingBlock({ rows = 3, height = '3.5rem' }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      <div className="skeleton h-7 w-48" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height }} />
      ))}
    </div>
  )
}

export function Toggle({ checked, label, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
        checked ? 'bg-on' : 'bg-line-strong'
      }`}
    >
      <span
        className={`inline-block h-[18px] w-[18px] transform rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-[20px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  )
}

// The colours identify the environment only; they carry no status meaning.
const ENV_COLORS = { dev: 'bg-sky-500', staging: 'bg-amber-500', prod: 'bg-emerald-500' }

export function EnvDot({ name, on = true }) {
  return (
    <span
      title={name}
      className={`inline-block h-2 w-2 rounded-full ${on ? (ENV_COLORS[name] ?? 'bg-accent') : 'bg-line-strong'}`}
    />
  )
}

export function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    await navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <button type="button" onClick={copy} className="btn btn-sm">
      <Icon name={copied ? 'check' : 'copy'} size={14} />
      {copied ? 'Copied' : label}
    </button>
  )
}

// Segmented switch between options, for example dev / staging / prod.
export function Segmented({ label, options, value, onChange }) {
  return (
    <div role="group" aria-label={label} className="seg">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
