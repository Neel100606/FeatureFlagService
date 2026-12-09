import { HttpError } from "../lib/errors.js";
import { verifyAccessToken } from "../lib/tokens.js";

// Reads "Authorization: Bearer <access token>" and sets req.userId.
// Routes after this middleware can trust req.userId.
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return next(new HttpError(401, "Not logged in"));
  }

  try {
    req.userId = verifyAccessToken(token).sub;
    next();
  } catch {
    // Expired or tampered token. The client responds by calling /auth/refresh.
    next(new HttpError(401, "Session expired"));
  }
}
