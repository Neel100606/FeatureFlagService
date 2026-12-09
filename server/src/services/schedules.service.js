import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { withTransaction } from "../lib/transaction.js";
import { flagsQueue } from "../queue.js";
import { assertOwnedProject } from "./projects.service.js";
import { setFlagEnabled } from "./flags.service.js";

// Scheduled changes. Creating one stores a row and adds a delayed BullMQ job that runs at run_at.
// The row is the source of truth: the job only carries the schedule id. A job that fires after its row
// was cancelled finds status "cancelled" and does nothing.

const MAX_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;
// BullMQ job ids can't contain colons.
const jobIdFor = (scheduleId) => `schedule-${scheduleId}`;

const toApi = (r) => ({
  id: r.id,
  flagId: r.flag_id,
  environmentId: r.environment_id,
  enabled: r.enabled,
  runAt: r.run_at,
  status: r.status,
  finishedAt: r.finished_at,
  error: r.error,
});

export async function createSchedule(ownerId, projectId, flagId, environmentId, { enabled, runAt }) {
  const when = new Date(runAt);
  const now = Date.now();
  if (when.getTime() <= now) throw new HttpError(400, "Choose a time in the future");
  if (when.getTime() - now > MAX_AHEAD_MS) throw new HttpError(400, "Choose a time within the next year");

  const row = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);
    const { rows: exists } = await client.query(
      `SELECT 1 FROM flag_states fs JOIN flags f ON f.id = fs.flag_id
        WHERE fs.flag_id = $1 AND fs.environment_id = $2 AND f.project_id = $3`,
      [flagId, environmentId, projectId]
    );
    if (!exists[0]) throw new HttpError(404, "Flag not found in this environment");

    const { rows } = await client.query(
      `INSERT INTO flag_schedules (project_id, flag_id, environment_id, enabled, run_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [projectId, flagId, environmentId, enabled, when, ownerId]
    );
    return rows[0];
  });

  // Added after the commit, so the worker never sees a job whose row doesn't exist yet.
  try {
    await flagsQueue().add(
      "apply-schedule",
      { scheduleId: row.id },
      { jobId: jobIdFor(row.id), delay: when.getTime() - Date.now(), removeOnComplete: true, removeOnFail: 100 }
    );
  } catch (err) {
    // Without a job the row would never run. Mark it failed so the list shows why.
    await pool.query("UPDATE flag_schedules SET status = 'failed', error = $2 WHERE id = $1", [row.id, "Could not queue the job"]);
    throw err;
  }
  return toApi(row);
}

export async function listSchedules(ownerId, projectId, flagId) {
  await assertOwnedProject(pool, ownerId, projectId);
  const { rows } = await pool.query(
    `SELECT * FROM flag_schedules
      WHERE project_id = $1 AND flag_id = $2
      ORDER BY (status = 'pending') DESC, run_at DESC
      LIMIT 20`,
    [projectId, flagId]
  );
  return rows.map(toApi);
}

export async function cancelSchedule(ownerId, projectId, scheduleId) {
  const row = await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);
    const { rows } = await client.query(
      `UPDATE flag_schedules SET status = 'cancelled', finished_at = now()
        WHERE id = $1 AND project_id = $2 AND status = 'pending'
        RETURNING *`,
      [scheduleId, projectId]
    );
    if (!rows[0]) throw new HttpError(409, "This schedule has already run or been cancelled");
    return rows[0];
  });
  await flagsQueue().remove(jobIdFor(scheduleId)).catch(() => {});
  return toApi(row);
}

// Kill switch: turning a flag off also cancels pending "turn on" schedules for that environment,
// so a later scheduled change can't switch the flag back on while someone is handling an incident.
export async function cancelPendingEnables(client, flagId, environmentId) {
  await client.query(
    `UPDATE flag_schedules SET status = 'cancelled', finished_at = now()
      WHERE flag_id = $1 AND environment_id = $2 AND status = 'pending' AND enabled = true`,
    [flagId, environmentId]
  );
}

// Worker: runs one schedule. It claims the row first (pending to done) so a job that runs twice
// can't apply the change twice. If applying fails, the row is marked failed with the reason.
export async function applySchedule(scheduleId) {
  const { rows } = await pool.query(
    `UPDATE flag_schedules SET status = 'done', finished_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING *`,
    [scheduleId]
  );
  const row = rows[0];
  if (!row) return { skipped: true };

  try {
    await setFlagEnabled(row.created_by, row.project_id, row.flag_id, row.environment_id, row.enabled, {
      action: "flag.scheduled",
    });
    return { applied: true };
  } catch (err) {
    await pool.query("UPDATE flag_schedules SET status = 'failed', error = $2 WHERE id = $1", [
      scheduleId,
      err.message,
    ]);
    throw err;
  }
}
