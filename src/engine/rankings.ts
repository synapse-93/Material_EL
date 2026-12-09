import { computeAshbyIndex, getAshbyMetadata } from "./ashby";
import { filterMaterials } from "./filter";
import { normalizeWeights, rankWithTOPSIS } from "./topsis";
import type {
  AshbyMode,
  CategoryLeaderEntry,
  CategoryTop3Summary,
  EngineEvaluationResult,
  HardConstraints,
  Material,
  RankedMaterial,
  TOPSISWeights,
  UAVComponentProfile,
} from "./types";

/**
 * Flags Pareto-optimal (non-dominated) materials on the 2D objective plane:
 * - Minimize cost_per_kg_inr (₹/kg)
 * - Maximize ashbyIndex
 */
export function computeParetoFrontier(
  rankedMaterials: readonly RankedMaterial[]
): RankedMaterial[] {
  return rankedMaterials.map((candidate, i) => {
    const cCost = candidate.material.cost_per_kg_inr;
    const cAshby = candidate.ashbyIndex;

    let isDominated = false;
    for (let j = 0; j < rankedMaterials.length; j++) {
      if (i === j) continue;
      const other = rankedMaterials[j];
      const oCost = other.material.cost_per_kg_inr;
      const oAshby = other.ashbyIndex;

      if (
        oCost <= cCost &&
        oAshby >= cAshby &&
        (oCost < cCost || oAshby > cAshby)
      ) {
        isDominated = true;
        break;
      }
    }

    return {
      ...candidate,
      isParetoOptimal: !isDominated,
    };
  });
}

/**
 * Independent Category Top 3 winners (independent of overall TOPSIS ranking):
 * 1. Stress Limit (MPa)
 * 2. Ductility / Impact (% & K_Ic)
 * 3. Stiffness-to-Weight (Ashby Index)
 * 4. Thermal Limit (°C)
 */
export function computeCategoryTop3(
  passedMaterials: readonly Material[],
  ashbyMode: AshbyMode
): CategoryTop3Summary {
  const ashbyMeta = getAshbyMetadata(ashbyMode);

  // 1. Stress Limit (Yield Strength, MPa)
  const stressSorted = [...passedMaterials].sort(
    (a, b) => b.yield_strength_mpa - a.yield_strength_mpa
  );
  const stressEntries: CategoryLeaderEntry[] = stressSorted
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      materialId: m.id,
      materialName: m.name,
      category: m.category,
      metricDisplay: `${m.yield_strength_mpa.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MPa`,
      primaryValue: m.yield_strength_mpa,
      unit: "MPa",
      secondaryDisplay: `ρ = ${m.density_g_cm3} g/cm³`,
    }));

  // 2. Ductility / Impact (% elongation & K_Ic fracture toughness)
  // Balanced normalized score combining K_Ic (60%) and elongation_at_break_pct (40%)
  const maxKic = Math.max(
    1e-9,
    ...passedMaterials.map((m) => m.fracture_toughness_mpa_m05)
  );
  const maxElong = Math.max(
    1e-9,
    ...passedMaterials.map((m) => m.elongation_at_break_pct)
  );
  const ductilitySorted = [...passedMaterials].sort((a, b) => {
    const scoreA =
      0.6 * (a.fracture_toughness_mpa_m05 / maxKic) +
      0.4 * (a.elongation_at_break_pct / maxElong);
    const scoreB =
      0.6 * (b.fracture_toughness_mpa_m05 / maxKic) +
      0.4 * (b.elongation_at_break_pct / maxElong);
    return scoreB - scoreA;
  });
  const ductilityEntries: CategoryLeaderEntry[] = ductilitySorted
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      materialId: m.id,
      materialName: m.name,
      category: m.category,
      metricDisplay: `${m.fracture_toughness_mpa_m05.toFixed(1)} MPa·m^0.5 · ${m.elongation_at_break_pct.toFixed(1)}%`,
      primaryValue: m.fracture_toughness_mpa_m05,
      unit: "MPa·m^0.5 / %",
      secondaryDisplay: `Elongation ${m.elongation_at_break_pct.toFixed(1)}%`,
    }));

  // 3. Stiffness-to-Weight / Component Ashby Index
  const ashbySorted = [...passedMaterials]
    .map((m) => ({ material: m, ashby: computeAshbyIndex(m, ashbyMode) }))
    .sort((a, b) => b.ashby - a.ashby);
  const ashbyEntries: CategoryLeaderEntry[] = ashbySorted
    .slice(0, 3)
    .map(({ material: m, ashby }, idx) => ({
      rank: idx + 1,
      materialId: m.id,
      materialName: m.name,
      category: m.category,
      metricDisplay: `${ashby.toFixed(2)} ${ashbyMeta.unit}`,
      primaryValue: ashby,
      unit: ashbyMeta.unit,
      secondaryDisplay: `E = ${m.youngs_modulus_gpa} GPa`,
    }));

  // 4. Thermal Limit (Max Service Temp °C)
  const thermalSorted = [...passedMaterials].sort((a, b) => {
    if (b.max_service_temp_c !== a.max_service_temp_c) {
      return b.max_service_temp_c - a.max_service_temp_c;
    }
    return b.melting_or_tg_c - a.melting_or_tg_c;
  });
  const thermalEntries: CategoryLeaderEntry[] = thermalSorted
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      materialId: m.id,
      materialName: m.name,
      category: m.category,
      metricDisplay: `${m.max_service_temp_c} °C`,
      primaryValue: m.max_service_temp_c,
      unit: "°C",
      secondaryDisplay: `Tg/Tm ${m.melting_or_tg_c} °C`,
    }));

  return {
    stressLimit: {
      label: "Stress Limit (Yield)",
      unit: "MPa",
      entries: stressEntries,
    },
    ductilityImpact: {
      label: "Ductility / Impact",
      unit: "MPa·m^0.5 & %",
      entries: ductilityEntries,
    },
    stiffnessToWeight: {
      label: "Stiffness-to-Weight (Ashby)",
      unit: ashbyMeta.unit,
      entries: ashbyEntries,
    },
    thermalLimit: {
      label: "Thermal Limit",
      unit: "°C",
      entries: thermalEntries,
    },
  };
}

/**
 * Full deterministic evaluation pipeline for a UAV component.
 */
export function evaluateMaterials(
  materials: readonly Material[],
  component: UAVComponentProfile,
  overrideConstraints?: HardConstraints,
  overrideWeights?: TOPSISWeights
): EngineEvaluationResult {
  const effectiveConstraints =
    overrideConstraints ?? component.default_hard_constraints;
  const effectiveWeights = normalizeWeights(
    overrideWeights ?? component.default_weights
  );

  const { passed, disqualified } = filterMaterials(
    materials,
    effectiveConstraints
  );
  const topsisRanked = rankWithTOPSIS(
    passed,
    effectiveWeights,
    component.ashby_mode
  );
  const ranked = computeParetoFrontier(topsisRanked);
  const overallTop3 = ranked.slice(0, 3);
  const categoryTop3 = computeCategoryTop3(passed, component.ashby_mode);
  const paretoFrontier = ranked
    .filter((r) => r.isParetoOptimal)
    .sort((a, b) => a.material.cost_per_kg_inr - b.material.cost_per_kg_inr);

  return {
    component,
    constraints: effectiveConstraints,
    weights: effectiveWeights,
    passed,
    disqualified,
    ranked,
    overallTop3,
    categoryTop3,
    paretoFrontier,
  };
}
