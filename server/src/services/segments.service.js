import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { assertNoSegmentReferences } from "../lib/targeting.js";
import { withTransaction } from "../lib/transaction.js";
import { recordAudit } from "./audit.service.js";
import { invalidateEnvironments } from "./flagCache.js";
import { assertOwnedProject, projectEnvironmentIds } from "./projects.service.js";

// Segment membership changes how flags evaluate in every environment, so writes clear all of them.

export async function listSegments(ownerId, projectId) {
  await assertOwnedProject(pool, ownerId, projectId);
  const { rows } = await pool.query(
    "SELECT id, key, name, conditions, updated_at FROM segments WHERE project_id = $1 ORDER BY key",
    [projectId]
  );
  return rows.map((r) => ({ id: r.id, key: r.key, name: r.name, conditions: r.conditions, updatedAt: r.updated_at }));
}

export async function createSegment(ownerId, projectId, { key, name, conditions }) {
  assertNoSegmentReferences(conditions);

  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    let segment;
    try {
      const { rows } = await client.query(
        `INSERT INTO segments (project_id, key, name, conditions)
         VALUES ($1, $2, $3, $4)
         RETURNING id, key, name, conditions`,
        [projectId, key, name, JSON.stringify(conditions)]
      );
      segment = rows[0];
    } catch (err) {
      if (err.code === "23505") throw new HttpError(409, `A segment with the key "${key}" already exists`);
      throw err;
    }

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "segment.created",
      flagKey: key,
      after: { name, conditions },
    });

    return { segment, envIds: await projectEnvironmentIds(client, projectId) };
  });

  await invalidateEnvironments(result.envIds);
  return result.segment;
}

export async function updateSegment(ownerId, projectId, segmentId, changes) {
  if (changes.conditions) assertNoSegmentReferences(changes.conditions);

  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      "SELECT key, name, conditions FROM segments WHERE id = $1 AND project_id = $2 FOR UPDATE",
      [segmentId, projectId]
    );
    if (!current[0]) throw new HttpError(404, "Segment not found");

    const before = { name: current[0].name, conditions: current[0].conditions };
    const after = {
      name: changes.name ?? before.name,
      conditions: changes.conditions ?? before.conditions,
    };

    const { rows } = await client.query(
      `UPDATE segments SET name = $1, conditions = $2, updated_at = now()
        WHERE id = $3
        RETURNING id, key, name, conditions`,
      [after.name, JSON.stringify(after.conditions), segmentId]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "segment.updated",
      flagKey: current[0].key,
      before,
      after,
    });

    return { segment: rows[0], conditionsChanged: changes.conditions !== undefined, envIds: await projectEnvironmentIds(client, projectId) };
  });

  // Renaming doesn't change who is in the segment, so only condition changes clear the cache.
  if (result.conditionsChanged) await invalidateEnvironments(result.envIds);
  return result.segment;
}

export async function deleteSegment(ownerId, projectId, segmentId) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: current } = await client.query(
      "SELECT key, name, conditions FROM segments WHERE id = $1 AND project_id = $2 FOR UPDATE",
      [segmentId, projectId]
    );
    if (!current[0]) throw new HttpError(404, "Segment not found");

    // Refuse to delete a segment that a rule still uses, so no rule ends up pointing at nothing.
    const { rows: usage } = await client.query(
      `SELECT f.key AS flag_key
         FROM flag_states fs
         JOIN flags f ON f.id = fs.flag_id
        WHERE f.project_id = $1
          AND jsonb_path_exists(fs.rules, '$[*].conditions[*] ? (@.segment == $key)', jsonb_build_object('key', $2::text))
        LIMIT 1`,
      [projectId, current[0].key]
    );
    if (usage[0]) {
      throw new HttpError(409, `This segment is used by a rule on the flag "${usage[0].flag_key}". Remove it from that rule first`);
    }

    await client.query("DELETE FROM segments WHERE id = $1", [segmentId]);

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "segment.deleted",
      flagKey: current[0].key,
      before: { name: current[0].name, conditions: current[0].conditions },
    });

    return { envIds: await projectEnvironmentIds(client, projectId) };
  });

  await invalidateEnvironments(result.envIds);
}
