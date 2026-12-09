import { io } from "socket.io-client";
import { evaluate } from "./evaluator/index.js";

// The Flagship SDK client.
//
// How it works:
//   1. On start, it fetches the environment's full ruleset once: GET /sdk/flags.
//   2. Every flag decision is made locally from that copy. No network call per check, so checks are fast
//      and keep working if the server is down.
//   3. It keeps a live Socket.IO connection. When flags change, the server says so and the SDK fetches the
//      ruleset again.
//   4. If the socket drops, it polls /sdk/flags on an interval until the socket reconnects.
//   5. It counts how often each variant is served, and sends the counts in one batch every few seconds
//      (POST /sdk/evaluations). A check never waits for that request.
//
// The copy in memory is the last ruleset that loaded successfully. A failed refresh never clears it.

const DEFAULT_POLL_INTERVAL_MS = 30_000;
const DEFAULT_FLUSH_MS = 10_000;
const MAX_PENDING_COUNTS = 1000; // bounds memory if the server stays unreachable

export class FlagshipClient {
  #options;
  #config = null;
  #socket = null;
  #pollTimer = null;
  #ready;
  #status = "starting"; // "starting" | "live" | "polling" | "closed"
  #lastUpdated = null;
  #lastError = null;
  #counts = new Map(); // JSON [flagKey, variant] -> decisions not yet sent
  #flushTimer = null;
  #onPageHide = null;

  constructor({
    sdkKey,
    baseUrl = "http://localhost:4000",
    pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
    realtime = true,
    trackEvaluations = true,
    evaluationFlushMs = DEFAULT_FLUSH_MS,
    onChange,
    fetch: fetchImpl = globalThis.fetch,
  } = {}) {
    if (!sdkKey) throw new Error("sdkKey is required. Copy it from the environment in the Flagship dashboard.");
    this.#options = {
      sdkKey,
      baseUrl: baseUrl.replace(/\/$/, ""),
      pollIntervalMs,
      realtime,
      trackEvaluations,
      evaluationFlushMs,
      onChange,
      fetch: fetchImpl,
    };
    this.#ready = this.#start();
    // Stops an unhandled rejection if the app never awaits ready(). Each call still sees the error.
    this.#ready.catch(() => {});
  }

  // Resolves once the first ruleset is loaded. Rejects if the key is wrong or the server is unreachable.
  // Decisions made before this resolves use the defaults you pass to them.
  ready() {
    return this.#ready;
  }

  // "starting", "live" (socket connected), "polling" (socket down, polling every interval) or "closed".
  get status() {
    return this.#status;
  }

  // When the last successful ruleset load finished, as a Date, or null before the first one.
  get lastUpdated() {
    return this.#lastUpdated;
  }

  // The error from the most recent failed load, or null. Cleared by the next successful load.
  get lastError() {
    return this.#lastError;
  }

  // True when the flag resolves to the value `true` for this user. Use `defaultValue` if the flag is unknown.
  isEnabled(flagKey, user, defaultValue = false) {
    const result = this.#decide(flagKey, user);
    if (!result) return defaultValue;
    this.#count(flagKey, result);
    return result.value === true;
  }

  // The variant key (for example "control" or "blue") for this user, or `defaultValue` if the flag is unknown.
  variant(flagKey, user, defaultValue = undefined) {
    const result = this.#decide(flagKey, user);
    if (!result) return defaultValue;
    this.#count(flagKey, result);
    return result.variant;
  }

  // The value of the variant (for example true, or a string you set on the variant). Falls back to `defaultValue`.
  getValue(flagKey, user, defaultValue = undefined) {
    const result = this.#decide(flagKey, user);
    if (!result || result.value === undefined) return defaultValue;
    this.#count(flagKey, result);
    return result.value;
  }

  // Full decision with the reason, for debugging: { variant, value, reason }. Null if the flag is unknown.
  // Debugging calls are not counted.
  explain(flagKey, user) {
    return this.#decide(flagKey, user);
  }

  // Reloads the ruleset now. Usually not needed: the SDK does this itself on every change.
  async refresh() {
    // Take fetch out of the options object before calling it. Browsers throw "Illegal invocation"
    // when fetch is called with another object as `this`.
    const fetchImpl = this.#options.fetch;
    try {
      const response = await fetchImpl(`${this.#options.baseUrl}/sdk/flags`, {
        headers: { Authorization: `Bearer ${this.#options.sdkKey}` },
      });
      if (response.status === 401) {
        throw new Error("Flagship rejected the SDK key. Check that it's the key for this environment.");
      }
      if (!response.ok) {
        throw new Error(`Flagship returned ${response.status} while loading flags`);
      }
      this.#config = await response.json();
      this.#lastUpdated = new Date();
      this.#lastError = null;
    } catch (err) {
      this.#lastError = err;
      throw err;
    }
    this.#options.onChange?.(this);
  }

  // Sends the counts collected so far. Runs on a timer, when a browser page is hidden, and on close().
  // If the send fails, the counts go back in the queue for the next attempt.
  async flush() {
    if (this.#counts.size === 0) return;
    const batch = [...this.#counts].map(([key, count]) => {
      const [flagKey, variant] = JSON.parse(key);
      return { flagKey, variant, count };
    });
    this.#counts.clear();

    const fetchImpl = this.#options.fetch;
    try {
      const response = await fetchImpl(`${this.#options.baseUrl}/sdk/evaluations`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.#options.sdkKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ counts: batch }),
        keepalive: true, // lets the request finish while the page is closing
      });
      if (!response.ok) throw new Error(`status ${response.status}`);
    } catch {
      for (const { flagKey, variant, count } of batch) this.#add(flagKey, variant, count);
      if (this.#counts.size > MAX_PENDING_COUNTS) {
        this.#counts = new Map([...this.#counts].slice(-MAX_PENDING_COUNTS));
      }
    }
  }

  close() {
    this.#status = "closed";
    this.#stopPolling();
    this.#stopTracking();
    this.#socket?.close();
    this.#socket = null;
  }

  async #start() {
    await this.refresh();
    if (this.#options.trackEvaluations) this.#startTracking();
    if (this.#options.realtime) {
      this.#connectRealtime();
    } else {
      this.#startPolling();
    }
  }

  #startTracking() {
    this.#flushTimer = setInterval(() => this.flush(), this.#options.evaluationFlushMs);
    // In a browser, send what's left when the page is hidden or closed.
    this.#onPageHide = () => this.flush();
    globalThis.addEventListener?.("pagehide", this.#onPageHide);
  }

  #stopTracking() {
    clearInterval(this.#flushTimer);
    this.#flushTimer = null;
    if (this.#onPageHide) globalThis.removeEventListener?.("pagehide", this.#onPageHide);
    this.#onPageHide = null;
    this.flush();
  }

  #count(flagKey, result) {
    if (!this.#options.trackEvaluations) return;
    this.#add(flagKey, result.variant, 1);
  }

  #add(flagKey, variant, count) {
    const key = JSON.stringify([flagKey, variant]);
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + count);
  }

  #connectRealtime() {
    this.#socket = io(this.#options.baseUrl, {
      auth: { sdkKey: this.#options.sdkKey },
      reconnectionDelayMax: 10_000,
    });

    this.#socket.on("connect", () => {
      this.#status = "live";
      this.#stopPolling();
      // Anything that changed while we were disconnected is caught up here.
      this.#refreshQuietly();
    });

    this.#socket.on("flags:changed", () => this.#refreshQuietly());

    const fallBackToPolling = () => {
      if (this.#status === "closed") return;
      this.#status = "polling";
      this.#startPolling();
    };
    this.#socket.on("disconnect", fallBackToPolling);
    this.#socket.on("connect_error", fallBackToPolling);
  }

  #startPolling() {
    if (this.#pollTimer || this.#status === "closed") return;
    this.#status = "polling";
    this.#pollTimer = setInterval(() => this.#refreshQuietly(), this.#options.pollIntervalMs);
  }

  #stopPolling() {
    clearInterval(this.#pollTimer);
    this.#pollTimer = null;
  }

  // A failed background refresh keeps the last good ruleset. It shouldn't crash the app.
  #refreshQuietly() {
    this.refresh().catch((err) => console.warn("[flagship] refresh failed:", err.message));
  }

  #decide(flagKey, user = {}) {
    const flag = this.#config?.flags[flagKey];
    if (!flag) return null;
    const context = {
      key: String(user.userId ?? user.id ?? ""),
      attributes: user.attributes ?? {},
    };
    return evaluate({ flagKey, ...flag }, context, this.#config.segments);
  }
}
