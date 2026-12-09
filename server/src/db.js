import pg from "pg";
import { config } from "./config.js";

// A pool keeps a few reusable connections open instead of opening one per request.
export const pool = new pg.Pool({ connectionString: config.databaseUrl });

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL error on idle client:", err.message);
});

export async function checkDatabase() {
  await pool.query("SELECT 1");
}

export async function closeDatabase() {
  await pool.end();
}
