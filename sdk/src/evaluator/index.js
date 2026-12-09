// The flag evaluator: given a flag's config and a user, decide which variant the user gets.
//
// This file is pure. It has no database, Redis or network calls, so it can be unit tested
// and later copied into the Node SDK (Phase 4) unchanged. Keep it that way.
//
// Inputs
//   config: {
//     enabled: boolean,
//     offVariant: string,
//     variants: [{ key, value }],
//     rules: [{ id, conditions: [...], serve: { variant } | { rollout: { [key]: weight } } }],
//     fallthrough: { [key]: weight }   // weights are whole numbers summing to 100
//   }
//   context: { key: string (user id), attributes: { [name]: string | number | boolean } }
//   segments: { [segmentKey]: [condition, ...] }   // each segment is a list of conditions, all must match
//
// Output: { variant, value, reason }

import { bucketFor, chooseVariant } from "./bucket.js";
import { matchesConditions } from "./conditions.js";

export function evaluate(config, context, segments = {}) {
  const variantValue = (key) => config.variants.find((v) => v.key === key)?.value;

  if (!config.enabled) {
    return result(config, config.offVariant, "off");
  }

  for (const rule of config.rules) {
    if (!matchesConditions(rule.conditions, context, segments)) continue;

    const reason = `rule:${rule.id}`;
    if (rule.serve.variant !== undefined) {
      return result(config, rule.serve.variant, reason);
    }
    const bucket = bucketFor(config.flagKey, context.key);
    return result(config, chooseVariant(rule.serve.rollout, bucket), reason);
  }

  const bucket = bucketFor(config.flagKey, context.key);
  return result(config, chooseVariant(config.fallthrough, bucket), "fallthrough");

  function result(cfg, variant, reason) {
    return { variant, value: variantValue(variant), reason };
  }
}
