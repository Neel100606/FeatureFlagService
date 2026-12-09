import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { requireAuth } from "../middleware/requireAuth.js";
import * as auth from "../services/auth.service.js";
import { createRateLimit, createFailedLoginGuard, FIFTEEN_MINUTES } from "../middleware/rateLimit.js";

const router = Router();

// 50 sign-in or sign-up attempts per IP every 15 minutes, and 10 failed sign-ins per email.
const ipLimit = createRateLimit({ name: "auth", windowSeconds: FIFTEEN_MINUTES, max: 50 });
const failedLogins = createFailedLoginGuard({ windowSeconds: FIFTEEN_MINUTES, maxFailures: 10 });

const REFRESH_COOKIE = "refresh_token";

// The refresh cookie is httpOnly (JavaScript can't read it) and only sent to /api/auth.
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: config.nodeEnv === "production",
  path: "/api/auth",
  maxAge: config.refreshTokenDays * 24 * 60 * 60 * 1000,
};

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password must be 72 characters or fewer"),
});

// Sends the access token in the body and the refresh token in a cookie.
async function startSession(res, user, status = 200) {
  const refreshToken = await auth.createRefreshToken(user.id);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.status(status).json({ accessToken: auth.buildAccessToken(user.id), user });
}

router.post("/signup", ipLimit, async (req, res) => {
  const { email, password } = credentialsSchema.parse(req.body ?? {});
  const user = await auth.signup(email, password);
  await startSession(res, user, 201);
});

router.post("/login", ipLimit, async (req, res) => {
  const { email, password } = credentialsSchema.parse(req.body ?? {});
  await failedLogins.assertNotLocked(email);
  let user;
  try {
    user = await auth.login(email, password);
  } catch (err) {
    if (err.status === 401) await failedLogins.recordFailure(email);
    throw err;
  }
  await failedLogins.reset(email);
  await startSession(res, user);
});

// Called by the client when the access token has expired.
router.post("/refresh", async (req, res) => {
  const { userId, refreshToken } = await auth.rotateRefreshToken(req.cookies?.[REFRESH_COOKIE]);
  const user = await auth.getUser(userId);
  res.cookie(REFRESH_COOKIE, refreshToken, cookieOptions);
  res.json({ accessToken: auth.buildAccessToken(userId), user });
});

router.post("/logout", async (req, res) => {
  await auth.revokeRefreshToken(req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, { ...cookieOptions, maxAge: undefined });
  res.json({ ok: true });
});

router.get("/me", requireAuth, async (req, res) => {
  res.json({ user: await auth.getUser(req.userId) });
});

export default router;
