// Turns live counter buckets into per-second rates.
// Each bucket maps a JSON key "[flagKey, variant]" to a count, for one slice of time.
// Pure function, so it can be tested without Redis.
export function ratesFromBuckets(buckets, windowSeconds) {
  const totals = new Map();
  for (const bucket of buckets) {
    for (const [key, count] of Object.entries(bucket)) {
      totals.set(key, (totals.get(key) ?? 0) + Number(count));
    }
  }
  return [...totals]
    .map(([key, total]) => {
      const [flagKey, variant] = JSON.parse(key);
      return { flagKey, variant, perSecond: Math.round((total / windowSeconds) * 100) / 100 };
    })
    .sort((a, b) => a.flagKey.localeCompare(b.flagKey) || a.variant.localeCompare(b.variant));
}
