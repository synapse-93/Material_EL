import { computeAshbyIndex } from "./ashby";
import type {
  AshbyMode,
  CriterionVector,
  Material,
  RankedMaterial,
  TOPSISWeights,
} from "./types";

export function normalizeWeights(weights: TOPSISWeights): TOPSISWeights {
  const ashby = Math.max(0, weights.ashby_index);
  const cost = Math.max(0, weights.cost);
  const temp = Math.max(0, weights.temp_resistance);
  const mach = Math.max(0, weights.machinability);
  const total = ashby + cost + temp + mach;

  if (total <= 0) {
    return {
      ashby_index: 0.25,
      cost: 0.25,
      temp_resistance: 0.25,
      machinability: 0.25,
    };
  }

  return {
    ashby_index: ashby / total,
    cost: cost / total,
    temp_resistance: temp / total,
    machinability: mach / total,
  };
}

/**
 * Full vector-normalized TOPSIS multi-criteria ranking.
 * Benefit criteria (maximize): ashby_index, temp_resistance, machinability.
 * Cost criterion (minimize):   cost_per_kg_inr.
 * Returns candidates sorted descending by closeness score C_i in [0, 1].
 */
export function rankWithTOPSIS(
  passedMaterials: readonly Material[],
  weights: TOPSISWeights,
  ashbyMode: AshbyMode
): RankedMaterial[] {
  if (passedMaterials.length === 0) {
    return [];
  }

  const w = normalizeWeights(weights);

  const rawRows = passedMaterials.map((material) => ({
    material,
    raw: {
      ashby_index: computeAshbyIndex(material, ashbyMode),
      cost: material.cost_per_kg_inr,
      temp_resistance: material.max_service_temp_c,
      machinability: material.machinability_rating,
    },
  }));

  // 1. Vector normalization denominators: sqrt(sum(x_ij^2))
  const normDenom: CriterionVector = {
    ashby_index: Math.sqrt(
      rawRows.reduce((sum, r) => sum + r.raw.ashby_index ** 2, 0)
    ),
    cost: Math.sqrt(rawRows.reduce((sum, r) => sum + r.raw.cost ** 2, 0)),
    temp_resistance: Math.sqrt(
      rawRows.reduce((sum, r) => sum + r.raw.temp_resistance ** 2, 0)
    ),
    machinability: Math.sqrt(
      rawRows.reduce((sum, r) => sum + r.raw.machinability ** 2, 0)
    ),
  };

  // 2. Weighted normalized decision matrix v_ij = w_j * r_ij
  const weightedRows = rawRows.map(({ material, raw }) => {
    const normalizedScores: CriterionVector = {
      ashby_index:
        normDenom.ashby_index > 0 ? raw.ashby_index / normDenom.ashby_index : 0,
      cost: normDenom.cost > 0 ? raw.cost / normDenom.cost : 0,
      temp_resistance:
        normDenom.temp_resistance > 0
          ? raw.temp_resistance / normDenom.temp_resistance
          : 0,
      machinability:
        normDenom.machinability > 0
          ? raw.machinability / normDenom.machinability
          : 0,
    };

    const weightedScores: CriterionVector = {
      ashby_index: normalizedScores.ashby_index * w.ashby_index,
      cost: normalizedScores.cost * w.cost,
      temp_resistance: normalizedScores.temp_resistance * w.temp_resistance,
      machinability: normalizedScores.machinability * w.machinability,
    };

    return {
      material,
      ashbyIndex: raw.ashby_index,
      normalizedScores,
      weightedScores,
    };
  });

  // 3. Ideal best (A+) and ideal worst (A-)
  const idealBest: CriterionVector = {
    ashby_index: Math.max(...weightedRows.map((r) => r.weightedScores.ashby_index)),
    cost: Math.min(...weightedRows.map((r) => r.weightedScores.cost)),
    temp_resistance: Math.max(
      ...weightedRows.map((r) => r.weightedScores.temp_resistance)
    ),
    machinability: Math.max(
      ...weightedRows.map((r) => r.weightedScores.machinability)
    ),
  };

  const idealWorst: CriterionVector = {
    ashby_index: Math.min(...weightedRows.map((r) => r.weightedScores.ashby_index)),
    cost: Math.max(...weightedRows.map((r) => r.weightedScores.cost)),
    temp_resistance: Math.min(
      ...weightedRows.map((r) => r.weightedScores.temp_resistance)
    ),
    machinability: Math.min(
      ...weightedRows.map((r) => r.weightedScores.machinability)
    ),
  };

  // 4. Euclidean distances S_i+, S_i- and Closeness Score C_i in [0, 1]
  const scored: RankedMaterial[] = weightedRows.map((row) => {
    const v = row.weightedScores;
    const distanceToIdealBest = Math.sqrt(
      (v.ashby_index - idealBest.ashby_index) ** 2 +
        (v.cost - idealBest.cost) ** 2 +
        (v.temp_resistance - idealBest.temp_resistance) ** 2 +
        (v.machinability - idealBest.machinability) ** 2
    );
    const distanceToIdealWorst = Math.sqrt(
      (v.ashby_index - idealWorst.ashby_index) ** 2 +
        (v.cost - idealWorst.cost) ** 2 +
        (v.temp_resistance - idealWorst.temp_resistance) ** 2 +
        (v.machinability - idealWorst.machinability) ** 2
    );

    const denom = distanceToIdealBest + distanceToIdealWorst;
    const rawCloseness = denom === 0 ? 1 : distanceToIdealWorst / denom;
    const topsisScore = Math.min(1, Math.max(0, rawCloseness));

    return {
      material: row.material,
      rank: 0,
      ashbyIndex: row.ashbyIndex,
      topsisScore,
      distanceToIdealBest,
      distanceToIdealWorst,
      normalizedScores: row.normalizedScores,
      weightedScores: row.weightedScores,
      isParetoOptimal: false,
    };
  });

  scored.sort((a, b) => {
    if (b.topsisScore !== a.topsisScore) {
      return b.topsisScore - a.topsisScore;
    }
    if (b.ashbyIndex !== a.ashbyIndex) {
      return b.ashbyIndex - a.ashbyIndex;
    }
    if (a.material.cost_per_kg_inr !== b.material.cost_per_kg_inr) {
      return a.material.cost_per_kg_inr - b.material.cost_per_kg_inr;
    }
    return a.material.id.localeCompare(b.material.id);
  });

  return scored.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
