import { test } from "node:test";
import assert from "node:assert/strict";
import { ratesFromBuckets } from "../src/lib/rates.js";

const key = (flagKey, variant) => JSON.stringify([flagKey, variant]);

test("adds counts across buckets and divides by the window", () => {
  const buckets = [
    { [key("new-checkout", "on")]: "30", [key("new-checkout", "off")]: "10" },
    { [key("new-checkout", "on")]: "30" },
    {},
  ];
  const rates = ratesFromBuckets(buckets, 60);
  assert.deepEqual(rates, [
    { flagKey: "new-checkout", variant: "off", perSecond: 0.17 },
    { flagKey: "new-checkout", variant: "on", perSecond: 1 },
  ]);
});

test("no buckets gives no rates", () => {
  assert.deepEqual(ratesFromBuckets([{}, {}], 60), []);
});

test("sorted by flag, then variant", () => {
  const rates = ratesFromBuckets([{ [key("b", "x")]: 1, [key("a", "z")]: 1, [key("a", "y")]: 1 }], 1);
  assert.deepEqual(rates.map((r) => `${r.flagKey}/${r.variant}`), ["a/y", "a/z", "b/x"]);
});
