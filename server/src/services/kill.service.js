import { withTransaction } from "../lib/transaction.js";
import { assertOwnedProject } from "./projects.service.js";
import { setFlagEnabled } from "./flags.service.js";
import { cancelPendingEnables } from "./schedules.service.js";

// The kill switch: turns a flag off in one environment now, and cancels pending "turn on" schedules
// for it. Recorded in the audit log as flag.killed, so an incident has its own trail.
export async function killFlag(ownerId, projectId, flagId, environmentId) {
  await withTransaction(async (client) => {
    await assertOwnedProject(client, ownerId, projectId);
    await cancelPendingEnables(client, flagId, environmentId);
  });
  return setFlagEnabled(ownerId, projectId, flagId, environmentId, false, { action: "flag.killed" });
}
