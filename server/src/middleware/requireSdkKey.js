import { HttpError } from "../lib/errors.js";
import { findEnvironmentBySdkKey } from "../services/sdk.service.js";

// For /sdk routes. The SDK sends its key as "Authorization: Bearer fs_...".
// On success, the environment is attached as req.sdkEnvironment.
export async function requireSdkKey(req, res, next) {
  const header = req.get("Authorization") ?? "";
  const key = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

  const environment = await findEnvironmentBySdkKey(key);
  if (!environment) return next(new HttpError(401, "Invalid or missing SDK key"));

  req.sdkEnvironment = environment;
  next();
}
