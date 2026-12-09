export type MaterialCategory = "Composites" | "Metals" | "Polymers" | "Cores";

export type AshbyMode =
  | "beam_stiffness"
  | "plate_stiffness"
  | "impact_toughness"
  | "specific_strength";

export type ComponentId =
  | "rotor_arm"
  | "fuselage_frame"
  | "landing_skid"
  | "electronics_bay"
  | "motor_mount";

export interface Material {
  id: string;
  name: string;
  category: MaterialCategory;
  density_g_cm3: number;
  youngs_modulus_gpa: number;
  yield_strength_mpa: number;
  elongation_at_break_pct: number;
  fracture_toughness_mpa_m05: number;
  max_service_temp_c: number;
  melting_or_tg_c: number;
  is_electrically_conductive: boolean;
  cost_per_kg_inr: number;
  processes: string[];
  machinability_rating: number;
  known_pitfalls: string[];
  uav_use_cases: string[];
  source_ref: string;
}

export interface HardConstraints {
  require_non_conductive?: boolean;
  min_yield_strength_mpa?: number;
  min_youngs_modulus_gpa?: number;
  min_ductility_pct?: number;
  min_fracture_toughness_mpa_m05?: number;
  max_density_g_cm3?: number;
  max_cost_inr?: number;
  min_service_temp_c?: number;
  allowed_processes?: string[];
  allowed_categories?: MaterialCategory[];
}

export interface TOPSISWeights {
  ashby_index: number;
  cost: number;
  temp_resistance: number;
  machinability: number;
}

export interface UAVComponentProfile {
  id: ComponentId;
  name: string;
  description: string;
  ashby_mode: AshbyMode;
  ashby_formula_label: string;
  ashby_unit: string;
  default_hard_constraints: HardConstraints;
  default_weights: TOPSISWeights;
}

export interface DisqualifiedMaterial {
  material: Material;
  reasons: string[];
}

export interface FilterResult {
  passed: Material[];
  disqualified: DisqualifiedMaterial[];
}

export interface CriterionVector {
  ashby_index: number;
  cost: number;
  temp_resistance: number;
  machinability: number;
}

export interface RankedMaterial {
  material: Material;
  rank: number;
  ashbyIndex: number;
  topsisScore: number;
  distanceToIdealBest: number;
  distanceToIdealWorst: number;
  normalizedScores: CriterionVector;
  weightedScores: CriterionVector;
  isParetoOptimal: boolean;
}

export interface CategoryLeaderEntry {
  rank: number;
  materialId: string;
  materialName: string;
  category: MaterialCategory;
  metricDisplay: string;
  primaryValue: number;
  unit: string;
  secondaryDisplay?: string;
}

export interface CategoryTop3Summary {
  stressLimit: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
  ductilityImpact: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
  stiffnessToWeight: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
  thermalLimit: {
    label: string;
    unit: string;
    entries: CategoryLeaderEntry[];
  };
}

export interface EngineEvaluationResult {
  component: UAVComponentProfile;
  constraints: HardConstraints;
  weights: TOPSISWeights;
  passed: Material[];
  disqualified: DisqualifiedMaterial[];
  ranked: RankedMaterial[];
  overallTop3: RankedMaterial[];
  categoryTop3: CategoryTop3Summary;
  paretoFrontier: RankedMaterial[];
}
