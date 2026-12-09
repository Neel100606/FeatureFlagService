import { Router } from "express";
import { requireSdkKey } from "../middleware/requireSdkKey.js";
import { getEnvironmentFlagConfig } from "../services/flagCache.js";

// The SDK API. Called by server-side and browser SDKs with their environment's key.
// Browsers on other origins (the demo site) need CORS, so this router allows any origin.
// That is safe because the key only reads one environment's flag config, which the SDK
// needs anyway to evaluate locally.
const router = Router();

router.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.set("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// The full ruleset for the key's environment: every flag's state, rules and rollouts, plus segments.
router.get("/flags", requireSdkKey, async (req, res) => {
  const config = await getEnvironmentFlagConfig(req.sdkEnvironment.id);
  res.set("Cache-Control", "no-store");
  res.json(config);
});

export default router;
