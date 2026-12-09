import { randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { redis } from "../redis.js";
import { assertOwnedProject } from "./projects.service.js";

// Evaluation counts: how often each flag's variant was served, per environment and minute.
//
// The SDK batches its counts and sends them every few seconds. Each batch becomes HINCRBY calls on one Redis
// hash, so a busy site costs a few Redis writes per batch, not one database write per check.
// Once a minute, the worker moves the hash aside with RENAME (atomic) and writes its contents to PostgreSQL.
// Anything counted during the move lands in a new hash, so no increment is lost.

const PENDING = "evals:pending";

// Live buckets: 10-second slices of recent counts, used for the per-second monitoring view.
export const LIVE_BUCKET_MS = 10_000;
const LIVE_TTL_SECONDS = 180;
export const liveKey = (environmentId, bucketStart) => `evals:live:${environmentId}:${bucketStart}`;
const FLUSHING = "evals:flushing:";
const PROCESSING = "evals:processing:";

// The hash field identifies one row: environment, flag, variant and minute. JSON keeps any key characters safe.
const fieldFor = (environmentId, flagKey, variant, minute) => JSON.stringify([environmentId, flagKey, variant, minute]);

function currentMinute() {
  return new Date(Math.floor(Date.now() / 60000) * 60000).toISOString();
}

// API: add one batch from an SDK. `counts` is [{ flagKey, variant, count }], already validated.
export async function recordEvaluations(environmentId, counts) {
  const minute = currentMinute();
  const bucket = liveKey(environmentId, Math.floor(Date.now() / LIVE_BUCKET_MS) * LIVE_BUCKET_MS);
  const multi = redis.multi();
  for (const { flagKey, variant, count } of counts) {
    multi.hIncrBy(PENDING, fieldFor(environmentId, flagKey, variant, minute), count);
    multi.hIncrBy(bucket, JSON.stringify([flagKey, variant]), count);
  }
  multi.expire(bucket, LIVE_TTL_SECONDS);
  await multi.exec();
}

// Worker: write every pending count to PostgreSQL. Safe to run on several workers at once, because each
// hash is claimed with an atomic RENAME before it is read.
export async function flushEvaluationCounts() {
  // Step 1: move the live hash aside. New counts go to a fresh hash from now on.
  if (await redis.exists(PENDING)) {
    try {
      await redis.rename(PENDING, FLUSHING + randomUUID());
    } catch {
      // Another worker moved it first. Its hash is picked up below.
    }
  }

  // Step 2: write every moved-aside hash. A hash left over from a failed run is retried here too.
  let rows = 0;
  for await (const key of keysMatching(`${FLUSHING}*`)) {
    const id = key.slice(FLUSHING.length);
    const claimed = PROCESSING + id;
    try {
      await redis.rename(key, claimed); // claim it, so another worker skips it
    } catch (err) {
      if (/no such key/i.test(err.message)) continue; // another worker claimed it first
      throw err;
    }
    try {
      rows += await writeHash(claimed);
      await redis.del(claimed);
    } catch (err) {
      await redis.rename(claimed, key).catch(() => {}); // put it back for the next run
      throw err;
    }
  }
  return { rows };
}

// node-redis returns SCAN results in batches (arrays of keys). This flattens them into one key at a time.
async function* keysMatching(pattern) {
  for await (const batch of redis.scanIterator({ MATCH: pattern, COUNT: 100 })) {
    for (const key of Array.isArray(batch) ? batch : [batch]) yield key;
  }
}

async function writeHash(key) {
  const hash = await redis.hGetAll(key);
  const entries = Object.entries(hash);
  if (entries.length === 0) return 0;

  const environmentIds = [];
  const flagKeys = [];
  const variants = [];
  const minutes = [];
  const counts = [];
  for (const [field, value] of entries) {
    const [environmentId, flagKey, variant, minute] = JSON.parse(field);
    environmentIds.push(environmentId);
    flagKeys.push(flagKey);
    variants.push(variant);
    minutes.push(minute);
    counts.push(Number(value));
  }

  // One statement for the whole batch. Adding to an existing row keeps counts from earlier batches.
  await pool.query(
    `INSERT INTO evaluation_counts (environment_id, flag_key, variant, minute, count)
     SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::timestamptz[], $5::bigint[])
     ON CONFLICT (environment_id, flag_key, variant, minute)
     DO UPDATE SET count = evaluation_counts.count + EXCLUDED.count`,
    [environmentIds, flagKeys, variants, minutes, counts]
  );
  return entries.length;
}

// Dashboard: totals per flag and variant for one environment over the last `hours` hours.
export async function getEvaluationTotals(ownerId, projectId, environmentId, hours) {
  await assertOwnedProject(pool, ownerId, projectId);
  const { rows } = await pool.query(
    `SELECT ec.flag_key, ec.variant, SUM(ec.count)::bigint AS total
       FROM evaluation_counts ec
       JOIN environments e ON e.id = ec.environment_id
      WHERE ec.environment_id = $1 AND e.project_id = $2
        AND ec.minute >= now() - make_interval(hours => $3)
      GROUP BY ec.flag_key, ec.variant
      ORDER BY ec.flag_key, ec.variant`,
    [environmentId, projectId, hours]
  );
  return rows.map((r) => ({ flagKey: r.flag_key, variant: r.variant, total: Number(r.total) }));
}
