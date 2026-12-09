// Condition matching. Every condition is one of:
//   { attribute, operator, value }   compares a user attribute
//   { segment, negate? }             checks membership in a named segment
// All conditions in a list must match (AND).
//
// A missing attribute never matches (and never throws). A user without a country
// simply doesn't match a country rule.

export const OPERATORS = ["eq", "neq", "in", "notIn", "contains", "endsWith", "gt", "gte", "lt", "lte"];

export function matchesConditions(conditions, context, segments) {
  return conditions.every((condition) => matchesCondition(condition, context, segments));
}

function matchesCondition(condition, context, segments) {
  if (condition.segment !== undefined) {
    const members = segments[condition.segment];
    // An unknown segment matches nobody, so a stale rule fails safe.
    const inSegment = members ? matchesConditions(members, context, segments) : false;
    return condition.negate ? !inSegment : inSegment;
  }
  return compare(context.attributes?.[condition.attribute], condition.operator, condition.value);
}

function compare(actual, operator, expected) {
  if (actual === undefined || actual === null) return false;

  switch (operator) {
    case "eq":
      return actual === expected;
    case "neq":
      return actual !== expected;
    case "in":
      return expected.includes(actual);
    case "notIn":
      return !expected.includes(actual);
    case "contains":
      return typeof actual === "string" && actual.includes(String(expected));
    case "endsWith":
      return typeof actual === "string" && actual.endsWith(String(expected));
    case "gt":
      return typeof actual === "number" && actual > expected;
    case "gte":
      return typeof actual === "number" && actual >= expected;
    case "lt":
      return typeof actual === "number" && actual < expected;
    case "lte":
      return typeof actual === "number" && actual <= expected;
    default:
      return false;
  }
}
