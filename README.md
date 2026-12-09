# Flagship: feature-flag service

Flagship lets a developer create feature flags, control them from a web dashboard,
and see changes reach their website in real time through a Node SDK.

> Status: Phase 7 (hardening and CI). See [BUILD_JOURNAL.md](BUILD_JOURNAL.md) for the full build story.

## Repository layout

```
FeatureFlagService/
├── client/          React + Tailwind dashboard (Vite)
├── server/          Express API, PostgreSQL, Redis
├── sdk/             flagship-sdk: client SDK for Node and browsers
├── demo-app/        Small page that uses the SDK and updates live
├── docker-compose.yml
├── .env.example
└── BUILD_JOURNAL.md
```

## Requirements

- Node.js 24 LTS or newer
- npm 11 or newer
- Docker Desktop (running)

## First-time setup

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

`npm test` runs the evaluator unit tests, which need no database.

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

## Limits and CI

- **Sign-in limits:** 50 sign-in or sign-up attempts per IP every 15 minutes. An email is locked for 15 minutes after
  10 failed sign-ins. A limited request gets 429 with a `Retry-After` header.
- **Cleanup:** the worker deletes expired sign-in tokens once a day.
- **CI:** `.github/workflows/ci.yml` runs the server tests (against PostgreSQL and Redis), the SDK tests, and the client
  lint and build on every push and pull request.

## Try the SDK and the demo

In the dashboard, copy the dev SDK key of a project, then follow [demo-app/README.md](demo-app/README.md).
With the demo open, switch a flag on or off in the dashboard. The page changes within a second or so.

SDK usage and API are in [sdk/README.md](sdk/README.md).

## Stop everything

```powershell
docker compose down
```
