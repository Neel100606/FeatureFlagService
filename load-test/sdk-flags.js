// k6 load test for GET /sdk/flags, the endpoint every SDK calls to load its ruleset.
// setup() creates its own account, project and SDK key, so the test doesn't depend on any earlier data.
//
// Run with Docker (no k6 install needed). On Windows and macOS, the container reaches the host via host.docker.internal:
//   docker run --rm -i -e BASE_URL=http://host.docker.internal:4000 -e RATE=500 -e DURATION=30s grafana/k6 run - < load-test/sdk-flags.js
import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://host.docker.internal:4000";
const RATE = Number(__ENV.RATE || 500);
const DURATION = __ENV.DURATION || "30s";

export const options = {
  scenarios: {
    sdk_flags: {
      executor: "constant-arrival-rate",
      rate: RATE,
      timeUnit: "1s",
      duration: DURATION,
      preAllocatedVUs: Math.max(50, RATE / 2),
      maxVUs: Math.max(200, RATE * 2),
    },
  },
  // A run fails if more than 1% of requests fail. Latency is recorded, not enforced, so every run's numbers get saved.
  thresholds: { http_req_failed: ["rate<0.01"] },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

const JSON_HEADERS = { "Content-Type": "application/json" };

export function setup() {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const signup = http.post(`${BASE}/api/auth/signup`, JSON.stringify({ email: `load-${stamp}@example.com`, password: "correct-horse-5" }), { headers: JSON_HEADERS });
  if (signup.status !== 201) throw new Error(`signup failed: ${signup.status} ${signup.body}`);
  const token = signup.json("accessToken");
  const auth = { ...JSON_HEADERS, Authorization: `Bearer ${token}` };

  const project = http.post(`${BASE}/api/projects`, JSON.stringify({ name: `Load ${stamp}` }), { headers: auth }).json();
  const dev = project.environments.find((e) => e.name === "dev");
  http.post(`${BASE}/api/projects/${project.project.id}/flags`, JSON.stringify({ key: "checkout", name: "Checkout", kind: "boolean" }), { headers: auth });
  return { sdkKey: dev.sdkKey };
}

export default function (data) {
  const res = http.get(`${BASE}/sdk/flags`, { headers: { Authorization: `Bearer ${data.sdkKey}` } });
  check(res, { "status is 200": (r) => r.status === 200 });
}
