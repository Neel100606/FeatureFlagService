import { ZodError } from "zod";
import { HttpError } from "../lib/errors.js";

// The last middleware. Turns every error into a JSON response with one readable message.
// Internal details are logged on the server, never sent to the client.
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues[0].message });
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Request body is not valid JSON" });
  }

  console.error(err);
  return res.status(500).json({ error: "Something went wrong" });
}
