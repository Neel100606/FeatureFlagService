import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/requireAuth.js";
import * as projects from "../services/projects.service.js";

const router = Router();

// Every project route needs a logged-in user, and only touches that user's data.
router.use(requireAuth);

const projectIdSchema = z.uuid("Invalid project id");
const environmentIdSchema = z.uuid("Invalid environment id");

const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Project name is required")
    .max(80, "Keep the project name under 80 characters"),
});

router.get("/", async (req, res) => {
  res.json({ projects: await projects.listProjects(req.userId) });
});

router.post("/", async (req, res) => {
  const { name } = createProjectSchema.parse(req.body ?? {});
  const created = await projects.createProject(req.userId, name);
  res.status(201).json(created);
});

router.get("/:projectId", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  res.json(await projects.getProject(req.userId, projectId));
});

router.post("/:projectId/environments/:environmentId/rotate-key", async (req, res) => {
  const projectId = projectIdSchema.parse(req.params.projectId);
  const environmentId = environmentIdSchema.parse(req.params.environmentId);
  const environment = await projects.rotateEnvironmentKey(req.userId, projectId, environmentId);
  res.json({ environment });
});

export default router;
