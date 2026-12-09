import { evaluate } from "../evaluator/index.js";
import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { buildVariants, validateTargeting } from "../lib/targeting.js";
import { withTransaction } from "../lib/transaction.js";
import { recordAudit } from "./audit.service.js";
import { getEnvironmentFlagConfig, invalidateEnvironments } from "./flagCache.js";
import { assertOwnedProject, projectEnvironmentIds } from "./projects.service.js";

// Every function here checks that the project belongs to the caller before touching flags.
// A project the caller doesn't own returns 404, the same as a project that doesn't exist.

// Returns the project's environments, segments-free flag list, and every flag's state per environment.
// The full state of one environment's flag. Every audit entry for a state change stores this,
// so a rollback can restore exactly what the flag looked like after that change.
export function stateSnapshot({ enabled, version, off_variant, rules, fallthrough }) {
  return { enabled, version, offVariant: off_variant, rules, fallthrough };
}

export async function listFlags(ownerId, projectId) {
  const project = await assertOwnedProject(pool, ownerId, projectId);

  const { rows: envRows } = await pool.query(
    `SELECT id, name FROM environments WHERE project_id = $1
      ORDER BY CASE name WHEN 'dev' THEN 1 WHEN 'staging' THEN 2 ELSE 3 END`,
    [projectId]
  );

  const { rows } = await pool.query(
    `SELECT f.id, f.key, f.name, f.description, f.kind, f.variants, f.created_at, f.updated_at,
            fs.environment_id, fs.enabled, fs.version, fs.off_variant, fs.rules, fs.fallthrough
       FROM flags f
       LEFT JOIN flag_states fs ON fs.flag_id = f.id
      WHERE f.project_id = $1
      ORDER BY f.key`,
    [projectId]
  );

  // One row per flag and environment comes back. Group them into one object per flag.
  const flags = new Map();
  for (const r of rows) {
    if (!flags.has(r.id)) {
      flags.set(r.id, {
        id: r.id,
        key: r.key,
        name: r.name,
        description: r.description,
        kind: r.kind,
        variants: r.variants,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        states: {},
      });
    }
    if (r.environment_id) {
      flags.get(r.id).states[r.environment_id] = {
        enabled: r.enabled,
        version: r.version,
        offVariant: r.off_variant,
        rules: r.rules,
        fallthrough: r.fallthrough,
      };
    }
  }

  return { project, environments: envRows, flags: [...flags.values()] };
}

export async function createFlag(ownerId, projectId, { key, name, description, kind, variantKeys }) {
  const variants = buildVariants(kind, variantKeys);
  // A new flag is off everywhere. When it's switched on, it serves the first variant (boolean: on).
  const startVariant = kind === "boolean" ? "off" : variants[0].key;
  const startSplit = kind === "boolean" ? { on: 100 } : { [variants[0].key]: 100 };

  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    let flag;
    try {
      const { rows } = await client.query(
        `INSERT INTO flags (project_id, key, name, description, kind, variants)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, key, name, description, kind, variants, created_at, updated_at`,
        [projectId, key, name, description, kind, JSON.stringify(variants)]
      );
      flag = rows[0];
    } catch (err) {
      // 23505 = unique violation: this project already has a flag with this key.
      if (err.code === "23505") throw new HttpError(409, `A flag with the key "${key}" already exists`);
      throw err;
    }

    const envIds = await projectEnvironmentIds(client, projectId);
    for (const environmentId of envIds) {
      await client.query(
        `INSERT INTO flag_states (flag_id, environment_id, enabled, off_variant, rules, fallthrough)
         VALUES ($1, $2, false, $3, '[]'::jsonb, $4)`,
        [flag.id, environmentId, startVariant, JSON.stringify(startSplit)]
      );
    }

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.created",
      flagKey: key,
      after: { name, description, kind },
    });

    return { flag, envIds };
  });

  await invalidateEnvironments(result.envIds);
  return result.flag;
}

// Renaming and describing a flag doesn't change what the SDK receives, so the cache is not cleared.
export async function updateFlag(ownerId, projectId, flagId, changes) {
  return withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      "SELECT key, name, description FROM flags WHERE id = $1 AND project_id = $2 FOR UPDATE",
      [flagId, projectId]
    );
    if (!current[0]) throw new HttpError(404, "Flag not found");

    const before = { name: current[0].name, description: current[0].description };
    const after = {
      name: changes.name ?? before.name,
      description: changes.description ?? before.description,
    };

    const { rows } = await client.query(
      `UPDATE flags SET name = $1, description = $2, updated_at = now()
        WHERE id = $3
        RETURNING id, key, name, description, kind, variants, created_at, updated_at`,
      [after.name, after.description, flagId]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.updated",
      flagKey: current[0].key,
      before,
      after,
    });

    return rows[0];
  });
}

export async function deleteFlag(ownerId, projectId, flagId) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows } = await client.query(
      "DELETE FROM flags WHERE id = $1 AND project_id = $2 RETURNING key, name, description",
      [flagId, projectId]
    );
    if (!rows[0]) throw new HttpError(404, "Flag not found");

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.deleted",
      flagKey: rows[0].key,
      before: { name: rows[0].name, description: rows[0].description },
    });

    return { envIds: await projectEnvironmentIds(client, projectId) };
  });

  await invalidateEnvironments(result.envIds);
}

// Turns a flag on or off in one environment. Turning it off is the kill switch.
// `action` names the audit entry: flag.toggled (dashboard), flag.scheduled or flag.killed.
export async function setFlagEnabled(ownerId, projectId, flagId, environmentId, enabled, { action = "flag.toggled" } = {}) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      `SELECT f.key, e.name AS environment_name, fs.enabled AS before_enabled,
              fs.version AS before_version, fs.off_variant, fs.rules, fs.fallthrough
         FROM flag_states fs
         JOIN flags f ON f.id = fs.flag_id
         JOIN environments e ON e.id = fs.environment_id
        WHERE fs.flag_id = $1 AND fs.environment_id = $2 AND f.project_id = $3
        FOR UPDATE OF fs`,
      [flagId, environmentId, projectId]
    );
    if (!current[0]) throw new HttpError(404, "Flag not found in this environment");

    const { rows } = await client.query(
      `UPDATE flag_states SET enabled = $1, version = version + 1, updated_at = now()
        WHERE flag_id = $2 AND environment_id = $3
        RETURNING enabled, version, off_variant, rules, fallthrough`,
      [enabled, flagId, environmentId]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action,
      flagKey: current[0].key,
      environmentName: current[0].environment_name,
      before: stateSnapshot({
        enabled: current[0].before_enabled,
        version: current[0].before_version,
        off_variant: current[0].off_variant,
        rules: current[0].rules,
        fallthrough: current[0].fallthrough,
      }),
      after: stateSnapshot(rows[0]),
    });

    return { state: { enabled: rows[0].enabled, version: rows[0].version }, environmentId };
  });

  await invalidateEnvironments([result.environmentId]);
  return result.state;
}

// Replaces one environment's targeting for a flag: off variant, rules and default split.
// The whole config is sent each time, so the validator sees everything together.
export async function updateTargeting(ownerId, projectId, flagId, environmentId, input) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      `SELECT f.key, f.variants, e.name AS environment_name,
              fs.enabled, fs.version AS before_version, fs.off_variant, fs.rules, fs.fallthrough
         FROM flag_states fs
         JOIN flags f ON f.id = fs.flag_id
         JOIN environments e ON e.id = fs.environment_id
        WHERE fs.flag_id = $1 AND fs.environment_id = $2 AND f.project_id = $3
        FOR UPDATE OF fs`,
      [flagId, environmentId, projectId]
    );
    if (!current[0]) throw new HttpError(404, "Flag not found in this environment");

    const { rows: segmentRows } = await client.query("SELECT key FROM segments WHERE project_id = $1", [projectId]);
    validateTargeting(input, {
      variants: current[0].variants,
      segmentKeys: new Set(segmentRows.map((s) => s.key)),
    });

    const before = stateSnapshot({
      enabled: current[0].enabled,
      version: current[0].before_version,
      off_variant: current[0].off_variant,
      rules: current[0].rules,
      fallthrough: current[0].fallthrough,
    });

    const { rows } = await client.query(
      `UPDATE flag_states
          SET off_variant = $1, rules = $2, fallthrough = $3, version = version + 1, updated_at = now()
        WHERE flag_id = $4 AND environment_id = $5
        RETURNING enabled, version, off_variant, rules, fallthrough`,
      [input.offVariant, JSON.stringify(input.rules), JSON.stringify(input.fallthrough), flagId, environmentId]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.targeting_updated",
      flagKey: current[0].key,
      environmentName: current[0].environment_name,
      before,
      after: stateSnapshot(rows[0]),
    });

    return { row: rows[0], environmentId };
  });

  await invalidateEnvironments([result.environmentId]);
  const r = result.row;
  return { enabled: r.enabled, version: r.version, offVariant: r.off_variant, rules: r.rules, fallthrough: r.fallthrough };
}

// Runs the evaluator for one user, on the same cached config the SDK will use.
// This is what the dashboard's "preview user" box calls.
export async function previewEvaluation(ownerId, projectId, flagId, environmentId, context) {
  await assertOwnedProject(pool, ownerId, projectId);

  const { rows } = await pool.query(
    `SELECT f.key FROM flags f
       JOIN flag_states fs ON fs.flag_id = f.id
      WHERE f.id = $1 AND f.project_id = $2 AND fs.environment_id = $3`,
    [flagId, projectId, environmentId]
  );
  if (!rows[0]) throw new HttpError(404, "Flag not found in this environment");

  const config = await getEnvironmentFlagConfig(environmentId);
  const flag = config.flags[rows[0].key];
  if (!flag) throw new HttpError(404, "Flag not found in this environment");

  const result = evaluate({ flagKey: rows[0].key, ...flag }, { key: context.userId, attributes: context.attributes }, config.segments);
  return { ...result, flagVersion: flag.version };
}

// Returns the cached config for one environment (what the SDK will receive in Phase 4).
export async function getFlagConfig(ownerId, projectId, environmentId) {
  await assertOwnedProject(pool, ownerId, projectId);

  const { rows } = await pool.query("SELECT id FROM environments WHERE id = $1 AND project_id = $2", [
    environmentId,
    projectId,
  ]);
  if (!rows[0]) throw new HttpError(404, "Environment not found");

  return getEnvironmentFlagConfig(environmentId);
}
