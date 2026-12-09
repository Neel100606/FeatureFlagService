import { Router } from "express";
import { z } from "zod";
import { keySchema, segmentConditionsSchema } from "../lib/targeting.js";
import { requireAuth } from "../middleware/requireAuth.js";
import * as segments from "../services/segments.service.js";

const router = Router({ mergeParams: true });

router.use(requireAuth);

const projectIdSchema = z.uuid("Invalid project id");
const segmentIdSchema = z.uuid("Invalid segment id");

const createSegmentSchema = z.object({
  key: keySchema,
  name: z.string().trim().min(1, "Segment name is required").max(80, "Keep the segment name under 80 characters"),
  conditions: segmentConditionsSchema,
});

const updateSegmentSchema = z
  .object({
    name: z.string().trim().min(1, "Segment name is required").max(80).optional(),
    conditions: segmentConditionsSchema.optional(),
  })
  .refine((v) => v.name !== undefined || v.conditions !== undefined, "Nothing to update");

router.get("/segments", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  res.json({ segments: await segments.listSegments(req.userId, projectId) });
});

router.post("/segments", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const input = createSegmentSchema.parse(req.body ?? {});
  res.status(201).json({ segment: await segments.createSegment(req.userId, projectId, input) });
});

router.patch("/segments/:segmentId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const segmentId = segmentIdSchema.parse(req.params.segmentId);
  const changes = updateSegmentSchema.parse(req.body ?? {});
  res.json({ segment: await segments.updateSegment(req.userId, projectId, segmentId, changes) });
});

router.delete("/segments/:segmentId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const segmentId = segmentIdSchema.parse(req.params.segmentId);
  await segments.deleteSegment(req.userId, projectId, segmentId);
  res.status(204).end();
});

export default router;
