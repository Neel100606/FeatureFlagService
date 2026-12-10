import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './AuthContext'
import MonitoringPage from './pages/MonitoringPage'
import AuditPage from './pages/AuditPage'
import AuthPage from './pages/AuthPage'
import FlagPage from './pages/FlagPage'
import FlagsPage from './pages/FlagsPage'
import ProjectPage from './pages/ProjectPage'
import ProjectsPage from './pages/ProjectsPage'
import SegmentsPage from './pages/SegmentsPage'
import { applyTheme, getTheme } from './theme'

// Apply the saved theme before the first render, so the page never flashes the wrong colours.
applyTheme(getTheme())

// Sends visitors who aren't logged in to /login. Waits for the session check first,
// so a logged-in user doesn't flash the login page on refresh.
function RequireAuth({ children }) {
  const { user, ready } = useAuth()
  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-app" role="status" aria-label="Loading">
        <div className="skeleton h-8 w-8 rounded-lg" />
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return children
}

const protectedRoute = (element) => <RequireAuth>{element}</RequireAuth>

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route path="/" element={protectedRoute(<ProjectsPage />)} />
          <Route path="/projects/:projectId" element={protectedRoute(<ProjectPage />)} />
          <Route path="/projects/:projectId/flags" element={protectedRoute(<FlagsPage />)} />
          <Route path="/projects/:projectId/flags/:flagId" element={protectedRoute(<FlagPage />)} />
          <Route path="/projects/:projectId/segments" element={protectedRoute(<SegmentsPage />)} />
          <Route path="/projects/:projectId/audit" element={protectedRoute(<AuditPage />)} />
          <Route path="/projects/:projectId/monitoring" element={protectedRoute(<MonitoringPage />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
