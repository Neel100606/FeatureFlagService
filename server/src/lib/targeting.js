import { z } from "zod";
import { OPERATORS } from "../evaluator/conditions.js";
import { HttpError } from "./errors.js";

// Shared rules for flag and segment keys, attribute names and targeting config.
// Keys appear in SDK code, so they are kept short and predictable.
export const KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,47}$/;
const ATTRIBUTE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

export const keySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(KEY_PATTERN, "Use 2 to 48 lowercase letters, numbers and dashes, starting with a letter or number");

const attributeSchema = z.string().regex(ATTRIBUTE_PATTERN, "Attribute names use letters, numbers, dots, dashes and underscores");
const primitive = z.union([z.string().max(200), z.number(), z.boolean()]);

// Weights for a percentage split: whole numbers from 0 to 100 that must total 100 (checked below).
export const weightsSchema = z.record(z.string(), z.number().int().min(0).max(100));

// A condition is either a user attribute check or a segment membership check.
// Operators are matched to value types, so "in" needs a list and "gt" needs a number.
export const conditionSchema = z.union(
  [
    z.object({ segment: keySchema, negate: z.boolean().optional() }),
    z.object({ attribute: attributeSchema, operator: z.enum(["eq", "neq"]), value: primitive }),
    z.object({ attribute: attributeSchema, operator: z.enum(["in", "notIn"]), value: z.array(primitive).min(1).max(50) }),
    z.object({ attribute: attributeSchema, operator: z.enum(["contains", "endsWith"]), value: z.string().min(1).max(200) }),
    z.object({ attribute: attributeSchema, operator: z.enum(["gt", "gte", "lt", "lte"]), value: z.number() }),
  ],
  "A condition is not valid"
);

export const ruleSchema = z.object({
  id: z.string().trim().min(1, "Every rule needs an id").max(40),
  conditions: z.array(conditionSchema).min(1, "A rule needs at least one condition").max(20),
  serve: z.union(
    [z.object({ variant: z.string().min(1).max(40) }), z.object({ rollout: weightsSchema })],
    "A rule must serve a variant or a rollout"
  ),
});

export const targetingSchema = z.object({
  offVariant: z.string().min(1).max(40),
  rules: z.array(ruleSchema).max(25, "Keep a flag to 25 rules or fewer"),
  fallthrough: weightsSchema,
});

export const segmentConditionsSchema = z.array(conditionSchema).min(1, "A segment needs at least one condition").max(20);

// Variant list for a new flag. Boolean flags use on and off. Multivariate flags use the keys given,
// and each variant's value is its key.
export function buildVariants(kind, variantKeys = []) {
  if (kind === "boolean") {
    return [
      { key: "on", value: true },
      { key: "off", value: false },
    ];
  }
  const unique = new Set(variantKeys);
  if (variantKeys.length < 2 || variantKeys.length > 10 || unique.size !== variantKeys.length) {
    throw new HttpError(400, "A multivariate flag needs 2 to 10 different variants");
  }
  for (const key of variantKeys) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(key)) {
      throw new HttpError(400, `Variant "${key}" must use lowercase letters, numbers and dashes`);
    }
  }
  return variantKeys.map((key) => ({ key, value: key }));
}

// Checks that a targeting config refers only to things that exist and that every split adds up.
// Throws a 400 with a message a person can act on.
export function validateTargeting(input, { variants, segmentKeys }) {
  const variantKeys = new Set(variants.map((v) => v.key));
  const bad = (message) => new HttpError(400, message);

  if (!variantKeys.has(input.offVariant)) {
    throw bad(`The off variant "${input.offVariant}" doesn't exist on this flag`);
  }

  checkWeights(input.fallthrough, variantKeys, "The default split", bad);

  const ruleIds = new Set();
  input.rules.forEach((rule, index) => {
    const label = `Rule ${index + 1}`;
    if (ruleIds.has(rule.id)) throw bad(`Two rules have the id "${rule.id}"`);
    ruleIds.add(rule.id);

    for (const condition of rule.conditions) {
      if (condition.segment !== undefined && !segmentKeys.has(condition.segment)) {
        throw bad(`${label} uses the segment "${condition.segment}", which doesn't exist`);
      }
    }

    if (rule.serve.variant !== undefined) {
      if (!variantKeys.has(rule.serve.variant)) throw bad(`${label} serves "${rule.serve.variant}", which doesn't exist`);
    } else {
      checkWeights(rule.serve.rollout, variantKeys, label, bad);
    }
  });

  return input;
}

// Segments are reusable, so they can't refer to other segments. That keeps evaluation to one level.
export function assertNoSegmentReferences(conditions) {
  if (conditions.some((c) => c.segment !== undefined)) {
    throw new HttpError(400, "A segment can't use other segments. Use attribute conditions instead");
  }
}

function checkWeights(weights, variantKeys, label, bad) {
  for (const key of Object.keys(weights)) {
    if (!variantKeys.has(key)) throw bad(`${label} uses the variant "${key}", which doesn't exist`);
  }
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
  if (total !== 100) throw bad(`${label} must add up to 100%, but it adds up to ${total}%`);
}

export { OPERATORS };
