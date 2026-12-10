import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../AuthContext'
import { ErrorNote, Icon, Logo, Toggle } from '../components/ui'

const POINTS = [
  { icon: 'bolt', title: 'Changes in seconds', text: 'Flip a flag and every connected app updates over a live connection.' },
  { icon: 'target', title: 'Precise targeting', text: 'Rules, segments and percentage rollouts that give each user a stable answer.' },
  { icon: 'shield', title: 'Safe by default', text: 'A kill switch, scheduled changes and a full audit log with one-click restore.' },
]

// A static picture of the product on the brand panel: it shows what a flag looks like, nothing is saved.
function Preview() {
  const [rows, setRows] = useState([
    { key: 'new-checkout', name: 'New checkout', on: true },
    { key: 'instant-search', name: 'Instant search', on: true },
    { key: 'holiday-banner', name: 'Holiday banner', on: false },
  ])
  return (
    <div className="card mt-10 w-full max-w-sm overflow-hidden" style={{ boxShadow: 'var(--shadow-lg)' }}>
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-[13px] font-semibold">Flags</span>
        <span className="badge">prod</span>
      </div>
      <ul className="divided">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center justify-between px-4 py-3">
            <div>
              <p className="text-[13px] font-medium">{r.name}</p>
              <p className="font-mono text-xs text-muted">{r.key}</p>
            </div>
            <Toggle
              checked={r.on}
              label={`${r.name} (preview)`}
              onChange={(on) => setRows(rows.map((x, j) => (j === i ? { ...x, on } : x)))}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function AuthPage() {
  const { user, login, signup } = useAuth()
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Already signed in: skip the form. Setting user after login triggers this redirect.
  if (user) return <Navigate to="/" replace />

  const isSignup = mode === 'signup'

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (isSignup) await signup(email, password)
      else await login(email, password)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen bg-app lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel: hidden on small screens, where the form gets the whole page. */}
      <aside
        className="relative hidden overflow-hidden border-r border-line p-12 lg:flex lg:flex-col lg:justify-between"
        style={{
          background:
            'radial-gradient(900px 480px at 0% 0%, var(--accent-soft), transparent 60%), radial-gradient(700px 400px at 100% 100%, var(--accent-soft), transparent 55%), var(--surface)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <Logo size={32} />
          <span className="text-lg font-semibold tracking-tight">Flagship</span>
        </div>

        <div>
          <h2 className="max-w-md text-4xl font-semibold leading-[1.1] tracking-tight">
            Ship features safely, <span className="text-accent-fg">one flag at a time.</span>
          </h2>
          <p className="mt-4 max-w-md text-[15px] text-muted">
            Turn features on for the people you choose, roll them out gradually, and switch them off instantly if
            something goes wrong.
          </p>
          <Preview />
        </div>

        <ul className="grid max-w-xl gap-5 sm:grid-cols-3">
          {POINTS.map((p) => (
            <li key={p.title}>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-fg">
                <Icon name={p.icon} size={16} />
              </span>
              <p className="mt-2.5 text-[13px] font-semibold">{p.title}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{p.text}</p>
            </li>
          ))}
        </ul>
      </aside>

      <main className="flex items-center justify-center p-6">
        <div className="w-full max-w-[22rem]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo size={32} />
            <span className="text-lg font-semibold tracking-tight">Flagship</span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-1.5 text-sm text-muted">
            {isSignup ? 'Start managing your feature flags in minutes.' : 'Log in to manage your feature flags.'}
          </p>

          <form onSubmit={submit} className="mt-7 space-y-4">
            <div>
              <label htmlFor="email" className="label">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
              />
            </div>
            <div>
              <label htmlFor="password" className="label">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={8}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input"
              />
            </div>

            <ErrorNote>{error}</ErrorNote>

            <button type="submit" disabled={busy} className="btn btn-primary w-full" style={{ height: '2.5rem' }}>
              {busy ? 'Please wait...' : isSignup ? 'Create account' : 'Log in'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted">
            {isSignup ? 'Already have an account?' : 'New to Flagship?'}{' '}
            <button
              type="button"
              onClick={() => {
                setMode(isSignup ? 'login' : 'signup')
                setError('')
              }}
              className="cursor-pointer font-medium text-accent-fg hover:underline"
            >
              {isSignup ? 'Log in' : 'Create an account'}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
