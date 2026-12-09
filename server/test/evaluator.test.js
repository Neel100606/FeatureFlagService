import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { evaluate } from "../src/evaluator/index.js";
import { bucketFor } from "../src/evaluator/bucket.js";

const booleanConfig = (overrides = {}) => ({
  flagKey: "new-checkout",
  enabled: true,
  offVariant: "off",
  variants: [
    { key: "on", value: true },
    { key: "off", value: false },
  ],
  rules: [],
  fallthrough: { on: 100 },
  ...overrides,
});

const user = (id, attributes = {}) => ({ key: id, attributes });

describe("switching on and off", () => {
  test("a disabled flag serves the off variant, whatever the rules say", () => {
    const config = booleanConfig({ enabled: false, rules: [{ id: "r1", conditions: [], serve: { variant: "on" } }] });
    const result = evaluate(config, user("u1"));
    assert.deepEqual(result, { variant: "off", value: false, reason: "off" });
  });

  test("an enabled flag with a 100% fallthrough serves on", () => {
    const result = evaluate(booleanConfig(), user("u1"));
    assert.deepEqual(result, { variant: "on", value: true, reason: "fallthrough" });
  });
});

describe("rules", () => {
  test("an equality rule matches the attribute", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [{ id: "pro", conditions: [{ attribute: "plan", operator: "eq", value: "pro" }], serve: { variant: "on" } }],
    });
    assert.equal(evaluate(config, user("u1", { plan: "pro" })).variant, "on");
    assert.equal(evaluate(config, user("u2", { plan: "free" })).variant, "off");
  });

  test("the first matching rule wins", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [
        { id: "first", conditions: [{ attribute: "country", operator: "eq", value: "IN" }], serve: { variant: "on" } },
        { id: "second", conditions: [{ attribute: "country", operator: "eq", value: "IN" }], serve: { variant: "off" } },
      ],
    });
    const result = evaluate(config, user("u1", { country: "IN" }));
    assert.equal(result.variant, "on");
    assert.equal(result.reason, "rule:first");
  });

  test("all conditions in a rule must match", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [
        {
          id: "both",
          conditions: [
            { attribute: "country", operator: "eq", value: "IN" },
            { attribute: "plan", operator: "eq", value: "pro" },
          ],
          serve: { variant: "on" },
        },
      ],
    });
    assert.equal(evaluate(config, user("u1", { country: "IN", plan: "pro" })).variant, "on");
    assert.equal(evaluate(config, user("u2", { country: "IN", plan: "free" })).variant, "off");
  });

  test("a missing attribute never matches and never throws", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [{ id: "r", conditions: [{ attribute: "country", operator: "eq", value: "IN" }], serve: { variant: "on" } }],
    });
    assert.equal(evaluate(config, user("u1")).variant, "off");
  });
});

describe("operators", () => {
  const check = (operator, value, attributes) =>
    evaluate(
      booleanConfig({
        fallthrough: { off: 100 },
        rules: [{ id: "r", conditions: [{ attribute: "x", operator, value }], serve: { variant: "on" } }],
      }),
      user("u", attributes)
    ).variant === "on";

  test("in and notIn check list membership", () => {
    assert.equal(check("in", ["IN", "US"], { x: "US" }), true);
    assert.equal(check("in", ["IN", "US"], { x: "DE" }), false);
    assert.equal(check("notIn", ["IN", "US"], { x: "DE" }), true);
  });

  test("contains and endsWith check strings", () => {
    assert.equal(check("contains", "@acme", { x: "dev@acme.com" }), true);
    assert.equal(check("endsWith", "@acme.com", { x: "dev@acme.com" }), true);
    assert.equal(check("endsWith", "@acme.org", { x: "dev@acme.com" }), false);
  });

  test("numeric comparisons only match numbers", () => {
    assert.equal(check("gte", 18, { x: 18 }), true);
    assert.equal(check("lt", 18, { x: 17 }), true);
    assert.equal(check("gt", 18, { x: "99" }), false, "a numeric string is not a number");
  });

  test("neq is true when the attribute is present and different", () => {
    assert.equal(check("neq", "free", { x: "pro" }), true);
    assert.equal(check("neq", "free", { x: "free" }), false);
  });
});

describe("segments", () => {
  const segments = {
    "beta-testers": [{ attribute: "email", operator: "endsWith", value: "@acme.com" }],
  };

  test("a segment condition matches members", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [{ id: "beta", conditions: [{ segment: "beta-testers" }], serve: { variant: "on" } }],
    });
    assert.equal(evaluate(config, user("u1", { email: "a@acme.com" }), segments).variant, "on");
    assert.equal(evaluate(config, user("u2", { email: "a@other.com" }), segments).variant, "off");
  });

  test("a negated segment condition matches non-members", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [{ id: "public", conditions: [{ segment: "beta-testers", negate: true }], serve: { variant: "on" } }],
    });
    assert.equal(evaluate(config, user("u1", { email: "a@other.com" }), segments).variant, "on");
    assert.equal(evaluate(config, user("u2", { email: "a@acme.com" }), segments).variant, "off");
  });

  test("an unknown segment matches nobody", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [{ id: "r", conditions: [{ segment: "deleted-segment" }], serve: { variant: "on" } }],
    });
    assert.equal(evaluate(config, user("u1", { email: "a@acme.com" }), segments).variant, "off");
  });
});

describe("rollouts", () => {
  test("the same user always gets the same variant", () => {
    const config = booleanConfig({ fallthrough: { on: 50, off: 50 } });
    const first = evaluate(config, user("user-42")).variant;
    for (let i = 0; i < 100; i++) {
      assert.equal(evaluate(config, user("user-42")).variant, first);
    }
  });

  test("bucketing depends on the flag key, so flags don't split users the same way", () => {
    const a = bucketFor("flag-a", "user-1");
    let differs = false;
    for (let i = 0; i < 200 && !differs; i++) {
      differs = bucketFor("flag-a", `user-${i}`) !== bucketFor("flag-b", `user-${i}`);
    }
    assert.ok(differs);
    assert.equal(bucketFor("flag-a", "user-1"), a, "same inputs, same bucket");
  });

  test("buckets are whole numbers from 0 to 99", () => {
    for (let i = 0; i < 1000; i++) {
      const b = bucketFor("flag", `user-${i}`);
      assert.ok(Number.isInteger(b) && b >= 0 && b <= 99);
    }
  });

  test("the split matches the weights across many users", () => {
    const config = booleanConfig({ fallthrough: { on: 30, off: 70 } });
    const total = 20000;
    let on = 0;
    for (let i = 0; i < total; i++) {
      if (evaluate(config, user(`user-${i}`)).variant === "on") on++;
    }
    const share = on / total;
    assert.ok(Math.abs(share - 0.3) < 0.02, `expected about 30% on, got ${(share * 100).toFixed(1)}%`);
  });

  test("raising a rollout only adds users; nobody who was on moves off", () => {
    const at20 = booleanConfig({ fallthrough: { on: 20, off: 80 } });
    const at30 = booleanConfig({ fallthrough: { on: 30, off: 70 } });
    for (let i = 0; i < 5000; i++) {
      const u = user(`user-${i}`);
      if (evaluate(at20, u).variant === "on") {
        assert.equal(evaluate(at30, u).variant, "on", `user-${i} left the rollout`);
      }
    }
  });

  test("a rule with a rollout splits only the users it matches", () => {
    const config = booleanConfig({
      fallthrough: { off: 100 },
      rules: [
        {
          id: "half-india",
          conditions: [{ attribute: "country", operator: "eq", value: "IN" }],
          serve: { rollout: { on: 50, off: 50 } },
        },
      ],
    });
    const outside = evaluate(config, user("u1", { country: "DE" }));
    assert.equal(outside.reason, "fallthrough");
    const inside = evaluate(config, user("u1", { country: "IN" }));
    assert.equal(inside.reason, "rule:half-india");
  });
});

describe("multivariate flags", () => {
  test("values come from the chosen variant", () => {
    const config = {
      flagKey: "pricing-page",
      enabled: true,
      offVariant: "control",
      variants: [
        { key: "control", value: "control" },
        { key: "variant-a", value: "variant-a" },
        { key: "variant-b", value: "variant-b" },
      ],
      rules: [],
      fallthrough: { control: 34, "variant-a": 33, "variant-b": 33 },
    };
    const result = evaluate(config, user("u1"));
    assert.ok(["control", "variant-a", "variant-b"].includes(result.variant));
    assert.equal(result.value, result.variant);
  });
});
