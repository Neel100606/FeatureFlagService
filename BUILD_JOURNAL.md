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

## Phase 2: Flags and the audit log

### What

- **Flags:** create (key, name, description), rename or edit, and delete. The key is fixed after creation.
- **Per-environment state:** each flag has an on or off state in each of the project's environments,
  so a flag can be on in dev and off in prod.
- **Kill switch:** turning a flag off in an environment. On the flag page it's a button next to each
  enabled environment.
- **Audit log:** every create, edit, toggle and delete writes a row with the user, action, flag key,
  environment, and before and after values. The page lists the latest 100 entries.
- **Redis cache:** each environment's flag config (key, enabled, version) is cached. A read fills the
  cache. A write clears it. The next read rebuilds it from PostgreSQL.
- **Dashboard:** a flags table with an environment switch and a toggle per row, a flag page with
  per-environment state and details, an audit log page, and light and dark themes.
- **Database:** `002_flags_and_audit.sql` adds `flags`, `flag_states` and `audit_logs`.

### Why

- **Per-environment state, not a global switch.** Teams need a feature on in staging while it's still
  off in production. A single switch can't express that. Research on feature-flag dashboards points
  the same way: [GitLab's per-environment toggle issue](https://gitlab.com/gitlab-org/gitlab/-/work_items/8621)
  argues that one switch for all environments is a poor fit, and
  [Vercel's dashboard](https://vercel.com/docs/flags/vercel-flags/dashboard) shows a common setup of
  on in development and off in production.
- **Audit row in the same transaction as the change.** If the audit insert failed, the change would
  roll back too. So every change is recorded, and no record exists without its change.
- **Before and after values, not just the action.** "Turned on" alone doesn't say whether it was a
  real change. Storing before and after also makes Phase 6's rollback possible, since the earlier value
  is already in the log.
- **Flag key copied into the audit row.** Deleting a flag removes its row, but the history should still
  say which flag was deleted. Copying the key keeps that history readable.
- **Cache invalidation on write, not update in place.** Updating the cache directly means two writers can
  leave it out of step with the database. Deleting it makes the next read rebuild from the database, so the
  cache can't drift. A one-hour TTL limits how long a missed invalidation could last.
- **Renames don't touch the cache.** The SDK only receives keys and states, so a name change can't affect
  what it sees. Skipping the invalidation keeps the cache from clearing for no reason.
- **Version counter on each state.** It increases with every change. The SDK can compare versions to tell
  whether it has the latest state, which the polling fallback in Phase 4 needs.
- **Optimistic toggles in the dashboard.** The switch flips immediately, then saves. If the save fails,
  the switch flips back and an error appears. This feels instant, and the rollback keeps the screen honest.
- **Ownership checked before every query.** Each service function first checks the project belongs to the
  caller. Other users get 404, the same as Phase 1.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Boolean flags only in Phase 2 | Multivariate flags now | Multivariate values need variants and rollouts, which come with the rule engine in Phase 3 |
| Kill switch = turning a flag off | A separate emergency system | One action keeps the audit trail and cache logic in one place |
| Cache-aside with delete on write | Write-through cache, or pub/sub invalidation | Simple to reason about, and enough until Phase 4 adds pub/sub across server instances |
| Audit table with JSON before and after | One table per entity, or event sourcing | One table covers every action. JSON handles different shapes without many tables |
| Environment switch in the table | One page per environment | Matches the approved mockup and the common pattern in dashboards |
| Key immutable after creation | Allow renames | SDK code refers to the key, so changing it would break every app that uses it |
| Latest 100 audit entries, no paging yet | Cursor paging now | Paging adds UI work that doesn't affect anything the user needs yet |
| `Toggle` component shared from the flags page | A separate components file | Slightly unusual, but fine at this size. Move it when a third page needs it |

### Done when

1. Create, rename, delete and toggle work per environment (checked with curl and in the browser).
2. Each change appears in the audit log with before and after values (checked).
3. A toggle clears the environment's cache entry, and the next read rebuilds it (checked with `redis-cli`).
4. Another user can't read or change the project's flags (404, checked with curl).
5. The dashboard supports light and dark themes (checked in the browser).

### Verification performed

- curl: create flag (201), duplicate key (409), invalid key (400), list with all states off, toggle (200,
  version goes up), invalid toggle body (400), config fill, cache key present, toggle clears cache, config
  after write reads from the database, rename (200), empty patch (400), audit entries with before and after,
  another user gets 404 on list, toggle and audit log, delete (204), audit records the delete.
- Browser: create a flag, switch it on in dev, see it in the audit log, open the flag page, dark theme.
- `npm run build` passes. The same single lint warning from Phase 1 remains.

### Known gaps (planned for later)

- Multivariate flags and targeting rules (Phase 3).
- Rollback from the audit log (Phase 6).
- Audit log paging and filters (after Phase 6, if needed).
- Optimistic concurrency: two people editing the same flag at once won't see a conflict yet.

### Interview answers

- **Why keep per-environment state rather than one switch?** Teams release to staging before production,
  so a flag needs a separate on or off state in each environment.
- **How do you keep the cache correct?** Clear it on every write and rebuild it on the next read. It
  never updates in place, so two writers can't leave it out of step.
- **Why store before and after in the audit log?** It explains what changed, not just that something
  changed, and it's what makes rollback possible.
- **What happens if the audit insert fails?** The whole transaction rolls back, so the change doesn't
  happen without its record.
- **Why is the key immutable?** SDK code refers to it, so renaming a key would silently switch off the
  feature in every app that uses it.

---

## Phase 3: Targeting, segments and rollouts

### What

- **Rules per environment:** each flag has an ordered list of rules. Each rule has conditions (all must match)
  and a result: a single variant, or a percentage split. The first matching rule decides.
- **Conditions:** attribute checks (`eq`, `neq`, `in`, `notIn`, `contains`, `endsWith`, `gt`, `gte`, `lt`, `lte`)
  and segment membership, with an optional negate.
- **Segments:** named groups of conditions, managed per project. A rule refers to a segment by key, so a group
  changes in one place. A segment can't refer to another segment, and a segment that a rule uses can't be deleted.
- **Default split and off variant:** users who match no rule get the default split. The off variant is what users
  get while the flag is switched off.
- **Multivariate flags:** a flag can have 2 to 10 named variants. Boolean flags are the same model with the
  variants `on` and `off`.
- **Evaluator:** a pure function with no database or Redis calls. It takes a flag config, a user context and
  the segments, and returns the variant, value and reason (`off`, `rule:<id>` or `fallthrough`).
- **Preview:** the editor can check which variant a given user id and attributes would get, using the same
  evaluator the SDK will use.
- **Database:** `003_targeting.sql` adds flag kind, variants and per-environment rules, plus the `segments` table.

### Why

- **Pure evaluator.** It has no I/O, so it's easy to test and the Phase 4 Node SDK can copy it unchanged.
  The dashboard preview and the server's evaluate endpoint run the same code, so they can't disagree.
- **Deterministic bucketing.** Each user's bucket comes from SHA-256 of `flagKey:userId`, read as a number
  from 0 to 99. The same user always gets the same bucket, with no stored assignments needed. Including
  the flag key means two flags don't put the same users in the same group.
- **Cumulative weights in declared order.** Raising a percentage only adds users to the group. Nobody moves
  from one variant to another, so an experiment stays stable as the rollout grows.
- **First match wins, conditions are AND.** This is how most rule engines work, and it's easy to explain.
  OR is written as separate rules.
- **Segments by reference, not copy.** Copying conditions into every rule would mean editing many rules when a
  group changes. A reference keeps one definition.
- **Segment delete checks the rules.** Deleting a segment that a rule uses would silently make that rule match
  nobody. The server finds such rules with a JSONB path query and returns 409 instead.
- **Segment edits clear the cache for the whole project.** A segment is used by flags in every environment,
  so changing one can affect any of them. A rename-only edit skips the clear, since the name isn't used in
  evaluation.
- **Validation on save, all at once.** The server checks the whole targeting config together: weights must
  sum to 100, every variant named in a rule must exist, and rule ids must be unique. The editor shows the first
  readable message.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Rules stored as JSONB on each flag state | A rules table | Rules are always read and written with their flag and environment, so one row is simpler. Validation runs on the whole list anyway |
| Segments as a separate table | Inline conditions only | Reuse across flags, and a single edit point |
| Segments cannot reference segments | Nested segments | Avoids cycles and keeps evaluation to one level. Nesting can be added later if needed |
| Weights are integers 0 to 100 summing to 100 | Fractional weights | Easier to read and to check. Finer granularity can come later with a larger bucket range |
| Boolean flag is a two-variant flag | A separate boolean code path | One evaluator and one editor for both kinds |
| Attributes sent by the caller | The server looks up user data | The server doesn't store user data, which keeps it out of scope for privacy questions |
| Preview calls the real endpoint | Evaluate in the browser | Preview then tests what the server and SDK will do, not a copy |

### Done when

1. Rules evaluate in order, and the first match decides (unit tests and curl).
2. Percentage rollouts are stable per user and only grow when the percentage rises (unit tests).
3. Segments can be created, edited and deleted, and a segment in use can't be deleted (curl).
4. Saving targeting rejects invalid configs with a clear message (curl and browser).
5. The preview shows which rule or split decided the result (browser).

### Verification performed

- `npm test` in `server/`: 20 tests pass. They cover on and off, rule order, AND conditions, missing attributes,
  every operator, segments (including negate and unknown segments), determinism, flag-key-dependent bucketing,
  bucket range, distribution within ±2% over 20,000 users, monotonic rollout, rule-scoped rollout, and multivariate values.
- curl: 400 for a multivariate flag with one variant, a segment that refers to a segment, an unknown segment,
  weights that don't sum to 100, and an unknown variant. Saving targeting returns version 2. Enabling returns
  version 3. Evaluate gives `rule:beta` for a beta user and `fallthrough` for others. Repeated evaluations match.
  Deleting a segment in use returns 409. Another user gets 404 on evaluate and segments. The audit log has
  `flag.targeting_updated`, `segment.created` and `segment.updated`.
- Browser: `npm run build` passes. A rule saved from the editor is stored in the database. The preview returns
  `rule <id>` for a matching user and `default split` for others. The segments page loads.
- Not yet checked in the browser: creating or editing a segment from the UI, and creating a multivariate flag
  from the UI. Both use the same endpoints that curl tested.

### Known gaps (planned for later)

- The preview shows raw rule ids. A friendlier label (rule number) is a small follow-up.
- Targeting changes are not yet visible in the flags table, which shows only on or off.
- No "rule usage" or rollout history view yet.
- Percentages are whole numbers, which limits how finely a rollout can be set.

### Interview answers

- **How does a user always land in the same group?** A hash of the flag key and user id gives a stable number,
  so no assignment has to be stored. The same input always gives the same bucket.
- **Why does raising a rollout not move users between variants?** The weights are cumulative in a fixed order.
  Raising one percentage only extends the range that its variant covers.
- **Why keep the evaluator pure?** It can be tested without a database, and the SDK can run the same code.
- **How do you stop a segment delete from breaking flags?** The server searches the rules for references first,
  and returns 409 if any exist.

## Phase 4: SDK and real-time updates

### What

- **`GET /sdk/flags`:** returns one environment's full ruleset: every flag's state, rules and rollouts,
  plus the project's segments. It's authenticated with the environment's SDK key, sent as a bearer token.
  A wrong or missing key gets 401. A rotated key stops working at once.
- **`flagship-sdk` package (`sdk/`):** `new FlagshipClient({ sdkKey })`, `await ready()`, then
  `isEnabled`, `variant`, `getValue` and `explain`. Every decision is made locally from the loaded
  ruleset, so checks never wait on the network.
- **Real-time updates:** the SDK keeps a Socket.IO connection, authenticated with its key, and joins a room for
  its environment. When a flag changes, the server publishes on the Redis channel `flags:changed`. Every server
  instance subscribes and sends `flags:changed` to its own sockets in that room. The SDK then reloads the ruleset.
- **Polling fallback:** when the socket drops, the SDK polls `/sdk/flags` every 30 seconds. On reconnect it
  reloads once to catch anything it missed.
- **Demo app (`demo-app/`):** a Vite page linked to `../sdk` with `file:../sdk`. It shows two flags and the
  connection status, and updates when a flag changes.
- **Migration:** `004_sdk.sql` adds an index on `environments.sdk_key_hash`, so each SDK request finds its
  environment without a full scan.

### Why

- **The SDK evaluates locally.** A flag check that makes a network call adds latency to every page view,
  and it fails whenever the server is down. Downloading the rules once and deciding in memory avoids both.
  The cost is that the rules are a copy, so they can be a few seconds behind. The real-time channel keeps
  that gap small.
- **The message carries no flag data.** The Redis message and the socket event only say "environment X
  changed". The SDK then fetches the ruleset again. There is only one source of truth, and a stale or
  reordered message can't install old rules.
- **Redis pub/sub between instances, not a Socket.IO adapter.** Each instance only needs to forward
  messages to its own sockets. That keeps the design visible and avoids depending on an adapter's internals.
  The channel is the same one the cache invalidation already uses, so each write publishes once.
- **One room per environment.** A flag changed in dev doesn't wake SDKs in prod. The server only sends
  updates to sockets that joined the room for the changed environment.
- **Polling as the fallback, not the main path.** Polling every few seconds for thousands of clients would
  load the database. Sockets are the normal path, and polling only covers the outage case.
- **Reload after a signal, not a diff.** Sending full rules over the socket would mean the SDK has to
  apply partial updates correctly. A reload costs one small request per change, which is simpler and safe.
- **Browser CORS for `/sdk` only.** The demo runs on another origin, so `/sdk` allows any origin. That's safe
  because the key can only read one environment's flags, which the SDK already needs. The `/api` routes
  keep their own rules.

### Problems found and fixed while testing

- **`fetch` called on the wrong object.** The SDK called `this.#options.fetch(...)`, which makes the options
  object `this`. Node accepts that, but browsers throw "Illegal invocation". The unit tests passed because
  Node allowed it. A regression test now uses a fetch that rejects the wrong `this`.
- **Node's crypto in the browser.** The evaluator's bucketing used `node:crypto`, which the browser doesn't
  have. Web Crypto's `subtle.digest` is async, and that would make every flag check async. So the evaluator
  now uses a small synchronous SHA-256 in plain JavaScript (`src/evaluator/sha256.js`). A test checks its
  output against Node's crypto, including multi-byte text and padding edge cases, so server and browser
  compute identical buckets.
- **The page hid the failure.** The demo's three-second redraw overwrote the error text, so the page showed
  its default values as if they were real. The demo now shows "Loading flags..." or the error until the first
  load succeeds, and the SDK exposes `lastError`.
- **Stale Vite cache.** Vite pre-bundles linked packages, so the browser kept running the old code after the
  fix. Clearing `node_modules/.vite` and restarting with `--force` fixed it. Worth remembering for any
  `file:` dependency.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Ruleset fetched once, decisions local | Server call per check | No latency per check, and works through server outages |
| Socket.IO with a Redis channel between instances | Socket.IO Redis adapter, or SSE | The adapter does more than this needs. A plain channel keeps the fan-out explicit |
| Signal, then reload over HTTP | Send full rules over the socket | One source of truth, and no partial-update logic in the SDK |
| Rooms per environment | One room for the whole project | Prod changes shouldn't reach dev clients, and it limits the fan-out |
| Polling every 30 seconds as fallback | Polling as the main path | Sockets scale better and cost less database load |
| Synchronous SHA-256 in the evaluator | Web Crypto (async), or a bundler polyfill | Keeps decisions synchronous, and no build-time polyfill is needed |
| Evaluator copied into `sdk/`, guarded by a test | A shared npm package, or a build step | The SDK installs from npm without the server repo. The test stops the copies drifting apart |
| `/sdk` allows any origin | Allow only the demo's origin | The SDK runs on any customer's site, so origins can't be listed in advance |

### Done when

1. Toggling a flag in the dashboard changes the demo app within a few seconds (checked in the browser: the
   change appeared about 0.2 seconds after the API call finished, and the dashboard toggle reached the page too).
2. A change made on one server instance reaches an SDK connected to another instance (checked: 61 ms).
3. When the socket drops, the SDK falls back to polling, keeps answering from its copy, and catches up on
   reconnect (checked by stopping one instance and restarting it).
4. A rotated key stops working at once (checked: 401 for the old key, 200 for the new one).

### Verification performed

- `npm test` in `sdk/`: 13 tests pass. They cover loading with the bearer key, local decisions with no extra
  requests, defaults for unknown flags, the same variant for the same user, keeping the last good ruleset on
  failure, clear errors for a bad key, the browser `this` regression, and the evaluator copy matching the server.
- `npm test` in `server/`: 22 tests pass, including the SHA-256 checks against Node's crypto.
- The Phase 0 to 3 smoke test (18 checks) still passes after the Phase 4 changes.
- curl: valid key 200 with the ruleset, bad or missing key 401, CORS preflight 204 with `*`.
- Browser: the demo shows `live`, the dashboard toggle reaches the page, and the demo builds with `npm run build`.

### Known gaps (planned for later)

- Socket connections aren't limited per key, so one key could open many sockets. Rate limiting is later.
- Browser keys are public. The docs say so, and secret logic belongs on the server.
- The SDK isn't published to npm yet. It's installed from `../sdk` for now.
- The socket's room join runs a database lookup per connection. That's fine at this scale, and it could be cached.
- Graceful shutdown was checked by reading the code, not by a signal test on Windows.

### Interview answers

- **How does a flag change reach a website in seconds?** The server writes to PostgreSQL, clears the cache, and
  publishes on a Redis channel. Every server instance forwards the message to its SDK sockets. The SDK reloads
  the rules, and the next check uses them.
- **Why does the SDK decide locally?** A network call per check adds latency to every page and fails when the
  server is down. Local decisions avoid both, and the rules only need a short refresh.
- **What happens if the socket drops?** The SDK polls on an interval and keeps its last good rules. When the
  socket reconnects, it reloads once to catch anything it missed.
- **Why doesn't the Redis message contain the rules?** So there's one source of truth. A message can't install
  stale rules, because the SDK always fetches the current ones.
- **Why a synchronous hash in the evaluator?** Web Crypto is async, and making every check async would spread
  promises through the app. A small pure SHA-256, checked against Node's, keeps checks synchronous in both places.

## Phase 5: Scheduling, kill switch and background jobs

### What

- **Scheduled changes:** a flag can be turned on or off at a set time, in one environment. A row in
  `flag_schedules` stores the change, and a BullMQ delayed job fires at the time. The job carries only the schedule
  id. The row is the source of truth.
- **Kill switch:** one action (`POST .../kill`) turns a flag off in an environment at once, and cancels any
  pending "turn on" schedules for it. It's recorded in the audit log as `flag.killed`.
- **Worker process:** `server/src/workers/index.js`, started with `npm run worker`. It runs the schedule jobs and
  a repeating job that saves evaluation counts every minute. It's separate from the API.
- **Evaluation counts:** the SDK counts each variant it serves and sends the batch every 10 seconds
  (`POST /sdk/evaluations`). The API adds the counts to a Redis hash. The worker moves the hash aside and writes it
  to `evaluation_counts` in PostgreSQL.
- **Dashboard:** a "Scheduled changes" section per environment (create, list, cancel), a "Checks" section with
  the last 24 hours of served variants, and the kill switch now calls the new endpoint.
- **Migration:** `005_scheduling_and_counts.sql` adds `flag_schedules` and `evaluation_counts`.

### Why

- **The row is the source of truth; the job is only a trigger.** BullMQ jobs can be lost, duplicated or outlive
  a cancel. If the job carries only an id, the worker reads the row before acting. A cancelled schedule finds
  status `cancelled` and does nothing.
- **Claim before apply.** The worker first changes the row from `pending` to `done`, in one statement, and only
  then applies the change. If two workers receive the same job, only one changes the row, so the change is applied
  once. If applying fails, the row becomes `failed` with the reason, so the list explains what happened.
- **Scheduled changes use the same code as the dashboard toggle.** They go through `setFlagEnabled`, so the audit
  log, the version counter and the cache invalidation all behave the same. Only the audit action differs
  (`flag.scheduled`).
- **The kill switch also cancels pending enables.** Otherwise a scheduled "turn on" could switch a flag back on
  in the middle of an incident. That's the reason to have a separate kill action rather than just a toggle.
- **Counts go to Redis first, then to PostgreSQL once a minute.** One database write per SDK check would be too
  many writes for a busy site. A hash in Redis takes an increment in memory, and the worker writes a whole minute
  in one statement.
- **`RENAME` to claim the counts.** The worker moves the live hash aside with one atomic command. Counts that
  arrive during the write go into a new hash, so nothing is lost and nothing is counted twice. A hash left by a
  failed run is retried on the next minute.
- **Counts are batched in the SDK too.** Each page sends a few requests a minute, not one per check. Counts are
  also sent when the page is hidden, so a short visit isn't lost.
- **Limits on the count endpoint.** Each batch is at most 500 entries and each count at most 100,000. That keeps one
  client from filling Redis.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Jobs carry only the schedule id | Jobs carry the full change | The row can be cancelled or changed after the job is queued. The worker needs the current row |
| BullMQ for delayed jobs and the repeating flush | `setTimeout` in the API, or cron | BullMQ survives restarts and runs on another process. Its delayed jobs are stored in Redis |
| Separate worker process | Workers inside the API | A slow job can't slow flag checks, and the worker can scale on its own |
| Redis hash plus per-minute flush | Write each count to PostgreSQL | Keeps database load to one write per minute per batch |
| `RENAME` claim instead of a lock | A distributed lock, or a transaction around Redis | Atomic, simple, and needs no lock expiry logic |
| Kill switch as its own endpoint | Using the toggle | It also cancels pending enables, and it has its own audit action |
| Counts by minute, not by user | Counts per user | Totals answer "how much was served", and per-user counts would store personal data |

### Problems found and fixed while testing

- **BullMQ job ids can't contain colons.** The first schedule attempt returned 500. The id is now `schedule-<id>`.
  A failed queue call also left a pending row with no job. Now the row is marked `failed` with the reason.
- **Silent failure in the flush.** node-redis returns SCAN results in batches (arrays of keys). The flush passed an
  array to `RENAME`, which failed, and a `catch` skipped it, so no counts were ever written. The worker now flattens
  the batches and only skips a key that is already gone (`no such key`). Other errors are raised.
- **Test path mistake.** The first end-to-end run used the wrong URL for listing schedules. That was a bug in the test,
  not in the server, and the fix was to the test.

### Done when

1. A flag scheduled for a future time changes on schedule (checked: fired after 8.2 seconds for an 8-second schedule).
2. Evaluation counts are saved (checked: 12 of 12 end-to-end checks, and an SDK batch of 25 decisions reached PostgreSQL 10 seconds later).

### Verification performed

- `npm test` in `server/`: 22 pass. `npm test` in `sdk/`: 17 pass, including the batching, failed-send retry and
  opt-out tests.
- End-to-end script (12 checks): scheduled turn-on fires on time, the schedule is marked done, the kill switch turns
  the flag off and cancels a pending turn-on, a schedule can be cancelled and a second cancel returns 409, a past time
  returns 400, a batch without a key returns 401, counts are saved to PostgreSQL, and the audit log has
  `flag.scheduled` and `flag.killed`.
- SDK against the live API: 25 decisions, one batch, saved after 10 seconds.
- Browser: the schedule form creates a pending schedule, Cancel moves it to cancelled, and the "Checks" section shows the
  live split. The Phase 0 to 3 smoke test still passes (18 of 18).

### Known gaps (planned for later)

- Scheduled changes can't be edited, only cancelled and re-created.
- The flush claims hashes with `RENAME`. If a worker dies after the database write but before it deletes the claimed
  hash, those counts are saved twice on the next run. The window is small, and the cost is over-counting, never loss.
  An exact fix needs a transaction across Redis and PostgreSQL.
- The Checks section shows the last 24 hours only, and it isn't live. Live metrics are Phase 6.
- The schedule list shows the last 20 entries per flag.

### Interview answers

- **How does a scheduled change survive a restart?** The row is in PostgreSQL and the job is in Redis. A restarted
  worker picks up the job. If the job is gone, the row still says pending, so the list shows it.
- **What happens if the same job runs twice?** The first run changes the row from pending to done. The second run's
  update matches no row, so it does nothing.
- **Why count in Redis first?** A check should cost almost nothing. A Redis increment is cheap, and the database gets
  one write per minute, not one per check.
- **Why is the kill switch separate from the toggle?** During an incident, a scheduled "turn on" must not undo the
  kill. The kill action cancels those schedules, and its own audit entry shows who did it and when.

## Phase 6: Monitoring and rollback

### What

- **Full snapshots in the audit log.** Every change to a flag in an environment (on/off, scheduled change, kill, targeting)
  now stores the whole state: enabled, version, off variant, rules and default split. Before, a toggle stored only `enabled`
  and targeting stored only the rules, so there was nothing complete to go back to.
- **Rollback.** `POST /api/projects/:id/audit/:auditId/rollback` sets an environment back to the state in that audit entry.
  It checks that the restored rules still match the flag's variants and segments, bumps the version, invalidates the cache,
  and records a `flag.rolled_back` entry that points to the entry it restored.
- **Live monitoring.** The SDK's counts also go into 10-second Redis buckets (`evals:live:<env>:<start>`, expiring after 3
  minutes). `GET /monitoring` adds the last six buckets to give evaluations per second per variant, and reads the saved
  per-minute totals from PostgreSQL for the history.
- **Dashboard.** A Monitoring tab (live rates and a 30-minute bar chart, updated every 5 seconds), and a Restore button on
  audit entries that can be restored.

### Why

- **Store the whole state, not the diff.** A diff needs the previous state to be right, and it breaks if something
  changes in between. A full snapshot can be restored without looking at anything else. The cost is a bit more
  storage per entry, and that's small.
- **Refuse entries that can't be restored exactly.** Entries from before Phase 6 hold only part of the state.
  Restoring from them would guess at the rest, so the API returns 409 and the button doesn't appear.
- **Check the rules again before restoring.** A rule can point to a segment or variant that has since been deleted.
  Restoring such a rule would make the flag fail at check time, so the restore is refused with the reason.
- **Rollback is itself audited.** It's a change like any other, so it appears in the log and can be restored too.
- **Two sources for monitoring.** Live rates come from short Redis buckets, which are cheap to read and show the last
  minute. History comes from PostgreSQL, which holds the minute totals the worker already writes.
- **Polling, not sockets, for the dashboard.** The numbers change every few seconds at most, and a 5-second poll is
  simpler than a new socket channel. Sockets can come later if the view needs to be faster.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Full snapshot in every audit entry | Store diffs and rebuild | A full snapshot restores exactly, with no dependency on earlier entries |
| Refuse legacy entries with 409 | Guess the missing fields | A guessed restore could silently change targeting |
| Rollback writes a new audit entry | Rewind the audit log | The log stays a true history, and a rollback can itself be undone |
| 10-second Redis buckets for live rates | One Redis key per second, or a time series | Few keys to read, and the write path stays one `HINCRBY` per check |
| Poll every 5 seconds | WebSocket updates | Enough for this view, and no new realtime channel to secure |

### Problems found and fixed while testing

- **Legacy-entry test setup.** The first try to test a legacy entry failed on imports from the wrong folder. This was
  in the test script, not the server. The script now loads the server's own packages.
- **Two test-script mistakes.** A constant named `B` collided with another one, and the test used the wrong Node module
  path. Both were fixed in the script.

### Done when

1. Each state change is stored in full, and the audit log shows a Restore button for it.
2. Rollback restores an earlier version (checked: a toggle entry and a targeting entry, both restored exactly).
3. Monitoring shows the live evaluation rate per variant (checked: a batch of 60 and 30 counts gave about 1 per second for
   the "on" variant and 1.5 per second in total).

### Verification performed

- `npm test` in `server/`: 25 pass (22 from earlier phases plus 3 new tests for the rate calculation).
- End-to-end script (10 checks): toggle and targeting entries hold the full state; rollback to each one restores it and
  records `flag.rolled_back`; a legacy entry is refused with 409; another user gets 404; live rates show per-second
  counts; the saved history appears within 25 seconds.
- Client: lint shows the one known Phase 1 warning; the production build passes. In the browser, the Monitoring tab
  renders with the environment picker, and the audit log shows Restore on the entries that can be restored.
- Not clicked through in the browser: the confirm dialog and the Restore click. The same request was tested through the API.

### Known gaps (planned for later)

- Monitoring shows evaluations, not errors or latency. The SDK doesn't report those yet.
- Rollback restores one environment at a time. A rollback across all environments isn't built.
- Live buckets keep only three minutes, so the live view can't look further back than that.
- The history bars show per-minute totals for 30 minutes. Longer ranges would need a coarser query.

### Interview answers

- **Why store the full state instead of the change?** A change can only be undone if you know what came before it. A full
  snapshot restores exactly what was there, without knowing the history.
- **How do you stop a rollback from breaking the flag?** The restored rules are checked against the current variants and
  segments first. If something is missing, the rollback is refused and the reason is returned.
- **Why not read the live counts from PostgreSQL?** The database gets one write per minute, which is fine for history
  but too slow to show the last few seconds. The live numbers come from Redis buckets that are read on demand.

## Phase 7: Hardening and CI

### What

- **Rate limits on sign-in and sign-up.** Two limits. Per IP: 50 attempts every 15 minutes, counting every attempt. Per
  email: 10 failed sign-ins every 15 minutes, after which the account refuses sign-in, even with the right password, until
  the window passes. A successful sign-in clears the email's failure count.
- **Refused responses.** A rate-limited request gets 429 with a `Retry-After` header. A locked account gets 429 with a
  message that says how long to wait.
- **Expired sign-in tokens are removed.** A daily worker job deletes refresh tokens whose expiry has passed. Revoked
  tokens that haven't expired are kept, so reuse of a rotated token is still detected.
- **CI.** `.github/workflows/ci.yml` runs three jobs on every push and pull request: server unit tests against real
  PostgreSQL and Redis containers (after applying migrations), SDK tests, and client lint and build.

### Why

- **Count in Redis, with fixed windows.** The limits must be shared by every API instance, so the count can't live in
  one process's memory. A fixed window is one `INCR` and one `EXPIRE`. The window can be a little generous at its edges,
  which is fine for this.
- **Two limits, because they stop different attacks.** A per-IP limit stops one machine sending many requests. A per-email
  limit stops guessing one password from many machines, which a per-IP limit can't. Only failures count toward the email
  limit, so people who sign in correctly are never locked out.
- **Check the lock before the password.** A locked account returns the same 429 whether or not the password is right, so
  the lock doesn't reveal anything about the password.
- **Fail open on a Redis outage.** If the counter is down, sign-in keeps working and the error is logged. A cache outage
  shouldn't lock every user out. The trade-off is that the limits are off while Redis is down.
- **Prune in the worker, not the API.** Deleting rows is a slow-ish, repeating chore. The worker already runs scheduled
  jobs, so it's the natural home, and the API stays fast.
- **Keep revoked rows until they expire.** Reuse detection depends on finding the revoked token. Deleting it early would
  let a stolen, already-rotated token look like an unknown token rather than a reuse.
- **CI runs the same commands as the README.** Each job uses `npm test`, `npm run lint` and `npm run build`, so a CI
  failure reproduces locally.

### Decisions

| Decision | Alternatives considered | Reason |
|---|---|---|
| Fixed window counter in Redis | A sliding window log, or a rate-limit library | One atomic command per request, no new dependency |
| Count only failures per email | Count every attempt per email | Stops guessing without locking out real users |
| Fail open | Fail closed (block sign-in) | A cache outage shouldn't stop everyone signing in |
| Daily worker job for cleanup | Delete on each refresh, or a database cron | Keeps the API fast, and the worker already runs repeating jobs |
| Keep revoked, unexpired tokens | Delete on revoke | Reuse detection needs them |
| GitHub Actions with service containers | Docker Compose in CI | Built into GitHub, and the services start with health checks |

### Problems found and fixed while testing

- **Error type for the lock.** The first version threw a plain error with a status number. The error handler only maps
  `HttpError`, so the lock would have returned 500. It now throws `HttpError`.
- **Limit tests need no database.** The limiter imports the config, which requires `DATABASE_URL`. The test sets placeholder
  values before it imports the module, so the tests run anywhere.

### Done when

1. A repeated bad password locks the account, and the right password is refused until the window passes. Other accounts
   still sign in. (Checked: 10 failures got 401, the 11th attempt with the right password got 429, another account signed
   in with 200.)
2. Too many requests from one IP get 429 with `Retry-After` (checked: 900 seconds).
3. Expired refresh tokens are removed, and live and revoked-but-unexpired tokens are kept (checked: one expired row removed,
   two kept).
4. The CI workflow runs the same commands as local checks (server tests, SDK tests, client lint and build all pass locally).
   It hasn't run on GitHub yet, so it's verified by the local commands, not by a CI run.

### Verification performed

- `npm test` in `server/`: 31 pass (25 from earlier phases plus 6 new limiter tests).
- `npm test` in `sdk/`: 17 pass.
- End-to-end script (5 checks): lock after 10 failures, another account unaffected, per-IP limit with `Retry-After`.
- Cleanup check: one expired token removed, live and revoked-but-unexpired tokens kept.
- Worker started with the daily job registered and logged no errors.

### Known gaps (planned for later)

- The per-IP limit counts every attempt, including successful sign-ins, so a shared office IP can hit it sooner.
- Limits use the connecting address. Behind a load balancer, the address must come from a trusted proxy header, which
  isn't set up yet.
- CI hasn't been run on GitHub. The first push will show whether the service containers and Node version work there.
- There is no password reset or email verification yet (planned in the original scope, not built).

### Interview answers

- **Why both an IP limit and an email limit?** Each one stops a different attack. An IP limit stops one machine that
  sends many requests. An email limit stops many machines guessing one account.
- **Why not lock the account for good?** A permanent lock lets an attacker lock out a real user on purpose. A timed lock
  makes guessing slow, and the owner can wait it out.
- **What happens when Redis is down?** Sign-in still works, and the limits are off until Redis returns. That's a choice:
  the service stays up for users, and the limits are a second line of defence.

## Phase 7 (completed against the plan): integration tests and load test

Phase 7 was first built against the wrong scope. The entry above covers sign-in limits and CI, which the journal had
deferred to "Phase 7". The plan's Phase 7 is *Quality and deployment*: integration tests, CI, and a k6 load test. CI was
already in place. The integration tests and the load test were built afterward, and this entry records them.

### What

- **API integration tests** (`server/test/integration/api.test.js`). The real Express app on a local port, with the real
  PostgreSQL and Redis. Seven tests: sign-up and a project with three environments, flags starting off and toggling with
  the SDK config refreshed at once, targeting that gives the same answer for the same user, the audit log entry for each
  change, rollback, SDK key handling, and project isolation between users.
- **SDK integration test** (`sdk/test/integration.test.js`). The SDK connects to a running server, loads its flags, sees a
  dashboard change over the socket, and sends its counts. It runs only when `FLAGSHIP_URL` is set.
- **CI job** that starts the API against real PostgreSQL and Redis and runs the SDK integration test against it.
- **k6 load test** of `GET /sdk/flags` (`load-test/sdk-flags.js`), with results in `load-test/RESULTS.md`.

### Why

- **Integration tests run the real app, not mocks.** The places that break in this project are the joins between parts:
  the cache refresh after a toggle, the SDK key lookup, the audit entry written in the same transaction. Mocks would
  test none of that.
- **Each test run makes its own user and project.** Runs can't interfere with each other, and the tests can run against a
  developer's database without cleaning it up.
- **The SDK test uses the SDK's own client.** It checks the public behaviour a user relies on: the first load, the realtime
  update, and the counts.
- **Load test measures the endpoint every SDK calls.** `GET /sdk/flags` is the cost that grows with the number of SDKs, so it
  is the number to know.

### Load test results

| Target | Achieved | p95 | Failed |
|---:|---:|---:|---:|
| 200 req/s | 197 req/s | 3.1 ms | 0% |
| 1,000 req/s | 991 req/s | 3.2 ms | 0% |
| 2,000 req/s | 1,982 req/s | 5.4 ms | 0% |
| 4,000 req/s | 1,765 req/s | 2.2 s | 0.5% |

The API breaks between 2,000 and 4,000 requests per second on this laptop, with one Node process and the load generator on
the same machine. These are floor numbers for this code, not a capacity claim.

### Problems found while testing

- **A limit that blocked my own tests.** The per-IP sign-in limit from the end-to-end run was still active, so the SDK
  integration test got "Too many attempts". The limit is working as designed. The README now says how to clear it locally.
- **Ports held by old dev servers.** Two Vite dev servers from earlier phases still held ports 5173 and 5174, so the browser
  tested them rather than the containers. Stopping them and re-testing against the containers exposed the next problem.

## Phase 8: Polish and portfolio

### What

- **Full stack in Docker.** `docker compose up --build` starts PostgreSQL, Redis, a one-off migration job, the API, the
  background worker, the dashboard (nginx, which also forwards `/api` and `/socket.io` to the API), and the demo site.
- **Demo connects from the page.** The SDK key is pasted into the demo page and kept in that browser. It used to be fixed
  at build time, so a fresh clone showed "Loading flags" forever.
- **README:** architecture diagram, test table, load test summary, and a design trade-offs table.
- **Error messages:** a network failure now says "Can't reach the server" instead of the browser's raw error.
- **Trusted proxy setting.** Behind the dashboard's nginx, every request looked like it came from one address, so every user
  shared one sign-in limit. `TRUST_PROXY=1` makes the API read the real client address from `X-Forwarded-For`. nginx sets
  that header itself, so a client can't fake it.

### Why

- **Containers for the apps, not only the database.** The Phase 8 goal is that a stranger can clone, run one command and see
  the demo. Running the apps only on the developer's machine doesn't meet that.
- **nginx in front of the dashboard.** The browser sees one origin, so the httpOnly refresh cookie works without CORS.
  This is the same setup the Vite dev proxy gives during development.
- **Migration as its own job.** The API and the worker start only after the tables are ready, and a failed migration stops
  the stack instead of letting the API run against an old schema.
- **The key is pasted in the browser, not baked into the image.** A key in a build is a secret in the image, and it ties the
  demo to one project. The bug was found because a stale `.env.local` file was copied into the image.

### Problems found and fixed

- **Vite could not resolve `socket.io-client` in the demo image.** The SDK's source was copied, but not its dependencies.
  The image now installs the SDK's dependencies before building the demo.
- **A key baked into the demo image.** `.dockerignore` excluded `.env` but not `.env.local`, so a key from an earlier project
  went into the image, and the page showed that project's old variants. The ignore rules now exclude every `.env` file except
  `.env.example`, and the image was rebuilt with no cache.
- **Shell quoting.** Apostrophes in a `node -e` script again broke the shell. Scripts that contain prose now go through files.

### Done when

1. `docker compose up --build` starts every service. The migration exits 0, the API reports healthy, and the dashboard,
   demo and worker start (checked).
2. Toggling a flag changes the demo page within about a second (checked: the page changed to "Old checkout" at the time of the
   API call, with the socket live).
3. A stranger can clone and run it (checked in this checkout: the only input is `JWT_SECRET` in `.env`).
4. **Not done:** publishing `flagship-feature-flags` 0.1.0 to npm, and recording the demo video. Publishing needs the owner's go-ahead,
   and the video needs a person to record it.

### Verification performed

- Server: 38 tests pass (31 unit and 7 integration). SDK: 17 unit tests pass, plus the integration test against the containers.
- Client: lint shows the one known Phase 1 warning, and the build passes.
- Browser: the demo accepts a pasted key, shows the flags with the socket live, and updates within about a second of a toggle.
- Load test: see the table above.

### Known gaps

- The demo video and the npm publish are not done.
- The load test ran on one laptop with the load generator on the same machine. A separate machine would give better numbers.
- Under Docker, all dashboard users share the nginx address, which the API trusts through `TRUST_PROXY`. A second proxy in front
  of nginx would need `TRUST_PROXY=2`.
- The sign-in limit still counts every attempt from one IP, so the integration tests and the demo setup can reach it on one machine.

### Interview answers

- **Why test against the real database?** The bugs in this project were in the joins between parts: the cache refresh, the key
  lookup, the audit write in the same transaction. A mock would have passed and missed them.
- **Why not put the SDK key in the demo's build?** A key in an image is a secret in the image, and it ties the demo to one
  project. Pasting it in the browser keeps the image safe to share.
- **What does the load test prove, and what does it not?** It shows one process on one laptop sustaining about 2,000 requests
  per second with p95 under 6 ms. It doesn't show how the service behaves on several instances or under a real network.

## Design refresh (dashboard visuals)

### What it is

Every feature already worked, but the dashboard looked unfinished: dark only, small cramped text, the same flat panel on every
page, and a create-flag form made of five squeezed inputs. This pass changes how it looks and is laid out. It does not change
what the API does, and no server code changed.

### How it was decided

Before changing anything I looked at the old screens and read current guidance on dashboard design. The points that shaped it:

- Developer tools (Linear, Vercel, Stripe) use **one accent colour**, and use green, amber and red only to carry meaning.
- Hierarchy comes from **type weight and spacing**, not from boxes around everything.
- Tools used all day support light and dark themes, and keep tables dense with the main control (the toggle) inline.
- Feature-flag tools show a flag list with an inline on/off switch per row, and keep configuration on a separate page.

### What was built

- **Design tokens** (`client/src/index.css`): every colour is a CSS variable with a light and a dark value, and Tailwind reads them
  through `@theme inline`. Changing the look of the whole app means changing those variables. Inter is bundled with the app
  (`@fontsource-variable/inter`), so it works offline and inside Docker.
- **Component classes** in the same file: `.btn`, `.input`, `.select`, `.card`, `.table`, `.badge`, `.seg` (the segmented
  dev / staging / prod switch), `.alert`, `.skeleton`. Pages use these names instead of repeating long class strings.
- **UI kit** (`components/ui.jsx`): icons, page header, section, empty state, loading skeleton, toggle, copy button, segmented
  control. These replaced about a dozen copies of the same markup.
- **App shell** (`components/Shell.jsx`): a left sidebar replaces the top bar and the tab row. It shows the project's sections
  while you are inside a project. On phones it becomes a top bar with a slide-in menu.
- **Pages**: sign-in has a brand panel with a working preview toggle; projects are cards; the overview adds an install and usage
  snippet with a copy button; the flag list has search and per-environment dots; the flag page splits into environment cards,
  targeting, schedules, checks, details and a danger zone; the audit log has coloured action badges and a compact date;
  monitoring has bars per variant and a chart.

### Decisions

- **Plain CSS variables, not a component library.** The app has about a dozen screens. A library would add a dependency and a
  second styling system for little gain, and the tokens give the same theming.
- **Colour means something.** The accent is used for actions and selection. Green means on or success, amber a warning, red
  danger. The three environment dots (blue, amber, green) only identify the environment.
- **No page-transition animation.** A first version faded pages in. In a background browser tab the fade never finished and the
  page stayed dim, so it was removed. A dim page is worse than no animation.

### Problems found and fixed

- **Toggles pushed off screen on phones.** The Environments column made the table wider than the screen. The column is now hidden
  on narrow screens, and small environment dots appear under each flag name instead.
- **Audit table hid the Restore button.** Long dates and emails made the table scroll sideways. Dates are now compact, with
  the full time on hover, and emails are truncated.
- **Raw action names.** Segment entries showed `segment.created`. They now have readable labels.
- **A single monitoring bar filled the whole chart.** Bars now have a maximum width.

### Done when

1. Every page uses the new look in light and dark (checked in the browser).
2. The flag list, flag editor, audit log, monitoring, segments, sign-in and projects pages work at phone width (checked for the
   flag list, the flag editor, the menu and sign-in).
3. Lint shows the one known warning, the build passes, and the Docker image builds with the new font package.

### Known gaps

- The browser checks used one seeded project. Screens with long names, many flags or many audit entries were not stress tested.
- Contrast was checked by eye and by choosing values, not with an automated checker.
- There is no keyboard-shortcut or command-palette layer.

### Interview answers

- **How do you theme an app without a component library?** Define colours as CSS variables with a light and a dark set, expose
  them to the utility framework, and write pages against the names. Switching theme only swaps the variable values.
- **Why a sidebar?** A project has five sections. A sidebar keeps them in view and frees the page for content, and it
  collapses to a menu on phones.
- **What did you do for accessibility?** Buttons and inputs have visible focus rings, icon buttons have labels, the toggle is a
  real `role="switch"`, form fields have labels, and motion respects the reduced-motion setting.

<!-- Later phases are added below in the same format as Phase 0. -->
