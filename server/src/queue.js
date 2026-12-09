import { Queue } from "bullmq";
import { config } from "./config.js";

// BullMQ keeps its jobs in Redis. The API adds jobs to this queue, and the worker process runs them.
export const FLAGS_QUEUE = "flags";

// BullMQ talks to Redis with its own client, so it takes host and port options, not a URL.
// maxRetriesPerRequest: null is required for blocking workers, so a Redis blip is retried, not thrown.
export function bullConnection() {
  const url = new URL(config.redisUrl);
  return {
    host: url.hostname,
    port: Number(url.port) || 6379,
    username: url.username || undefined,
    password: url.password || undefined,
    maxRetriesPerRequest: null,
  };
}

let queue;
export function flagsQueue() {
  queue ??= new Queue(FLAGS_QUEUE, { connection: bullConnection() });
  return queue;
}
