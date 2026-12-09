import express from "express";
import { checkDatabase } from "./db.js";
import { checkRedis } from "./redis.js";

export const app = express();

app.use(express.json());

// Health check: confirms the server is up and can reach PostgreSQL and Redis.
app.get("/health", async (req, res) => {
  const result = { status: "ok", database: "up", redis: "up" };

  try {
    await checkDatabase();
  } catch (err) {
    result.status = "degraded";
    result.database = `down: ${err.message}`;
  }

  try {
    await checkRedis();
  } catch (err) {
    result.status = "degraded";
    result.redis = `down: ${err.message}`;
  }

  res.status(result.status === "ok" ? 200 : 503).json(result);
});

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});
