import { HttpError } from "../lib/errors.js";
import { withTransaction } from "../lib/transaction.js";
import { validateTargeting } from "../lib/targeting.js";
import { recordAudit } from "./audit.service.js";
import { assertOwnedProject } from "./projects.service.js";
import { invalidateEnvironments } from "./flagCache.js";
import { stateSnapshot } from "./flags.service.js";

// Rollback: restore one environment's flag to the state it had after an earlier change.
// The audit entry holds that full state, so the restore doesn't reconstruct anything.

const STATE_ACTIONS = ["flag.toggled", "flag.scheduled", "flag.killed", "flag.targeting_updated", "flag.rolled_back"];

// Entries written before snapshots existed hold only part of the state, so they can't be restored exactly.
function isFullSnapshot(s) {
  return (
    s &&
    typeof s.enabled === "boolean" &&
    typeof s.offVariant === "string" &&
    Array.isArray(s.rules) &&
    s.fallthrough &&
    typeof s.fallthrough === "object"
  );
}

export async function rollbackToAuditEntry(ownerId, projectId, auditId) {
  const result = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);

    const { rows: entries } = await client.query("SELECT * FROM audit_logs WHERE id = $1 AND project_id = $2", [
      auditId,
      projectId,
    ]);
    const entry = entries[0];
    if (!entry) throw new HttpError(404, "Audit entry not found");

    const target = entry.after;
    if (!STATE_ACTIONS.includes(entry.action) || !isFullSnapshot(target)) {
      throw new HttpError(409, "This change can't be restored. Only changes recorded with a full snapshot can be restored");
    }

    const { rows: found } = await client.query(
      `SELECT f.id AS flag_id, f.variants, e.id AS environment_id,
              fs.enabled, fs.version, fs.off_variant, fs.rules, fs.fallthrough
         FROM flags f
         JOIN environments e ON e.project_id = f.project_id AND e.name = $3
         JOIN flag_states fs ON fs.flag_id = f.id AND fs.environment_id = e.id
        WHERE f.project_id = $1 AND f.key = $2
        FOR UPDATE OF fs`,
      [projectId, entry.flag_key, entry.environment_name]
    );
    if (!found[0]) throw new HttpError(409, "The flag or environment for this change no longer exists");
    const current = found[0];

    // The restored rules must still make sense: their segments and variants must still exist.
    const { rows: segments } = await client.query("SELECT key FROM segments WHERE project_id = $1", [projectId]);
    try {
      validateTargeting(
        { offVariant: target.offVariant, rules: target.rules, fallthrough: target.fallthrough },
        { variants: current.variants, segmentKeys: new Set(segments.map((s) => s.key)) }
      );
    } catch (err) {
      throw new HttpError(409, `Can't restore this version: ${err.message}`);
    }

    const before = stateSnapshot(current);
    const { rows } = await client.query(
      `UPDATE flag_states
          SET enabled = $1, off_variant = $2, rules = $3, fallthrough = $4, version = version + 1, updated_at = now()
        WHERE flag_id = $5 AND environment_id = $6
        RETURNING enabled, version, off_variant, rules, fallthrough`,
      [
        target.enabled,
        target.offVariant,
        JSON.stringify(target.rules),
        JSON.stringify(target.fallthrough),
        current.flag_id,
        current.environment_id,
      ]
    );

    await recordAudit(client, {
      projectId,
      userId: ownerId,
      action: "flag.rolled_back",
      flagKey: entry.flag_key,
      environmentName: entry.environment_name,
      before,
      after: { ...stateSnapshot(rows[0]), restoredFrom: auditId },
    });

    return { state: stateSnapshot(rows[0]), environmentId: current.environment_id };
  });

  await invalidateEnvironments([result.environmentId]);
  return result.state;
}
