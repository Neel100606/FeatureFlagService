import { pool } from "../db.js";
import { sha256 } from "../lib/tokens.js";

// Finds the environment that an SDK key belongs to. Only the hash is stored, so we hash the key first.
// Returns null for an unknown or missing key. A rotated key stops matching at once, because the old hash is gone.
export async function findEnvironmentBySdkKey(sdkKey) {
  if (typeof sdkKey !== "string" || !sdkKey.startsWith("fs_")) return null;

  const { rows } = await pool.query(
    "SELECT id, project_id, name FROM environments WHERE sdk_key_hash = $1",
    [sha256(sdkKey)]
  );
  if (!rows[0]) return null;
  return { id: rows[0].id, projectId: rows[0].project_id, name: rows[0].name };
}
