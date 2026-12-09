// The worker process. It runs background jobs that the API queues:
//   apply-schedule     runs one scheduled flag change at its time
//   flush-evaluations  every minute, writes the batched evaluation counts to PostgreSQL
//
// It's a separate process from the API, so a slow job can't slow down flag checks.
// Start it with `npm run worker`. Several workers can run at once: each job goes to one of them.
import { Worker } from "bullmq";
import { FLAGS_QUEUE, bullConnection, flagsQueue } from "../queue.js";
import { connectRedis, closeRedis } from "../redis.js";
import { checkDatabase, closeDatabase } from "../db.js";
import { applySchedule } from "../services/schedules.service.js";
import { flushEvaluationCounts } from "../services/evaluationCounts.service.js";

const FLUSH_EVERY_MS = 60_000;

async function start() {
  await checkDatabase();
  console.log("Worker: PostgreSQL connected");
  await connectRedis();
  console.log("Worker: Redis connected");

  const worker = new Worker(
    FLAGS_QUEUE,
    async (job) => {
      if (job.name === "apply-schedule") {
        const result = await applySchedule(job.data.scheduleId);
        console.log(`schedule ${job.data.scheduleId}:`, result.skipped ? "skipped (already handled)" : "applied");
        return result;
      }
      if (job.name === "flush-evaluations") {
        const result = await flushEvaluationCounts();
        if (result.rows > 0) console.log(`evaluation counts: saved ${result.rows} rows`);
        return result;
      }
      throw new Error(`Unknown job: ${job.name}`);
    },
    { connection: bullConnection(), concurrency: 5 }
  );

  worker.on("failed", (job, err) => console.error(`job ${job?.name} failed:`, err.message));

  // A repeating job: BullMQ keeps one schedule in Redis, so restarting workers doesn't add duplicates.
  await flagsQueue().upsertJobScheduler("flush-evaluations", { every: FLUSH_EVERY_MS }, { name: "flush-evaluations" });
  console.log("Worker running. Evaluation counts are saved every minute.");

  const shutdown = async () => {
    console.log("Worker shutting down...");
    await worker.close();
    await Promise.allSettled([closeRedis(), closeDatabase(), flagsQueue().close()]);
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch((err) => {
  console.error("Worker failed to start:", err.message);
  process.exit(1);
});
