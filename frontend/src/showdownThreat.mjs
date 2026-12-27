// Preserve the strongest observed preview across lanes and normalize it to the claim limit.
export function showdownThreat(highest, drawdown, limit) {
  const previous = Number.isFinite(highest) ? Math.max(0, highest) : 0;
  const observed = Number.isFinite(drawdown) ? Math.max(0, drawdown) : 0;
  const nextHighest = Math.max(previous, observed);
  const denominator = Number.isFinite(limit) ? Math.max(1, limit) : 1;
  return {highest: nextHighest, threat: Math.min(1, nextHighest / denominator)};
}
