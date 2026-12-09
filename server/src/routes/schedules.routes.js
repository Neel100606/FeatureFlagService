import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import * as schedules from "../services/schedules.service.js";
import { killFlag } from "../services/kill.service.js";
import { getEvaluationTotals } from "../services/evaluationCounts.service.js";

// Mounted under /api/projects/:projectId. Scheduling, the kill switch and evaluation totals.
const router = Router({ mergeParams: true });
router.use(requireAuth);

const uuid = (label) => z.uuid(`Invalid ${label} id`);

const createScheduleSchema = z.object({
  enabled: z.boolean({ error: "Choose turn on or turn off" }),
  runAt: z.iso.datetime({ offset: true, error: "Choose a valid date and time" }),
});

const totalsQuerySchema = z.object({
  environmentId: uuid("environment"),
  hours: z.coerce.number().int().min(1).max(168).default(24),
});

router.get("/flags/:flagId/schedules", async (req, res) => {
  const list = await schedules.listSchedules(req.userId, uuid("project").parse(req.params.projectId), uuid("flag").parse(req.params.flagId));
  res.json({ schedules: list });
});

router.post("/flags/:flagId/environments/:environmentId/schedules", async (req, res) => {
  const input = createScheduleSchema.parse(req.body ?? {});
  const schedule = await schedules.createSchedule(
    req.userId,
    uuid("project").parse(req.params.projectId),
    uuid("flag").parse(req.params.flagId),
    uuid("environment").parse(req.params.environmentId),
    input
  );
  res.status(201).json({ schedule });
});

router.delete("/schedules/:scheduleId", async (req, res) => {
  const schedule = await schedules.cancelSchedule(
    req.userId,
    uuid("project").parse(req.params.projectId),
    uuid("schedule").parse(req.params.scheduleId)
  );
  res.json({ schedule });
});

router.post("/flags/:flagId/environments/:environmentId/kill", async (req, res) => {
  const state = await killFlag(
    req.userId,
    uuid("project").parse(req.params.projectId),
    uuid("flag").parse(req.params.flagId),
    uuid("environment").parse(req.params.environmentId)
  );
  res.json({ state });
});

router.get("/evaluations", async (req, res) => {
  const { environmentId, hours } = totalsQuerySchema.parse(req.query);
  const totals = await getEvaluationTotals(req.userId, uuid("project").parse(req.params.projectId), environmentId, hours);
  res.json({ hours, totals });
});

export default router;
