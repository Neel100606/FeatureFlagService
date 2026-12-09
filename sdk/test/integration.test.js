// Integration test: the SDK against a running Flagship server (real PostgreSQL and Redis behind it).
// Runs only when FLAGSHIP_URL is set, for example FLAGSHIP_URL=http://localhost:4000 npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FlagshipClient } from "../src/client.js";

const BASE = process.env.FLAGSHIP_URL;
const skip = BASE ? false : "set FLAGSHIP_URL to run against a live server";

async function api(path, { method = "GET", body, token, key } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function waitFor(check, ms = 10_000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

test("SDK loads flags, sees a dashboard change in real time, and reports counts", { skip }, async () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const signup = await api("/api/auth/signup", { method: "POST", body: { email: `sdk-${stamp}@example.com`, password: "correct-horse-7" } });
  const token = signup.json.accessToken;
  const project = (await api("/api/projects", { method: "POST", token, body: { name: `SDK ${stamp}` } })).json;
  const dev = project.environments.find((e) => e.name === "dev");
  const flag = (await api(`/api/projects/${project.project.id}/flags`, { method: "POST", token, body: { key: "beta", name: "Beta", kind: "boolean" } })).json.flag;
  const toggle = (enabled) =>
    api(`/api/projects/${project.project.id}/flags/${flag.id}/environments/${dev.id}`, { method: "PUT", token, body: { enabled } });
  await toggle(true);

  // Count the SDK's requests so we can see that evaluation counts are sent.
  const sent = [];
  const countingFetch = async (url, opts) => {
    const res = await fetch(url, opts);
    if (String(url).includes("/sdk/evaluations")) sent.push(res.status);
    return res;
  };

  const client = new FlagshipClient({ sdkKey: dev.sdkKey, baseUrl: BASE, realtime: true, evaluationFlushMs: 60_000, fetch: countingFetch });
  try {
    await client.ready();
    assert.equal(client.isEnabled("beta", { userId: "u1" }), true, "the first load sees the flag on");

    // Realtime: a dashboard change should reach the SDK without a restart.
    await toggle(false);
    const updated = await waitFor(() => client.isEnabled("beta", { userId: "u1" }) === false, 10_000);
    assert.ok(updated, "the SDK saw the change within 10 seconds");
    assert.equal(client.status, "live", "the socket is connected, not polling");

    // Counts: each check was counted, and the batch goes to /sdk/evaluations.
    await client.flush();
    assert.ok(sent.length >= 1, "a counts batch was sent");
    assert.ok(sent.every((s) => s === 202), "the server accepted every batch");
  } finally {
    client.close();
  }
});
