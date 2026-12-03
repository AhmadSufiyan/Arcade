/**
 * Bounded Threat Budget allocator ensuring spawn queues stay within authored
 * min/max level budgets and on-screen entity caps.
 */
export class ThreatBudget {
  static clampBudget(rawBudget, minBudget = 8, maxBudget = 95) {
    return Math.max(minBudget, Math.min(maxBudget, Math.round(rawBudget)));
  }

  static trimQueueToBudget(queue = [], maxBudget = 60, costLookup = {}) {
    if (!Array.isArray(queue) || queue.length === 0) return [];
    const out = [];
    let total = 0;

    for (const entry of queue) {
      if (entry.type === 'boss' || entry.type === 'asteroid') {
        out.push(entry);
        continue;
      }
      const unitCost = costLookup[entry.type] || 2.0;
      const count = entry.count || 1;
      const batchCost = unitCost * count;
      if (total + batchCost <= maxBudget || out.length === 0) {
        out.push(entry);
        total += batchCost;
      }
    }
    return out;
  }
}
