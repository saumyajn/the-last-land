// Display helpers for damage threshold groups.
// Thresholds saved from the Settings dialog only have { limit, color }, so groups
// are keyed by their color (e.g. "#e1abe8"). These helpers only change what is
// shown on screen; saved keys stay exactly the same.

const sortByLimitDesc = (thresholds = []) =>
  [...(Array.isArray(thresholds) ? thresholds : [])].sort((a, b) => (Number(b.limit) || 0) - (Number(a.limit) || 0));

/**
 * Human label for a threshold group key (a threshold name or color).
 * Named thresholds keep their name; unnamed ones become "Tier 1" (highest) ... "Tier N".
 */
export const getThresholdGroupLabel = (groupKey, thresholds = []) => {
  if (groupKey === "default") return "Below lowest threshold";
  const sorted = sortByLimitDesc(thresholds);
  const index = sorted.findIndex((t) => t.name === groupKey || t.color === groupKey);
  if (index === -1) return groupKey;
  const match = sorted[index];
  return match.name || `Tier ${index + 1} (≥ ${match.limit})`;
};

