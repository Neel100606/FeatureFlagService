# flagship-feature-flags

The Flagship client SDK. It fetches an environment's flag rules once, makes every decision locally, and
keeps them up to date in real time. Checks never wait on the network.

```js
import { FlagshipClient } from "flagship-feature-flags";

const flags = new FlagshipClient({
  sdkKey: process.env.FLAGSHIP_SDK_KEY, // copy from the environment in the dashboard
  baseUrl: "https://flags.example.com",
});

await flags.ready(); // resolves after the first ruleset loads

if (flags.isEnabled("new-checkout", { userId: "u_123", attributes: { plan: "pro" } })) {
  // show the new checkout
}

const color = flags.getValue("button-color", { userId: "u_123" }, "grey");
```

## API

| Method | Returns |
|---|---|
| `ready()` | A promise. Resolves after the first ruleset loads. Rejects if the key is rejected or the server can't be reached. |
| `isEnabled(flag, user, default = false)` | `true` when the flag's value is `true` for this user. |
| `variant(flag, user, default)` | The variant key, for example `"control"`. |
| `getValue(flag, user, default)` | The variant's value. |
| `explain(flag, user)` | `{ variant, value, reason }`, for debugging. `null` if the flag is unknown. |
| `refresh()` | Reloads the ruleset now. Usually not needed. |
| `status` | `"starting"`, `"live"` (socket connected), `"polling"` or `"closed"`. |
| `lastUpdated` | When the last successful load finished, or `null`. |
| `lastError` | The most recent load error, or `null`. |
| `close()` | Stops the socket and polling. |

`user` is `{ userId, attributes }`. Use the same `userId` on every request for a given person, so they
keep the same variant. Attribute names and values must match the ones your rules use.

## Options

| Option | Default | Meaning |
|---|---|---|
| `sdkKey` | required | The key of one environment. Each environment has its own key. |
| `baseUrl` | `http://localhost:4000` | Where the Flagship API runs. |
| `realtime` | `true` | Use the Socket.IO connection. If `false`, the SDK only polls. |
| `pollIntervalMs` | `30000` | How often to fetch while the socket is down, or when `realtime` is `false`. |
| `onChange` | none | Called after each successful load. Use it to redraw your UI. |
| `trackEvaluations` | `true` | Count how often each variant is served and send the counts in batches. Set `false` to send nothing. |
| `evaluationFlushMs` | `10000` | How often to send the batched counts. Counts are also sent when the page is hidden or `close()` runs. |

## How it works

1. `ready()` fetches `GET /sdk/flags` once. The response is every flag's state, rules and rollouts for the
   environment, plus the segments.
2. Each check evaluates that copy locally. No network call, so checks are fast and keep working if the server is down.
3. A Socket.IO connection, authenticated with the key, joins a room for the environment. When a flag changes,
   the server sends `flags:changed`, and the SDK fetches the ruleset again.
4. If the socket drops, the SDK polls every `pollIntervalMs`. When the socket reconnects, it fetches once more
   to catch anything it missed.

## Notes

- **Counts are batched.** Each `isEnabled`, `variant` or `getValue` call adds one to an in-memory count.
  `explain()` isn't counted. The counts go out in one request every few seconds, so a busy page sends a
  few requests a minute, not one per check. If a send fails, the counts are kept for the next try.
- **The evaluator is a copy.** `src/evaluator/` is the same code as the server's `server/src/evaluator/`, so
  the SDK and the dashboard preview always agree. `npm test` fails if the two copies differ.
- **Browser keys are public.** An SDK key can read one environment's flags, and anything in the browser can
  be read by the user. Put secret logic on the server, and use the key only for flags.
- Runs in Node 24 or newer and in modern browsers. It uses only `fetch` and no Node APIs.

## Tests

```powershell
cd sdk
npm install
npm test
```
