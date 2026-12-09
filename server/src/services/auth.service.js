import bcrypt from "bcryptjs";
import { config } from "../config.js";
import { pool } from "../db.js";
import { HttpError } from "../lib/errors.js";
import { withTransaction } from "../lib/transaction.js";
import { randomToken, sha256, signAccessToken } from "../lib/tokens.js";

const REFRESH_MS = config.refreshTokenDays * 24 * 60 * 60 * 1000;

// Hash used when the email is unknown, so login takes the same time either way.
// Without it, a faster response would reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync("placeholder-password", 12);

export async function signup(email, password) {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const { rows } = await pool.query(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email",
      [email, passwordHash]
    );
    return rows[0];
  } catch (err) {
    // 23505 = PostgreSQL "unique violation" (email already exists).
    if (err.code === "23505") {
      throw new HttpError(409, "An account with this email already exists");
    }
    throw err;
  }
}

export async function login(email, password) {
  const { rows } = await pool.query("SELECT id, email, password_hash FROM users WHERE email = $1", [email]);
  const user = rows[0];
  const valid = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);

  if (!user || !valid) {
    throw new HttpError(401, "Wrong email or password");
  }
  return { id: user.id, email: user.email };
}

// Creates a new refresh token row. Returns the raw token once; only its hash is stored.
export async function createRefreshToken(userId) {
  const token = randomToken();
  await pool.query(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
    [userId, sha256(token), new Date(Date.now() + REFRESH_MS)]
  );
  return token;
}

// Swaps an old refresh token for a new one (rotation).
// If an already-rotated token shows up again, someone else probably has a copy,
// so every session for that user is revoked.
export async function rotateRefreshToken(token) {
  if (!token) throw new HttpError(401, "Not logged in");

  const result = await withTransaction(async (client) => {
    const { rows } = await client.query(
      "SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE",
      [sha256(token)]
    );
    const row = rows[0];
    if (!row) return null;

    if (row.revoked_at) {
      await client.query(
        "UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
        [row.user_id]
      );
      return { reused: true };
    }

    if (row.expires_at < new Date()) return null;

    await client.query("UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1", [row.id]);
    const next = randomToken();
    await client.query(
      "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)",
      [row.user_id, sha256(next), new Date(Date.now() + REFRESH_MS)]
    );
    return { userId: row.user_id, refreshToken: next };
  });

  // Thrown outside the transaction so the revocation above is committed.
  if (!result || result.reused) throw new HttpError(401, "Session expired");
  return result;
}

export async function revokeRefreshToken(token) {
  if (!token) return;
  await pool.query(
    "UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL",
    [sha256(token)]
  );
}

export async function getUser(userId) {
  const { rows } = await pool.query("SELECT id, email FROM users WHERE id = $1", [userId]);
  if (!rows[0]) throw new HttpError(401, "Session expired");
  return rows[0];
}

// Access token for the response body. The refresh token goes in a cookie (set by the route).
export function buildAccessToken(userId) {
  return signAccessToken(userId);
}

// Deletes refresh tokens whose expiry has passed. They can no longer be used, so keeping them only grows the table.
// Revoked tokens that haven't expired are kept, so reuse of a rotated token is still detected.
export async function pruneExpiredRefreshTokens() {
  const { rowCount } = await pool.query("DELETE FROM refresh_tokens WHERE expires_at < now()");
  return rowCount;
}
