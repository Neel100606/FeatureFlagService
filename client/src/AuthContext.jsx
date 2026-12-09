import { createContext, useContext, useEffect, useState } from 'react'
import { api, refreshSession, setAccessToken } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // ready = false until we've tried to restore a session from the refresh cookie.
  const [ready, setReady] = useState(false)

  useEffect(() => {
    refreshSession()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setReady(true))
  }, [])

  async function startSession(path, email, password) {
    const data = await api(path, { method: 'POST', body: { email, password } })
    setAccessToken(data.accessToken)
    setUser(data.user)
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {})
    setAccessToken(null)
    setUser(null)
  }

  const value = {
    user,
    ready,
    login: (email, password) => startSession('/auth/login', email, password),
    signup: (email, password) => startSession('/auth/signup', email, password),
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
