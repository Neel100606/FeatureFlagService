import { Server } from "socket.io";
import { redis } from "./redis.js";
import { FLAG_CHANNEL } from "./services/flagCache.js";
import { findEnvironmentBySdkKey } from "./services/sdk.service.js";

// Real-time updates for SDKs over Socket.IO.
//
// Each SDK connects with its key and joins a room named after its environment.
// When flags change, the write path publishes on a Redis channel. Every server instance
// subscribes to that channel and forwards the message to its own sockets in the room.
// So a change made on one server instance reaches SDKs connected to any other instance.
//
// The message carries no flag data. It only says "this environment changed", and the SDK
// fetches /sdk/flags again. That keeps one source of truth and avoids sending stale rules.

const roomFor = (environmentId) => `env:${environmentId}`;

export async function attachRealtime(httpServer) {
  const io = new Server(httpServer, { cors: { origin: "*" } });

  io.use(async (socket, next) => {
    try {
      const environment = await findEnvironmentBySdkKey(socket.handshake.auth?.sdkKey);
      if (!environment) return next(new Error("Invalid SDK key"));
      socket.join(roomFor(environment.id));
      next();
    } catch (err) {
      next(err);
    }
  });

  // Redis subscribers can't run other commands, so the subscriber is a separate connection.
  const subscriber = redis.duplicate();
  subscriber.on("error", (err) => console.error("Redis subscriber error:", err.message));
  await subscriber.connect();
  await subscriber.subscribe(FLAG_CHANNEL, (message) => {
    const { environmentIds } = JSON.parse(message);
    for (const environmentId of environmentIds) {
      io.to(roomFor(environmentId)).emit("flags:changed", { environmentId });
    }
  });

  return {
    io,
    async close() {
      await subscriber.quit();
      await new Promise((resolve) => io.close(resolve));
    },
  };
}
