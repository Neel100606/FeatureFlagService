# Build journal: Flagship (feature-flag service)

This file records how Flagship was built, phase by phase: what was built, why it was built that way,
which alternatives were considered, and what the trade-offs are. It exists so the project can be
explained in an interview months later without relying on memory.

Read it top to bottom before an interview. Each phase has the same sections:
**What**, **Why**, **Decisions**, **Done when**, **Interview answers**.

---

## Project summary

**What it is:** A feature-flag service. A developer signs up, creates a project, gets an SDK key,
adds the SDK to their own website, and turns features on or off from the Flagship dashboard.
Changes reach the website within seconds.

**Who uses it:** One developer per account. There are no teams or roles in version one.
Each account owns its projects.

**Why this project:** Feature flags are used by most product companies (LaunchDarkly, Unleash),
so the problem is real. The project covers backend design (caching, pub/sub, background jobs),
frontend design (a dashboard), and an SDK that other developers install from npm. Each of these
produces a question that interviewers ask.

**Stack and why each piece was chosen:**

| Piece | Choice | Why |
|---|---|---|
| Language | JavaScript (no TypeScript) | The author is still learning. Fewer concepts to learn at the start. TypeScript can be added later if needed. |
| Runtime | Node.js 24 LTS | Latest long-term support release. Supported until 2028. |
| Package manager | npm 11 | Ships with Node. No extra tool to learn. |
| API server | Express 5 | The most common Node framework, so interviewers recognise it. Version 5 is current. |
| Database | PostgreSQL 17 | Relational data (projects, flags, audit log) with JSON columns for rules. Industry standard. |
| Cache and pub/sub | Redis 7 | Caching flag configs and broadcasting changes between server instances. |
| Dashboard | React 19 + Vite | Vite is the current standard for React builds. Fast dev server. |
| Styling | Tailwind CSS 4 | Utility classes, no separate CSS files to maintain. Plugin for Vite, so no PostCSS setup. |
| Local services | Docker Compose | One command starts Postgres and Redis. Same setup on any machine and in CI. |

---

## Phase 0: Setup

### What

- `docker-compose.yml` starts PostgreSQL 17 and Redis 7, with health checks and named volumes
  so data survives restarts.
- `server/` is an Express app. It connects to PostgreSQL and Redis on startup and exposes
  `GET /health`, which reports the status of the API, the database and Redis.
- `client/` is a React app built with Vite, with Tailwind CSS. Its one page calls `/health`
  and shows the three statuses.
- `sdk/` and `demo-app/` are placeholders with README files only.
- Root files: `README.md` (setup steps), `.gitignore`, `.env.example`, and this journal.

### Why

- **Docker Compose before any code.** The database and Redis are needed in almost every later
  phase. Running them in containers avoids "it works on my machine" problems, and the same
  file will run in CI in Phase 7.
- **A health check before features.** It proves that the server, the database connection, the
  Redis connection and the React build all work together. When something breaks later, this
  establishes that setup is not the cause.
- **Placeholder folders now.** The structure is committed on the first commit, so the repo
  shows the planned architecture from day one.
- **Secrets in `.env`, not in code.** `.env` is git-ignored. `.env.example` documents every
  variable and is committed. This is the standard pattern for any service that has a password.
- **`server/src` split into small files** (`config`, `db`, `redis`, `app`, `index`). `app.js`
  defines routes without starting a server, so tests can import it later without opening a port.
  `index.js` starts everything and handles shutdown.
- **Graceful shutdown in `index.js`.** On Ctrl+C or a container stop, the server closes its
  connections instead of dropping them. It matters once the server runs in Docker.
- **Health check returns 503 when a dependency is down.** Load balancers and Docker use the
  status code, so this is how a real service reports health.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| JavaScript | TypeScript | Learning focus; TypeScript can be added to the SDK later |
| npm | pnpm, yarn | Built in, nothing extra to learn |
| Express 5 | Fastify, NestJS | Most common, and easy to explain. NestJS adds a lot of structure to learn at once |
| `pg` driver directly | Prisma, Sequelize | Writing SQL by hand teaches more, and interviewers ask about it. An ORM can be added later if needed |
| `redis` (node-redis) client | ioredis | Official client, actively maintained |
| Vite | Create React App | CRA is deprecated. Vite is the current recommendation |
| Tailwind v4 with Vite plugin | Tailwind v3 with PostCSS | Current version, with less configuration |
| Port 4000 for API, 5173 for client | 3000 for both | Vite uses 5173 by default; 4000 keeps the API separate from the React dev server |
| Template demo files removed | Keep the Vite starter page | The starter page is generic and would need to be removed anyway |

### Done when

1. `docker compose up -d` starts Postgres and Redis, and both show as healthy.
2. `npm run dev` in `server/` starts the API. `GET /health` returns `{"status":"ok", ...}`.
3. `npm run dev` in `client/` opens the page, and all three rows show "up" or "ok".
4. The first commit is pushed to GitHub.

### Interview answers

- **Why Docker for Postgres and Redis?** It gives the same setup on every machine and in CI,
  and it avoids installing database servers on the host.
- **What does the health check do?** It runs `SELECT 1` on PostgreSQL and `PING` on Redis.
  It returns 503 if either fails, so an orchestrator can tell the service is unhealthy.
- **Why keep `app.js` separate from `index.js`?** So the Express app can be tested without
  opening a network port, and startup logic stays in one place.
- **Why is `.env` not committed?** It contains secrets. `.env.example` documents what is
  needed without exposing any values.

---

## Phase 1: Accounts and projects

### What

- **Accounts:** sign up, log in, log out, and a `/api/auth/me` check.
- **Sessions:** a 15-minute access token kept only in memory, plus a 7-day refresh token in an
  httpOnly cookie. Refresh tokens rotate on every use.
- **Projects:** create, list and open projects. Each new project gets three environments
  (dev, staging, prod), each with its own SDK key.
- **Keys:** shown once at creation, then stored only as a hash. A key can be rotated, which
  makes the old one stop working immediately.
- **Ownership:** every project query filters by the logged-in user. Another user's project
  returns 404, so its existence isn't revealed.
- **Dashboard:** login and sign-up page, project list with create form, and a project page with
  the one-time key banner and rotate buttons.
- **Database:** `server/migrations/001_init.sql` creates `users`, `refresh_tokens`, `projects`
  and `environments`. `npm run migrate` applies pending migrations in order.

### Why

- **Two tokens instead of one.** A long-lived token in the browser is a big risk, since any script
  on the page could read it. Short access tokens limit the damage, and the refresh token stays in an
  httpOnly cookie that JavaScript can't read.
- **Refresh token rotation with reuse detection.** Each refresh token is used once. If an old one is
  presented again, it probably was copied, so every session for that user is revoked. This is a
  common interview question, and it's why the refresh logic lives in a transaction (`FOR UPDATE`
  stops two requests from rotating the same token at once).
- **Hashes, not secrets, in the database.** A database leak then doesn't expose live tokens or SDK
  keys. The same reason applies to passwords: bcrypt, with a slow hash so guessing is expensive.
- **Dummy hash on unknown emails.** Without it, login is noticeably faster for unregistered emails,
  which tells an attacker which emails have accounts.
- **Vite proxy for `/api`.** The browser sees one origin, so the cookie works without CORS settings.
  In production, the same idea applies: serve the dashboard and API from one domain.
- **Ownership check in SQL, not in the UI.** The database query itself returns nothing for another
  user's project. Hiding a button in the UI would not be enough, since anyone can call the API.
- **Transactions for project creation.** The project and its three keys are saved together, so a
  failure can't leave a project with two environments.
- **Migrations as plain SQL.** Each file runs in a transaction and is recorded in
  `schema_migrations`, so the same command is safe to run again.
- **No ORM.** Writing SQL by hand makes the database design visible, which is easier to explain.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| bcryptjs | argon2, Node's built-in scrypt | Pure JavaScript, so no native build problems on Windows. Argon2 is also fine, but needs a native module |
| jsonwebtoken for access tokens | Opaque session IDs in Redis | Stateless checks on every request. Revocation is handled through the refresh token, not the access token |
| Refresh token in httpOnly cookie | Both tokens in localStorage | JavaScript can't read the cookie, which blocks token theft through XSS |
| Access token in memory | localStorage, sessionStorage | Gone when the tab closes; a reload uses the refresh cookie to get a new one |
| Show SDK key once, store hash | Store plain keys, or encrypt them | Matches the approved design. A leaked database doesn't reveal working keys. Trade-off: a lost key must be rotated |
| zod for input validation | Hand-written checks, express-validator | One schema describes the rules and the error messages in one place |
| Route → service layers | Logic inside routes | Services can be tested without HTTP. Routes stay short |
| Express 5 error propagation | try/catch in each route | Express 5 passes thrown and rejected errors to the error handler automatically |
| Vite proxy | CORS with credentials | One origin, simpler cookies |

### Known gaps (planned for later)

- No rate limiting on login or sign-up. Brute-force protection will be added in Phase 7 or as a
  follow-up.
- No email verification or password reset (deliberately left out of version one).
- Refresh tokens are not cleaned up after expiry. A scheduled job can do this in Phase 5.
- Deleting a project is not built yet. It will come with the settings page.

### Done when

1. A new user can sign up, log in, create a project and see its three environments with keys.
2. Refreshing the page keeps the user logged in, without storing any token in localStorage.
3. Rotating a key shows a new key and marks the old one as replaced.
4. A user can't read or change another user's project (checked with curl).
5. Refresh token reuse signs out all of that user's sessions (checked with curl).

### Verification performed

- Migration applied cleanly on a fresh database.
- curl: signup, duplicate email (409), weak password (400), wrong password (401), login, `/me`,
  create project without a token (401), create project (3 environments, keys returned once), get
  project, rotate key, invalid UUID (400), refresh, reuse of a rotated refresh token (401), logout,
  refresh after logout (401).
- Cross-user check: a second account gets 404 for the first account's project and an empty list.
- Browser: sign up, project creation with the key banner, reload keeps the session.
- `npm run build` for the client passes. One lint warning remains: `AuthContext.jsx` exports a hook
  alongside its component. It doesn't affect behaviour, and I left it for now.

### Interview answers

- **How do you keep users logged in without storing tokens where scripts can read them?** Access
  token in memory, refresh token in an httpOnly cookie that's scoped to `/api/auth`.
- **What if a refresh token is stolen?** Rotation limits the window: the thief's copy stops working
  after the real user refreshes. If the thief uses it first, the real user's next refresh reveals
  the reuse, and the server revokes every session for that account.
- **Why hash SDK keys?** A database leak shouldn't give attackers working keys. The same reasoning
  as password hashes. The trade-off is that a key can't be shown again, which is why it's shown
  once and rotation exists.
- **How do you prevent users from reading each other's data?** Every query that touches a project
  includes the owner's ID. Another user's request matches no rows, so the API returns 404.
- **Why transactions for project creation?** Three environment inserts and one project insert must
  succeed together, or the project would exist with missing keys.

---

<!-- Later phases are added below in the same format as Phase 0. -->
