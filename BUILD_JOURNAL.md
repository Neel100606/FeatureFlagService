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

<!-- Later phases are added below in the same format as Phase 0. -->
