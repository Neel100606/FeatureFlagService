# Flagship: interview preparation

This is the file to read before an interview where Flagship is on your resume. It covers:

1. How to explain the project, in three lengths (30 seconds, 2 minutes, 5 minutes).
2. The architecture, as a diagram and as a spoken walkthrough, for interviews where you can't draw.
3. Questions an interviewer is likely to ask, with answers you can say out loud.
4. Tech stack questions: what each tool does, where it is used in Flagship, and why it was chosen.
5. Honest limitations, bugs you hit, and what you would do next.

The simple diagram is in [architecture-simple.svg](architecture-simple.svg). Read the spoken version in section 2 even if you have the picture, because interviewers often ask you to talk through it.

---

## 1. Explaining the project

### 1.1 The 30-second version

> Flagship is a feature-flag service I built end to end. A team uses the dashboard to turn features on or off for groups of users, roll them out by percentage, and switch them off instantly if something breaks. The apps use a small JavaScript SDK that downloads the rules once and decides locally, so a flag check never waits on the network. Changes reach running apps within about a second. Every change is audited, so it can be rolled back. It runs in Docker, has automated tests against a real database and cache in CI, and the SDK is published on npm.

### 1.2 The 2-minute version

> The problem is shipping risky changes safely. Teams want to release a feature to 5% of users, then 50%, then everyone, and they need an off switch that works in seconds, not after a redeploy.
>
> Flagship has three parts. A React dashboard manages flags for three environments, dev, staging and prod. An Express API stores everything in PostgreSQL, which is the source of truth, and uses Redis for things that must be fast or shared. A background worker built with BullMQ handles work that should happen later, like scheduled changes and saving evaluation counts.
>
> The important design decision is that the SDK does not call the server for every check. It downloads the environment's rules once, keeps them in memory, and decides locally. To make a percentage rollout stable, each user is hashed into one of 100 buckets, so the same user always gets the same answer and raising a percentage only adds users.
>
> When someone changes a flag, the API writes the change and its audit entry in one transaction, clears the cache, and publishes a message on Redis. Every API instance forwards that to the SDKs over Socket.IO, so apps update in about a second. If a socket drops, the SDK polls every 30 seconds.
>
> I tested it against real PostgreSQL and Redis in CI, load tested the SDK endpoint at about 2,000 requests per second on one machine, and published the SDK to npm.

### 1.3 The 5-minute version (deep dive)

Use this when the interviewer says "walk me through it" or "tell me about the hardest part". It follows the same path as 1.2 with more detail:

- **Accounts and security.** Passwords are hashed with bcrypt (cost 12). The dashboard uses a short-lived access token (15 minutes) and a long-lived refresh token (7 days) in an httpOnly cookie. Refresh tokens rotate on every use, and reuse of an old token revokes every session for that user. SDK keys are generated once, shown once, and stored only as a SHA-256 hash.
- **Data model.** A project has three environments. A flag exists once, but its state is stored per environment (`flag_states`), so turning a flag on in dev does nothing to prod. Targeting rules, default split and off variant live in that per-environment row.
- **Decisions.** The rule engine runs rules top to bottom. The first match wins. If nothing matches, a rollout bucket decides. Segments are named groups of conditions that rules can reuse.
- **Changes and audit.** Every change writes a full snapshot (enabled, version, off variant, rules, split) before and after. That is what makes rollback exact, and the rollback itself is audited.
- **Scheduling.** A scheduled change is a row in Postgres plus a BullMQ delayed job. The job carries only the schedule id, and the worker claims the row with a conditional update before applying it, so it runs once.
- **Kill switch.** One transaction turns the flag off in an environment, cancels pending turn-on schedules, and writes an audit entry, so an incident can't be undone by an old scheduled change.
- **Counts.** The SDK counts decisions in memory and sends a batch every 10 seconds. The API adds them to a Redis hash. The worker moves that hash aside with `RENAME` and writes it to Postgres once a minute with an upsert. Monitoring reads 10-second Redis buckets for live rates.
- **Operations.** Docker Compose starts Postgres, Redis, a one-shot migration, the API, the worker, the dashboard and a demo app. GitHub Actions runs four jobs on every push, including integration tests against real services.
- **Honest limits.** Counts can be double-counted if a worker crashes between writing to Postgres and clearing Redis. Scheduled changes can't be edited, only cancelled and recreated. Load numbers come from one laptop. Hosting isn't set up.

### 1.4 Which version to give

| Interviewer | Use |
|---|---|
| Recruiter, or the first two minutes of a screen | 30-second version |
| Engineering manager, or "tell me about a project" | 2-minute version |
| Senior engineer, or "walk me through the design" | 5-minute version, then stop and ask "which part should I go deeper into?" |

Always end your explanation with one sentence that invites a follow-up, such as: "The part I'd like to go deeper on is how the flag decision stays consistent across servers. Would you like that?"

---

## 2. The architecture, without a whiteboard

### 2.1 The diagram

![Flagship architecture](architecture-simple.svg)

The diagram has six boxes. That is all you need. Anything else (Nginx, the load test, CI) is a detail you add only when asked.

### 2.2 The spoken walkthrough

Say this out loud. It takes about 60 to 90 seconds.

> "There are six boxes. On the left, two clients. The **dashboard** is where a person manages flags. The **app with the SDK** is a customer's website or app, which checks flags.
>
> In the middle is the **API**, an Express server. Both clients talk to it over HTTP with JSON. The dashboard uses a login token. The SDK uses an SDK key that identifies one environment.
>
> On the right are two stores. **PostgreSQL** is the source of truth: users, projects, flags, rules and the audit log all live there permanently.
>
> **Redis** sits under the API. It's fast and temporary. I use it for five things: a cache of each environment's rules, a channel that tells every API instance when a flag changed, counters for rate limits, a place where evaluation counts wait before they're saved, and the job queue.
>
> The **worker** on the bottom right is a separate process. It takes jobs from the queue. Its job is to apply scheduled changes at the right time and to save counts to Postgres every minute. I separated it so slow background work can't slow down the API, and so the two can scale separately.
>
> There's one live connection too. The SDK keeps a Socket.IO connection open to the API. When a flag changes, the SDK hears about it within a second and downloads the new rules."

### 2.3 Two request flows to describe

Interviewers often ask "what happens when…". Have these two ready.

**A. A user checks a flag in the app**

1. The app calls `isEnabled("new-checkout", user)`.
2. The SDK already has the environment's rules in memory, so it answers from memory. No network call.
3. The SDK counts the decision and sends a batch every 10 seconds.

Key point: the check itself never touches the server, which is why it's fast and keeps working if the API is down.

**B. A developer turns a flag off**

1. The dashboard sends `PUT .../environments/:env` with the flag state and its token.
2. The API checks the token and that the user owns the project.
3. In one transaction it updates the flag and writes the audit entry.
4. After the commit, it deletes the Redis cache for that environment and publishes `flags:changed` on Redis.
5. Every API instance hears the message and sends it to the SDKs connected for that environment.
6. Each SDK downloads the new rules. Its next check returns the new answer.

Key point: the write goes to Postgres first, and the cache and the notification happen after the commit, so no client can see a stale value that's newer than the database.

### 2.4 If they ask "why not microservices?"

> "It's one deployable API plus one worker, because the team is small and the traffic model doesn't need separate services. The worker is a separate process because it has a different job and failure mode. I can split more later if a part needs to scale on its own."

---

## 3. Core questions and answers

Each answer is written to be said out loud. The bold line is the one-sentence answer. Use it first, then add detail if they want more.

### 3.1 About the project

**Q: What is a feature flag, and why would a team want one?**

**A feature flag is a switch in code that lets you change behaviour without deploying.**

A team uses one to release a change to a small group first, to switch a broken feature off in seconds, and to test two versions against each other. Without flags, every change is a deploy, and every mistake is an outage until the next deploy.

**Q: What problem does Flagship solve?**

**It lets a team roll out and roll back features safely, and it does it without adding a network call to every check.**

Most flag tools fetch the answer each time. Flagship downloads the rules once and decides locally, so checks are fast and keep working during an outage.

**Q: Why did you build it?**

Keep this honest and short: "I wanted to understand the whole stack of a real service: auth, a database with an audit trail, caching, real-time updates, background jobs, and deployment. Feature flags are a good project for that because they touch all of it."

**Q: What was the hardest part?**

Pick one, and explain why it was hard and how you solved it. Good choices:

- **Stable percentage rollouts.** Making sure a user gets the same answer every time, and that raising a percentage doesn't flip anyone off. Solved with a hash of the flag key and user id, and a fixed bucket order.
- **Scheduled changes running exactly once.** Solved with a conditional update that only one worker can win.
- **A silent bug in the counts.** Redis `SCAN` returns batches. My code treated a batch as one key, and an error was swallowed, so counts quietly stopped being saved. I fixed it by flattening the batches and never hiding data errors. Mention this one if they like debugging stories.

**Q: What would you do differently?**

Pick one or two, and show you know the trade-off:

- Make count saving exactly-once, using a transaction across Redis and Postgres or an idempotent write key.
- Allow editing scheduled changes, not only cancelling them.
- Add a deployment with real hosting and a managed Redis.
- Add teams and roles, so more than one owner can manage a project.

**Q: What's your role in it? Did you work alone?**

Answer truthfully. Say what you built, what you used off the shelf, and what you'd still get help with, for example a security review before production.

### 3.2 About the architecture

**Q: Walk me through the architecture.**

Use the spoken walkthrough in section 2.2.

**Q: Why one API and a separate worker?**

**The API answers requests quickly, and the worker does slow or delayed work, so one can't slow down the other.**

The worker also has its own failure mode: if it crashes, scheduled changes wait, but flag checks and the dashboard keep working. The two share the same code and database, so there's only one codebase to maintain.

**Q: Why not put the cache in the API's memory?**

**Because there may be several API instances, and each would hold a different copy of the rules.**

Redis is shared, so every instance reads the same cache and hears the same change messages. I use Redis's pub/sub so a change on one instance reaches the sockets connected to the others.

**Q: Why PostgreSQL?**

**It's relational, which fits users, projects, environments and flags, and it supports transactions, which the audit log depends on.**

The audit entry and the flag change are written in one transaction. Either both happen or neither does. That's the main reason I didn't use a document database.

**Q: Why not Redis as the main database?**

Redis is fast but temporary, and it's built for data that can be rebuilt. Flags, users and audit history must survive a restart, so they live in Postgres. Redis holds only things I can rebuild or that expire.

**Q: What happens if Redis goes down?**

Be precise, because interviewers like exact answers:

- The **SDK** keeps working. It answers from its in-memory rules.
- **Sign-in rate limits fail open.** The request is allowed, and the error is logged. A cache outage shouldn't lock every user out.
- **Real-time updates stop**, but the SDK falls back to polling every 30 seconds.
- **Scheduled changes** wait in the queue until Redis returns.
- **Dashboard reads** still work, because they come from Postgres.

**Q: What happens if the database goes down?**

Flag checks in the SDK keep working with the last rules they downloaded. The dashboard and the API can't write, and they return errors. The SDK never clears its rules on a failed download, so a bad network doesn't turn every flag off.

**Q: How would you scale it?**

Walk through the layers, starting with the cheapest step:

1. **The SDK endpoint is the hot path,** and it reads from cache. Most of the load is there, so caching is the first lever.
2. **Run more API instances.** They're stateless, because sessions use tokens, and they share Redis for real-time.
3. **Scale the worker separately** if the queue backs up.
4. **Postgres last.** Writes are rare compared to reads, so a read replica would come before anything more complex.

Then say what I measured: about 2,000 requests per second on one machine with p95 under 6 ms. Beyond that, the API fell behind at 4,000 per second, so the next step is more instances, not a bigger laptop.

**Q: Is it secure? How do you handle multiple users?**

- Every project route checks that the signed-in user owns the project. If not, the API returns 404, not 403, so it doesn't reveal that the project exists.
- Passwords are bcrypt-hashed. Refresh tokens and SDK keys are stored only as SHA-256 hashes.
- Sign-in is rate limited per IP and locked per email after repeated failures.
- Every query uses placeholders, so user input never becomes SQL text.
- The SDK endpoints allow any origin. That's deliberate, because the SDK runs on other people's sites and authenticates with its key, not with cookies. I list that as a trade-off.

Be ready for the follow-up: "What about teams?" Answer: "Right now a project has one owner. Teams and roles would be the next step, and the ownership check is the one place that would change."

### 3.3 Redis

**Q: What is Redis?**

**Redis is an in-memory key-value store. It's very fast, supports data types like hashes and sorted sets, and can expire keys automatically.**

I usually add: "Its speed comes from keeping data in memory, so it's for data that's read often or needs to be shared quickly, not for the permanent record."

**Q: Where do you use Redis in Flagship, exactly?**

Give the list. It's a strong answer because it's specific. Redis is used for seven jobs, and only these:

| # | Use | Why Redis | Where in the code |
|---|---|---|---|
| 1 | **Flag cache** of each environment's rules | Read on every SDK request, must be fast | `flagCache.js` |
| 2 | **Change channel** `flags:changed` | Shared by all API instances, pub/sub | `realtime.js` |
| 3 | **Live counts** in 10-second buckets | Expires automatically after 3 minutes | `evaluationCounts.service.js` |
| 4 | **Pending counts** in one hash | `HINCRBY` is atomic, so no lost increments | `evaluationCounts.service.js` |
| 5 | **Rate-limit counters** | `INCR` plus an expiry is a simple fixed window | `rateLimit.js` |
| 6 | **Job queue storage** | BullMQ stores its jobs in Redis | `queue.js`, `workers/index.js` |
| 7 | **Claim keys during saving** | `RENAME` moves data aside without losing new writes | `evaluationCounts.service.js` |

Then say what Redis is **not** used for: "Users, passwords, refresh tokens, projects, flags, rules and the audit log are not in Redis. If Redis were wiped, I'd lose cached rules and queued jobs, but never a user or an audit record."

**Q: Why not use an in-memory cache inside the API?**

Because there's more than one API instance. An in-process cache would give each instance its own copy, and a change would only reach the instance that handled it. Redis is one shared place that every instance reads, and it carries the change messages.

**Q: What's the cache invalidation strategy?**

**Delete on write, and read-through on the next request.**

When anything in an environment changes, the API deletes that environment's cache key after the database commit. The next read rebuilds it from Postgres. I chose delete over update, because if two writes happen close together, updating the cache can store the older value last. Deleting means the next read always comes from the source of truth. There's also a one-hour expiry as a safety net, so a missed delete can't leave stale data forever.

**Q: What's the difference between pub/sub and a queue?**

**Pub/sub delivers a message to everyone listening right now. A queue holds a job until one worker takes it.**

Redis pub/sub is fire-and-forget: a server that's offline misses the message. That's fine here, because a missed change is caught by the SDK's 30-second poll. A job queue keeps the work until it's done, which is why scheduled changes use BullMQ instead of pub/sub.

**Q: How do you stop two increments from clobbering each other?**

**`HINCRBY` is atomic. Redis runs it as one step, so two batches arriving together both add up correctly.**

I don't read the number, add to it, and write it back, because two writers could read the same value and one increment would be lost.

**Q: Why use `RENAME` when saving counts?**

**It moves the whole hash to a new name in one atomic step. New counts then go into a fresh hash, so nothing is lost and nothing is counted twice.**

The worker renames the pending hash, then reads the renamed copy and writes it to Postgres. Anything that arrives while it's working goes into the new hash, for the next run.

**Q: What's the risk with the count pipeline?**

Be direct: "If the worker crashes after writing to Postgres but before deleting the renamed copy, the next run writes those counts again. That's over-counting, not loss. Fixing it properly needs one transaction across Redis and Postgres, which I didn't attempt, and I document it as a known gap."

**Q: Why are the bucket keys expired?**

Live monitoring only needs the last few minutes. Each 10-second bucket gets a three-minute expiry, so memory is freed automatically. I don't need a cleanup job for them.

**Q: Did you hit any problems with Redis?**

Yes, two good stories:

- **BullMQ rejected job ids with colons.** My `schedule:<id>` id threw an error at runtime, so scheduling returned a 500. I changed the separator to a dash, and I changed the code to mark the schedule as failed if the queue add fails, instead of leaving it pending forever.
- **A silent `SCAN` bug.** Described above in section 3.1.

### 3.4 BullMQ and background jobs

**Q: What is BullMQ?**

**BullMQ is a job queue for Node.js, stored in Redis. You add a job, and a separate worker process takes it and runs it.**

It supports delayed jobs (run at a set time), repeating jobs (run every N seconds), retries, and concurrency limits.

**Q: Why BullMQ and not cron or `setTimeout`?**

- **`setTimeout` is lost on restart.** A scheduled change set for tomorrow would disappear if the server rebooted.
- **Cron runs on one machine and can't be shared** across instances.
- **BullMQ stores the job in Redis**, so it survives a restart, and several workers can share one queue.

**Q: Alternatives?**

- **pg-boss** uses Postgres as the queue. It would work, and it would drop Redis from the job path. I used Redis because the project already needed it, and BullMQ is built around it.
- **Agenda** uses MongoDB. Not relevant here, since I already used Postgres.
- **Kafka or RabbitMQ** are far more than this needs.

**Q: How do you make sure a scheduled change runs only once?**

**The worker claims the row with a conditional update: `UPDATE ... WHERE status = 'pending' RETURNING`. Only one worker can change it from pending.**

If two workers get the same job, the second one's update changes nothing, so it stops. That's the claim-before-apply pattern.

**Q: Why does the job hold only the schedule id?**

Because the database is the source of truth. If someone cancels the schedule after the job was queued, the job still exists in the queue. It holds only the id, so the worker reads the row, sees it's cancelled, and does nothing.

**Q: What happens if the worker is down when a schedule is due?**

The job stays in the Redis queue, and the worker picks it up when it starts again. If Redis lost the queue entirely, the schedule row would still be pending in Postgres, so it could be re-queued. I haven't built that re-queue step, so I'd list it as a gap.

**Q: How are repeating jobs registered?**

With `upsertJobScheduler`. It creates the repeating job if it doesn't exist and updates it if it does, so starting the worker twice doesn't create duplicates. I use it for the 60-second count save and the 24-hour cleanup of expired refresh tokens.

**Q: Why a separate process for the worker?**

- A slow job can't make API requests wait.
- A crash in a job doesn't take the API down.
- The worker can be scaled on its own, based on queue length.

### 3.5 Authentication and tokens

**Q: Explain your authentication.**

**Two tokens. The access token is short-lived (15 minutes) and sent with each request. The refresh token is long-lived (7 days), stored in an httpOnly cookie, and rotated on every use.**

**Q: Why two tokens instead of one long-lived token?**

A short-lived access token limits the damage if it leaks, because it expires in minutes. The refresh token lets the user stay signed in without typing a password, and because the server stores it, the server can revoke it.

**Q: Why is the refresh token in a cookie and not local storage?**

An httpOnly cookie can't be read by JavaScript, so a malicious script on the page can't steal it. The access token is held in memory only, so it disappears when the page closes.

**Q: What is token rotation?**

**Every time a refresh token is used, the server revokes it and issues a new one.**

So each refresh token works once.

**Q: What is reuse detection?**

**If a token that was already used comes back, someone probably copied it. The server then revokes every session for that user.**

Example: an attacker copies your refresh token and uses it. The server rotates it. When you try your old copy, the server sees a revoked token being used again and revokes everything, so both you and the attacker must sign in again.

**Q: How are passwords stored?**

**Hashed with bcrypt, cost factor 12.** The cost makes each guess slow, so a stolen database can't be cracked quickly. The plain password is never stored, and the hash can't be reversed.

**Q: Why bcrypt for passwords and SHA-256 for SDK keys?**

This is a good question, because it tests whether you understand the difference:

- **Passwords** are chosen by people, so they're guessable. They need a slow hash, like bcrypt, so guessing is expensive.
- **SDK keys and refresh tokens** are long random strings from a secure generator. Guessing them is impossible, so a fast hash like SHA-256 is enough, and checking a key on every request stays cheap.

**Q: What is SHA-256?**

**A one-way function that turns any input into a fixed 32-byte fingerprint. The same input always gives the same fingerprint, and you can't get the input back from it.**

Example: SHA-256 of "hello" is `2cf24dba…`. Changing one letter changes the whole output.

**Q: How do you check an SDK key without storing it?**

The server hashes the key it receives with SHA-256 and looks up the hash in the environments table. If the hash matches, the key is valid for that environment. If the database leaks, the attacker has hashes, which don't let them call the API.

**Q: What's the format of an SDK key, and why?**

Looks like `fs_dev_<random>`. The prefix tells you which environment it belongs to, so a mistake is easier to spot. The random part is 24 random bytes. The key is shown once, and the dashboard shows only the first 12 characters afterwards, so you can tell keys apart.

**Q: What if a key leaks?**

Rotate it. The server generates a new key, stores the new hash, and the old key stops working immediately.

**Q: Why does the API return 404 for other people's projects?**

**A 403 would confirm the project exists. A 404 reveals nothing.**

### 3.6 The flag engine

**Q: How does a flag decide what a user gets?**

Three steps, in order:

1. If the flag is off in this environment, the user gets the **off variant**.
2. Otherwise, check the **rules** from top to bottom. The first rule whose conditions all match decides.
3. If no rule matches, the **rollout** decides, using the user's bucket.

**Q: How does a percentage rollout stay stable?**

**Each user gets a number from 0 to 99 from a hash of the flag key and user id. The variants own ranges of those numbers, so the same user always lands in the same range.**

Example: take `new-checkout:user-42`, hash it with SHA-256, read the first four bytes as a number, and take that modulo 100. The result is always the same for that user and flag. If the rollout is 10% on, the buckets 0 to 9 get "on". Raising it to 20% adds buckets 10 to 19 and changes nobody who was already on.

**Q: Why include the flag key in the hash?**

Without it, the same users would always be in the first 10% of every rollout. Including the flag key spreads users differently for each flag.

**Q: The same logic runs on the server and in the SDK. Isn't that risky?**

It's the reason I test that they agree. A test checks that the server and SDK produce the same bucket for the same input. The SDK needs its own SHA-256, because a browser can't use Node's `crypto` module, so I wrote a plain JavaScript version.

**Q: How do segments work?**

A segment is a named group of conditions, saved once and reused. For example, "beta testers" might be "email ends with @ourcompany.com". Rules can refer to the segment by name, so when the definition changes, every rule that uses it changes too.

**Q: Are targeting rules private?**

No. The SDK downloads the whole ruleset, so rules are visible to anyone who looks at the page. That means rules must never contain secrets. Secret logic belongs on the server.

**Q: How do you test the engine?**

Unit tests for each function: the same user always gets the same answer, a 0% rollout gives nobody the variant, a 100% rollout gives everybody, and a missing attribute doesn't crash the evaluator. The server and SDK must agree on the bucket.

### 3.7 SDK and real-time

**Q: What does the SDK do?**

**It downloads a flag environment's rules once, keeps them in memory, decides flags locally, listens for changes, and sends counts back.**

**Q: How does a change reach the app?**

Through the API, Redis and Socket.IO. The API publishes `flags:changed` on Redis. Every API instance receives it and sends it to the sockets for that environment's room. The SDK downloads the rules again.

**Q: What are Socket.IO rooms?**

Groups of connections. Each SDK joins the room for its environment, so a change in dev only goes to SDKs in dev.

**Q: What if the socket drops?**

The SDK switches to polling every 30 seconds, and goes back to live when the socket reconnects. The `status` value tells the app whether it's `live`, `polling`, `starting` or `closed`.

**Q: What if the API is down when the app starts?**

`ready()` rejects, but the SDK still answers with the defaults you give it. It never clears rules it already has, so a failed download can't turn every flag off.

**Q: Why not send the full rules with every check?**

It would make every check a network call. The rules are small, so one download and local decisions is faster and keeps working during an outage.

**Q: Why does the SDK batch counts?**

A busy page makes thousands of checks. Sending each one would flood the API. The SDK keeps a count per flag and variant, and sends the batch every 10 seconds. The map is capped at 1,000 keys, so a runaway page can't use all the memory.

**Q: How would you make the real-time part more robust?**

Mention that the SDK doesn't currently replay missed messages, and that polling covers the gap. A next step would be a version number, so the SDK can ask "what changed since version N" instead of downloading everything.

### 3.8 Scheduling, kill switch and audit

**Q: How do scheduled changes work?**

1. The API saves a row with the time and the target state, status `pending`.
2. It queues a delayed BullMQ job with the schedule id.
3. At the time, the worker claims the row and applies the change through the same function the dashboard uses.
4. The row becomes `done`, or `failed` with the error text.

**Q: What's the kill switch?**

**One button turns a flag off in one environment, cancels any pending turn-on schedules for it, and writes an audit entry.**

The cancel step is the important part. Otherwise a turn-on scheduled for 9am could switch a broken feature back on during the incident.

**Q: What is the audit log?**

A record of every change: who made it, what action, which flag and environment, and a before and after snapshot of the state. It's written in the same transaction as the change, so there can't be an unrecorded change.

**Q: Why store full snapshots instead of just the changes?**

**Because a full snapshot can be restored on its own. A partial record would need every earlier change to rebuild the state.**

Before a certain phase, the audit entries stored only part of the state, so restoring from them would have required guessing. The API refuses to restore those, and the dashboard doesn't show a Restore button for them.

**Q: How does rollback work?**

1. Load the audit entry and check it has a full snapshot.
2. Check the rules still make sense. Every segment they use must exist, and every variant they serve must exist on the flag. If a segment was deleted since, the restore is refused with a clear message.
3. Write the snapshot back, bump the version, and write a `flag.rolled_back` audit entry that says which entry it restored.
4. Clear the cache and publish the change.

**Q: Can you undo a rollback?**

Yes, because the rollback is itself audited. Restoring the newer entry undoes it.

### 3.9 Monitoring

**Q: How do you show evaluations per second?**

The SDK sends counts every 10 seconds. The API adds them to 10-second Redis buckets. The dashboard reads the last six buckets, adds them up, and divides by 60. The dashboard refreshes every 5 seconds.

**Q: Why two numbers, live and history?**

The live view comes from Redis and covers the last minute, so it's fast. The history comes from Postgres, saved once a minute. The live number is short-term and quick, and the history is long-term and slower to appear.

**Q: Why polling and not a second socket for monitoring?**

Polling every 5 seconds is simple and fast enough for a dashboard. A socket would add a second real-time channel to maintain for little benefit.

### 3.10 Testing, CI and deployment

**Q: What tests did you write?**

Three levels:

- **Unit tests** for the engine, the rate calculation and the rate limiter (the limiter tests use a fake counter, so they run without Redis).
- **Integration tests** that start the real API against real PostgreSQL and Redis. They sign up, create a project, toggle a flag, and check the SDK endpoint sees the change. They catch bugs between parts, like a cache that wasn't cleared.
- **An SDK test against a live server.** It changes a flag and checks the SDK sees it within 10 seconds.

Counts: 38 server tests (31 unit, 7 integration), 17 SDK unit tests, and 1 SDK integration test.

**Q: Why test against a real database instead of mocks?**

Because the bugs that matter happen between parts: the cache, the transaction, the key lookup. A mock would pass while those are broken.

**Q: What does CI do?**

GitHub Actions runs on every push, in four jobs:

1. **Server:** starts PostgreSQL and Redis as containers, applies the migrations, and runs the server tests.
2. **SDK:** runs the SDK unit tests.
3. **SDK against a server:** starts the API and runs the SDK integration test.
4. **Client:** lints and builds the dashboard.

If any job fails, the push is marked red.

**Q: How do you run the whole thing?**

`docker compose up --build` starts Postgres, Redis, a one-shot migration, the API, the worker, the dashboard and a demo app. Migrations run before the API starts, so the API never runs against an old schema.

**Q: Why Docker?**

It makes "works on my machine" disappear. Anyone with Docker can run the exact same stack, and CI can run the same containers.

**Q: What did the load test show?**

k6 sent requests to the SDK endpoint. On one laptop, the API held about 2,000 requests per second with p95 latency of about 5.4 ms and no failures. At 4,000 per second it couldn't keep up: about 1,765 requests completed per second, 0.51% failed, and latency rose to seconds.

Be careful with this one. Say: "That's one machine with the load generator on the same laptop, so it's a rough number. It shows where the single process starts to struggle, not what production would handle."

**Q: What does p95 mean?**

**95% of requests finished within that time.** It's better than an average because a few very slow requests can hide in an average.

### 3.11 Choices of tools (quick answers)

Each one, short. Say the reason in one sentence:

- **Node.js** — same language on the server, the SDK and the worker, so the evaluation logic is shared.
- **Express 5** — small, well-known, and the middleware model fits the auth and rate-limit checks.
- **Zod** — validates every request body, and produces the error messages the dashboard shows.
- **React and Vite** — fast development server and small production builds, and React fits a dashboard with many forms.
- **Tailwind CSS and plain CSS variables** — the design uses one set of colour variables for light and dark themes.
- **Socket.IO** — reconnects automatically and falls back if WebSockets are blocked. Plain WebSockets would need that work done by hand.
- **PostgreSQL 17** — relational data, transactions, and `unnest` for batch upserts.
- **Redis 7** — described in section 3.3.
- **BullMQ** — described in section 3.4.
- **bcrypt** — slow password hashing, designed for it.
- **JSON Web Tokens (JWT)** — a signed token the server can check without a database lookup.
- **Docker and Docker Compose** — one command to run everything, and the same images in CI.
- **Nginx** — serves the dashboard's static files and forwards `/api` and `/socket.io` to the API, so the browser sees one site.
- **GitHub Actions** — CI on every push.
- **k6** — load testing, with a script that's easy to read and run from Docker.
- **npm** — the SDK is published so others can install it.

**Q: Why not use an existing feature flag service like LaunchDarkly?**

Be honest and positive: "Those are excellent and I'd use one in production. I built Flagship to learn how the pieces work. Building it showed me why they make the trade-offs they make, such as local evaluation and audit snapshots."

**Q: Why build the SDK in plain JavaScript?**

It runs in browsers and in Node. Using only standard APIs keeps the package small and avoids requiring Node's `crypto` module in browsers.

---

## 4. Bugs and problems (use them as stories)

Interviewers like a concrete failure and a fix. These are the best ones, with the lesson:

| Problem | What happened | Fix | Lesson |
|---|---|---|---|
| BullMQ job ids with colons | Scheduling returned a 500 | Dashes in ids, and a failed queue add now marks the row failed | Check the constraints of the libraries you use |
| Silent `SCAN` bug | Counts quietly stopped being saved | Flatten batches, and stop swallowing errors | Never hide an error that changes data |
| Stale key in a Docker image | A `.env.local` file was copied into the demo image, showing another project's flags | Exclude every `.env` file from the build | Secrets don't belong in images |
| Shared sign-in limit | Behind Nginx, every user looked like one IP | Trust one proxy, with `TRUST_PROXY` | Know what your reverse proxy changes |
| Dev servers on the old ports | Browser tests hit local servers, not the containers | Stopped them and retested | Test what you think you're testing |

---

## 5. Honest limitations

Naming your limits before the interviewer does shows judgement. Say them calmly:

- **Counts can be counted twice** if a worker crashes between two steps. It's over-counting, not loss.
- **Scheduled changes can't be edited,** only cancelled and recreated.
- **The sign-in limit counts every attempt,** including successful ones, so a shared office IP can reach it quickly.
- **Load numbers are from one laptop,** with the load generator on the same machine.
- **Projects have one owner.** There are no teams or roles.
- **SDK endpoints allow any origin,** deliberately, and that's a trade-off to be aware of.
- **Hosting isn't set up.** It runs locally with Docker.
- **No replay of missed real-time messages.** Polling covers it, but not instantly.

---

## 6. Questions to ask the interviewer

Use one or two of these at the end. They show you think about how the work is run:

- "How do you handle a feature that's broken in production? Is there a kill switch or a rollback process?"
- "How do you decide between a queue and a scheduled job?"
- "What does your team's testing look like, unit or against real services?"

---

## 7. Quick reference

If you read nothing else before the interview, read this:

- **One sentence:** "A feature-flag service where the SDK decides locally, the API keeps the source of truth in Postgres, Redis handles caching, real-time and counts, and a BullMQ worker handles scheduled work."
- **The three numbers to remember:** 15-minute access tokens, 7-day refresh tokens, 100 buckets for rollouts.
- **The two Redis facts:** "Seven specific jobs, and none of them is permanent data."
- **The one BullMQ fact:** "The claim before apply makes a scheduled change run once."
- **The one security fact:** "Only hashes are stored: bcrypt for passwords, SHA-256 for keys and tokens."
- **The one honest limit:** "Counts can double-count on a crash between two steps."
