// Integration tests: the real Express app on a local port, with the real PostgreSQL and Redis from .env.
// Each run creates its own user and project, so runs don't interfere with each other.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { app } from "../../src/app.js";
import { pool } from "../../src/db.js";
import { redis, connectRedis, closeRedis } from "../../src/redis.js";

let base;
let server;
let server2;
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

async function call(path, { method = "GET", body, token, key } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

before(async () => {
  await connectRedis();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await closeRedis();
  await pool.end();
});

test("sign up, create a project with three environments, and each environment has an SDK key", async () => {
  const signup = await call("/api/auth/signup", { method: "POST", body: { email: `owner-${stamp}@example.com`, password: "correct-horse-9" } });
  assert.equal(signup.status, 201);
  globalThis.owner = signup.json.accessToken;

  const created = await call("/api/projects", { method: "POST", token: owner, body: { name: `Integration ${stamp}` } });
  assert.equal(created.status, 201);
  const names = created.json.environments.map((e) => e.name).sort();
  assert.deepEqual(names, ["dev", "prod", "staging"]);
  for (const env of created.json.environments) assert.match(env.sdkKey, /^\S{16,}$/);
  globalThis.projectId = created.json.project.id;
  globalThis.envs = Object.fromEntries(created.json.environments.map((e) => [e.name, e]));
});

test("a flag starts off in every environment, and toggling it updates the SDK config", async () => {
  const made = await call(`/api/projects/${projectId}/flags`, { method: "POST", token: owner, body: { key: "checkout", name: "Checkout", kind: "boolean" } });
  assert.equal(made.status, 201);
  globalThis.flagId = made.json.flag.id;

  const beforeState = await call("/sdk/flags", { key: envs.dev.sdkKey });
  assert.equal(beforeState.status, 200);
  assert.equal(beforeState.json.flags.checkout.enabled, false);

  const on = await call(`/api/projects/${projectId}/flags/${flagId}/environments/${envs.dev.id}`, { method: "PUT", token: owner, body: { enabled: true } });
  assert.equal(on.status, 200);
  assert.equal(on.json.state.enabled, true);

  const afterState = await call("/sdk/flags", { key: envs.dev.sdkKey });
  assert.equal(afterState.json.flags.checkout.enabled, true, "the cache was refreshed, so the SDK sees the change at once");

  const staging = await call("/sdk/flags", { key: envs.staging.sdkKey });
  assert.equal(staging.json.flags.checkout.enabled, false, "other environments are unchanged");
});

test("targeting: the same user always gets the same variant, and the rule applies", async () => {
  const rule = {
    id: "enterprise",
    conditions: [{ attribute: "plan", operator: "eq", value: "enterprise" }],
    serve: { variant: "on" },
  };
  const saved = await call(`/api/projects/${projectId}/flags/${flagId}/environments/${envs.dev.id}/targeting`, {
    method: "PUT",
    token: owner,
    body: { offVariant: "off", rules: [rule], fallthrough: { on: 0, off: 100 } },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));

  const preview = (userId, attributes) =>
    call(`/api/projects/${projectId}/flags/${flagId}/environments/${envs.dev.id}/evaluate`, { method: "POST", token: owner, body: { userId, attributes } });

  const first = await preview("user-42", { plan: "enterprise" });
  const again = await preview("user-42", { plan: "enterprise" });
  assert.deepEqual(again.json.result, first.json.result, "the same user gets the same answer every time");
  assert.equal(first.json.result.variant, "on");

  const free = await preview("user-42", { plan: "free" });
  assert.equal(free.json.result.variant, "off", "a user who doesn't match the rule gets the default");
});

test("the audit log records each change with who, what and before/after", async () => {
  const log = await call(`/api/projects/${projectId}/audit-log?limit=50`, { token: owner });
  const actions = log.json.entries.filter((e) => e.flagKey === "checkout").map((e) => e.action);
  assert.ok(actions.includes("flag.toggled"));
  assert.ok(actions.includes("flag.targeting_updated"));
  const toggle = log.json.entries.find((e) => e.action === "flag.toggled" && e.flagKey === "checkout");
  assert.equal(toggle.userEmail, `owner-${stamp}@example.com`);
  assert.equal(toggle.after.enabled, true);
  assert.equal(toggle.before.enabled, false);
});

test("rollback restores an earlier state", async () => {
  const log = await call(`/api/projects/${projectId}/audit-log?limit=50`, { token: owner });
  const toggleOn = log.json.entries.find((e) => e.action === "flag.toggled" && e.flagKey === "checkout" && e.after.enabled === true);
  const restored = await call(`/api/projects/${projectId}/audit/${toggleOn.id}/rollback`, { method: "POST", token: owner });
  assert.equal(restored.status, 200);
  assert.equal(restored.json.state.rules.length, 0, "the rollback went back to the state before targeting was saved");
  const config = await call("/sdk/flags", { key: envs.dev.sdkKey });
  assert.equal(config.json.flags.checkout.rules.length, 0);
});

test("SDK keys: a valid key reads its own environment; a bad key is refused", async () => {
  const bad = await call("/sdk/flags", { key: "not-a-real-key-at-all-1234" });
  assert.equal(bad.status, 401);
  const counts = await call("/sdk/evaluations", { method: "POST", key: envs.dev.sdkKey, body: { counts: [{ flagKey: "checkout", variant: "on", count: 3 }] } });
  assert.equal(counts.status, 202);
});

test("another user cannot see or change this project", async () => {
  const other = await call("/api/auth/signup", { method: "POST", body: { email: `intruder-${stamp}@example.com`, password: "correct-horse-8" } });
  const token = other.json.accessToken;
  const read = await call(`/api/projects/${projectId}`, { token });
  assert.equal(read.status, 404);
  const write = await call(`/api/projects/${projectId}/flags/${flagId}/environments/${envs.dev.id}`, { method: "PUT", token, body: { enabled: false } });
  assert.equal(write.status, 404);
  const stillOn = await call("/sdk/flags", { key: envs.dev.sdkKey });
  assert.equal(stillOn.json.flags.checkout.enabled, true);
});
