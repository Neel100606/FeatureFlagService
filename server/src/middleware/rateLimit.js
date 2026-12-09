import { redis } from "../redis.js";
import { HttpError } from "../lib/errors.js";

// Fixed-window rate limits for the sign-in and sign-up routes, counted in Redis.
// Two kinds of limit:
//   - per IP, on every attempt (stops one machine sending thousands of requests)
//   - per email, on failed sign-ins only (stops guessing one account from many machines,
//     and doesn't lock out someone who signs in correctly)
// If Redis is unreachable, requests are allowed through and the error is logged. A cache
// outage shouldn't lock every user out of sign-in.

// Atomically count one hit in the window. The key gets its expiry on the first hit.
export async function redisHit(key, windowSeconds) {
  const count = await redis.incr(key);
  if (count === 1) await redis.expire(key, windowSeconds);
  return count;
}

export async function redisCount(key) {
  const value = await redis.get(key);
  return Number(value ?? 0);
}

export async function redisClear(key) {
  await redis.del(key);
}

// Middleware: at most `max` requests per IP in each window.
export function createRateLimit({ name, windowSeconds, max, hit = redisHit }) {
  return async function rateLimit(req, res, next) {
    try {
      const count = await hit(`rl:${name}:${req.ip}`, windowSeconds);
      if (count > max) {
        res.set("Retry-After", String(windowSeconds));
        return res.status(429).json({ error: "Too many attempts. Wait a few minutes and try again." });
      }
    } catch (err) {
      console.error(`Rate limit ${name} unavailable:`, err.message);
    }
    next();
  };
}

// Failed sign-in attempts per email. Checked before the password, so a locked account
// doesn't reveal whether the password was right.
export function createFailedLoginGuard({ windowSeconds, maxFailures, count = redisCount, hit = redisHit, clear = redisClear }) {
  const keyFor = (email) => `rl:login-fail:${email}`;
  return {
    async assertNotLocked(email) {
      try {
        if ((await count(keyFor(email))) >= maxFailures) {
          throw new HttpError(429, "Too many failed sign-in attempts. Wait 15 minutes and try again.");
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        console.error("Failed-login guard unavailable:", err.message);
      }
    },
    async recordFailure(email) {
      try {
        await hit(keyFor(email), windowSeconds);
      } catch (err) {
        console.error("Failed-login guard unavailable:", err.message);
      }
    },
    async reset(email) {
      try {
        await clear(keyFor(email));
      } catch (err) {
        console.error("Failed-login guard unavailable:", err.message);
      }
    },
  };
}

export const FIFTEEN_MINUTES = 15 * 60;
