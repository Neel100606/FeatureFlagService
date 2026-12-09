import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { withTransaction } from "../lib/transaction.js";
import { recordAudit } from "./audit.service.js";
import { getEnvironmentFlagConfig, invalidateEnvironments } from "./flagCache.js";

// Every function here checks that the project belongs to the caller before touching flags.
// A project the caller doesn't own returns 404, the same as a project that doesn't exist.
async function assertOwnedProject(client, ownerId, projectId) {
  const { rows } = await client.query(
    "SELECT id, name FROM projects WHERE id = $1 AND owner_id = $2",
    [projectId, ownerId]
  );
  if (!rows[0]) throw new HttpError(404, "Project not found");
  return rows[0];
}

async function projectEnvironmentIds(client, projectId) {
  const { rows } = await client.query("SELECT id FROM environments WHERE project_id = $1", [projectId]);
  return rows.map((r) => r.id);
}

// Returns the project's environments and every flag with its state in each environment.
export async function listFlags(ownerId, projectId) {
  const project = await assertOwnedProject(pool, ownerId, projectId);

  const { rows: envRows } = await pool.query(
    `SELECT id, name FROM environments WHERE project_id = $1
      ORDER BY CASE name WHEN 'dev' THEN 1 WHEN 'staging' THEN 2 ELSE 3 END`,
    [projectId]
  );

  const { rows } = await pool.query(
    `SELECT f.id, f.key, f.name, f.description, f.created_at, f.updated_at,
            fs.environment_id, fs.enabled, fs.version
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
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        states: {},
      });
    }
    if (r.environment_id) {
      flags.get(r.id).states[r.environment_id] = { enabled: r.enabled, version: r.version };
    }
  }

  return {
    project,
    environments: envRows,
    flags: [...flags.values()],
  };
}

export async function createFlag(ownerId, projectId, { key, name, description }) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    let flag;
    try {
      const { rows } = await client.query(
        `INSERT INTO flags (project_id, key, name, description)
         VALUES ($1, $2, $3, $4)
         RETURNING id, key, name, description, created_at, updated_at`,
        [projectId, key, name, description]
      );
      flag = rows[0];
    } catch (err) {
      // 23505 = unique violation: this project already has a flag with this key.
      if (err.code === "23505") throw new HttpError(409, `A flag with the key "${key}" already exists`);
      throw err;
    }

    // Every environment starts with the flag off.
    const envIds = await projectEnvironmentIds(client, projectId);
    for (const environmentId of envIds) {
      await client.query(
        "INSERT INTO flag_states (flag_id, environment_id, enabled) VALUES ($1, $2, false)",
        [flag.id, environmentId]
      );
    }

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.created",
      flagKey: key,
      after: { name, description },
    });

    return { flag, envIds };
  });

  // A new flag changes the config of every environment.
  await invalidateEnvironments(result.envIds);
  return result.flag;
}

// Renaming and describing a flag doesn't change what the SDK receives,
// so the cache is not cleared here.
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
        RETURNING id, key, name, description, created_at, updated_at`,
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
export async function setFlagEnabled(ownerId, projectId, flagId, environmentId, enabled) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      `SELECT f.key, e.name AS environment_name, fs.enabled AS before_enabled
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
        RETURNING enabled, version`,
      [enabled, flagId, environmentId]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.toggled",
      flagKey: current[0].key,
      environmentName: current[0].environment_name,
      before: { enabled: current[0].before_enabled },
      after: { enabled },
    });

    return { state: { enabled: rows[0].enabled, version: rows[0].version }, environmentId };
  });

  await invalidateEnvironments([result.environmentId]);
  return result.state;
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
