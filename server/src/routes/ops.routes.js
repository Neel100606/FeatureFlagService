import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import { rollbackToAuditEntry } from "../services/rollback.service.js";
import { getMonitoring } from "../services/monitoring.service.js";

// Mounted under /api/projects/:projectId. Rollback from the audit log, and live monitoring.
const router = Router({ mergeParams: true });
router.use(requireAuth);

const uuid = (label) => z.uuid(`Invalid ${label} id`);

router.post("/audit/:auditId/rollback", async (req, res) => {
  const state = await rollbackToAuditEntry(
    req.userId,
    uuid("project").parse(req.params.projectId),
    uuid("audit entry").parse(req.params.auditId)
  );
  res.json({ state });
});

const monitoringQuery = z.object({ environmentId: uuid("environment") });

router.get("/monitoring", async (req, res) => {
  const { environmentId } = monitoringQuery.parse(req.query);
  const data = await getMonitoring(req.userId, uuid("project").parse(req.params.projectId), environmentId);
  res.json(data);
});

export default router;
