import { useEffect, useState } from 'react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'

// Phase 0 placeholder: shows whether the server and its databases are reachable.
function App() {
  const [health, setHealth] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    fetch(`${API_URL}/health`)
      .then((res) => res.json())
      .then(setHealth)
      .catch((err) => setError(err.message))
  }, [])

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-semibold text-slate-900">Flagship</h1>
        <p className="mt-1 text-sm text-slate-500">Feature-flag service. Phase 0 setup.</p>

        <div className="mt-6 space-y-2 text-sm">
          <Row label="API" value={error ? `unreachable: ${error}` : health ? health.status : 'checking...'} />
          <Row label="PostgreSQL" value={health?.database ?? '...'} />
          <Row label="Redis" value={health?.redis ?? '...'} />
        </div>
      </div>
    </main>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between rounded-md bg-slate-50 px-3 py-2">
      <span className="text-slate-600">{label}</span>
      <span className="font-medium text-slate-900">{value}</span>
    </div>
  )
}

export default App
