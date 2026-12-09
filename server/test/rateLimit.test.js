import { test } from "node:test";
import assert from "node:assert/strict";

// The limiter imports Redis, which imports config. Placeholder values let the tests run without a database.
process.env.DATABASE_URL ??= "postgres://unused";
process.env.JWT_SECRET ??= "test-only-secret";
const { createRateLimit, createFailedLoginGuard } = await import("../src/middleware/rateLimit.js");

function fakeRes() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    set(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

function counterStore() {
  const counts = new Map();
  return {
    hit: async (key) => {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return n;
    },
    count: async (key) => counts.get(key) ?? 0,
    clear: async (key) => counts.delete(key),
  };
}

test("allows requests up to the limit, then answers 429 with Retry-After", async () => {
  const store = counterStore();
  const limit = createRateLimit({ name: "t", windowSeconds: 900, max: 2, hit: store.hit });
  const req = { ip: "1.2.3.4" };
  const results = [];
  for (let i = 0; i < 3; i++) {
    const res = fakeRes();
    let passed = false;
    await limit(req, res, () => { passed = true; });
    results.push({ passed, status: res.statusCode, retry: res.headers["Retry-After"] });
  }
  assert.deepEqual(results.map((r) => r.passed), [true, true, false]);
  assert.equal(results[2].status, 429);
  assert.equal(results[2].retry, "900");
});

test("limits are per IP", async () => {
  const store = counterStore();
  const limit = createRateLimit({ name: "t", windowSeconds: 900, max: 1, hit: store.hit });
  let passedA = false, passedB = false;
  await limit({ ip: "a" }, fakeRes(), () => { passedA = true; });
  await limit({ ip: "a" }, fakeRes(), () => {});
  await limit({ ip: "b" }, fakeRes(), () => { passedB = true; });
  assert.equal(passedA, true);
  assert.equal(passedB, true);
});

test("fails open when the counter is unavailable", async () => {
  const limit = createRateLimit({
    name: "t",
    windowSeconds: 900,
    max: 1,
    hit: async () => { throw new Error("redis down"); },
  });
  let passed = false;
  await limit({ ip: "x" }, fakeRes(), () => { passed = true; });
  assert.equal(passed, true);
});

test("locks an email after the failure limit, and a success clears the count", async () => {
  const store = counterStore();
  const guard = createFailedLoginGuard({ windowSeconds: 900, maxFailures: 2, ...store });
  await guard.assertNotLocked("a@example.com");
  await guard.recordFailure("a@example.com");
  await guard.recordFailure("a@example.com");
  await assert.rejects(guard.assertNotLocked("a@example.com"), (err) => err.status === 429);
  await guard.reset("a@example.com");
  await guard.assertNotLocked("a@example.com");
});

test("other emails are not locked", async () => {
  const store = counterStore();
  const guard = createFailedLoginGuard({ windowSeconds: 900, maxFailures: 1, ...store });
  await guard.recordFailure("a@example.com");
  await guard.assertNotLocked("b@example.com");
});

test("a Redis outage does not lock anyone out", async () => {
  const down = async () => { throw new Error("redis down"); };
  const guard = createFailedLoginGuard({ windowSeconds: 900, maxFailures: 1, count: down, hit: down, clear: down });
  await guard.assertNotLocked("a@example.com");
  await guard.recordFailure("a@example.com");
  await guard.reset("a@example.com");
});
