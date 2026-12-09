import { computeAshbyIndex } from "./ashby";
import {
  normalizeWeights,
  type AshbyFormula,
  type CriterionVector,
  type MaterialRecord,
  type PriorityWeights,
  type RankedMaterial,
} from "./schema";

type CriterionKey = keyof CriterionVector;

const CRITERIA: Array<{ key: CriterionKey; polarity: "benefit" | "cost" }> = [
  { key: "ashby", polarity: "benefit" },
  { key: "cost", polarity: "cost" },
  { key: "thermal", polarity: "benefit" },
  { key: "machinability", polarity: "benefit" },
  { key: "strength", polarity: "benefit" },
];

export interface TOPSISOutput {
  ranked: RankedMaterial[];
  normalized_weights: PriorityWeights;
  zero_variance_columns: string[];
}

/**
 * Edge-case hardened vector-normalized TOPSIS ranking:
 * - passing.length === 0 -> returns empty list
 * - passing.length === 1 -> returns C_i = 1.0 cleanly (no 0/0 NaN)
 * - zero-variance columns (all passing candidates identical on a criterion)
 *   are detected, recorded, and contribute 0 distance without division by zero
 * - closeness coefficient C_i is clamped strictly to [0, 1]
 */
export function rankWithTOPSIS(
  passing: readonly MaterialRecord[],
  weights: Partial<PriorityWeights>,
  ashbyFormula: AshbyFormula
): TOPSISOutput {
  const w = normalizeWeights(weights);

  if (passing.length === 0) {
    return {
      ranked: [],
      normalized_weights: w,
      zero_variance_columns: [],
    };
  }

  const rawRows = passing.map((material) => {
    const ashbyVal = computeAshbyIndex(material, ashbyFormula);
    const raw: CriterionVector = {
      ashby: ashbyVal,
      cost: material.cost_inr_per_kg,
      thermal: material.max_service_temp_c,
      machinability: material.machinability_1_to_5,
      strength: material.yield_strength_mpa,
    };
    return { material, raw };
  });

  // Single surviving candidate edge case: C_i = 1.0 deterministically
  if (rawRows.length === 1) {
    const only = rawRows[0];
    const unitNorm: CriterionVector = {
      ashby: 1,
      cost: 1,
      thermal: 1,
      machinability: 1,
      strength: 1,
    };
    return {
      ranked: [
        {
          material: only.material,
          rank: 1,
          ashby_index: only.raw.ashby,
          topsis_score: 1.0,
          distance_to_ideal_best: 0,
          distance_to_ideal_worst: 0,
          normalized_scores: unitNorm,
          weighted_scores: { ...w },
          is_pareto_optimal: true,
        },
      ],
      normalized_weights: w,
      zero_variance_columns: CRITERIA.map((c) => c.key),
    };
  }

  // Detect zero-variance columns & compute Euclidean vector norms
  const zeroVarianceSet = new Set<CriterionKey>();
  const norms: CriterionVector = {
    ashby: 0,
    cost: 0,
    thermal: 0,
    machinability: 0,
    strength: 0,
  };

  for (const { key } of CRITERIA) {
    const values = rawRows.map((r) => r.raw[key]);
    const minVal = Math.min(...values);
    const maxVal = Math.max(...values);
    if (Math.abs(maxVal - minVal) <= 1e-12) {
      zeroVarianceSet.add(key);
    }
    const norm = Math.sqrt(values.reduce((acc, v) => acc + v * v, 0));
    norms[key] = norm;
  }

  // Build normalized & weighted matrices (skip zero-variance columns safely)
  const weightedRows = rawRows.map(({ material, raw }) => {
    const normalized_scores: CriterionVector = {
      ashby: norms.ashby > 0 ? raw.ashby / norms.ashby : 0,
      cost: norms.cost > 0 ? raw.cost / norms.cost : 0,
      thermal: norms.thermal > 0 ? raw.thermal / norms.thermal : 0,
      machinability:
        norms.machinability > 0 ? raw.machinability / norms.machinability : 0,
      strength: norms.strength > 0 ? raw.strength / norms.strength : 0,
    };

    const weighted_scores: CriterionVector = {
      ashby: zeroVarianceSet.has("ashby")
        ? 0
        : normalized_scores.ashby * w.ashby,
      cost: zeroVarianceSet.has("cost") ? 0 : normalized_scores.cost * w.cost,
      thermal: zeroVarianceSet.has("thermal")
        ? 0
        : normalized_scores.thermal * w.thermal,
      machinability: zeroVarianceSet.has("machinability")
        ? 0
        : normalized_scores.machinability * w.machinability,
      strength: zeroVarianceSet.has("strength")
        ? 0
        : normalized_scores.strength * w.strength,
    };

    return {
      material,
      ashby_index: raw.ashby,
      normalized_scores,
      weighted_scores,
    };
  });

  // Compute Ideal Best (A+) and Ideal Worst (A-)
  const idealBest: CriterionVector = {
    ashby: 0,
    cost: 0,
    thermal: 0,
    machinability: 0,
    strength: 0,
  };
  const idealWorst: CriterionVector = {
    ashby: 0,
    cost: 0,
    thermal: 0,
    machinability: 0,
    strength: 0,
  };

  for (const { key, polarity } of CRITERIA) {
    if (zeroVarianceSet.has(key) || w[key] <= 0) {
      idealBest[key] = 0;
      idealWorst[key] = 0;
      continue;
    }
    const col = weightedRows.map((r) => r.weighted_scores[key]);
    if (polarity === "benefit") {
      idealBest[key] = Math.max(...col);
      idealWorst[key] = Math.min(...col);
    } else {
      idealBest[key] = Math.min(...col);
      idealWorst[key] = Math.max(...col);
    }
  }

  // Euclidean distances & clamped closeness score C_i in [0, 1]
  const scored: RankedMaterial[] = weightedRows.map((row) => {
    let sumSqBest = 0;
    let sumSqWorst = 0;

    for (const { key } of CRITERIA) {
      if (zeroVarianceSet.has(key) || w[key] <= 0) continue;
      const v = row.weighted_scores[key];
      sumSqBest += (v - idealBest[key]) ** 2;
      sumSqWorst += (v - idealWorst[key]) ** 2;
    }

    const distance_to_ideal_best = Math.sqrt(sumSqBest);
    const distance_to_ideal_worst = Math.sqrt(sumSqWorst);
    const denom = distance_to_ideal_best + distance_to_ideal_worst;

    // If all active criteria have zero variance, all candidates tie at 1.0
    const rawCloseness = denom <= 1e-15 ? 1.0 : distance_to_ideal_worst / denom;
    const topsis_score = Math.min(1, Math.max(0, rawCloseness));

    return {
      material: row.material,
      rank: 0,
      ashby_index: row.ashby_index,
      topsis_score,
      distance_to_ideal_best,
      distance_to_ideal_worst,
      normalized_scores: row.normalized_scores,
      weighted_scores: row.weighted_scores,
      is_pareto_optimal: false,
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.topsis_score - a.topsis_score) > 1e-12) {
      return b.topsis_score - a.topsis_score;
    }
    if (Math.abs(b.ashby_index - a.ashby_index) > 1e-12) {
      return b.ashby_index - a.ashby_index;
    }
    if (a.material.cost_inr_per_kg !== b.material.cost_inr_per_kg) {
      return a.material.cost_inr_per_kg - b.material.cost_inr_per_kg;
    }
    return a.material.id.localeCompare(b.material.id);
  });

  const ranked = scored.map((entry, idx) => ({
    ...entry,
    rank: idx + 1,
  }));

  return {
    ranked,
    normalized_weights: w,
    zero_variance_columns: Array.from(zeroVarianceSet),
  };
}
