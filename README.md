# Flagship: feature-flag service

Flagship lets a developer create feature flags, control them from a web dashboard,
and see changes reach their website in real time through a Node SDK.

> Status: Phase 0 (setup). See [BUILD_JOURNAL.md](BUILD_JOURNAL.md) for the full build story.

## Repository layout

```
FeatureFlagService/
├── client/          React + Tailwind dashboard (Vite)
├── server/          Express API, PostgreSQL, Redis
├── sdk/             Node client SDK (placeholder until Phase 4)
├── demo-app/        Small site that uses the SDK (placeholder until Phase 4)
├── docker-compose.yml
├── .env.example
└── BUILD_JOURNAL.md
```

## Requirements

- Node.js 24 LTS or newer
- npm 11 or newer
- Docker Desktop (running)

## First-time setup

1. Copy the environment file:

```powershell
Copy-Item .env.example .env
```

2. Start PostgreSQL and Redis:

```powershell
docker compose up -d
```

3. Install and start the server (terminal 1):

```powershell
cd server
npm install
npm run dev
```

4. Install and start the client (terminal 2):

```powershell
cd client
npm install
npm run dev
```

5. Open http://localhost:5173. The page should show the API, PostgreSQL and Redis as up.

You can also check the server directly at http://localhost:4000/health.

## Stop everything

```powershell
docker compose down
```
