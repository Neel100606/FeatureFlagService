import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The SDK carries its own copy of the evaluator, so it works when installed from npm.
// This test fails if the copy drifts from the server's version, which would make
// local decisions disagree with the dashboard preview.
const here = path.dirname(fileURLToPath(import.meta.url));
const serverDir = path.join(here, "..", "..", "server", "src", "evaluator");
const sdkDir = path.join(here, "..", "src", "evaluator");

test("SDK evaluator matches the server evaluator", { skip: !existsSync(serverDir) && "server not present" }, () => {
  for (const file of readdirSync(serverDir)) {
    const server = readFileSync(path.join(serverDir, file), "utf8");
    const sdk = readFileSync(path.join(sdkDir, file), "utf8");
    assert.equal(sdk, server, `${file} differs. Copy server/src/evaluator again.`);
  }
});
