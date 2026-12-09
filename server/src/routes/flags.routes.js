import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { listAudit } from "../services/audit.service.js";
import * as flags from "../services/flags.service.js";
import { assertProjectOwner } from "../services/projects.service.js";
import { keySchema, targetingSchema } from "../lib/targeting.js";

// mergeParams lets these routes read :projectId from the parent path (/api/projects/:projectId).
const router = Router({ mergeParams: true });

router.use(requireAuth);

const projectIdSchema = z.uuid("Invalid project id");
const flagIdSchema = z.uuid("Invalid flag id");
const environmentIdSchema = z.uuid("Invalid environment id");

const createFlagSchema = z
  .object({
    key: keySchema,
    name: z.string().trim().min(1, "Flag name is required").max(80, "Keep the flag name under 80 characters"),
    description: z.string().trim().max(500, "Keep the description under 500 characters").default(""),
    kind: z.enum(["boolean", "multivariate"]).default("boolean"),
    variantKeys: z.array(z.string().trim().toLowerCase()).optional(),
  })
  .refine((v) => v.kind === "boolean" || (v.variantKeys && v.variantKeys.length >= 2), {
    message: "A multivariate flag needs at least two variants",
    path: ["variantKeys"],
  });

const updateFlagSchema = z
  .object({
    name: z.string().trim().min(1, "Flag name is required").max(80, "Keep the flag name under 80 characters").optional(),
    description: z.string().trim().max(500, "Keep the description under 500 characters").optional(),
  })
  .refine((v) => v.name !== undefined || v.description !== undefined, "Nothing to update");

const toggleSchema = z.object({
  enabled: z.boolean({ error: "enabled must be true or false" }),
});

const previewSchema = z.object({
  userId: z.string().trim().min(1, "Enter a user id").max(200),
  attributes: z
    .record(z.string().max(64), z.union([z.string().max(200), z.number(), z.boolean()]))
    .refine((a) => Object.keys(a).length <= 50, "Use 50 attributes or fewer")
    .default({}),
});

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

router.get("/flags", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  res.json(await flags.listFlags(req.userId, projectId));
});

router.post("/flags", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const { variantKeys, ...input } = createFlagSchema.parse(req.body ?? {});
  const flag = await flags.createFlag(req.userId, projectId, { ...input, variantKeys });
  res.status(201).json({ flag });
});

router.patch("/flags/:flagId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const flagId = flagIdSchema.parse(req.params.flagId);
  const changes = updateFlagSchema.parse(req.body ?? {});
  const flag = await flags.updateFlag(req.userId, projectId, flagId, changes);
  res.json({ flag });
});

router.delete("/flags/:flagId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const flagId = flagIdSchema.parse(req.params.flagId);
  await flags.deleteFlag(req.userId, projectId, flagId);
  res.status(204).end();
});

// Sets one flag in one environment. Sending enabled: false is the kill switch.
router.put("/flags/:flagId/environments/:environmentId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const flagId = flagIdSchema.parse(req.params.flagId);
  const environmentId = environmentIdSchema.parse(req.params.environmentId);
  const { enabled } = toggleSchema.parse(req.body ?? {});
  const state = await flags.setFlagEnabled(req.userId, projectId, flagId, environmentId, enabled);
  res.json({ state });
});

// Replaces one environment's rules, rollouts and off variant.
router.put("/flags/:flagId/environments/:environmentId/targeting", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const flagId = flagIdSchema.parse(req.params.flagId);
  const environmentId = environmentIdSchema.parse(req.params.environmentId);
  const input = targetingSchema.parse(req.body ?? {});
  const state = await flags.updateTargeting(req.userId, projectId, flagId, environmentId, input);
  res.json({ state });
});

// Dry run: which variant would this user get right now in this environment?
router.post("/flags/:flagId/environments/:environmentId/evaluate", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const flagId = flagIdSchema.parse(req.params.flagId);
  const environmentId = environmentIdSchema.parse(req.params.environmentId);
  const context = previewSchema.parse(req.body ?? {});
  res.json({ result: await flags.previewEvaluation(req.userId, projectId, flagId, environmentId, context) });
});

router.get("/environments/:environmentId/flag-config", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const environmentId = environmentIdSchema.parse(req.params.environmentId);
  res.json(await flags.getFlagConfig(req.userId, projectId, environmentId));
});

router.get("/audit-log", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const { limit } = auditQuerySchema.parse(req.query);
  await assertProjectOwner(req.userId, projectId);
  res.json({ entries: await listAudit(projectId, limit) });
});

export default router;
