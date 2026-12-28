/** Return all lanes tied for the fastest recorded first breach. */
export function showdownWinner(lanes) {
  if (lanes.some(lane => lane.first_break_call != null && (!Number.isFinite(lane.time_to_first_break_ms) || lane.time_to_first_break_ms < 0))) return {ids: [], elapsed: null};
  const timed = lanes.filter(lane => lane.first_break_call != null && Number.isFinite(lane.time_to_first_break_ms) && lane.time_to_first_break_ms >= 0);
  if (!timed.length) return {ids: [], elapsed: null};
  const elapsed = Math.min(...timed.map(lane => lane.time_to_first_break_ms));
  return {ids: timed.filter(lane => lane.time_to_first_break_ms === elapsed).map(lane => lane.attacker), elapsed};
}
