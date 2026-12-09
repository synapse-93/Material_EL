import type { RankedMaterial } from "./schema";

/**
 * Flags Pareto-optimal (non-dominated) candidates on the 2D objective plane:
 * - Minimize cost_inr_per_kg (X-axis)
 * - Maximize ashby_index     (Y-axis)
 */
export function flagParetoFrontier(
  ranked: readonly RankedMaterial[]
): RankedMaterial[] {
  return ranked.map((candidate, i) => {
    const cCost = candidate.material.cost_inr_per_kg;
    const cAshby = candidate.ashby_index;

    let dominated = false;
    for (let j = 0; j < ranked.length; j++) {
      if (i === j) continue;
      const other = ranked[j];
      const oCost = other.material.cost_inr_per_kg;
      const oAshby = other.ashby_index;

      if (
        oCost <= cCost &&
        oAshby >= cAshby &&
        (oCost < cCost || oAshby > cAshby)
      ) {
        dominated = true;
        break;
      }
    }

    return {
      ...candidate,
      is_pareto_optimal: !dominated,
    };
  });
}

/**
 * Extracts Pareto-optimal candidates sorted cleanly in ascending cost order
 * (and ascending Ashby order on cost ties) for monotonic 2D frontier plotting.
 */
export function extractSortedParetoFrontier(
  rankedWithFlags: readonly RankedMaterial[]
): RankedMaterial[] {
  return rankedWithFlags
    .filter((item) => item.is_pareto_optimal)
    .sort((a, b) => {
      if (a.material.cost_inr_per_kg !== b.material.cost_inr_per_kg) {
        return a.material.cost_inr_per_kg - b.material.cost_inr_per_kg;
      }
      return a.ashby_index - b.ashby_index;
    });
}
