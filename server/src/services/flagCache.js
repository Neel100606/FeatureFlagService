import { pool } from "../db.js";
import { redis } from "../redis.js";

// Redis cache of each environment's evaluable config: every flag's state, rules and rollouts,
// plus the project's segments. This is exactly what the SDK needs to evaluate locally (Phase 4).
//
// Pattern: cache-aside with invalidation.
//   - Read: check Redis first. On a miss, read PostgreSQL and store the result.
//   - Write: change PostgreSQL, then delete the cached key. The next read rebuilds it.
// We delete instead of updating the cache in place, so the cache can't drift from the database.

const TTL_SECONDS = 60 * 60; // safety net: even a missed invalidation expires within an hour

const cacheKey = (environmentId) => `flags:env:${environmentId}`;

export async function getEnvironmentFlagConfig(environmentId) {
  const cached = await redis.get(cacheKey(environmentId));
  if (cached) return JSON.parse(cached);

  const { rows: flagRows } = await pool.query(
    `SELECT f.key, f.variants, fs.enabled, fs.version, fs.off_variant, fs.rules, fs.fallthrough
       FROM flag_states fs
       JOIN flags f ON f.id = fs.flag_id
      WHERE fs.environment_id = $1
      ORDER BY f.key`,
    [environmentId]
  );

  const { rows: segmentRows } = await pool.query(
    `SELECT s.key, s.conditions
       FROM segments s
       JOIN environments e ON e.project_id = s.project_id
      WHERE e.id = $1`,
    [environmentId]
  );

  const config = {
    environmentId,
    segments: Object.fromEntries(segmentRows.map((s) => [s.key, s.conditions])),
    flags: Object.fromEntries(
      flagRows.map((r) => [
        r.key,
        {
          enabled: r.enabled,
          version: r.version,
          offVariant: r.off_variant,
          variants: r.variants,
          rules: r.rules,
          fallthrough: r.fallthrough,
        },
      ])
    ),
  };

  await redis.set(cacheKey(environmentId), JSON.stringify(config), { EX: TTL_SECONDS });
  return config;
}

// Redis channel that tells every server instance which environments changed.
export const FLAG_CHANNEL = "flags:changed";

export async function invalidateEnvironments(environmentIds) {
  if (environmentIds.length === 0) return;
  await redis.del(environmentIds.map(cacheKey));
  // Tell the other server instances, so they can notify their connected SDKs.
  await redis.publish(FLAG_CHANNEL, JSON.stringify({ environmentIds }));
}
