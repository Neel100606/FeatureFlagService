import dotenv from "dotenv";

// Loads ../.env (the repo root file) so one env file serves the whole project.
dotenv.config({ path: new URL("../../.env", import.meta.url), quiet: true });

export const config = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  jwtSecret: process.env.JWT_SECRET,
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || "15m",
  refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS) || 7,
  // Number of reverse-proxy hops in front of the API. 0 means none (local development).
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
};

if (!config.databaseUrl) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
}
if (!config.jwtSecret) {
  throw new Error("JWT_SECRET is not set. Add a long random value to .env.");
}
