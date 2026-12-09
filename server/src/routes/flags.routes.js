import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { listAudit } from "../services/audit.service.js";
import * as flags from "../services/flags.service.js";
import { assertProjectOwner } from "../services/projects.service.js";

// mergeParams lets these routes read :projectId from the parent path (/api/projects/:projectId).
const router = Router({ mergeParams: true });

router.use(requireAuth);

const projectIdSchema = z.uuid("Invalid project id");
const flagIdSchema = z.uuid("Invalid flag id");
const environmentIdSchema = z.uuid("Invalid environment id");

// Lowercase letters, digits and dashes. 2 to 48 characters. Used in SDK code, so keep it simple.
const flagKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9-]{1,47}$/, "Use 2 to 48 lowercase letters, numbers and dashes, starting with a letter or number");

const createFlagSchema = z.object({
  key: flagKeySchema,
  name: z.string().trim().min(1, "Flag name is required").max(80, "Keep the flag name under 80 characters"),
  description: z.string().trim().max(500, "Keep the description under 500 characters").default(""),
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

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

router.get("/flags", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  res.json(await flags.listFlags(req.userId, projectId));
});

router.post("/flags", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const input = createFlagSchema.parse(req.body ?? {});
  const flag = await flags.createFlag(req.userId, projectId, input);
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
