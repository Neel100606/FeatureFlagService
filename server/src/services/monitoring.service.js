import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { redis } from "../redis.js";
import { assertOwnedProject } from "./projects.service.js";
import { ratesFromBuckets } from "../lib/rates.js";
import { LIVE_BUCKET_MS, liveKey } from "./evaluationCounts.service.js";

// Live monitoring: evaluations per second, per flag and variant, for the last minute.
// Live buckets are 10 seconds long, written by the API as batches arrive (see evaluationCounts.service.js).
// The history comes from PostgreSQL, one total per minute, so it lags by about a minute.

const WINDOW_SECONDS = 60;

async function assertEnvironmentInProject(ownerId, projectId, environmentId) {
  await assertOwnedProject(pool, ownerId, projectId);
  const { rows } = await pool.query("SELECT 1 FROM environments WHERE id = $1 AND project_id = $2", [
    environmentId,
    projectId,
  ]);
  if (!rows[0]) {
    throw new HttpError(404, "Environment not found in this project");
  }
}

export async function getMonitoring(ownerId, projectId, environmentId, historyMinutes = 30) {
  await assertEnvironmentInProject(ownerId, projectId, environmentId);

  // The last six buckets cover the last minute, including the one that's still filling.
  const now = Date.now();
  const current = Math.floor(now / LIVE_BUCKET_MS) * LIVE_BUCKET_MS;
  const starts = Array.from({ length: WINDOW_SECONDS / (LIVE_BUCKET_MS / 1000) }, (_, i) => current - i * LIVE_BUCKET_MS);
  const buckets = await Promise.all(starts.map((start) => redis.hGetAll(liveKey(environmentId, start))));
  const rates = ratesFromBuckets(buckets, WINDOW_SECONDS);

  const { rows } = await pool.query(
    `SELECT ec.minute, SUM(ec.count)::bigint AS total
       FROM evaluation_counts ec
      WHERE ec.environment_id = $1 AND ec.minute >= now() - make_interval(mins => $2)
      GROUP BY ec.minute
      ORDER BY ec.minute`,
    [environmentId, historyMinutes]
  );

  return {
    windowSeconds: WINDOW_SECONDS,
    perSecond: Math.round(rates.reduce((sum, r) => sum + r.perSecond, 0) * 100) / 100,
    rates,
    history: rows.map((r) => ({ minute: r.minute, total: Number(r.total) })),
  };
}
