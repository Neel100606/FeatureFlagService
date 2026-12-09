import dotenv from "dotenv";

// Loads ../.env (the repo root file) so one env file serves the whole project.
dotenv.config({ path: new URL("../../.env", import.meta.url) });

export const config = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
};

if (!config.databaseUrl) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
}
