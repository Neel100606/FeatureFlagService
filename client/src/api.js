// The access token lives only in memory. It is never written to localStorage,
// so a stolen page can't read it after the tab closes.
let accessToken = null;
let refreshInFlight = null;

export function setAccessToken(token) {
  accessToken = token;
}

// Exchanges the httpOnly refresh cookie for a new access token.
// Concurrent calls share one request. Two parallel refreshes would race on the
// same token, and the server would treat the second one as reuse.
export function refreshSession() {
  if (!refreshInFlight) {
    refreshInFlight = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Session expired')
        const data = await res.json()
        accessToken = data.accessToken
        return data
      })
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

// Requests that must not trigger a refresh on 401.
const NO_REFRESH = ['/auth/login', '/auth/signup', '/auth/refresh', '/auth/logout']

export async function api(path, { method = 'GET', body } = {}) {
  const send = () =>
    fetch(`/api${path}`, {
      method,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  // A network failure (server stopped, no connection) makes fetch throw a browser error.
  // Turn that into a message people can act on.
  const sendOrExplain = async () => {
    try {
      return await send()
    } catch {
      throw new Error("Can't reach the server. Check your connection, then try again.")
    }
  }

  let res = await sendOrExplain()

  // Access token expired: refresh once, then retry the original request.
  if (res.status === 401 && !NO_REFRESH.includes(path)) {
    try {
      await refreshSession()
      res = await sendOrExplain()
    } catch {
      // Fall through: the 401 below is reported to the caller.
    }
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.error || 'Something went wrong')
  return data
}
