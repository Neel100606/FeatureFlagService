import { Router } from "express";
import { requireSdkKey } from "../middleware/requireSdkKey.js";
import { z } from "zod";
import { getEnvironmentFlagConfig } from "../services/flagCache.js";
import { recordEvaluations } from "../services/evaluationCounts.service.js";

// One batch of evaluation counts from an SDK. Limits stop one client from filling Redis with junk.
const countsSchema = z.object({
  counts: z
    .array(
      z.object({
        flagKey: z.string().min(1).max(100),
        variant: z.string().min(1).max(100),
        count: z.number().int().min(1).max(100000),
      })
    )
    .min(1, "Send at least one count")
    .max(500, "Send at most 500 counts per batch"),
});

// The SDK API. Called by server-side and browser SDKs with their environment's key.
// Browsers on other origins (the demo site) need CORS, so this router allows any origin.
// That is safe because the key only reads one environment's flag config, which the SDK
// needs anyway to evaluate locally.
const router = Router();

router.use((req, res, next) => {
  res.set("Access-Control-Allow-Origin", "*");
  res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// The full ruleset for the key's environment: every flag's state, rules and rollouts, plus segments.
router.get("/flags", requireSdkKey, async (req, res) => {
  const config = await getEnvironmentFlagConfig(req.sdkEnvironment.id);
  res.set("Cache-Control", "no-store");
  res.json(config);
});

// The SDK sends its batched evaluation counts here, every few seconds.
router.post("/evaluations", requireSdkKey, async (req, res) => {
  const { counts } = countsSchema.parse(req.body ?? {});
  await recordEvaluations(req.sdkEnvironment.id, counts);
  res.status(202).end();
});

export default router;
