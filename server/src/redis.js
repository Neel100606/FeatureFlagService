import { createClient } from "redis";
import { config } from "./config.js";

export const redis = createClient({ url: config.redisUrl });

redis.on("error", (err) => {
  console.error("Redis error:", err.message);
});

export async function connectRedis() {
  await redis.connect();
}

export async function checkRedis() {
  const reply = await redis.ping();
  if (reply !== "PONG") throw new Error(`Unexpected Redis reply: ${reply}`);
}

export async function closeRedis() {
  await redis.quit();
}
