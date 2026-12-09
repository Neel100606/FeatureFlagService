import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { sha256Bytes } from "../src/evaluator/sha256.js";
import { bucketFor } from "../src/evaluator/bucket.js";

const hex = (bytes) => Buffer.from(bytes).toString("hex");

// The pure version must match Node's crypto exactly, or server and SDK would bucket users differently.
test("matches Node's SHA-256 on edge-case inputs", () => {
  const samples = [
    "",
    "a",
    "abc",
    "x".repeat(55), // padding fits in one block
    "x".repeat(56), // padding spills into a second block
    "x".repeat(64),
    "x".repeat(1000),
    "new-checkout:u_123",
    "café ✓ 日本語 🚀", // multi-byte UTF-8
  ];
  for (const text of samples) {
    const expected = crypto.createHash("sha256").update(text).digest("hex");
    assert.equal(hex(sha256Bytes(text)), expected, `mismatch for input of length ${text.length}`);
  }
});

test("bucket values match the Node implementation for many users", () => {
  for (let i = 0; i < 2000; i++) {
    const userId = `user-${i}`;
    const digest = crypto.createHash("sha256").update(`flag-x:${userId}`).digest();
    assert.equal(bucketFor("flag-x", userId), digest.readUInt32BE(0) % 100);
  }
});
