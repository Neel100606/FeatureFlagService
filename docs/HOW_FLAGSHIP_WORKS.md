# How Flagship Works: a complete walkthrough

This document explains the whole project from the beginning. It assumes you know only the basics of web development: what a website is, what a browser does, and what a database is. Every idea is introduced before it is used, and most ideas come with an example.

Read it from start to finish once. After that you can use it as a reference: each section is self-contained enough to read on its own.

---

## Part 0: The basics you need first

### 0.1 What is a feature flag?

A **feature flag** is a switch in your code. It lets you turn a feature on or off without deploying new code.

Imagine a shop website with a new checkout page. You are not sure it works, so you want to show it only to a few customers. Without a feature flag you would have to release it to everyone or to no one. With a feature flag, the code looks like this:

```js
if (flags.isEnabled("new-checkout", user)) {
  showNewCheckout();
} else {
  showOldCheckout();
}
```

The question `isEnabled("new-checkout", user)` gets its answer from somewhere else. That somewhere else is what Flagship is.

Flagship answers questions like:
- Is `new-checkout` on or off?
- Which version of a button colour should this user see?
- What happens to this user if I turn the feature off right now?

### 0.2 Client and server

- A **client** asks for something. A web browser is a client. So is a program running on your laptop.
- A **server** answers. It is a program that waits for requests and sends responses.

When you type a website address and press Enter, your browser (the client) sends a request to a server. The server sends back a response, usually HTML, JSON or an image.

In Flagship there are several clients and servers:
- The **dashboard** is a web page (a client) that you use to manage flags.
- The **API** is a server that the dashboard talks to.
- The **SDK** is a small library that runs inside your website or app (also a client). It asks the API for the flag rules.

### 0.3 HTTP, requests and responses

HTTP is the language clients and servers use to talk. A request has:
- a **method**: `GET` (read), `POST` (create), `PUT` (replace), `PATCH` (change part), `DELETE` (remove)
- a **path**: for example `/api/projects`
- **headers**: extra information, such as `Authorization: Bearer ...`
- sometimes a **body**: the data you send, usually JSON

A response has a **status code**:
- `200` OK
- `201` Created
- `202` Accepted (received, will be processed)
- `400` Bad request (your data is wrong)
- `401` Unauthorized (who are you?)
- `404` Not found (or not yours, see section 2.4)
- `409` Conflict (the request clashes with the current state)
- `429` Too many requests
- `500` Something broke on the server

Example request:

```http
PUT /api/projects/9f2.../flags/4ab.../environments/c71...
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...

{ "enabled": true }
```

Example response:

```json
{ "state": { "enabled": true, "version": 16 } }
```

### 0.4 JSON

JSON is a text format for data. It is made of objects `{ "key": value }`, arrays `[ ... ]`, strings, numbers, `true`/`false` and `null`. Almost every request and response in Flagship is JSON.

### 0.5 Databases, tables and rows

A **database** stores data permanently. Flagship uses **PostgreSQL**, a database organised in **tables**. A table is like a spreadsheet: each column is a field, and each row is one record.

Example `users` table:

| id | email | password_hash |
|---|---|---|
| 1 | ada@example.com | $2b$12$... |
| 2 | sam@example.com | $2b$12$... |

A **foreign key** links one table to another. For example, `projects.owner_id` points at `users.id`, meaning "this project belongs to that user".

A **transaction** groups several database changes so they either all happen or none does. If one step fails, everything is rolled back. Example: when a flag changes, the flag's new state and its audit record are written in one transaction, so you can never have a change without its record.

### 0.6 Redis: a fast temporary store

**Redis** is a very fast store that keeps data in memory (RAM), not on disk first. It is good for things that are needed quickly and can be rebuilt if lost. It holds data as keys with values, and can also hold lists, hashes (a key with many fields), counters and channels for messages.

In Flagship, Redis is used for seven specific jobs, listed in section 1.2. It is **not** the source of truth for users, flags or audit logs. Those live in PostgreSQL.

### 0.7 Hashing and SHA-256

A **hash function** takes any input and produces a fixed-length fingerprint. **SHA-256** is one such function. It always produces 32 bytes (shown as 64 hexadecimal characters).

Examples:

```
SHA-256("hello")  = 2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824
SHA-256("hello!") = ce06092fb948d9ffac7d1a376e404b26b7575bcc11ee05a6119473be1f1b0e6e
```

Three properties matter here:
1. **Same input, same output, always.** Anyone can recompute it.
2. **Tiny change, totally different output.** Adding `!` changed the whole fingerprint.
3. **One way only.** You cannot get `hello` back from the fingerprint. Given the fingerprint, you can only guess inputs and check.

Flagship uses SHA-256 for three things: storing SDK keys and refresh tokens safely (section 2.3 and 2.5), choosing a user's rollout bucket (section 4), and nothing else.

### 0.8 Tokens, cookies and why they exist

HTTP does not remember who you are between requests. Each request is independent. So after you log in, the server gives you a **token**, a proof of identity, and your browser sends it back with each request.

Two ways to send a token:
- **In a header**: `Authorization: Bearer <token>`. JavaScript can read it and attach it to requests.
- **In a cookie**: a small piece of data the browser stores and sends automatically to the matching website. A cookie marked **httpOnly** cannot be read by JavaScript, which protects it from a malicious script on the page.

Flagship uses both, for two different tokens (section 2).

### 0.9 WebSockets and Socket.IO

Normally the client asks and the server answers. The server cannot speak first. A **WebSocket** is a connection that stays open in both directions, so the server can push a message at any time.

**Socket.IO** is a library that makes WebSockets easier to use. It also falls back to other methods when WebSockets are blocked, and it reconnects automatically. In Flagship, the SDK keeps a Socket.IO connection open so the server can say "a flag changed, reload your rules".

### 0.10 Queues and background jobs

Some work should not happen while a user waits, for example turning a flag on at midnight. A **job queue** stores a job and runs it later, in another process, called a **worker**. **BullMQ** is the library that does this in Flagship, and it stores its queue in Redis.

### 0.11 Containers (Docker)

A **container** is a packaged program with everything it needs, so it runs the same everywhere. **Docker** runs containers. **Docker Compose** starts several containers together from one file (`docker-compose.yml`). Flagship runs its database, cache, API, worker, dashboard and demo this way.

### 0.12 Environment variables and `.env`

An **environment variable** is a named setting passed to a program from outside, such as `DATABASE_URL=postgres://...`. The file `.env` lists these settings for local use. It is kept out of Git, because it contains secrets.

### 0.13 Tests

- **Unit test**: checks one small function on its own.
- **Integration test**: checks several parts working together, here the API with a real database and Redis.
- **End-to-end test**: checks the whole system from the outside.
- **Load test**: sends many requests to see how the system behaves under pressure.

---

## Part 1: The architecture, in one picture

```
                     ┌──────────────────────────────┐
                     │        Dashboard (React)      │   you manage flags here
                     └──────────────┬───────────────┘
                                    │ HTTP, JSON, cookies
                                    ▼
┌──────────┐   HTTP JSON    ┌──────────────────┐     SQL      ┌────────────────┐
│ Your app │ ─────────────▶ │   API (Express)   │ ───────────▶ │  PostgreSQL     │
│  + SDK   │ ◀───────────── │                   │ ◀─────────── │  (permanent)    │
└────┬─────┘  rules, counts └────────┬──────────┘              └────────────────┘
     │                               │  ▲
     │ Socket.IO                     │  │ Redis
     │ "flag changed"                ▼  │
     │                      ┌────────────────────┐
     └──────────────────────│  Redis (temporary)  │
                            └────────┬───────────┘
                                     │ jobs and counts
                                     ▼
                            ┌──────────────────┐
                            │ Worker (BullMQ)   │  scheduled changes, saving counts,
                            │ separate process  │  cleaning up old tokens
                            └──────────────────┘
```

### 1.1 The parts and their jobs

| Part | Written in | What it does |
|---|---|---|
| Dashboard (`client/`) | React, Tailwind, Vite | The pages you click through |
| API (`server/`) | Express 5 | Answers every request from the dashboard and the SDK |
| Database | PostgreSQL 17 | Stores everything permanently |
| Redis | Redis 7 | Seven temporary jobs (section 1.2) |
| Worker (`server/src/workers/`) | BullMQ | Background jobs in their own process |
| Real-time | Socket.IO | Pushes "flag changed" to SDKs |
| SDK (`sdk/`) | JavaScript | Decides flags inside your app |
| Demo (`demo-app/`) | Vite | A small page that uses the SDK |
| Tests | `node:test` | Check that things work |
| Load test (`load-test/`) | k6 | Measures how many requests the API can take |
| Packaging | Docker, nginx | Runs everything with one command |
| CI | GitHub Actions | Runs the tests on every push |

### 1.2 What Redis does, and what it does not do

**Redis is used for these seven tasks, and only these:**

1. **Flag cache.** Stores each environment's full flag rules so the API doesn't rebuild them from the database on every SDK request. (Section 5.)
2. **Change messages.** A channel called `flags:changed`. When a flag changes, the API publishes a message there, and every API instance hears it. (Section 6.3.)
3. **Live evaluation buckets.** Counts for the last few minutes, used by the live monitoring view. (Section 9.1.)
4. **Pending evaluation counts.** A hash where counts from SDKs wait until the worker saves them to the database. (Section 8.3.)
5. **Rate-limit counters.** How many sign-in attempts an IP or an email has made recently. (Section 10.)
6. **Job queue storage.** BullMQ stores its delayed and repeating jobs in Redis. (Section 7.)
7. **Mid-flush claims.** When the worker saves counts, it temporarily moves the pending hash aside under a new name, so new counts can keep arriving. (Section 8.4.)

**Redis is not used for:** users, passwords, sessions, refresh tokens, projects, SDK keys, flags, rules, audit logs or scheduled changes. Those live in PostgreSQL. If Redis were wiped, you would lose cached data and queued jobs, but never a flag, user or audit record. (The job queue is the one thing that matters here: a wiped queue means a scheduled change would not fire. The schedule row still exists in PostgreSQL, so it could be re-queued. See the limitations at the end.)

---

## Part 2: Accounts, passwords and tokens

This is the first thing a user meets: sign-up and login.

### 2.1 Sign-up, step by step

When you press "Sign up" in the dashboard:

1. **The browser sends the request.** `POST /api/auth/signup` with the body `{ "email": "ada@example.com", "password": "correct-horse-9" }`.
2. **The API checks the data.** It uses **zod**, a validation library, to check the email format and that the password is between 8 and 72 characters. If something is wrong it returns `400` with a message like "Password must be at least 8 characters". Zod also trims spaces and lowercases the email, so `Ada@Example.com ` and `ada@example.com` are the same account.
3. **The password is hashed.** The API runs **bcrypt** with a cost factor of 12. The result looks like `$2b$12$KIX...`. You can never get the password back from this. It is also deliberately slow, so guessing millions of passwords would take far too long. The slowness is tunable: the cost factor of 12 can be raised as computers get faster.
4. **The user row is inserted.** `INSERT INTO users (email, password_hash) ...`. The plain password is never stored.
5. **A session starts** (section 2.2): the API returns an access token and sets a refresh cookie.

**Why bcrypt and not SHA-256 for passwords?** SHA-256 is designed to be fast. A computer can try billions of SHA-256 guesses a second. bcrypt is designed to be slow, and its cost can be raised as computers get faster. Passwords need slow hashing; SDK keys (section 3) can use fast hashing because they are long random strings that cannot be guessed.

### 2.2 Two kinds of token: the access token and the refresh token

Think of a hotel:
- The **access token** is the key card to your room. It opens doors for 15 minutes and then stops working. If someone steals it, it stops being useful soon.
- The **refresh token** is your passport. You use it at the front desk to get a new key card. It lasts longer, and the hotel can cancel it.

**The access token in detail**

- It is a **JWT** (JSON Web Token): three parts separated by dots, `header.payload.signature`.
- The **payload** holds `{ "sub": "<user id>", "iat": <issued at>, "exp": <expires at> }`. It contains the user id and the times, and nothing secret. Anyone can read a JWT's payload by decoding it, which is why it must not hold passwords.
- The **signature** is made with a secret only the server knows (`JWT_SECRET`). If anyone changes the payload, the signature stops matching, and the server rejects the token.
- It expires after `ACCESS_TOKEN_TTL`, which defaults to **15 minutes**.
- The dashboard keeps it **in memory only**, not in `localStorage`. If someone injects a script into the page, it can still read memory, but the token disappears when the page closes, and it expires quickly.

Example of a JWT payload:

```json
{ "sub": "9f2c8a1e-...", "iat": 1765290000, "exp": 1765290900 }
```

`exp` is 900 seconds (15 minutes) after `iat`.

**Every protected request** sends the access token:

```http
GET /api/projects
Authorization: Bearer eyJhbGciOi...
```

The server's `requireAuth` middleware checks the signature and expiry, reads `sub`, and attaches the user id to the request. From then on, the route knows who is asking.

**The refresh token in detail**

- It is **32 random bytes**, encoded as text (about 43 characters). For example `q7Xp2...`. It is random, not derived from anything, so it cannot be guessed.
- It lasts `REFRESH_TOKEN_DAYS`, which defaults to **7 days**.
- It goes into a **cookie** named `refresh_token`, with these settings:
  - `httpOnly`: JavaScript can't read it.
  - `sameSite: lax`: the browser doesn't send it on most cross-site requests, which blocks many forgery attacks.
  - `path: /api/auth`: the browser sends it only to the authentication routes, not to every request.
  - `secure`: only over HTTPS, in production.
- **The database never stores the refresh token itself.** It stores `SHA-256(refresh token)`.

Why store a hash? If someone steals your database, they get fingerprints, not usable tokens. To check a token, the server hashes the token it received and compares the result with the stored fingerprint. The same input always gives the same fingerprint, so the check works.

### 2.3 Refresh: getting a new access token

When the access token expires, the next request fails with `401`. The dashboard then does this:

1. It calls `POST /api/auth/refresh`. The browser automatically sends the refresh cookie.
2. The server takes the cookie, hashes it, and looks up the hash in `refresh_tokens`.
3. It checks the row: is it revoked? Is it expired?
4. If it is fine, the server **rotates** it:
   - It marks the old row as revoked (`revoked_at = now()`).
   - It creates a new random token and a new row.
   - It sends the new token back in a new cookie.
   - It sends a new access token in the response body.
5. The dashboard retries the original request with the new access token.

Several requests may fail with `401` at once. The dashboard makes sure only **one** refresh runs at a time, so two refreshes don't fight over the same token.

### 2.4 Reuse detection: catching a stolen refresh token

Suppose an attacker steals your refresh token. They use it to get a new access token, and rotation revokes the old one. Now you try to refresh with your old copy, which is revoked. The server sees a **revoked** token being used again. That is a sign someone copied it. So the server:

1. Revokes **every** refresh token that user has.
2. Returns `401 "Session expired"`.

Both you and the attacker are signed out, and you sign in again. The attacker cannot quietly keep a session alive.

**Example timeline:**

| Time | Event |
|---|---|
| 10:00 | You log in. Refresh token `A` is issued. |
| 10:05 | An attacker copies `A`. |
| 10:20 | You refresh. `A` is revoked, `B` is issued to you. |
| 10:25 | The attacker tries `A`. It is revoked, so all tokens (including `B`) are revoked. |
| 10:26 | You are asked to log in again. |

### 2.5 Logout

`POST /api/auth/logout` revokes the refresh token and clears the cookie. The access token still works until it expires, which is at most 15 minutes. That is the trade-off of short-lived access tokens.

### 2.6 Ownership: "a user can only touch their own projects"

This rule is enforced on every route. Every project route begins with a check like this:

```
SELECT ... FROM projects WHERE id = $1 AND owner_id = $2
```

If no row comes back, the route answers **404**, not 403. Why 404? If you answer "you may not look at this", you confirm that the project exists. A 404 says "not found", which reveals nothing. The project tests check this: another user gets 404 for every read and every write.

### 2.7 Sign-in protection

Sign-in is a common target for guessing attacks. Flagship has two limits, both stored in Redis (section 10 explains them in full):
- 50 sign-in or sign-up attempts per IP address every 15 minutes.
- 10 failed sign-ins for one email locks that email for 15 minutes.

---

## Part 3: Projects, environments and SDK keys

### 3.1 What a project is

A **project** is one product or website you are building flags for. Example: "Shop website". It belongs to one user.

### 3.2 The three environments

Every project gets three **environments**: `dev`, `staging` and `prod`. An environment is a separate copy of the flag settings. Turning `new-checkout` on in `dev` does nothing to `prod`.

Typical use: you turn a feature on for your own testing in dev, then in staging, and finally in prod.

### 3.3 SDK keys: what they are and why they exist

Your website needs to ask Flagship for its rules. But that request must say **which environment** it wants. An **SDK key** is that identifier. Each environment has one key.

Example:

```
fs_dev_TUTXwRRoJLuBN1Szg8xd0P_fD6TGRmWO
```

- `fs_` marks it as a Flagship key.
- `dev_` says which environment.
- The rest is 24 random bytes encoded as text.

**Why it is safe to put in a website.** The SDK key only reads the rules of one environment. It cannot change flags, read other projects or read user data. Even so, treat it as a secret: anyone with it can read your rules. (Section 5.3 explains why targeting rules are visible to the SDK.)

### 3.4 How a key is created and stored

When you create a project:

1. The server generates three keys with `randomBytes`, one per environment. Each is `fs_<env>_<random>`.
2. For each key it computes `hash = SHA-256(key)`.
3. It stores in the `environments` table: the **hash**, and the first 12 characters as a visible **prefix** (for example `fs_dev_TUTXw`), so you can tell keys apart in the dashboard.
4. It returns the **full key once**, in the response. After that, the full key is never shown again.

The table holds `sdk_key_hash` and `sdk_key_prefix`. It does not hold the key.

**Why this design?** It works like a password. If the database leaks, the hashes can't be used to call the API. If you lose a key, you rotate it: a new key is generated, its hash replaces the old one, and the old key stops working immediately.

### 3.5 How an SDK key is checked

When an SDK sends `Authorization: Bearer fs_dev_...`:

1. The middleware `requireSdkKey` reads the header.
2. It computes `SHA-256` of the key it received.
3. It looks up `environments` where `sdk_key_hash` equals that hash.
4. If a row is found, the request is for that environment. If not, the answer is `401 Invalid or missing SDK key`.

This is a fast check: one SHA-256 and one indexed lookup. There is no bcrypt here, because SDK keys are long random strings, not passwords a person chose.

---

## Part 4: Flags, environments and the audit log

### 4.1 Creating a flag

A **flag** has:
- a **key**: a short, unique name such as `new-checkout`. Lowercase letters, numbers and dashes only.
- a **name** for people: "New checkout".
- a **kind**: `boolean` (on or off) or `multivariate` (several named variants, for example `control` and `blue`).
- a list of **variants**. A boolean flag has `on` and `off`. A multivariate flag has the keys you give, at least two.

When a flag is created, it is created in **every environment**, starting **off**. Each environment gets its own row in `flag_states`.

### 4.2 The database tables for flags

**`flags`** (one row per flag):

| id | project_id | key | name | kind | variants |
|---|---|---|---|---|---|
| `4ab...` | `9f2...` | `new-checkout` | New checkout | boolean | `[{"key":"on","value":true},{"key":"off","value":false}]` |

**`flag_states`** (one row per flag per environment):

| flag_id | environment_id | enabled | version | off_variant | rules | fallthrough |
|---|---|---|---|---|---|---|
| `4ab...` | `dev-id` | true | 16 | `off` | `[...]` | `{"on":100}` |
| `4ab...` | `prod-id` | false | 1 | `off` | `[]` | `{"off":100}` |

The meaning of each column:
- `enabled`: is the flag switched on in this environment?
- `version`: goes up by one on every change. It helps you see how many times a flag has changed.
- `off_variant`: which variant users get while the flag is off.
- `rules`: targeting rules (section 5).
- `fallthrough`: the default split, for users no rule matched (section 5.4).

**Why two tables?** A flag exists once, but its settings differ by environment. Keeping the environment settings in their own rows keeps the two concepts separate.

### 4.3 Toggling a flag: a full example

You press the switch for `new-checkout` in `dev`.

1. The dashboard sends `PUT /api/projects/9f2.../flags/4ab.../environments/dev-id` with `{ "enabled": true }` and your access token.
2. `requireAuth` confirms who you are.
3. zod checks that `enabled` is a real true or false.
4. The service opens a **transaction**:
   - It checks that you own the project (section 2.6).
   - It reads the current state, with `FOR UPDATE`. That locks the row, so two people toggling at the same instant take turns instead of corrupting each other's work.
   - It updates `flag_states`: `enabled = true`, `version = version + 1`.
   - It writes an audit entry (section 4.4).
   - It commits.
5. After the commit, the API **deletes** the Redis cache entry for `dev` (section 5.5).
6. The API publishes `flags:changed` with the environment id (section 6.3).
7. The response goes back: `{ "state": { "enabled": true, "version": 16 } }`.

Steps 5 and 6 happen after the commit, so no other request can ever see the cache refreshed before the database change is saved.

### 4.4 The audit log: who did what, and what it was before

An **audit log** is a record of every change, kept so you can answer "who turned this off, and when?"

Each entry in `audit_logs` has:
- `project_id`: which project.
- `user_id`: who made the change.
- `action`: what happened, such as `flag.toggled`, `flag.targeting_updated`, `flag.killed`, `flag.scheduled` or `flag.rolled_back`.
- `flag_key` and `environment_name`.
- `before` and `after`: JSON snapshots of the state before and after the change.
- `created_at`.

Example entry for the toggle above:

```json
{
  "action": "flag.toggled",
  "flag_key": "new-checkout",
  "environment_name": "dev",
  "before": { "enabled": false, "version": 15, "offVariant": "off", "rules": [], "fallthrough": { "off": 100 } },
  "after":  { "enabled": true,  "version": 16, "offVariant": "off", "rules": [], "fallthrough": { "off": 100 } },
  "created_at": "2026-12-09T16:50:44Z",
  "user_email": "ada@example.com"
}
```

**Why both `before` and `after`?** Because "who changed it" is only half the story. The before-and-after pair shows exactly what changed, and it is what rollback needs (section 9.3).

**Why in the same transaction?** If the audit write failed after the change was saved, you would have an unexplained change. Putting them in one transaction means both happen or neither does.

**Why can't you delete audit entries?** The API has no route that deletes them. The audit log is only ever added to.

---

## Part 5: How a flag decides, and the rule engine

### 5.1 The question a flag must answer

For one user, the question is: **which variant does this user get?** For a boolean flag, the variants are `on` and `off`, so the question becomes "on or off?".

### 5.2 The rules of the game, in order

The evaluator (the code that answers the question) follows these steps, in order:

1. **Is the flag enabled in this environment?** If not, the user gets the **off variant**. Done.
2. **Check the rules, from top to bottom.** The first rule whose conditions all match gives the user its variant. Done.
3. **If no rule matched,** use the **fallthrough**: the default split, for example 70% `control`, 30% `blue`. The user's bucket decides which variant they get.

Example flag with two rules:

```json
{
  "enabled": true,
  "offVariant": "off",
  "rules": [
    {
      "id": "staff",
      "conditions": [{ "attribute": "email", "operator": "endsWith", "value": "@ourcompany.com" }],
      "serve": { "variant": "on" }
    },
    {
      "id": "enterprise",
      "conditions": [{ "attribute": "plan", "operator": "eq", "value": "enterprise" }],
      "serve": { "variant": "on" }
    }
  ],
  "fallthrough": { "on": 10, "off": 90 }
}
```

| User | Attributes | What happens | Result |
|---|---|---|---|
| Ada | `email: ada@ourcompany.com` | Rule `staff` matches | `on` |
| Sam | `plan: enterprise` | Rule `enterprise` matches | `on` |
| Lee | `plan: free` | No rule matches; fallthrough, bucket 47 | `off` |
| Kim | `plan: free` | No rule matches; fallthrough, bucket 3 | `on` |

Lee and Kim had no rule match, so the rollout decided. The rollout uses a bucket (section 5.4), which is why the result is the same every time for each of them.

### 5.3 Conditions: what a rule can check

A **condition** compares one user attribute with a value. Every operator is defined in the validation schema (`server/src/lib/targeting.js`):

| Operator | Works with | Example | Meaning |
|---|---|---|---|
| `eq` | text, number, true/false | `plan eq "enterprise"` | equals |
| `neq` | text, number, true/false | `plan neq "free"` | does not equal |
| `in` | text, number | `country in ["NZ","AU"]` | is one of the list (up to 50 items) |
| `notIn` | text, number | `country notIn ["US"]` | is not one of the list |
| `contains` | text | `email contains "shop"` | includes the text |
| `endsWith` | text | `email endsWith "@ourcompany.com"` | ends with the text |
| `gt`, `gte`, `lt`, `lte` | numbers | `age gte 18` | greater than, greater than or equal, and so on |

A **rule** can have several conditions. All of them must match. Up to 25 rules per flag.

**Segments.** A **segment** is a named group of conditions, saved once and reused. For example `beta-testers` could be "`email endsWith @ourcompany.com` AND `signupYear gte 2025`". A rule can then say "is in segment `beta-testers`". This saves you copying the same conditions into every flag.

**Important: rules are visible to the SDK.** The SDK downloads the whole ruleset to make local decisions. So a rule like `country in ["NZ"]` is visible to anyone who inspects the page. That is why rules must never contain secrets. Put secret logic on the server.

### 5.4 Percentage rollouts: the bucket

The fallthrough is a **rollout**: a split like "10% on, 90% off". To keep it fair and stable, Flagship gives every user a **bucket** from 0 to 99.

**How the bucket is calculated, step by step:**

1. Join the flag key and user id with a colon: `"new-checkout:user-42"`.
2. Compute the SHA-256 of that text. The result is 32 bytes, for example `a3f1 9c2e 7b...`.
3. Take the first 4 bytes and read them as one big number (about 2.7 billion for the example below).
4. Take that number modulo 100 (the remainder after dividing by 100). That is the bucket.

Example (the digest is illustrative, the steps are exact):

```
input:   "new-checkout:user-42"
sha-256: a3 f1 9c 2e ...          (first 4 bytes)
as one number: 0xA3F19C2E         (about 2.7 billion)
bucket: that number % 100 = 47    (illustrative result)
```

**Assigning variants from buckets.** The variants are listed in order, each with a weight. For `{ "on": 10, "off": 90 }`:
- `on` owns buckets 0 to 9 (10 buckets).
- `off` owns buckets 10 to 99 (90 buckets).

User bucket 47 is in `off`. User bucket 3 is in `on`.

**Why it is stable.** The bucket depends only on the flag key and the user id. It doesn't depend on time, on the server, or on which SDK asks. Raising `on` from 10 to 20 gives `on` buckets 0 to 19. Users in buckets 0 to 9 stay `on`, and new users in 10 to 19 join. Nobody who was on gets switched off. That is the property you want from a gradual rollout.

**Why include the flag key?** Without it, user 47 would be in bucket 47 for every flag. The same users would always be in the first 10% of every rollout. Including the flag key spreads the users differently for each flag.

**The same code runs in two places.** The bucket function exists on the server (`server/src/evaluator/`) and in the SDK (`sdk/src/evaluator/`). Their outputs must match exactly, so a test checks that the two copies agree. The SDK's copy is needed because a browser cannot run Node's `crypto` module, so the SHA-256 there is written in plain JavaScript (`sha256.js`).

### 5.5 The evaluator in code

The decision is a short function in the SDK, roughly:

```js
function decide(flag, segments, user) {
  if (!flag.enabled) return { variant: flag.offVariant, reason: "off" };

  for (const rule of flag.rules) {
    if (rule.conditions.every((c) => matches(c, user, segments))) {
      return { variant: rule.serve.variant, reason: `rule ${rule.id}` };
    }
  }

  const bucket = bucketFor(flag.key, user.userId);   // 0..99
  return { variant: chooseVariant(flag.fallthrough, bucket), reason: "rollout" };
}
```

Each piece is a small, testable function. The tests check that:
- the same user always gets the same answer,
- a 0% rollout gives nobody the variant and 100% gives everybody,
- a missing attribute doesn't crash the evaluator,
- the server and the SDK agree.

### 5.6 The cache: keeping rules close to the SDK

When an SDK asks for its rules (`GET /sdk/flags`), the API must answer with the whole environment: every flag's state, rules and rollout, plus the segments. Building that from the database means several joins. Doing it for every SDK request would be slow.

So the API uses a **cache**, stored in Redis:

- **Read.** On a request, the API first looks for the environment's key in Redis. If it is there, it returns it. If not, it builds the config from PostgreSQL, stores it in Redis with a 1-hour expiry, and returns it.
- **Write.** When anything changes in that environment, the API **deletes** the Redis entry. The next read rebuilds it. This pattern is called **cache-aside with delete-on-write**.
- **Safety net.** The 1-hour expiry means that even if a delete is missed, the stale copy goes away within an hour.

**Why delete instead of update?** If two changes happened close together, two writers could store values in the wrong order and leave the old one in the cache. Deleting is simpler: the next read always rebuilds from the database, which is the source of truth.

**What the SDK receives** (a shortened example):

```json
{
  "environmentId": "c71...",
  "segments": {
    "beta-testers": [{ "attribute": "email", "operator": "endsWith", "value": "@ourcompany.com" }]
  },
  "flags": {
    "new-checkout": {
      "enabled": true,
      "version": 16,
      "offVariant": "off",
      "variants": [{ "key": "on" }, { "key": "off" }],
      "rules": [],
      "fallthrough": { "on": 100 }
    }
  }
}
```

The response is marked `Cache-Control: no-store`, so a browser doesn't keep its own copy. Freshness is handled by Flagship's own cache and the realtime updates, not by the browser.

### 5.7 Previewing a decision in the dashboard

The "Preview a user" box calls `POST .../evaluate` with a user id and attributes. The server runs the same rules and returns the variant and the reason. This lets you check your rules before real users see them.

---

## Part 6: The SDK and real-time updates

### 6.1 What the SDK is

The SDK is a small JavaScript package (`sdk/`), published on npm as `flagship-feature-flags`. You install it in your website or app. It:
1. downloads the environment's rules once,
2. keeps them in memory,
3. makes every flag decision locally,
4. listens for changes,
5. sends back counts of how often each variant was served.

### 6.2 Using the SDK: a complete example

```js
import { FlagshipClient } from "flagship-feature-flags";

const flags = new FlagshipClient({
  sdkKey: "fs_dev_TUTXwRRoJLuBN1Szg8xd0P_fD6TGRmWO",
  baseUrl: "https://your-api.example.com",
  onChange: () => render(),      // called when the rules reload
});

await flags.ready();             // wait for the first download

const user = { userId: "user-42", attributes: { plan: "free" } };

if (flags.isEnabled("new-checkout", user)) {
  showNewCheckout();
} else {
  showOldCheckout();
}

const color = flags.getValue("button-color", user, "grey");   // "blue" or "grey"
```

- `ready()` returns a promise that resolves after the first download.
- `isEnabled` returns `true` or `false`.
- `variant` returns a variant key such as `control`.
- `getValue` returns the variant's value, which you can set to anything, for example a colour name.
- `explain` returns the full decision with its reason, for debugging. It does not count as a served decision.
- `status` tells you `starting`, `live`, `polling` or `closed`.

### 6.3 How a change reaches the SDK, second by second

Here is what happens when someone turns `new-checkout` off in the dashboard:

| Time | Who | What happens |
|---|---|---|
| 0.00 s | Dashboard | Sends `PUT` to the API |
| 0.02 s | API | Updates PostgreSQL, writes the audit entry, commits |
| 0.03 s | API | Deletes the Redis cache for that environment |
| 0.04 s | API | Publishes `flags:changed` with the environment id on Redis |
| 0.05 s | Redis | Delivers the message to every API instance that listens |
| 0.06 s | Each API | Sends a `flags:changed` event to the sockets in that environment's room |
| 0.10 s | SDK | Receives the event and downloads the rules again |
| 0.15 s | SDK | Its next `isEnabled` call returns `false` |

**Rooms.** Socket.IO lets the server group connections into **rooms**. Each SDK joins the room for its environment (for example `env:dev-id`). A change in `dev` is sent only to SDKs in the `dev` room, not to `prod`.

**Why Redis in the middle?** If Flagship ran on several API servers, a change made through server A would only reach SDKs connected to server A. By publishing on Redis, every server hears the message and forwards it to its own sockets. Redis here works as a **pub/sub channel**: one publisher, many subscribers, no storage.

### 6.4 Polling: the safety net

Sockets can drop: a laptop sleeps, Wi-Fi changes, a firewall blocks WebSockets. The SDK watches its connection:
- Connected: its `status` is `live`.
- Dropped: its `status` changes to `polling`, and it asks `GET /sdk/flags` every 30 seconds until the socket reconnects.

So a missed message costs at most 30 seconds, and the SDK never stops working.

### 6.5 The SDK keeps working when things fail

- If the API is down at start-up, `ready()` rejects, but the SDK still answers with your defaults (`isEnabled` returns `defaultValue`).
- If a refresh fails, the SDK keeps the **last good copy**. A failed download never clears its rules.
- `lastError` tells you what went wrong.

### 6.6 Counting decisions

Every `isEnabled`, `variant` and `getValue` call adds one to an in-memory count for that flag and variant. The counts are kept in a `Map`:

```
"new-checkout|on"  → 14
"new-checkout|off" → 31
```

Every 10 seconds (or when the page is hidden, or when you call `close()`), the SDK sends the batch to `POST /sdk/evaluations`:

```json
{ "counts": [
  { "flagKey": "new-checkout", "variant": "on",  "count": 14 },
  { "flagKey": "new-checkout", "variant": "off", "count": 31 }
] }
```

A busy page makes a few requests a minute, not one per check. If the send fails, the counts go back into the map for the next try. The map holds at most 1,000 keys, so a runaway page can't fill memory.

---

## Part 7: Scheduling and the kill switch

### 7.1 Why background jobs exist

Some things should happen later, not now:
- "Turn this feature on at 9 am tomorrow."
- "Save the evaluation counts every minute."
- "Delete expired login tokens every day."

None of these should make a user wait, and none should slow down flag checks. So they run in a separate program, the **worker** (`server/src/workers/index.js`), which takes jobs from a queue.

### 7.2 BullMQ and its queue

**BullMQ** is a job queue library that keeps its queue in Redis. The API adds a job; the worker takes it and runs it. Two job types matter here:
- **Delayed job**: runs once, at a set time, for example "apply schedule X in 8 hours".
- **Repeating job**: runs on a fixed interval, for example "every 60 seconds".

**Why does the queue live in Redis?** Redis is fast, and BullMQ is built around it. Jobs are temporary work, so losing them is recoverable: the scheduled change is also stored in PostgreSQL (section 7.3).

### 7.3 Scheduled changes: a complete example

You schedule `new-checkout` to be turned **on** in `prod` at 09:00 tomorrow.

1. **The row is written first.** The API inserts a row in `flag_schedules` with `status = 'pending'`, the target state (`enabled = true`), the environment, the time, and who created it. This row is the **source of truth**.
2. **The job is queued.** The API adds a BullMQ delayed job named `apply-schedule`, with the job id `schedule-<schedule id>` and a delay equal to the time until 09:00. The job carries only the schedule id, not the change itself.
3. **Time passes.** At 09:00, BullMQ moves the job to be worked on. The worker picks it up.
4. **The worker claims the row.** It runs:
   ```sql
   UPDATE flag_schedules SET status = 'done', finished_at = now()
    WHERE id = $1 AND status = 'pending'
   RETURNING *
   ```
   If the update changes no rows, the schedule was already handled or cancelled. The worker stops. If it changes one row, this worker now owns the change.
5. **The change is applied** through the same function the dashboard uses, so the audit entry, the version bump and the cache refresh all happen. Its audit action is `flag.scheduled`.
6. **If applying fails,** the row is marked `failed` with the error text, so the list shows what happened.

**Why claim before applying?** If two workers received the same job, both would try to apply the change. The conditional update lets only one win, so the change happens exactly once.

**Why the job carries only the id?** Suppose someone cancels the schedule after you queued it. If the job held the change, it would still run. Because the job holds only the id, the worker reads the row first, sees it is cancelled, and does nothing.

**Limits.** A schedule can be at most one year ahead. A time in the past gets `400`. A schedule can be cancelled while it is still pending: the row changes to `cancelled` and the job is removed from the queue.

### 7.4 The kill switch

A **kill switch** turns a flag off in one environment immediately. It is for incidents: "the new checkout is breaking payments, stop it now".

It does three things in one transaction:
1. Sets `enabled = false` in that environment.
2. Cancels every **pending** schedule for that flag and environment. Otherwise a scheduled "turn on" at 09:00 could switch the broken feature back on during the incident.
3. Writes an audit entry with action `flag.killed`.

Then the cache is cleared and `flags:changed` is published, so SDKs stop within seconds.

### 7.5 The worker process

The worker runs in its own program so that slow jobs can't slow flag checks. It:
- connects to PostgreSQL and Redis,
- handles `apply-schedule` jobs,
- handles `flush-evaluations` every 60 seconds (section 8),
- handles `prune-refresh-tokens` every 24 hours (section 10.3),
- registers its repeating jobs with `upsertJobScheduler`, which means running the worker twice doesn't create duplicate schedules,
- shuts down cleanly on Ctrl+C or a container stop, closing its connections first.

---

## Part 8: Evaluation counts: from the SDK to the database

### 8.1 Why count at all

Counts answer "how often is each variant actually being served?" That is what the Monitoring tab and the "Checks" section show. It is also what tells you whether a rollout is doing what you expect.

### 8.2 The journey of one count

Think of counts as a relay:

1. **The SDK** counts each decision in memory: `"new-checkout|on" → 14`.
2. **Every 10 seconds** it sends the batch to `POST /sdk/evaluations`. The API checks it: between 1 and 500 entries, each count between 1 and 100,000.
3. **The API** adds each count to a **Redis hash**. A hash is one Redis key holding many fields. The key is `evals:pending`. Each field is a JSON string such as `["c71...", "new-checkout", "on", "2026-12-09T16:50:00Z"]`, which stands for "environment, flag, variant, minute". The API uses `HINCRBY` to add to the field's number. `HINCRBY` is atomic, so two batches arriving at once can't lose counts.
4. **The API also adds to a live bucket** (section 9.1), so the Monitoring tab updates quickly.
5. **Every 60 seconds the worker saves them to PostgreSQL** (section 8.4).

### 8.3 Why not write each count straight to PostgreSQL?

A busy site might check flags thousands of times a second. Writing each one to PostgreSQL would overload it. Redis can take thousands of increments per second in memory, and PostgreSQL then receives one batched write per minute.

### 8.4 Saving the counts: the RENAME trick

The worker must move the pending counts to PostgreSQL without losing counts that arrive while it works. Here is how:

1. **Move the hash aside.** `RENAME evals:pending evals:flushing:<unique id>`. `RENAME` is atomic: in one step, new counts go into a brand-new `evals:pending` and the old counts sit safely under the new name. Nothing is lost, and nothing is counted twice.
2. **Find the batches.** The worker scans for `evals:flushing:*` keys, which also catches batches left over from a crashed run.
3. **Claim each field.** For each field, it renames the field's batch to a `processing` key, so two workers can't process it together. If the key is already gone (another worker got it), it skips.
4. **Read and write.** It reads the claimed hash with `HGETALL`, then writes all rows in one SQL statement:
   ```sql
   INSERT INTO evaluation_counts (environment_id, flag_key, variant, minute, count)
   SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::timestamptz[], $5::bigint[])
   ON CONFLICT (environment_id, flag_key, variant, minute)
   DO UPDATE SET count = evaluation_counts.count + EXCLUDED.count
   ```
   `unnest` turns arrays into rows, so one statement handles many rows. `ON CONFLICT ... DO UPDATE` adds to a row that already exists for that minute.
5. **Delete the processed key.**
6. **If the database write fails,** the claimed key is renamed back, so the next run retries it.

**Known edge case.** If the worker crashes after writing to PostgreSQL but before deleting the claimed key, the next run writes those counts again. The result is over-counting, never loss. A perfect fix would need one transaction spanning Redis and PostgreSQL, which Flagship doesn't attempt.

### 8.5 Why `SCAN` returns arrays

A real bug showed up here. Redis's `SCAN` command returns keys in batches, and the Node client returns each batch as an array. The flush renamed an array instead of a key string, the rename failed, and a silent `catch` hid the failure, so counts quietly stopped being saved. The fix was to flatten the batches and to stop swallowing errors. The lesson: never hide an error that changes data.

### 8.6 The result

The `evaluation_counts` table holds one row per environment, flag, variant and minute. The API's `GET /evaluations` sums these for the last 1 to 168 hours, which feeds the "Checks" section of the dashboard.

---

## Part 9: Monitoring and rollback

### 9.1 Live monitoring: evaluations per second

Monitoring needs numbers from the last few seconds, not last minute's total. So live counts go into **10-second buckets** in Redis:

- Key: `evals:live:<environment id>:<bucket start time>`.
- Field: `["new-checkout","on"]`, value: the count.
- Each bucket expires after 3 minutes, so the memory is freed automatically.

When the dashboard asks for monitoring data, the API reads the last six buckets (one minute), adds them up, and divides by 60. For example, 60 "on" checks in that minute gives `1.0 per second`.

The history graph uses the per-minute totals already saved in PostgreSQL. So the live view is fast and short-term, and the history is slower and long-term.

The dashboard asks again every 5 seconds. Polling is simpler than adding a second socket channel, and 5 seconds is fast enough for this view.

### 9.2 Why audit entries store the full state

Before Phase 6, a toggle stored only `enabled`, and a targeting change stored only the rules. That is not enough to restore anything, because you'd be missing the rest of the state.

From Phase 6 on, every change to a flag in an environment stores a **full snapshot**: `enabled`, `version`, `offVariant`, `rules` and `fallthrough`. A snapshot can be restored on its own, without looking at any earlier entry.

Entries from before Phase 6 hold only part of the state. Restoring from them would mean guessing, so the API refuses them with `409` and the dashboard shows no Restore button for them.

### 9.3 Rollback, step by step

Say you turned a rule on, it caused problems, and you want to go back.

1. You open the audit log and press **Restore** on the entry from before the bad change.
2. The dashboard asks you to confirm.
3. The request `POST /api/projects/:id/audit/:auditId/rollback` runs in a transaction:
   - It checks you own the project.
   - It loads the audit entry and checks it has a full snapshot.
   - It checks the rules still make sense: every segment they use must exist, and every variant they serve must exist on the flag. If a segment was deleted since, the restore is refused with a message saying why. Otherwise the flag would break at check time.
   - It writes the snapshot back into `flag_states` and bumps `version`.
   - It writes a `flag.rolled_back` audit entry that records which entry it restored.
4. The cache is cleared and `flags:changed` is published, so SDKs pick up the restored rules.

**Rollback is itself audited**, so it can be undone too. Rolling back a rollback is just restoring the newer entry.

---

## Part 10: Security and limits

### 10.1 The sign-in rate limits

A **rate limit** stops someone sending too many requests. Flagship uses a **fixed window** counter in Redis:

```
key: rl:auth:<ip address>      value: count     expires: 15 minutes after the first hit
```

Each attempt does `INCR` (add one). The first hit also sets the expiry. If the count goes above 50, the API answers `429 Too many requests` with a `Retry-After: 900` header.

Why per IP? One machine trying thousands of passwords.

### 10.2 The per-email lock

A second limit guards against guessing one account from many machines:

```
key: rl:login-fail:<email>     value: failed attempts
```

- Each **failed** sign-in adds one.
- A **successful** sign-in deletes the key, so a real user is never locked out for long.
- After 10 failures, the email is refused with `429` for 15 minutes, **even with the right password**.

The lock is checked before the password is tested. So a locked account gives no information about whether the password was right.

**Design choice.** If Redis is unreachable, the limits **fail open**: requests are allowed and the error is logged. Otherwise a cache outage would lock every user out of the product.

### 10.3 Cleaning up old refresh tokens

The worker deletes refresh tokens whose expiry has passed, once a day. Revoked tokens that have not yet expired are kept, because reuse detection (section 2.4) needs them. Deleting them early would make a reused token look unknown instead of stolen.

### 10.4 Why the API trusts one proxy

In production the API sits behind nginx, which sits behind the browser's connection. Without help, every request would appear to come from nginx's address, so all users would share one sign-in limit.

nginx adds the real client address to a header called `X-Forwarded-For`. The API is told how many proxies to trust (`TRUST_PROXY`) and reads the real address from that header. nginx overwrites the header itself, so a client cannot fake its address by sending its own copy.

### 10.5 Other security details

- **SQL injection.** Every query uses placeholders (`$1`, `$2`), so user input is never pasted into SQL text.
- **Input checks.** zod validates every body and parameter, and the error handler returns one readable message, never a stack trace. Internal errors are logged on the server only.
- **Project isolation.** Every route checks ownership, and missing or foreign items return 404.
- **Secrets.** Passwords are bcrypt-hashed; SDK keys and refresh tokens are SHA-256-hashed; `.env` files are never copied into Docker images.
- **CORS.** The SDK endpoints allow any origin, because an SDK runs on any website and authenticates with its key, not with cookies. The Socket.IO server also allows any origin, for the same reason. This is a deliberate choice, and the README lists it as a trade-off.

---

## Part 11: Tests, load testing and CI

### 11.1 Unit tests

Unit tests check a small piece on its own. Examples in Flagship:
- the evaluator: same user, same answer, every time; 0% and 100% rollouts; missing attributes,
- the rate calculator: adds buckets and divides by the window,
- the rate limiter: allows up to the limit, then refuses; separate IPs don't interfere; a Redis outage lets requests through.

The limiter tests use **fake** counters, so they run without Redis or a database. That is a useful pattern: pass in the thing that talks to the outside world, and replace it in tests.

Run them with `npm test` in `server/`.

### 11.2 Integration tests

Integration tests run the **real** API on a random local port, against the **real** database and Redis. Each run creates its own user and project, so runs don't interfere.

One test, step by step, to show the idea:
1. Sign up a new user.
2. Create a project and check it has three environments with keys.
3. Create a flag and check it starts off.
4. Call `GET /sdk/flags` with the dev key: the flag is off.
5. Toggle it on, then call `GET /sdk/flags` again: it is on at once, because the cache was cleared.
6. Check the environment staging is still off.

These tests catch bugs that unit tests can't: a cache that isn't cleared, an audit entry that's missing, a key that doesn't match.

### 11.3 SDK integration test

This test starts the SDK against a live server, changes a flag through the API, and checks that the SDK sees the change over its socket within 10 seconds, reports itself as `live`, and sends its counts. It runs only when `FLAGSHIP_URL` is set, so ordinary test runs skip it.

### 11.4 The load test

k6 sends a fixed number of requests per second to `GET /sdk/flags` and measures the response times.

What the numbers mean:
- **Achieved rate**: how many requests per second actually completed.
- **p95 latency**: 95% of requests finished within this time. It is a fairer measure than the average, because a few very slow requests hide in the average.
- **Failed**: the share of requests that failed.

On one laptop, the API sustained about 2,000 requests per second with p95 under 6 ms. At 4,000 per second, it could not keep up: latency rose to seconds and some requests failed.

### 11.5 Continuous integration (CI)

CI means: every time someone pushes code, a server runs the tests. Flagship's workflow (`.github/workflows/ci.yml`) has four jobs:

1. **Server**: starts PostgreSQL and Redis as containers, applies the migrations, runs the server tests.
2. **SDK**: runs the SDK unit tests.
3. **SDK against a server**: starts the API against real services, runs the SDK integration test.
4. **Client**: runs the linter and a production build of the dashboard.

If any job fails, the push is marked red, so a broken change is noticed at once.

---

## Part 12: Packaging and running everything

### 12.1 Docker images

An **image** is the recipe for a container. Flagship has three:

- **`server/Dockerfile`**: starts from a Node.js image, installs the production packages, copies the code and starts the API. The worker uses the same image with a different start command.
- **`client/Dockerfile`**: two stages. The first builds the dashboard into static files. The second copies those files into an **nginx** image, a web server that serves them.
- **`demo-app/Dockerfile`**: the same two-stage idea. Its build context is the whole repository, because the demo depends on the SDK in `sdk/`.

### 12.2 nginx: one website, two backends

nginx is a web server and reverse proxy. The dashboard container is configured so that:
- a request to `/api/...` is forwarded to the API container,
- a request to `/socket.io/...` is forwarded to the API container, with the upgrade headers that WebSockets need,
- every other path returns the dashboard's `index.html`, so browser routes like `/projects/42` work.

The browser therefore talks to one address. The refresh cookie then behaves exactly as in development.

### 12.3 Docker Compose: starting everything in order

`docker-compose.yml` lists the services and their order:

1. `postgres` and `redis` start, and their health checks must pass.
2. `migrate` runs `scripts/migrate.js`, which creates or updates the database tables, and exits with code 0.
3. `api` and `worker` start only after `migrate` has exited successfully. A failed migration stops the stack instead of running the API against an old schema.
4. `web` (dashboard) and `demo` start.

`JWT_SECRET` must be set in `.env`. Compose refuses to start without it.

### 12.4 Migrations: changing the database safely

A **migration** is a numbered SQL file (`001_init.sql`, `002_flags_and_audit.sql`, …). The migration script records which ones it has run and applies only the new ones, in order. That lets the same command work on a fresh database and on an old one.

### 12.5 The demo page and its key

The demo page asks you to paste an SDK key. The key stays in that browser's storage only. It is not baked into the image, so the same image works for any project. An early bug copied a key from a local file into the image; the fix was to exclude every `.env` file from the Docker build.

---

## Part 13: The timeline of the build

| Phase | What was built | The main idea |
|---|---|---|
| 0 | Folders, Docker, health check | Same environment everywhere |
| 1 | Accounts, tokens, projects, SDK keys | Who are you, and what can you touch? |
| 2 | Flags, audit log, cache | Changes are recorded and cached |
| 3 | Rules, segments, rollouts | Deterministic decisions from a hash |
| 4 | SDK, real-time updates | Decide locally, be told about changes |
| 5 | Scheduling, kill switch, worker, counts | Work that happens later, out of the way |
| 6 | Monitoring, rollback | Full snapshots make undo exact |
| 7 | Rate limits, cleanup, tests, load test, CI | Protect the front door, prove it works |
| 8 | Containers, polish, npm package | Anyone can run it with one command |

---

## Part 14: Interview questions, with answers you can explain

**Q: What is a feature flag, and why not just use `if` statements in code?**
A: Flags change behaviour without a deploy. An `if` in code needs a new release to change. A flag lets you turn a feature off in seconds if it breaks.

**Q: How does a check avoid calling the server?**
A: The SDK downloads the environment's rules once and evaluates locally. The server is needed only for downloads and for real-time change messages.

**Q: How do changes reach users in seconds?**
A: The API publishes a message on a Redis channel. Every API server receives it and forwards it to the SDKs in that environment's Socket.IO room. If the socket drops, the SDK polls every 30 seconds.

**Q: How does a 10% rollout stay stable?**
A: Each user gets a bucket from SHA-256 of the flag key and user id, modulo 100. Bucket numbers don't change, so raising the percentage only adds users.

**Q: Why store hashes of SDK keys and refresh tokens?**
A: If the database leaks, the hashes can't be used. A key or token is checked by hashing what's presented and comparing.

**Q: Why two kinds of token?**
A: The access token is short-lived and sent with each request. The refresh token is long-lived, kept in an httpOnly cookie, and can be revoked on the server.

**Q: What happens if a refresh token is stolen?**
A: When both the thief and the owner use it, the second use is detected as reuse. Every session for that user is revoked.

**Q: How do scheduled changes avoid running twice?**
A: The row is claimed with a conditional update. Only the first worker to change it from `pending` applies the change.

**Q: Why count in Redis first?**
A: Thousands of checks per second would overload PostgreSQL. Redis absorbs the increments in memory, and the worker writes one batch a minute.

**Q: How does rollback work?**
A: Each audit entry stores the full state, so restoring means writing that snapshot back, after checking its segments and variants still exist.

**Q: Why are the integration tests against a real database?**
A: The bugs that matter happen between the parts: the cache, the transaction, the key lookup. A mock would pass while those break.

**Q: What would you improve next?**
A: Make the count writes exactly-once, support editing scheduled changes, add a real deployment, and measure the API on several instances.

---

## Part 15: Limitations, stated honestly

- **Counts can be counted twice** if a worker crashes after writing to PostgreSQL but before clearing Redis. Over-counting, not loss.
- **Scheduled changes can only be cancelled and re-created**, not edited.
- **The sign-in limit counts every attempt**, including successful ones, so a shared office IP can reach it quickly.
- **Load numbers come from one laptop**, with the load generator on the same machine. They are not a capacity promise.
- **Sockets accept any origin** by design, for the SDK, which is a trade-off worth knowing.
- **No hosting yet**: the project runs locally with Docker. Hosting needs a Redis provider for the job queue, which was not chosen.
- **The demo video** was not recorded.

---

## Appendix A: Where to find each thing in the code

| Topic | File |
|---|---|
| Password hashing, tokens, sessions | `server/src/services/auth.service.js` |
| Token helpers (random, SHA-256, JWT) | `server/src/lib/tokens.js` |
| Login and refresh routes, cookies | `server/src/routes/auth.routes.js` |
| Sign-in protection | `server/src/middleware/rateLimit.js` |
| Projects and SDK keys | `server/src/services/projects.service.js` |
| SDK key check | `server/src/middleware/requireSdkKey.js`, `server/src/services/sdk.service.js` |
| Flags and toggles | `server/src/services/flags.service.js` |
| Audit log | `server/src/services/audit.service.js` |
| Rule validation | `server/src/lib/targeting.js` |
| Rule engine (server) | `server/src/evaluator/` |
| Rule engine (SDK) | `sdk/src/evaluator/` |
| Flag cache | `server/src/services/flagCache.js` |
| Real-time | `server/src/realtime.js` |
| SDK | `sdk/src/client.js` |
| Scheduling | `server/src/services/schedules.service.js` |
| Kill switch | `server/src/services/kill.service.js` |
| Queue setup | `server/src/queue.js` |
| Worker | `server/src/workers/index.js` |
| Counts | `server/src/services/evaluationCounts.service.js` |
| Monitoring | `server/src/services/monitoring.service.js` |
| Rollback | `server/src/services/rollback.service.js` |
| Rate calculation | `server/src/lib/rates.js` |
| Token cleanup | `server/src/services/auth.service.js` (`pruneExpiredRefreshTokens`) |
| Dashboard pages | `client/src/pages/` |
| Dashboard API helper | `client/src/api.js` |
| Schema | `server/migrations/` |
| Unit tests | `server/test/`, `sdk/test/` |
| Integration tests | `server/test/integration/`, `sdk/test/integration.test.js` |
| Load test | `load-test/sdk-flags.js`, `load-test/RESULTS.md` |
| Containers | `docker-compose.yml`, `*/Dockerfile`, `client/nginx.conf` |
| CI | `.github/workflows/ci.yml` |

## Appendix B: The whole journey of one request, from click to database

Here is one complete path, for "a user presses Save on a flag's rules":

1. You press Save in the rules editor (React component in `client/src/components/`).
2. The component calls `api()` in `client/src/api.js`, which sends `PUT /api/projects/.../targeting` with the access token in the `Authorization` header and the refresh cookie attached automatically.
3. nginx receives `/api/...` and forwards it to the API container.
4. Express runs the middleware chain: JSON parsing, cookie parsing, then `requireAuth` checks the JWT signature and expiry and attaches the user id.
5. The route handler validates the body with zod (`targetingSchema`).
6. The service opens a transaction, checks project ownership, locks the flag's row, validates the rules against the variants and segments, updates `flag_states` with `version + 1`, and writes a `flag.targeting_updated` audit entry with before and after snapshots.
7. The transaction commits.
8. The cache entry for the environment is deleted, and `flags:changed` is published on Redis.
9. Every API instance receives the message and sends `flags:changed` to the sockets in that environment.
10. The SDK in each customer's app receives it, downloads the rules again, and its next decision uses the new rules.
11. The API returns the saved state to the dashboard, which shows it.

Every step in that path is in the code you can read in section 0 through Part 5 of this document.
