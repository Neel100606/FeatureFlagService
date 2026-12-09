import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { config } from "../config.js";

// Random, URL-safe string. Used for refresh tokens and SDK keys.
export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString("base64url");
}

// One-way hash for storing secrets. We compare hashes, so the database never holds the secret.
export function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// Short-lived JWT that proves who is calling. Carries only the user id.
export function signAccessToken(userId) {
  return jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: config.accessTokenTtl });
}

// Throws if the token is invalid or expired.
export function verifyAccessToken(token) {
  return jwt.verify(token, config.jwtSecret);
}
