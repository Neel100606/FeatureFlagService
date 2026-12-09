import { config } from "./config.js";
import { app } from "./app.js";
import { connectRedis, closeRedis } from "./redis.js";
import { checkDatabase, closeDatabase } from "./db.js";

async function start() {
  // Fail fast: if the database is unreachable, stop now with a clear message.
  await checkDatabase();
  console.log("PostgreSQL connected");

  await connectRedis();
  console.log("Redis connected");

  const server = app.listen(config.port, () => {
    console.log(`Flagship server listening on http://localhost:${config.port}`);
  });

  // Close connections cleanly on Ctrl+C or a container stop.
  const shutdown = async () => {
    console.log("Shutting down...");
    server.close();
    await Promise.allSettled([closeRedis(), closeDatabase()]);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Failed to start server:", err.message);
  process.exit(1);
});
