import { sha256Bytes } from "./sha256.js";

// Maps a (flag, user) pair to a stable bucket from 0 to 99.
// The same inputs always give the same bucket, on any server, after any restart, and in the browser SDK.
// Including the flag key means one user doesn't land in the same bucket for every flag.
export function bucketFor(flagKey, userId) {
  const digest = sha256Bytes(`${flagKey}:${userId}`);
  const first4 = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
  return first4 % 100;
}

// Walks the variants in their listed order, giving each its share of the 0-99 range.
// Because the order is fixed, a user in an early variant stays there when a later weight grows.
export function chooseVariant(weights, bucket) {
  let upTo = 0;
  for (const [variant, weight] of Object.entries(weights)) {
    upTo += weight;
    if (bucket < upTo) return variant;
  }
  // Only reached if the weights don't sum to 100. Validation prevents this, so fail loudly.
  throw new Error(`Rollout weights do not cover bucket ${bucket}: ${JSON.stringify(weights)}`);
}
