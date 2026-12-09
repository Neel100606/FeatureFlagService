# Load test results: GET /sdk/flags

Each SDK calls `GET /sdk/flags` to load its ruleset. This test sends a constant rate of requests with k6 and records
throughput and latency. The script is [sdk-flags.js](sdk-flags.js). Each run lasts 30 seconds, except the 200 and 4000 runs,
which lasted 20 seconds.

## Setup

- **Machine:** one Windows 11 laptop. The API, Redis, PostgreSQL and k6 all ran on this machine.
- **API:** one Node.js process (`node src/index.js`), with the default configuration.
- **Redis:** Redis 7 in Docker, serving the environment's flag config from cache.
- **k6:** `grafana/k6` in Docker, on the same laptop.
- **Request:** `GET /sdk/flags` with an SDK key. Each environment's config is cached in Redis after the first request.

These numbers measure one API process on one laptop, with the load generator sharing the same CPU. They are a floor for
this code, not a production capacity claim. Running the API on more instances or on separate hardware would raise them.

## Results

| Target rate | Achieved rate | p50 | p95 | p99 | Failed | Notes |
|---:|---:|---:|---:|---:|---:|---|
| 200 req/s | 197 req/s | 2.15 ms | 3.12 ms | 3.92 ms | 0.00% | Steady |
| 500 req/s | 496 req/s | 1.88 ms | 2.87 ms | 3.68 ms | 0.00% | Steady |
| 1,000 req/s | 991 req/s | 2.01 ms | 3.18 ms | 7.17 ms | 0.00% | Steady |
| 2,000 req/s | 1,982 req/s | 2.72 ms | 5.38 ms | 29.11 ms | 0.00% | Near the top of the steady range |
| 4,000 req/s | 1,765 req/s | 1.54 s | 2.19 s | 2.24 s | 0.51% | Overloaded: throughput levels off, requests queue and 15,166 iterations are dropped |

## Reading the numbers

- **Sustained throughput:** about 2,000 requests per second on this laptop, with p95 under 6 ms and no failures.
- **Where it breaks:** between 2,000 and 4,000 requests per second. Past that, the API can't keep up. Latency grows to
  seconds, and some requests fail.
- **Why it's fast:** the environment's ruleset is served from Redis, so most requests skip PostgreSQL. The response has
  `Cache-Control: no-store`, so browsers don't reuse a stale copy; the Redis cache is what keeps it cheap.

## Reproduce

Start the API, then run from the repository root:

```powershell
docker run --rm -i -e BASE_URL=http://host.docker.internal:4000 -e RATE=2000 -e DURATION=30s grafana/k6 run - < load-test/sdk-flags.js
```

Change `RATE` to try other target rates.
