import { z } from "zod";

export const MATERIAL_CATEGORIES = [
  "Composites",
  "Metals",
  "Polymers",
  "Cores",
  "Ceramics",
] as const;

export type MaterialCategory = (typeof MATERIAL_CATEGORIES)[number];

export const PRESET_PROFILE_IDS = [
  "rotor_arm",
  "fuselage_frame",
  "landing_skid",
  "electronics_bay",
  "motor_mount",
] as const;

export const PROFILE_IDS = [...PRESET_PROFILE_IDS, "custom"] as const;
export type PresetProfileId = (typeof PRESET_PROFILE_IDS)[number];
export type ProfileId = (typeof PROFILE_IDS)[number];

export const NUMERIC_PROPERTY_KEYS = [
  "density_g_cm3",
  "youngs_modulus_gpa",
  "yield_strength_mpa",
  "elongation_at_break_pct",
  "fracture_toughness_mpa_m05",
  "max_service_temp_c",
  "melting_or_tg_c",
  "electrical_conductivity_ms_m",
  "thermal_conductivity_w_mk",
  "cost_inr_per_kg",
  "machinability_1_to_5",
] as const;

export type NumericPropertyKey = (typeof NUMERIC_PROPERTY_KEYS)[number];

export const PROPERTY_METADATA: Record<
  NumericPropertyKey,
  { symbol: string; label: string; unit: string }
> = {
  density_g_cm3: { symbol: "ρ", label: "Density", unit: "g/cm³" },
  youngs_modulus_gpa: { symbol: "E", label: "Young's Modulus", unit: "GPa" },
  yield_strength_mpa: { symbol: "σ_y", label: "Yield Strength", unit: "MPa" },
  elongation_at_break_pct: { symbol: "ε", label: "Elongation", unit: "%" },
  fracture_toughness_mpa_m05: {
    symbol: "K_Ic",
    label: "Fracture Toughness",
    unit: "MPa·m^0.5",
  },
  max_service_temp_c: {
    symbol: "T_max",
    label: "Max Service Temp",
    unit: "°C",
  },
  melting_or_tg_c: { symbol: "T_m/g", label: "Melting / Tg", unit: "°C" },
  electrical_conductivity_ms_m: {
    symbol: "σ_e",
    label: "Electrical Conductivity",
    unit: "MS/m",
  },
  thermal_conductivity_w_mk: {
    symbol: "k",
    label: "Thermal Conductivity",
    unit: "W/m·K",
  },
  cost_inr_per_kg: { symbol: "C", label: "Unit Cost", unit: "₹/kg" },
  machinability_1_to_5: {
    symbol: "M_r",
    label: "Machinability",
    unit: "/5",
  },
};

export const ASHBY_PRESET_IDS = [
  "beam_stiffness",
  "plate_stiffness",
  "impact_toughness",
  "specific_strength",
  "thermal_lightweight",
  "cost_stiffness",
  "cost_strength",
  "electrical_conductor",
  "specific_conductivity",
  "thermal_dissipation",
] as const;

export type AshbyPresetId = (typeof ASHBY_PRESET_IDS)[number];

// ==================== MATERIAL RECORD SCHEMA ====================

export const BUILTIN_GEOMETRY_IDS = [
  "rotor_arm",
  "pressurized_pipe",
  "motor_mount",
  "landing_skid",
  "i_beam",
  "astm_dogbone",
  "electrical_conductor",
] as const;

export type BuiltInGeometryId = (typeof BUILTIN_GEOMETRY_IDS)[number];

export const MaterialRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(MATERIAL_CATEGORIES),
  density_g_cm3: z.number().positive(),
  youngs_modulus_gpa: z.number().positive(),
  yield_strength_mpa: z.number().positive(),
  elongation_at_break_pct: z.number().positive(),
  fracture_toughness_mpa_m05: z.number().positive(),
  max_service_temp_c: z.number().positive(),
  melting_or_tg_c: z.number().positive(),
  is_electrically_conductive: z.boolean(),
  poisson_ratio: z.number().min(0.05).max(0.49).default(0.33),
  electrical_conductivity_ms_m: z.number().min(0),
  thermal_conductivity_w_mk: z.number().positive(),
  cost_inr_per_kg: z.number().positive(),
  processes: z.array(z.string().min(1)).min(1),
  machinability_1_to_5: z.number().min(1).max(5),
  known_pitfalls: z.array(z.string().min(1)).min(1),
  uav_use_cases: z.array(z.string().min(1)).default([]),
  source_ref: z.string().min(1),
});

export type MaterialRecord = z.infer<typeof MaterialRecordSchema>;

/**
 * Normalizes legacy catalog keys (`cost_per_kg_inr`, `machinability_rating`)
 * into canonical `MaterialRecord` fields and validates strictly via Zod.
 */
export function parseMaterialCatalog(raw: unknown): {
  ok: true;
  data: MaterialRecord[];
} | {
  ok: false;
  errors: ValidationIssue[];
} {
  if (!Array.isArray(raw)) {
    return {
      ok: false,
      errors: [{ path: "catalog", message: "Material catalog must be an array." }],
    };
  }

  const normalized = raw.map((item) => {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      return {
        ...rec,
        cost_inr_per_kg: rec.cost_inr_per_kg ?? rec.cost_per_kg_inr,
        machinability_1_to_5:
          rec.machinability_1_to_5 ?? rec.machinability_rating,
      };
    }
    return item;
  });

  const parsed = z.array(MaterialRecordSchema).safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  return { ok: true, data: parsed.data };
}

// ==================== ASHBY FORMULA SCHEMA ====================

export const StructuredAshbyFormulaSchema = z.object({
  numerator: z.enum(NUMERIC_PROPERTY_KEYS),
  numerator_exp: z.number().min(-3).max(3).refine((v) => v !== 0, {
    message: "numerator_exp cannot be 0",
  }),
  denominator: z.enum(NUMERIC_PROPERTY_KEYS).nullable().default(null),
  denominator_exp: z.number().min(0).max(3).default(1),
  label: z.string().min(1).max(120).optional(),
  unit: z.string().min(1).max(60).optional(),
});

export const PresetAshbyFormulaSchema = z.object({
  preset_id: z.enum(ASHBY_PRESET_IDS),
  label: z.string().min(1).max(120).optional(),
});

export const AshbyFormulaSchema = z.union([
  PresetAshbyFormulaSchema,
  StructuredAshbyFormulaSchema,
]);

export type StructuredAshbyFormula = z.infer<typeof StructuredAshbyFormulaSchema>;
export type PresetAshbyFormula = z.infer<typeof PresetAshbyFormulaSchema>;
export type AshbyFormula = z.infer<typeof AshbyFormulaSchema>;

// ==================== HARD CONSTRAINTS & WEIGHTS ====================

export const HardConstraintsSchema = z
  .object({
    max_cost_inr_per_kg: z.number().positive().optional(),
    min_service_temp_c: z.number().min(-100).max(2000).optional(),
    min_yield_strength_mpa: z.number().min(0).optional(),
    min_youngs_modulus_gpa: z.number().min(0).optional(),
    min_ductility_pct: z.number().min(0).optional(),
    min_fracture_toughness_mpa_m05: z.number().min(0).optional(),
    max_density_g_cm3: z.number().positive().optional(),
    min_machinability_1_to_5: z.number().min(1).max(5).optional(),
    min_electrical_conductivity_ms_m: z.number().min(0).optional(),
    min_thermal_conductivity_w_mk: z.number().min(0).optional(),
    require_non_conductive: z.boolean().optional(),
    required_processes: z.array(z.string().min(1)).optional(),
    allowed_categories: z.array(z.enum(MATERIAL_CATEGORIES)).optional(),
  })
  .default({});

export type HardConstraints = z.infer<typeof HardConstraintsSchema>;

export const RawWeightsSchema = z.object({
  ashby: z.number().min(0).max(100),
  cost: z.number().min(0).max(100),
  thermal: z.number().min(0).max(100),
  machinability: z.number().min(0).max(100),
  strength: z.number().min(0).max(100).optional().default(0),
});

export type PriorityWeights = {
  ashby: number;
  cost: number;
  thermal: number;
  machinability: number;
  strength: number;
};

export const DEFAULT_FALLBACK_WEIGHTS: PriorityWeights = {
  ashby: 0.45,
  cost: 0.25,
  thermal: 0.15,
  machinability: 0.15,
  strength: 0,
};

/**
 * Pure weight normalization — guards against all-zero or negative inputs
 * and guarantees exact sum === 1.0 (within IEEE-754 precision).
 */
export function normalizeWeights(
  weights: Partial<PriorityWeights> | undefined
): PriorityWeights {
  if (!weights) return { ...DEFAULT_FALLBACK_WEIGHTS };
  const ashby = Math.max(0, Number(weights.ashby ?? 0) || 0);
  const cost = Math.max(0, Number(weights.cost ?? 0) || 0);
  const thermal = Math.max(0, Number(weights.thermal ?? 0) || 0);
  const machinability = Math.max(0, Number(weights.machinability ?? 0) || 0);
  const strength = Math.max(0, Number(weights.strength ?? 0) || 0);
  const sum = ashby + cost + thermal + machinability + strength;

  if (sum <= 0) {
    return { ...DEFAULT_FALLBACK_WEIGHTS };
  }

  return {
    ashby: ashby / sum,
    cost: cost / sum,
    thermal: thermal / sum,
    machinability: machinability / sum,
    strength: strength / sum,
  };
}

// ==================== PREDICTION REQUEST SCHEMA ====================

export const PredictionRequestSchema = z.object({
  profile_id: z.enum(PROFILE_IDS),
  objective_label: z.string().min(1).max(140).optional(),
  suggested_geometry: z.enum(BUILTIN_GEOMETRY_IDS).optional(),
  ashby_formula: AshbyFormulaSchema,
  hard_constraints: HardConstraintsSchema,
  weights: RawWeightsSchema,
});

export type PredictionRequest = z.infer<typeof PredictionRequestSchema>;

export interface ValidationIssue {
  path: string;
  message: string;
}

export function validatePredictionRequest(
  raw: unknown
):
  | { ok: true; data: PredictionRequest }
  | { ok: false; errors: ValidationIssue[] } {
  // Normalize ergonomic aliases (min_elongation_pct -> min_ductility_pct, min_fracture_toughness -> min_fracture_toughness_mpa_m05)
  let normalizedInput = raw;
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (obj.hard_constraints && typeof obj.hard_constraints === "object") {
      const hc = { ...(obj.hard_constraints as Record<string, unknown>) };
      if (hc.min_elongation_pct !== undefined && hc.min_ductility_pct === undefined) {
        hc.min_ductility_pct = hc.min_elongation_pct;
      }
      if (
        hc.min_fracture_toughness !== undefined &&
        hc.min_fracture_toughness_mpa_m05 === undefined
      ) {
        hc.min_fracture_toughness_mpa_m05 = hc.min_fracture_toughness;
      }
      delete hc.min_elongation_pct;
      delete hc.min_fracture_toughness;
      normalizedInput = { ...obj, hard_constraints: hc };
    }
  }

  const parsed = PredictionRequestSchema.safeParse(normalizedInput);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => ({
        path: i.path.join(".") || "request",
        message: i.message,
      })),
    };
  }
  return {
    ok: true,
    data: {
      ...parsed.data,
      weights: normalizeWeights(parsed.data.weights),
    },
  };
}

// ==================== RESULT INTERFACES ====================

export interface DisqualificationReason {
  rule: keyof HardConstraints;
  tag: string;
  detail: string;
}

export interface DisqualifiedMaterial {
  material: MaterialRecord;
  reasons: string[];
  structured_reasons: DisqualificationReason[];
}

export interface RelaxationSuggestion {
  constraint_key: keyof HardConstraints;
  label: string;
  eliminated_count: number;
  sole_blocker_count: number;
  suggested_patch: Partial<HardConstraints>;
  action_description: string;
}

export interface FilterGateResult {
  passing: MaterialRecord[];
  disqualified: DisqualifiedMaterial[];
  relaxation_suggestions: RelaxationSuggestion[];
}

export interface AshbyDescriptor {
  expression: StructuredAshbyFormula;
  formula_string: string;
  unit_string: string;
  human_label: string;
}

export interface CriterionVector {
  ashby: number;
  cost: number;
  thermal: number;
  machinability: number;
  strength: number;
}

export interface RankedMaterial {
  material: MaterialRecord;
  rank: number;
  ashby_index: number;
  topsis_score: number;
  distance_to_ideal_best: number;
  distance_to_ideal_worst: number;
  normalized_scores: CriterionVector;
  weighted_scores: CriterionVector;
  is_pareto_optimal: boolean;
}

export interface CategoryLeaderEntry {
  rank: number;
  material_id: string;
  material_name: string;
  category: MaterialCategory;
  metric_display: string;
  primary_value: number;
  unit: string;
  secondary_display?: string;
}

export interface CategoryLeadersSummary {
  stress_limit: { label: string; unit: string; entries: CategoryLeaderEntry[] };
  ductility_impact: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
  stiffness_to_weight: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
  thermal_limit: { label: string; unit: string; entries: CategoryLeaderEntry[] };
}

export interface AuditTrace {
  engine_version: "2.0.0";
  input_hash: string;
  profile_id: ProfileId;
  objective_label: string;
  formula_string: string;
  formula_unit: string;
  catalog_total: number;
  passing_count: number;
  disqualified_count: number;
  pareto_count: number;
  active_constraint_count: number;
  active_constraints_summary: string[];
  normalized_weights: PriorityWeights;
  zero_variance_columns: string[];
}

export type PredictionResult =
  | {
      ok: true;
      request: PredictionRequest;
      ashby: AshbyDescriptor;
      passing: MaterialRecord[];
      disqualified: DisqualifiedMaterial[];
      relaxation_suggestions: RelaxationSuggestion[];
      ranked: RankedMaterial[];
      pareto_frontier: RankedMaterial[];
      category_leaders: CategoryLeadersSummary;
      audit_trace: AuditTrace;
    }
  | {
      ok: false;
      validation_errors: ValidationIssue[];
    };
