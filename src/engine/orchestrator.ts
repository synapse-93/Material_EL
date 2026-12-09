import componentsJson from "../data/components.json";
import { computeAshbyIndex, describeAshbyFormula } from "./ashby";
import { filterMaterials, summarizeActiveConstraints } from "./filter";
import { extractSortedParetoFrontier, flagParetoFrontier } from "./pareto";
import {
  parseMaterialCatalog,
  validatePredictionRequest,
  type AshbyDescriptor,
  type AshbyPresetId,
  type CategoryLeaderEntry,
  type CategoryLeadersSummary,
  type HardConstraints,
  type MaterialRecord,
  type PredictionRequest,
  type PredictionResult,
  type PresetProfileId,
  type PriorityWeights,
} from "./schema";
import { rankWithTOPSIS } from "./topsis";

interface RawComponentPreset {
  id: PresetProfileId;
  name: string;
  description: string;
  ashby_mode: AshbyPresetId;
  ashby_formula_label: string;
  ashby_unit: string;
  default_hard_constraints: {
    require_non_conductive?: boolean;
    min_yield_strength_mpa?: number;
    min_youngs_modulus_gpa?: number;
    min_ductility_pct?: number;
    min_fracture_toughness_mpa_m05?: number;
    min_service_temp_c?: number;
  };
  default_weights: {
    ashby_index: number;
    cost: number;
    temp_resistance: number;
    machinability: number;
  };
}

export interface PresetDescriptor {
  id: PresetProfileId;
  name: string;
  description: string;
  ashby_preset_id: AshbyPresetId;
  default_request: PredictionRequest;
}

const RAW_PRESETS = componentsJson as RawComponentPreset[];

export const COMPONENT_PRESETS: PresetDescriptor[] = RAW_PRESETS.map((p) => {
  const hc: HardConstraints = {};
  if (p.default_hard_constraints.require_non_conductive !== undefined) {
    hc.require_non_conductive =
      p.default_hard_constraints.require_non_conductive;
  }
  if (p.default_hard_constraints.min_yield_strength_mpa !== undefined) {
    hc.min_yield_strength_mpa =
      p.default_hard_constraints.min_yield_strength_mpa;
  }
  if (p.default_hard_constraints.min_youngs_modulus_gpa !== undefined) {
    hc.min_youngs_modulus_gpa =
      p.default_hard_constraints.min_youngs_modulus_gpa;
  }
  if (p.default_hard_constraints.min_ductility_pct !== undefined) {
    hc.min_ductility_pct = p.default_hard_constraints.min_ductility_pct;
  }
  if (p.default_hard_constraints.min_fracture_toughness_mpa_m05 !== undefined) {
    hc.min_fracture_toughness_mpa_m05 =
      p.default_hard_constraints.min_fracture_toughness_mpa_m05;
  }
  if (p.default_hard_constraints.min_service_temp_c !== undefined) {
    hc.min_service_temp_c = p.default_hard_constraints.min_service_temp_c;
  }

  const weights: PriorityWeights = {
    ashby: p.default_weights.ashby_index,
    cost: p.default_weights.cost,
    thermal: p.default_weights.temp_resistance,
    machinability: p.default_weights.machinability,
    strength: 0,
  };

  return {
    id: p.id,
    name: p.name,
    description: p.description,
    ashby_preset_id: p.ashby_mode,
    default_request: {
      profile_id: p.id,
      objective_label: p.name,
      ashby_formula: { preset_id: p.ashby_mode },
      hard_constraints: hc,
      weights,
    },
  };
});

export function buildPresetRequest(profileId: PresetProfileId): PredictionRequest {
  const found =
    COMPONENT_PRESETS.find((p) => p.id === profileId) ?? COMPONENT_PRESETS[0];
  return {
    ...found.default_request,
    hard_constraints: { ...found.default_request.hard_constraints },
    weights: { ...found.default_request.weights },
  };
}

export function buildCustomRequest(
  overrides?: Partial<PredictionRequest>
): PredictionRequest {
  return {
    profile_id: "custom",
    objective_label: overrides?.objective_label ?? "Custom Material Query",
    ashby_formula: overrides?.ashby_formula ?? {
      numerator: "yield_strength_mpa",
      numerator_exp: 1,
      denominator: "density_g_cm3",
      denominator_exp: 1,
      label: "Specific Yield Strength",
    },
    hard_constraints: { ...(overrides?.hard_constraints ?? {}) },
    weights: {
      ashby: overrides?.weights?.ashby ?? 0.45,
      cost: overrides?.weights?.cost ?? 0.25,
      thermal: overrides?.weights?.thermal ?? 0.15,
      machinability: overrides?.weights?.machinability ?? 0.15,
      strength: overrides?.weights?.strength ?? 0,
    },
  };
}

/**
 * Pure deterministic 32-bit FNV-1a hex hash for audit_trace reproducibility
 * across browser and Node environments without crypto module coupling.
 */
function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function computeCategoryLeaders(
  passing: readonly MaterialRecord[],
  ashby: AshbyDescriptor
): CategoryLeadersSummary {
  const stressEntries: CategoryLeaderEntry[] = [...passing]
    .sort((a, b) => b.yield_strength_mpa - a.yield_strength_mpa)
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      material_id: m.id,
      material_name: m.name,
      category: m.category,
      metric_display: `${m.yield_strength_mpa.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MPa`,
      primary_value: m.yield_strength_mpa,
      unit: "MPa",
      secondary_display: `ρ = ${m.density_g_cm3} g/cm³`,
    }));

  const maxKic = Math.max(
    1e-9,
    ...passing.map((m) => m.fracture_toughness_mpa_m05)
  );
  const maxElong = Math.max(
    1e-9,
    ...passing.map((m) => m.elongation_at_break_pct)
  );
  const ductilityEntries: CategoryLeaderEntry[] = [...passing]
    .sort((a, b) => {
      const sA =
        0.6 * (a.fracture_toughness_mpa_m05 / maxKic) +
        0.4 * (a.elongation_at_break_pct / maxElong);
      const sB =
        0.6 * (b.fracture_toughness_mpa_m05 / maxKic) +
        0.4 * (b.elongation_at_break_pct / maxElong);
      return sB - sA;
    })
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      material_id: m.id,
      material_name: m.name,
      category: m.category,
      metric_display: `${m.fracture_toughness_mpa_m05.toFixed(1)} MPa√m · ${m.elongation_at_break_pct.toFixed(1)}%`,
      primary_value: m.fracture_toughness_mpa_m05,
      unit: "MPa√m · %",
      secondary_display: `Elong ${m.elongation_at_break_pct.toFixed(1)}%`,
    }));

  const ashbyEntries: CategoryLeaderEntry[] = [...passing]
    .map((m) => ({ m, val: computeAshbyIndex(m, ashby.expression) }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 3)
    .map(({ m, val }, idx) => ({
      rank: idx + 1,
      material_id: m.id,
      material_name: m.name,
      category: m.category,
      metric_display: `${val.toFixed(2)} ${ashby.unit_string.split(" ")[0]}`,
      primary_value: val,
      unit: ashby.unit_string,
      secondary_display: `₹${m.cost_inr_per_kg.toLocaleString("en-IN")}/kg`,
    }));

  const thermalEntries: CategoryLeaderEntry[] = [...passing]
    .sort((a, b) =>
      b.max_service_temp_c !== a.max_service_temp_c
        ? b.max_service_temp_c - a.max_service_temp_c
        : b.melting_or_tg_c - a.melting_or_tg_c
    )
    .slice(0, 3)
    .map((m, idx) => ({
      rank: idx + 1,
      material_id: m.id,
      material_name: m.name,
      category: m.category,
      metric_display: `${m.max_service_temp_c} °C`,
      primary_value: m.max_service_temp_c,
      unit: "°C",
      secondary_display: `Tg/Tm ${m.melting_or_tg_c} °C`,
    }));

  return {
    stress_limit: {
      label: "Stress Limit (Yield)",
      unit: "MPa",
      entries: stressEntries,
    },
    ductility_impact: {
      label: "Ductility / Impact",
      unit: "MPa√m & %",
      entries: ductilityEntries,
    },
    stiffness_to_weight: {
      label: ashby.human_label,
      unit: ashby.unit_string,
      entries: ashbyEntries,
    },
    thermal_limit: {
      label: "Thermal Limit",
      unit: "°C",
      entries: thermalEntries,
    },
  };
}

/**
 * Single pure deterministic entry point for any material selection query.
 * Pipeline: validate -> filter -> ashby -> topsis -> pareto -> categoryLeaders -> auditTrace
 */
export function runMaterialPrediction(
  rawRequest: unknown,
  rawCatalog: unknown
): PredictionResult {
  const reqValidation = validatePredictionRequest(rawRequest);
  if (!reqValidation.ok) {
    return {
      ok: false,
      validation_errors: reqValidation.errors,
    };
  }

  const catValidation = parseMaterialCatalog(rawCatalog);
  if (!catValidation.ok) {
    return {
      ok: false,
      validation_errors: catValidation.errors,
    };
  }

  const request = reqValidation.data;
  const catalog = catValidation.data;
  const ashby = describeAshbyFormula(request.ashby_formula);

  // 1. Hard Constraint Gate (+ zero-survivor relaxation suggestions)
  const { passing, disqualified, relaxation_suggestions } = filterMaterials(
    catalog,
    request.hard_constraints
  );

  // 2. Edge-case hardened TOPSIS Ranking
  const { ranked: topsisRanked, normalized_weights, zero_variance_columns } =
    rankWithTOPSIS(passing, request.weights, ashby.expression);

  // 3. 2D Pareto Frontier on Cost (min) vs. Ashby Index (max)
  const ranked = flagParetoFrontier(topsisRanked);
  const pareto_frontier = extractSortedParetoFrontier(ranked);

  // 4. Independent Category Top 3 Leaders
  const category_leaders = computeCategoryLeaders(passing, ashby);

  // 5. Reproducible Audit Trace
  const activeSummary = summarizeActiveConstraints(request.hard_constraints);
  const canonicalPayload = JSON.stringify({
    profile_id: request.profile_id,
    ashby: ashby.expression,
    constraints: request.hard_constraints,
    weights: normalized_weights,
  });

  const objectiveLabel =
    request.objective_label ??
    COMPONENT_PRESETS.find((p) => p.id === request.profile_id)?.name ??
    ashby.human_label;

  return {
    ok: true,
    request: {
      ...request,
      weights: normalized_weights,
    },
    ashby,
    passing,
    disqualified,
    relaxation_suggestions,
    ranked,
    pareto_frontier,
    category_leaders,
    audit_trace: {
      engine_version: "2.0.0",
      input_hash: fnv1aHex(canonicalPayload),
      profile_id: request.profile_id,
      objective_label: objectiveLabel,
      formula_string: ashby.formula_string,
      formula_unit: ashby.unit_string,
      catalog_total: catalog.length,
      passing_count: passing.length,
      disqualified_count: disqualified.length,
      pareto_count: pareto_frontier.length,
      active_constraint_count: activeSummary.length,
      active_constraints_summary: activeSummary,
      normalized_weights,
      zero_variance_columns,
    },
  };
}
