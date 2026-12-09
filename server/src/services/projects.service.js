import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { withTransaction } from "../lib/transaction.js";
import { randomToken, sha256 } from "../lib/tokens.js";

export const ENVIRONMENT_NAMES = ["dev", "staging", "prod"];

// Creates a new SDK key. The full key is returned once; the database keeps only the hash and prefix.
function newSdkKey(envName) {
  const key = `fs_${envName}_${randomToken(24)}`;
  return { key, hash: sha256(key), prefix: key.slice(0, 12) };
}

export async function listProjects(ownerId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.name, p.created_at, COUNT(e.id)::int AS environment_count
       FROM projects p
       LEFT JOIN environments e ON e.project_id = p.id
      WHERE p.owner_id = $1
      GROUP BY p.id
      ORDER BY p.created_at DESC`,
    [ownerId]
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
    environmentCount: r.environment_count,
  }));
}

// Creates the project and its three environments in one transaction.
// If any insert fails, nothing is saved.
export async function createProject(ownerId, name) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      "INSERT INTO projects (owner_id, name) VALUES ($1, $2) RETURNING id, name, created_at",
      [ownerId, name]
    );
    const project = { id: rows[0].id, name: rows[0].name, createdAt: rows[0].created_at };

    const environments = [];
    for (const envName of ENVIRONMENT_NAMES) {
      const sdk = newSdkKey(envName);
      const { rows: envRows } = await client.query(
        `INSERT INTO environments (project_id, name, sdk_key_hash, sdk_key_prefix)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, sdk_key_prefix`,
        [project.id, envName, sdk.hash, sdk.prefix]
      );
      environments.push({
        id: envRows[0].id,
        name: envRows[0].name,
        keyPrefix: envRows[0].sdk_key_prefix,
        sdkKey: sdk.key, // shown once, in this response only
      });
    }

    return { project, environments };
  });
}

// Returns the project only if this user owns it. Otherwise 404, so other users' projects stay invisible.
export async function getProject(ownerId, projectId) {
  const { rows } = await pool.query(
    "SELECT id, name, created_at FROM projects WHERE id = $1 AND owner_id = $2",
    [projectId, ownerId]
  );
  if (!rows[0]) throw new HttpError(404, "Project not found");

  const { rows: envRows } = await pool.query(
    `SELECT id, name, sdk_key_prefix FROM environments WHERE project_id = $1
      ORDER BY CASE name WHEN 'dev' THEN 1 WHEN 'staging' THEN 2 ELSE 3 END`,
    [projectId]
  );

  return {
    project: { id: rows[0].id, name: rows[0].name, createdAt: rows[0].created_at },
    environments: envRows.map((e) => ({ id: e.id, name: e.name, keyPrefix: e.sdk_key_prefix })),
  };
}

// Used by services that need to clear cached configs for a whole project.
export async function projectEnvironmentIds(client, projectId) {
  const { rows } = await client.query("SELECT id FROM environments WHERE project_id = $1", [projectId]);
  return rows.map((r) => r.id);
}

// Same ownership check as the other services. Exported so those services can share it.
export async function assertOwnedProject(client, ownerId, projectId) {
  const { rows } = await client.query("SELECT id, name FROM projects WHERE id = $1 AND owner_id = $2", [
    projectId,
    ownerId,
  ]);
  if (!rows[0]) throw new HttpError(404, "Project not found");
  return rows[0];
}

// Throws 404 unless the user owns the project. Used by routes that don't otherwise query the project.
export async function assertProjectOwner(ownerId, projectId) {
  const { rows } = await pool.query("SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2", [projectId, ownerId]);
  if (!rows[0]) throw new HttpError(404, "Project not found");
}

// Replaces an environment's SDK key. The old key stops working immediately.
export async function rotateEnvironmentKey(ownerId, projectId, environmentId) {
  // The join checks ownership in the same query that finds the environment.
  const { rows } = await pool.query(
    `SELECT e.name FROM environments e
       JOIN projects p ON p.id = e.project_id
      WHERE e.id = $1 AND e.project_id = $2 AND p.owner_id = $3`,
    [environmentId, projectId, ownerId]
  );
  if (!rows[0]) throw new HttpError(404, "Environment not found");

  const sdk = newSdkKey(rows[0].name);
  await pool.query(
    "UPDATE environments SET sdk_key_hash = $1, sdk_key_prefix = $2 WHERE id = $3",
    [sdk.hash, sdk.prefix, environmentId]
  );

  return { id: environmentId, name: rows[0].name, keyPrefix: sdk.prefix, sdkKey: sdk.key };
}
