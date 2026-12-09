import { test } from "node:test";
import assert from "node:assert/strict";
import { FlagshipClient } from "../src/index.js";

// A fake server: serves a ruleset that a test can change, and counts requests.
// POST /sdk/evaluations is recorded in state.posts. state.postFails makes those requests fail.
function fakeFetch(state) {
  return async (url, options) => {
    if (options.method === "POST") {
      if (state.postFails) return new Response("down", { status: 503 });
      state.posts.push(JSON.parse(options.body));
      return new Response(null, { status: 202 });
    }
    state.requests.push({ url, auth: options.headers.Authorization });
    if (state.reject) return new Response("nope", { status: 401 });
    if (state.fail) return new Response("boom", { status: 500 });
    return new Response(JSON.stringify(state.config), { status: 200, headers: { "Content-Type": "application/json" } });
  };
}

function newState(overrides = {}) {
  return {
    requests: [],
    posts: [],
    config: {
      environmentId: "env-1",
      segments: { beta: [{ attribute: "plan", operator: "eq", value: "pro" }] },
      flags: {
        "new-checkout": {
          enabled: true,
          version: 2,
          offVariant: "off",
          variants: [{ key: "on", value: true }, { key: "off", value: false }],
          rules: [{ id: "r-beta", conditions: [{ segment: "beta" }], serve: { variant: "on" } }],
          fallthrough: { on: 0, off: 100 },
        },
        "button-color": {
          enabled: true,
          version: 1,
          offVariant: "control",
          variants: [{ key: "control", value: "grey" }, { key: "blue", value: "blue" }],
          rules: [],
          fallthrough: { control: 50, blue: 50 },
        },
      },
    },
    ...overrides,
  };
}

const client = (state, extra = {}) =>
  new FlagshipClient({ sdkKey: "fs_dev_test", baseUrl: "http://fake", realtime: false, pollIntervalMs: 60_000, fetch: fakeFetch(state), ...extra });

test("requires an SDK key", () => {
  assert.throws(() => new FlagshipClient({}), /sdkKey is required/);
});

test("ready() loads the ruleset with the key as a bearer token", async () => {
  const state = newState();
  const flags = client(state);
  await flags.ready();
  assert.equal(state.requests.length, 1);
  assert.equal(state.requests[0].url, "http://fake/sdk/flags");
  assert.equal(state.requests[0].auth, "Bearer fs_dev_test");
  flags.close();
});

test("decisions are made locally from the loaded ruleset", async () => {
  const state = newState();
  const flags = client(state);
  await flags.ready();
  assert.equal(flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } }), true);
  assert.equal(flags.isEnabled("new-checkout", { userId: "u2", attributes: { plan: "free" } }), false);
  assert.equal(state.requests.length, 1, "no network call per decision");
  flags.close();
});

test("unknown flags return the default", async () => {
  const flags = client(newState());
  await flags.ready();
  assert.equal(flags.isEnabled("no-such-flag", { userId: "u1" }, true), true);
  assert.equal(flags.getValue("no-such-flag", { userId: "u1" }, "fallback"), "fallback");
  assert.equal(flags.explain("no-such-flag", { userId: "u1" }), null);
  flags.close();
});

test("variant and value come from the chosen variant", async () => {
  const flags = client(newState());
  await flags.ready();
  const variant = flags.variant("button-color", { userId: "u1" });
  assert.ok(["control", "blue"].includes(variant));
  assert.equal(flags.getValue("button-color", { userId: "u1" }), variant === "blue" ? "blue" : "grey");
  flags.close();
});

test("the same user always gets the same variant", async () => {
  const flags = client(newState());
  await flags.ready();
  const first = flags.variant("button-color", { userId: "stable-user" });
  for (let i = 0; i < 50; i++) assert.equal(flags.variant("button-color", { userId: "stable-user" }), first);
  flags.close();
});

test("a failed refresh keeps the last good ruleset", async () => {
  const state = newState();
  const flags = client(state);
  await flags.ready();
  state.fail = true;
  await assert.rejects(flags.refresh(), /500/);
  assert.equal(flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } }), true);
  flags.close();
});

test("a rejected key gives a clear error", async () => {
  const state = newState({ reject: true });
  const flags = client(state);
  await assert.rejects(flags.ready(), /rejected the SDK key/);
  flags.close();
});

test("onChange runs after every successful load", async () => {
  const state = newState();
  let calls = 0;
  const flags = client(state, { onChange: () => calls++ });
  await flags.ready();
  await flags.refresh();
  assert.equal(calls, 2);
  flags.close();
});

test("fetch works when called detached, as browsers require", async () => {
  // Browsers throw "Illegal invocation" if fetch is called with the wrong `this`.
  const state = newState();
  const browserLikeFetch = function (url, options) {
    if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
    return fakeFetch(state)(url, options);
  };
  const flags = client(state, { fetch: browserLikeFetch });
  await flags.ready();
  assert.equal(flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } }), true);
  flags.close();
});

test("lastError records a failed load and clears after a good one", async () => {
  const state = newState({ fail: true });
  const flags = client(state);
  await assert.rejects(flags.ready(), /500/);
  assert.match(flags.lastError.message, /500/);
  state.fail = false;
  await flags.refresh();
  assert.equal(flags.lastError, null);
  flags.close();
});

const totalCounted = (posts, flagKey, variant) =>
  posts.flatMap((p) => p.counts).filter((c) => c.flagKey === flagKey && (variant === undefined || c.variant === variant))
    .reduce((sum, c) => sum + c.count, 0);

test("decisions are counted and sent as one batch on flush", async () => {
  const state = newState();
  const flags = client(state);
  await flags.ready();
  for (let i = 0; i < 4; i++) flags.isEnabled("new-checkout", { userId: `u${i}`, attributes: { plan: "pro" } }); // all "on"
  flags.isEnabled("new-checkout", { userId: "u9", attributes: { plan: "free" } }); // "off"
  flags.variant("button-color", { userId: "u1" });
  flags.getValue("no-such-flag", { userId: "u1" }); // unknown flags are not counted
  flags.explain("new-checkout", { userId: "u1" }); // debugging calls are not counted

  await flags.flush();
  assert.equal(state.posts.length, 1, "one request for the whole batch");
  assert.equal(totalCounted(state.posts, "new-checkout", "on"), 4);
  assert.equal(totalCounted(state.posts, "new-checkout", "off"), 1);
  assert.equal(totalCounted(state.posts, "button-color"), 1);
  assert.equal(totalCounted(state.posts, "no-such-flag"), 0);
  flags.close();
});

test("counts survive a failed send and go out on the next flush", async () => {
  const state = newState({ postFails: true });
  const flags = client(state);
  await flags.ready();
  flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } });
  await flags.flush(); // fails, counts are kept
  state.postFails = false;
  await flags.flush();
  assert.equal(totalCounted(state.posts, "new-checkout", "on"), 1);
  flags.close();
});

test("trackEvaluations: false sends nothing", async () => {
  const state = newState();
  const flags = client(state, { trackEvaluations: false });
  await flags.ready();
  flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } });
  await flags.flush();
  flags.close();
  assert.equal(state.posts.length, 0);
});

test("close() sends the counts that are still waiting", async () => {
  const state = newState();
  const flags = client(state);
  await flags.ready();
  flags.isEnabled("new-checkout", { userId: "u1", attributes: { plan: "pro" } });
  flags.close();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(totalCounted(state.posts, "new-checkout", "on"), 1);
});

test("status and lastUpdated reflect the load", async () => {
  const flags = client(newState());
  assert.equal(flags.status, "starting");
  await flags.ready();
  assert.ok(flags.lastUpdated instanceof Date);
  assert.equal(flags.status, "polling", "realtime off means polling");
  flags.close();
  assert.equal(flags.status, "closed");
});
