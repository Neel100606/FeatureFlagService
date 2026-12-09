import { pool } from "../db.js";

// Adds one row to the audit log. Pass the transaction client so the entry is saved
// together with the change it describes.
export async function recordAudit(client, entry) {
  await client.query(
    `INSERT INTO audit_logs (project_id, user_id, action, flag_key, environment_name, before, after)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      entry.projectId,
      entry.userId,
      entry.action,
      entry.flagKey ?? null,
      entry.environmentName ?? null,
      entry.before ? JSON.stringify(entry.before) : null,
      entry.after ? JSON.stringify(entry.after) : null,
    ]
  );
}

export async function listAudit(projectId, limit) {
  const { rows } = await pool.query(
    `SELECT a.id, a.action, a.flag_key, a.environment_name, a.before, a.after, a.created_at,
            u.email AS user_email
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
      WHERE a.project_id = $1
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $2`,
    [projectId, limit]
  );
  return rows.map((r) => ({
    id: r.id,
    action: r.action,
    flagKey: r.flag_key,
    environmentName: r.environment_name,
    before: r.before,
    after: r.after,
    createdAt: r.created_at,
    userEmail: r.user_email,
  }));
}
