import { pool } from "../db.js";
import { redis } from "../redis.js";

// Redis cache of each environment's flag states. This is the copy the SDK will read
// in Phase 4, so it has to be fast and never stale.
//
// Pattern: cache-aside with invalidation.
//   - Read: check Redis first. On a miss, read PostgreSQL and store the result.
//   - Write: change PostgreSQL, then delete the cached key. The next read rebuilds it.
// We delete instead of updating the cache in place. Deleting can't leave the cache out of
// step with the database, and the next read is the only work it costs.

const TTL_SECONDS = 60 * 60; // safety net: even a missed invalidation expires within an hour

const cacheKey = (environmentId) => `flags:env:${environmentId}`;

export async function getEnvironmentFlagConfig(environmentId) {
  const cached = await redis.get(cacheKey(environmentId));
  if (cached) return JSON.parse(cached);

  const { rows } = await pool.query(
    `SELECT f.key, fs.enabled, fs.version
       FROM flag_states fs
       JOIN flags f ON f.id = fs.flag_id
      WHERE fs.environment_id = $1
      ORDER BY f.key`,
    [environmentId]
  );

  const config = {
    environmentId,
    flags: Object.fromEntries(rows.map((r) => [r.key, { enabled: r.enabled, version: r.version }])),
  };

  await redis.set(cacheKey(environmentId), JSON.stringify(config), { EX: TTL_SECONDS });
  return config;
}

export async function invalidateEnvironments(environmentIds) {
  if (environmentIds.length === 0) return;
  await redis.del(environmentIds.map(cacheKey));
}
