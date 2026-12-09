# Flagship: feature-flag service

Flagship lets a developer create feature flags, control them from a web dashboard,
and see changes reach their website in real time through a Node SDK.

> Status: Phase 8 (polish and portfolio). See [BUILD_JOURNAL.md](BUILD_JOURNAL.md) for the full build story.

## Architecture

```mermaid
flowchart LR
  Dash[Dashboard<br/>React] -- "REST + cookies" --> API
  API[Express API<br/>one process per instance] -- "reads and writes" --> PG[(PostgreSQL)]
  API -- "cache, live counts,<br/>job queue" --> R[(Redis)]
  API -- "publishes flags:changed" --> R
  R -- "fan-out to every instance" --> API
  API -- "Socket.IO, one room per environment" --> SDK[SDK in your app]
  SDK -- "GET /sdk/flags once,<br/>POST counts every 10 s" --> API
  Worker[Worker process<br/>BullMQ] -- "jobs" --> R
  Worker -- "scheduled changes,<br/>counts saved each minute" --> PG
```

- **Evaluation runs in the SDK.** The SDK downloads each environment's ruleset once and decides locally. A flag
  check never waits on the network, and the API doesn't see each check.
- **Changes arrive in real time.** The API publishes a message when a flag changes. Every API instance forwards it to its
  connected SDKs. If the socket drops, the SDK polls until it reconnects.
- **Background work runs in a separate process.** Scheduled changes, the kill switch and saving evaluation counts happen
  in the worker, so a slow job can't slow down flag checks.

## Repository layout

```
FeatureFlagService/
├── client/          React + Tailwind dashboard (Vite)
├── server/          Express API, PostgreSQL, Redis
├── sdk/             flagship-feature-flags: client SDK for Node and browsers
├── demo-app/        Small page that uses the SDK and updates live
├── load-test/       k6 load test for /sdk/flags, with saved results
├── .github/         CI workflow
├── docker-compose.yml
├── .env.example
└── BUILD_JOURNAL.md
```

## Requirements

- Node.js 24 LTS or newer
- npm 11 or newer
- Docker Desktop (running)

## Quick start with Docker

This runs everything: database, Redis, migrations, the API, the background worker, the dashboard and the demo.

1. Copy the environment file, then open `.env` and replace `JWT_SECRET` with a long random value
   (for example, `node -p "require('crypto').randomBytes(48).toString('hex')"`):

```powershell
Copy-Item .env.example .env
```

2. Build and start the stack:

```powershell
docker compose up --build -d
```

3. Open the dashboard at http://localhost:5173 and create an account. Then follow
   [demo-app/README.md](demo-app/README.md) to see the demo page update live at http://localhost:5174.

Check that it's running with `docker compose ps`. The API health check is at http://localhost:4000/health.

## First-time setup (local development)

Use this path to run the API and the dashboard with hot reload while you change code.

1. Copy the environment file, then open `.env` and replace `JWT_SECRET` with a long random value
   (for example, `node -p "require('crypto').randomBytes(48).toString('hex')"`):

```powershell
Copy-Item .env.example .env
```

2. Start PostgreSQL and Redis:

```powershell
docker compose up -d
```

3. Install dependencies and create the database tables (run once, and again after new migrations):

```powershell
cd server
npm install
npm run migrate
npm test
```

`npm test` runs the unit tests and the API integration tests. The integration tests use the database and Redis from
`.env`, and each run creates its own account, so runs don't clash. To run the SDK integration tests against a running
server, see [sdk/README.md](sdk/README.md).

Sign-in limits (below) count every attempt from your IP. If the tests start returning "Too many attempts", wait 15
minutes, or clear the limit keys in Redis: `docker exec flagship-redis sh -c 'redis-cli --scan --pattern "rl:*" | xargs -r redis-cli del'`.

4. Start the server (terminal 1):

```powershell
cd server
npm run dev
```

5. Install and start the client (terminal 2):

```powershell
cd client
npm install
npm run dev
```

6. Open http://localhost:5173. Create an account, then create a project.

The server health check is at http://localhost:4000/health.

## Background worker (scheduled changes and counts)

Scheduled flag changes and saving evaluation counts run in a separate process, so a slow job never slows
down flag checks. Start it next to the API:

```powershell
cd server
npm run worker
```

Without the worker, scheduled changes don't fire and evaluation counts aren't saved. Checks still work.

## Monitoring and rollback

- **Monitoring** (Monitoring tab): evaluations per second for each variant over the last minute, updated every 5 seconds,
  and a bar chart of checks per minute saved to the database.
- **Rollback** (Audit log tab): each change that stored its full state has a Restore button. Restoring sets the
  environment back to that state (on or off, targeting, default split) and records a `flag.rolled_back` entry, so the
  restore itself can be undone. Older entries recorded only part of the state and can't be restored.

## Limits

- **Sign-in limits:** 50 sign-in or sign-up attempts per IP every 15 minutes. An email is locked for 15 minutes after
  10 failed sign-ins. A limited request gets 429 with a `Retry-After` header.
- **Cleanup:** the worker deletes expired sign-in tokens once a day.

## Tests and CI

| Check | What it covers | Where it runs |
|---|---|---|
| Server unit tests | Evaluator (including the same-answer-every-time rule), rate calculation, rate limits | `npm test` in `server/` |
| Server integration tests | Sign-up, projects, flags, targeting, audit log, rollback, SDK keys, project isolation, against the real app, PostgreSQL and Redis | `npm test` in `server/` |
| SDK unit tests | Local evaluation, batching of counts, retry after a failed send | `npm test` in `sdk/` |
| SDK integration test | SDK loads from a live server, sees a dashboard change within 10 seconds over the socket, and sends counts | `npm test` in `sdk/` with `FLAGSHIP_URL` set |
| Client | Lint and production build | `npm run lint` and `npm run build` in `client/` |

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs all of these on every push and pull request. The server and
SDK-integration jobs start PostgreSQL and Redis as service containers, apply the migrations, and start the API.

## Load test

`GET /sdk/flags` sustained about 2,000 requests per second on one laptop, with p95 latency of 5.4 ms and no failures.
Past roughly 2,000 to 4,000 requests per second, latency climbs to seconds and some requests fail. The full table,
method and reproduction steps are in [load-test/RESULTS.md](load-test/RESULTS.md).

## Design trade-offs

| Decision | What it gives | What it costs |
|---|---|---|
| Evaluate in the SDK, not the API | Flag checks need no network call and keep working if the API is down | Rules are visible to anyone with the SDK key, so keep secrets out of targeting. Each SDK holds the full ruleset |
| Rulesets cached in Redis, with delete-on-write | Most reads skip PostgreSQL, and a change is visible on the next read | A write must invalidate the cache. A bug there would serve stale rules |
| Real-time over Socket.IO with polling fallback | Changes arrive within seconds, and the SDK still works behind firewalls that block sockets | Two delivery paths to test. Polling is slower (every 30 seconds by default) |
| Evaluation counts batched in the SDK, then in Redis, then PostgreSQL once a minute | Little load on the API and the database | Counts are up to a minute late in the database, and can double-count after a rare crash mid-flush |
| Scheduled changes as BullMQ delayed jobs; the database row is the source of truth | A cancelled schedule never fires, and a lost job can't change a flag by surprise | Jobs run on the worker process, so the worker must be running |
| Full state in every audit entry | Any change can be restored exactly | More storage per entry. Older entries can't be restored |
| Rate limits per IP and per email, failing open | Brute-force guessing is slowed, and a Redis outage doesn't lock everyone out | The limit counts every attempt from one IP, so a shared office IP can hit it |
| Access tokens in memory, refresh token in an httpOnly cookie with rotation | A page script can't read the long-lived token, and a reused token is detected | Reloading the page needs a refresh call |

## Try the SDK and the demo

In the dashboard, copy the dev SDK key of a project, then follow [demo-app/README.md](demo-app/README.md).
With the demo open, switch a flag on or off in the dashboard. The page changes within a few seconds.

SDK usage and API are in [sdk/README.md](sdk/README.md).

## Stop everything

```powershell
docker compose down
```
