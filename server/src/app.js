import cookieParser from "cookie-parser";
import express from "express";
import { config } from "./config.js";
import { checkDatabase } from "./db.js";
import { checkRedis } from "./redis.js";
import { errorHandler } from "./middleware/errorHandler.js";
import authRoutes from "./routes/auth.routes.js";
import projectRoutes from "./routes/projects.routes.js";
import flagRoutes from "./routes/flags.routes.js";
import segmentRoutes from "./routes/segments.routes.js";
import sdkRoutes from "./routes/sdk.routes.js";
import scheduleRoutes from "./routes/schedules.routes.js";
import opsRoutes from "./routes/ops.routes.js";

export const app = express();

// Behind a reverse proxy (the dashboard container), the client address is in X-Forwarded-For.
// Trust only the number of proxy hops set by TRUST_PROXY, so rate limits see the real client.
if (config.trustProxy) app.set("trust proxy", config.trustProxy);

app.use(express.json());
app.use(cookieParser());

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

app.use("/api/auth", authRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/projects/:projectId", flagRoutes);
app.use("/api/projects/:projectId", segmentRoutes);
app.use("/api/projects/:projectId", scheduleRoutes);
app.use("/api/projects/:projectId", opsRoutes);
app.use("/sdk", sdkRoutes);

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Must be last so it catches errors from every route above.
app.use(errorHandler);
