import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  ASHBY_PRESET_IDS,
  BUILTIN_GEOMETRY_IDS,
  MATERIAL_CATEGORIES,
  normalizeWeights,
  NUMERIC_PROPERTY_KEYS,
  PROFILE_IDS,
  validatePredictionRequest,
  type AshbyFormula,
  type BuiltInGeometryId,
  type HardConstraints,
  type PredictionRequest,
  type PresetProfileId,
  type ProfileId,
} from "../src/engine/schema.js";

const PRESET_REQUESTS: Record<PresetProfileId, PredictionRequest> = {
  rotor_arm: {
    profile_id: "rotor_arm",
    objective_label: "Rotor Arm / Boom",
    ashby_formula: { preset_id: "beam_stiffness" },
    hard_constraints: {
      require_non_conductive: false,
      min_yield_strength_mpa: 150,
      min_youngs_modulus_gpa: 20,
      min_ductility_pct: 1.0,
      min_service_temp_c: 60,
    },
    weights: { ashby: 0.5, cost: 0.25, thermal: 0.1, machinability: 0.15, strength: 0 },
  },
  fuselage_frame: {
    profile_id: "fuselage_frame",
    objective_label: "Fuselage Frame / Center Chassis",
    ashby_formula: { preset_id: "plate_stiffness" },
    hard_constraints: {
      require_non_conductive: false,
      min_yield_strength_mpa: 45,
      min_ductility_pct: 1.0,
      min_service_temp_c: 60,
    },
    weights: { ashby: 0.45, cost: 0.25, thermal: 0.1, machinability: 0.2, strength: 0 },
  },
  landing_skid: {
    profile_id: "landing_skid",
    objective_label: "Landing Skid / Undercarriage",
    ashby_formula: { preset_id: "impact_toughness" },
    hard_constraints: {
      require_non_conductive: false,
      min_yield_strength_mpa: 50,
      min_fracture_toughness_mpa_m05: 4.0,
      min_service_temp_c: 50,
    },
    weights: { ashby: 0.5, cost: 0.25, thermal: 0.05, machinability: 0.2, strength: 0 },
  },
  electronics_bay: {
    profile_id: "electronics_bay",
    objective_label: "Electronics & Avionics Bay",
    ashby_formula: { preset_id: "plate_stiffness" },
    hard_constraints: {
      require_non_conductive: true,
      min_service_temp_c: 75,
      min_yield_strength_mpa: 40,
      min_ductility_pct: 1.0,
    },
    weights: { ashby: 0.35, cost: 0.25, thermal: 0.2, machinability: 0.2, strength: 0 },
  },
  motor_mount: {
    profile_id: "motor_mount",
    objective_label: "Motor Mount & Firewall Plate",
    ashby_formula: { preset_id: "specific_strength" },
    hard_constraints: {
      require_non_conductive: false,
      min_service_temp_c: 100,
      min_yield_strength_mpa: 80,
      min_youngs_modulus_gpa: 3.5,
      min_ductility_pct: 1.0,
    },
    weights: { ashby: 0.4, cost: 0.15, thermal: 0.3, machinability: 0.15, strength: 0 },
  },
};

function buildPresetRequest(profileId: PresetProfileId): PredictionRequest {
  const base = PRESET_REQUESTS[profileId] ?? PRESET_REQUESTS.rotor_arm;
  return {
    ...base,
    hard_constraints: { ...base.hard_constraints },
    weights: { ...base.weights },
  };
}

function buildCustomRequest(): PredictionRequest {
  return {
    profile_id: "custom",
    objective_label: "Custom Material Query",
    ashby_formula: {
      numerator: "yield_strength_mpa",
      numerator_exp: 1,
      denominator: "density_g_cm3",
      denominator_exp: 1,
      label: "Specific Yield Strength",
    },
    hard_constraints: {},
    weights: { ashby: 0.45, cost: 0.25, thermal: 0.15, machinability: 0.15, strength: 0 },
  };
}

const FALLBACK_LIVE_MODEL = "gemini-3.5-flash-lite";
let cachedLiveModel: string | null = null;

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY ?? "").trim();
}

function getActiveGeminiModel(): string {
  if (cachedLiveModel) return cachedLiveModel;
  return process.env.GEMINI_MODEL?.trim() || FALLBACK_LIVE_MODEL;
}

export type AiStatus = "live" | "fallback_error" | "offline";

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

// ==================== GEMINI CALL HELPER (AUTO-RECOVER ON DEPRECATED MODEL 404) ====================

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error?.message) {
      const code = parsed.error.code ? `${parsed.error.code} ` : "";
      const status = parsed.error.status ? `(${parsed.error.status}) ` : "";
      return `${code}${status}${parsed.error.message}`.slice(0, 280);
    }
  } catch {
    // plain text error
  }
  return raw.slice(0, 280);
}

async function generateGeminiJson(params: {
  contents: string;
  systemInstruction: string;
  responseJsonSchema: Record<string, unknown>;
  temperature: number;
}): Promise<{ text: string; modelUsed: string }> {
  const apiKey = getGeminiApiKey();
  const ai = new GoogleGenAI({ apiKey });

  const invoke = async (model: string) => {
    const timeoutMs = 15000;
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(
        () => reject(new Error(`Gemini timeout after ${timeoutMs}ms`)),
        timeoutMs
      );
    });
    const res = await Promise.race([
      ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: params.responseJsonSchema,
          temperature: params.temperature,
        },
      }),
      timeoutPromise,
    ]);
    if (!res.text) {
      throw new Error(`Empty response text from model "${model}"`);
    }
    return { text: res.text, modelUsed: model };
  };

  const currentModel = getActiveGeminiModel();
  try {
    return await invoke(currentModel);
  } catch (firstErr) {
    const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
    const isDeprecatedOrNotFound =
      /404|NOT_FOUND|no longer available/i.test(msg) &&
      currentModel !== FALLBACK_LIVE_MODEL;

    if (isDeprecatedOrNotFound) {
      console.warn(
        `[AeroMat API] Configured model "${currentModel}" returned 404; switching live model to "${FALLBACK_LIVE_MODEL}".`
      );
      const retry = await invoke(FALLBACK_LIVE_MODEL);
      cachedLiveModel = FALLBACK_LIVE_MODEL;
      return retry;
    }
    throw firstErr;
  }
}

// ==================== REQUEST & RESPONSE SCHEMAS ====================

const ParseMissionInputSchema = z.object({
  brief: z.string().max(2500).default(""),
  selected_chips: z.array(z.string()).default([]),
  current_profile_id: z.enum(PROFILE_IDS).optional(),
});

const GeminiFlatMissionSchema = z.object({
  profile_id: z.enum(PROFILE_IDS),
  objective_label: z.string().min(2).max(120),
  suggested_geometry: z.enum(BUILTIN_GEOMETRY_IDS).nullable(),
  ashby_preset_id: z.enum(ASHBY_PRESET_IDS).nullable(),
  custom_numerator: z.enum(NUMERIC_PROPERTY_KEYS).nullable(),
  custom_numerator_exp: z.number().min(-3).max(3).nullable(),
  custom_denominator: z.enum(NUMERIC_PROPERTY_KEYS).nullable(),
  custom_denominator_exp: z.number().min(0).max(3).nullable(),
  require_non_conductive: z.boolean(),
  max_cost_inr_per_kg: z.number().positive().nullable(),
  min_service_temp_c: z.number().min(-100).max(2000).nullable(),
  min_yield_strength_mpa: z.number().min(0).max(5000).nullable(),
  min_youngs_modulus_gpa: z.number().min(0).max(500).nullable(),
  min_ductility_pct: z.number().min(0).max(500).nullable(),
  min_fracture_toughness_mpa_m05: z.number().min(0).max(300).nullable(),
  max_density_g_cm3: z.number().positive().max(25).nullable(),
  min_machinability_1_to_5: z.number().min(1).max(5).nullable(),
  min_electrical_conductivity_ms_m: z.number().min(0).max(100).nullable(),
  min_thermal_conductivity_w_mk: z.number().min(0).max(1000).nullable(),
  required_processes: z.array(z.string().min(1)).nullable(),
  allowed_categories: z.array(z.enum(MATERIAL_CATEGORIES)).nullable(),
  weight_ashby: z.number().min(0).max(1),
  weight_cost: z.number().min(0).max(1),
  weight_thermal: z.number().min(0).max(1),
  weight_machinability: z.number().min(0).max(1),
  weight_strength: z.number().min(0).max(1),
  domain_warning: z.string().nullable(),
  reasoning: z.string().min(10),
});

const GEMINI_PARSE_MISSION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "profile_id",
    "objective_label",
    "suggested_geometry",
    "ashby_preset_id",
    "custom_numerator",
    "custom_numerator_exp",
    "custom_denominator",
    "custom_denominator_exp",
    "require_non_conductive",
    "max_cost_inr_per_kg",
    "min_service_temp_c",
    "min_yield_strength_mpa",
    "min_youngs_modulus_gpa",
    "min_ductility_pct",
    "min_fracture_toughness_mpa_m05",
    "max_density_g_cm3",
    "min_machinability_1_to_5",
    "min_electrical_conductivity_ms_m",
    "min_thermal_conductivity_w_mk",
    "required_processes",
    "allowed_categories",
    "weight_ashby",
    "weight_cost",
    "weight_thermal",
    "weight_machinability",
    "weight_strength",
    "domain_warning",
    "reasoning",
  ],
  properties: {
    profile_id: { type: "string", enum: [...PROFILE_IDS] },
    objective_label: { type: "string" },
    suggested_geometry: {
      type: ["string", "null"],
      enum: [...BUILTIN_GEOMETRY_IDS, null],
    },
    ashby_preset_id: {
      type: ["string", "null"],
      enum: [...ASHBY_PRESET_IDS, null],
    },
    custom_numerator: {
      type: ["string", "null"],
      enum: [...NUMERIC_PROPERTY_KEYS, null],
    },
    custom_numerator_exp: { type: ["number", "null"] },
    custom_denominator: {
      type: ["string", "null"],
      enum: [...NUMERIC_PROPERTY_KEYS, null],
    },
    custom_denominator_exp: { type: ["number", "null"] },
    require_non_conductive: { type: "boolean" },
    max_cost_inr_per_kg: { type: ["number", "null"] },
    min_service_temp_c: { type: ["number", "null"] },
    min_yield_strength_mpa: { type: ["number", "null"] },
    min_youngs_modulus_gpa: { type: ["number", "null"] },
    min_ductility_pct: { type: ["number", "null"] },
    min_fracture_toughness_mpa_m05: { type: ["number", "null"] },
    max_density_g_cm3: { type: ["number", "null"] },
    min_machinability_1_to_5: { type: ["number", "null"] },
    min_electrical_conductivity_ms_m: { type: ["number", "null"] },
    min_thermal_conductivity_w_mk: { type: ["number", "null"] },
    required_processes: { type: ["array", "null"], items: { type: "string" } },
    allowed_categories: {
      type: ["array", "null"],
      items: { type: "string", enum: [...MATERIAL_CATEGORIES] },
    },
    weight_ashby: { type: "number" },
    weight_cost: { type: "number" },
    weight_thermal: { type: "number" },
    weight_machinability: { type: "number" },
    weight_strength: { type: "number" },
    domain_warning: { type: ["string", "null"] },
    reasoning: { type: "string" },
  },
};

const ExplainRankedItemSchema = z.object({
  rank: z.number(),
  id: z.string(),
  name: z.string(),
  category: z.string(),
  topsis_score: z.number(),
  ashby_index: z.number(),
  is_pareto_optimal: z.boolean(),
  density_g_cm3: z.number(),
  youngs_modulus_gpa: z.number(),
  yield_strength_mpa: z.number(),
  elongation_at_break_pct: z.number(),
  fracture_toughness_mpa_m05: z.number(),
  max_service_temp_c: z.number(),
  melting_or_tg_c: z.number(),
  electrical_conductivity_ms_m: z.number().optional().default(0),
  thermal_conductivity_w_mk: z.number().optional().default(0.25),
  cost_inr_per_kg: z.number(),
  machinability_1_to_5: z.number(),
  is_electrically_conductive: z.boolean(),
  processes: z.array(z.string()),
  known_pitfalls: z.array(z.string()),
});

const CategoryItemSchema = z.object({
  rank: z.number(),
  material_name: z.string(),
  metric_display: z.string(),
});

const ExplainTradeoffsInputSchema = z.object({
  audit_trace: z.object({
    engine_version: z.string(),
    input_hash: z.string(),
    profile_id: z.enum(PROFILE_IDS),
    objective_label: z.string(),
    formula_string: z.string(),
    formula_unit: z.string(),
    catalog_total: z.number(),
    passing_count: z.number(),
    disqualified_count: z.number(),
    pareto_count: z.number(),
    active_constraints_summary: z.array(z.string()),
    normalized_weights: z.object({
      ashby: z.number(),
      cost: z.number(),
      thermal: z.number(),
      machinability: z.number(),
      strength: z.number().optional().default(0),
    }),
  }),
  overall_top3: z.array(ExplainRankedItemSchema),
  category_leaders: z.object({
    stress_limit: z.array(CategoryItemSchema),
    ductility_impact: z.array(CategoryItemSchema),
    stiffness_to_weight: z.array(CategoryItemSchema),
    thermal_limit: z.array(CategoryItemSchema),
  }),
  disqualified_sample: z.array(
    z.object({
      name: z.string(),
      category: z.string(),
      reasons: z.array(z.string()),
    })
  ),
  relaxation_suggestions: z
    .array(
      z.object({
        label: z.string(),
        action_description: z.string(),
      })
    )
    .optional()
    .default([]),
});

const ExplainTradeoffsOutputSchema = z.object({
  headline: z.string().min(5),
  winner_verdict: z.string().min(10),
  runner_up_comparison: z.string().min(10),
  pitfall_warnings: z.array(z.string()).min(1).max(5),
  validation_checklist: z.array(z.string()).min(3).max(3),
  disqualification_note: z.string().min(5),
  category_insight: z.string().min(5),
});

const GEMINI_EXPLAIN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline",
    "winner_verdict",
    "runner_up_comparison",
    "pitfall_warnings",
    "validation_checklist",
    "disqualification_note",
    "category_insight",
  ],
  properties: {
    headline: { type: "string" },
    winner_verdict: { type: "string" },
    runner_up_comparison: { type: "string" },
    pitfall_warnings: { type: "array", items: { type: "string" } },
    validation_checklist: { type: "array", items: { type: "string" } },
    disqualification_note: { type: "string" },
    category_insight: { type: "string" },
  },
};

// ==================== OUT-OF-SCOPE DOMAIN GUARDRAIL ====================

function detectOutOfScopeDomain(text: string): string | null {
  if (
    /\b(optical|lens|refractive|transparent glass|prism|fiber optic|laser crystal|mirror coating)\b/i.test(
      text
    )
  ) {
    return "Out-of-scope physics: Optical properties (refractive index, Abbe number, optical transmittance) are not modeled in this 49-material structural/electrical/thermal catalog.";
  }
  if (
    /\b(magnetic core|ferromagnetic|transformer core|permanent magnet|neodymium|permeability|inductor core|hysteresis)\b/i.test(
      text
    )
  ) {
    return "Out-of-scope physics: Magnetic properties (relative permeability μ_r, saturation flux density B_s, core loss) are not modeled in this catalog.";
  }
  if (
    /\b(sulfuric acid|hydrochloric|nitric acid|acid[- ]resistant tank|caustic chemical tank|chemical reactor|corrosive acid)\b/i.test(
      text
    )
  ) {
    return "Out-of-scope physics: Chemical corrosion resistance tables (acid/alkali compatibility, permeation rates) are not modeled in this catalog; rankings reflect mechanical/thermal bounds only.";
  }
  if (
    /\b(acoustic foam|soundproof|anechoic|biocompatible implant|surgical implant|bone screw|radiation shield|nuclear)\b/i.test(
      text
    )
  ) {
    return "Out-of-scope physics: Specialized acoustic, biomedical ISO-10993, or nuclear attenuation properties are not modeled in this catalog.";
  }
  return null;
}

// ==================== DETERMINISTIC GENERAL-PURPOSE PARSER ====================

function deterministicParseMission(
  input: z.infer<typeof ParseMissionInputSchema>,
  aiStatus: AiStatus,
  parseError?: string
): {
  prediction_request: PredictionRequest;
  reasoning: string;
  domain_warning: string | null;
  source: "deterministic-fallback";
  ai_status: AiStatus;
  parse_error?: string;
} {
  const brief = input.brief.trim();
  const text = `${brief} ${input.selected_chips.join(" ")}`.toLowerCase();
  const chips = new Set(input.selected_chips.map((c) => c.toLowerCase()));
  const domainWarning = detectOutOfScopeDomain(text);

  let profileId: ProfileId = input.current_profile_id ?? "rotor_arm";
  let objectiveLabel: string | undefined;
  let customFormula: AshbyFormula | undefined;
  let suggestedGeometry: BuiltInGeometryId | undefined;

  const isPipeQuery =
    /\b(water pipe|pressurized pipe|pipe|plumbing|fluid tube|conduit|hydraulic line|hoop stress|pressure tube)\b/.test(
      text
    );
  const isIBeamQuery = /\b(i-beam|i beam|girder|structural beam)\b/.test(text);
  const isInsulationQuery =
    /\b(jacket|insulat|sheath|dielectric|wire coating|cable cover|sleeving)\b/.test(
      text
    );
  const isConductorQuery =
    !isInsulationQuery &&
    !isPipeQuery &&
    /\b(wire|cable|conductor|charging|busbar|power lead|current|amp|watt|\d+\s*w\b|usb-c|pd cable|harness)\b/.test(
      text
    );
  const isHeatsinkQuery =
    /\b(heatsink|heat ?sink|heat spreader|thermal dissipat|cooling fin|cold plate|esc cool|thermal pad)\b/.test(
      text
    );
  const isGenericCustom =
    /\b(bracket|heat ?shield|manifold|enclosure|exhaust|turbine|gear|shaft|housing|thermal plate|strut|custom|pressure vessel|spring|fixture|jig|coupon|tensile)\b/.test(
      text
    );

  if (
    isConductorQuery ||
    isInsulationQuery ||
    isHeatsinkQuery ||
    isPipeQuery ||
    isIBeamQuery
  ) {
    profileId = "custom";
  } else if (
    /\b(electronics bay|avionics bay|gps|gnss|radio|telemetry|radome|receiver|flight controller)\b/.test(
      text
    )
  ) {
    profileId = "electronics_bay";
    suggestedGeometry = "motor_mount";
  } else if (/\b(motor mount|firewall|stator mount)\b/.test(text)) {
    profileId = "motor_mount";
    suggestedGeometry = "motor_mount";
  } else if (/\b(landing skid|landing gear|undercarriage|belly land)\b/.test(text)) {
    profileId = "landing_skid";
    suggestedGeometry = "landing_skid";
  } else if (/\b(fuselage|center chassis|airframe hull)\b/.test(text)) {
    profileId = "fuselage_frame";
    suggestedGeometry = "rotor_arm";
  } else if (/\b(rotor arm|boom|wing spar)\b/.test(text)) {
    profileId = "rotor_arm";
    suggestedGeometry = "rotor_arm";
  } else if (
    isGenericCustom ||
    input.current_profile_id === "custom" ||
    domainWarning ||
    brief.length > 0
  ) {
    profileId = "custom";
    suggestedGeometry = "astm_dogbone";
  }

  const baseRequest: PredictionRequest =
    profileId === "custom"
      ? buildCustomRequest()
      : buildPresetRequest(profileId);

  const constraints: HardConstraints = { ...baseRequest.hard_constraints };
  const weights = { ...baseRequest.weights };
  const notes: string[] = [];

  const isBudgetQuery =
    chips.has("college workshop / low budget") ||
    /\b(budget|cheap|affordable|inexpensive|low[- ]cost|economical|cost[- ]effective|college|student|workshop)\b/.test(
      text
    );

  if (profileId === "custom") {
    if (isPipeQuery) {
      suggestedGeometry = "pressurized_pipe";
      const wantsMetal = /\b(metal|steel|copper|aluminum|titanium|high[- ]temp|steam)\b/.test(
        text
      );
      customFormula = isBudgetQuery || !wantsMetal
        ? {
            numerator: "yield_strength_mpa",
            numerator_exp: 1,
            denominator: "cost_inr_per_kg",
            denominator_exp: 1,
            label: "Hoop Strength per Rupee (σ_y / Cost)",
          }
        : {
            numerator: "yield_strength_mpa",
            numerator_exp: 1,
            denominator: "density_g_cm3",
            denominator_exp: 1,
            label: "Specific Hoop Strength (σ_y / ρ)",
          };
      objectiveLabel = brief ? brief.slice(0, 64) : "Pressurized Water / Fluid Pipe";
      constraints.min_yield_strength_mpa = 35;
      constraints.min_ductility_pct = 5;
      if (!wantsMetal) {
        constraints.allowed_categories = ["Polymers"];
        constraints.max_cost_inr_per_kg = isBudgetQuery ? 600 : 1200;
      }
      weights.ashby = 0.4;
      weights.cost = 0.45;
      weights.thermal = 0.05;
      weights.machinability = 0.1;
      notes.push(
        wantsMetal
          ? "selected pressurized_pipe geometry with hoop-strength objective (σ_y / ρ)"
          : "selected pressurized_pipe geometry optimizing σ_y / Cost across corrosion-free polymers (PVC, ABS, Nylon)"
      );
    } else if (isIBeamQuery) {
      suggestedGeometry = "i_beam";
      customFormula = {
        numerator: "youngs_modulus_gpa",
        numerator_exp: 0.5,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Beam Stiffness-to-Weight (E^0.5 / ρ)",
      };
      objectiveLabel = brief ? brief.slice(0, 64) : "Structural I-Beam Girder";
      constraints.min_yield_strength_mpa = 150;
      notes.push("selected i_beam structural geometry with beam stiffness index");
    } else if (isConductorQuery) {
      suggestedGeometry = "electrical_conductor";
      const weightCritical = /\b(lightweight|drone|uav|airborne|low mass|weight)\b/.test(
        text
      );
      if (weightCritical) {
        customFormula = {
          numerator: "electrical_conductivity_ms_m",
          numerator_exp: 1,
          denominator: "density_g_cm3",
          denominator_exp: 1,
          label: "Specific Electrical Conductivity (σ_e / ρ)",
        };
        objectiveLabel = "Lightweight High-Current Conductor";
      } else {
        customFormula = {
          numerator: "electrical_conductivity_ms_m",
          numerator_exp: 1,
          denominator: null,
          denominator_exp: 0,
          label: "Electrical Conductivity (σ_e)",
        };
        objectiveLabel = brief ? brief.slice(0, 64) : "High-Power Cable Conductor";
      }
      constraints.min_electrical_conductivity_ms_m = 10;
      constraints.min_service_temp_c = 90;
      weights.ashby = 0.6;
      weights.cost = 0.2;
      weights.thermal = 0.1;
      weights.machinability = 0.1;
      notes.push(
        `optimized ${customFormula.label} with σ_e ≥ 10 MS/m (disqualifying CFRP & polymers)`
      );
    } else if (isInsulationQuery) {
      customFormula = {
        numerator: "max_service_temp_c",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Thermal Ceiling (T_max / ρ)",
      };
      objectiveLabel = brief
        ? brief.slice(0, 64)
        : "Cable Jacket / Electrical Insulation";
      constraints.require_non_conductive = true;
      constraints.min_ductility_pct = 40;
      constraints.min_service_temp_c = 90;
      weights.ashby = 0.4;
      weights.cost = 0.25;
      weights.thermal = 0.25;
      weights.machinability = 0.1;
      notes.push(
        "enforced non-conductive insulator gate + flexibility (ε ≥ 40%) + T_max ≥ 90 °C"
      );
    } else if (isHeatsinkQuery) {
      customFormula = {
        numerator: "thermal_conductivity_w_mk",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Thermal Conductivity (k / ρ)",
      };
      objectiveLabel = brief
        ? brief.slice(0, 64)
        : "Lightweight Heatsink / Thermal Spreader";
      constraints.min_thermal_conductivity_w_mk = 80;
      constraints.min_service_temp_c = 100;
      weights.ashby = 0.55;
      weights.cost = 0.2;
      weights.thermal = 0.15;
      weights.machinability = 0.1;
      notes.push("optimized k / ρ with k ≥ 80 W/m·K for high-flux heat dissipation");
    } else if (/\b(stiff|rigid|deflection|beam|cantilever|boom|spar)\b/.test(text)) {
      customFormula = {
        numerator: "youngs_modulus_gpa",
        numerator_exp: 0.5,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Beam Stiffness-to-Weight",
      };
      objectiveLabel = "Custom Stiff Lightweight Structure";
      notes.push("constructed beam stiffness objective (E^0.5 / ρ)");
    } else if (/\b(impact|crash|tough|shock|fracture)\b/.test(text)) {
      customFormula = {
        numerator: "fracture_toughness_mpa_m05",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Impact Toughness",
      };
      objectiveLabel = "Custom Impact-Tolerant Component";
      notes.push("constructed impact toughness objective (K_Ic / ρ)");
    } else if (/\b(heat ?shield|thermal barrier|exhaust)\b/.test(text)) {
      customFormula = {
        numerator: "max_service_temp_c",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Thermal Ceiling",
      };
      objectiveLabel = "Custom High-Temperature Component";
      notes.push("constructed specific thermal ceiling objective (T_max / ρ)");
    } else {
      customFormula = isBudgetQuery
        ? {
            numerator: "yield_strength_mpa",
            numerator_exp: 1,
            denominator: "cost_inr_per_kg",
            denominator_exp: 1,
            label: "Strength per Rupee (σ_y / Cost)",
          }
        : {
            numerator: "yield_strength_mpa",
            numerator_exp: 1,
            denominator: "density_g_cm3",
            denominator_exp: 1,
            label: "Specific Yield Strength (σ_y / ρ)",
          };
      if (isBudgetQuery && !constraints.max_cost_inr_per_kg) {
        constraints.max_cost_inr_per_kg = 1000;
        weights.cost = 0.5;
        weights.ashby = 0.35;
      }
      objectiveLabel = brief
        ? brief.slice(0, 64).replace(/\s+\S*$/, "")
        : "Custom Specific-Strength Query";
      notes.push(`constructed custom objective (${customFormula.label})`);
    }
  }

  // Extract explicit numeric bounds from text
  const tempMatch =
    text.match(
      /(?:temp(?:erature)?|heat|above|>=?|min|at least|service)\s*(?:of\s*)?(\d{2,3})\s*(?:°?\s*c\b|deg)/i
    ) ?? text.match(/(\d{2,3})\s*°?\s*c\b/i);
  if (tempMatch) {
    const t = Number(tempMatch[1]);
    if (t >= 40 && t <= 1400) {
      constraints.min_service_temp_c = t;
      weights.thermal += 0.15;
      notes.push(`set thermal floor ≥ ${t} °C`);
    }
  }

  const budgetMatch = text.match(
    /(?:under|below|max|<=?|₹|rs\.?)\s*(\d{3,5})\s*(?:inr|rs|\/kg|per kg)?/i
  );
  if (budgetMatch) {
    const c = Number(budgetMatch[1]);
    if (c >= 200 && c <= 30000) {
      constraints.max_cost_inr_per_kg = c;
      weights.cost += 0.15;
      notes.push(`applied cost ceiling ≤ ₹${c.toLocaleString("en-IN")}/kg`);
    }
  }

  const yieldMatch = text.match(
    /(?:yield|strength|stress)\s*(?:>=?|above|min|of)?\s*(\d{2,4})\s*mpa/i
  );
  if (yieldMatch) {
    const sy = Number(yieldMatch[1]);
    if (sy >= 10 && sy <= 2500) {
      constraints.min_yield_strength_mpa = sy;
      notes.push(`set yield strength ≥ ${sy} MPa`);
    }
  }

  const densityMatch = text.match(
    /(?:density|rho)\s*(?:<=?|under|below|max)?\s*(\d+(?:\.\d+)?)\s*g\/?cm/i
  );
  if (densityMatch) {
    const rho = Number(densityMatch[1]);
    if (rho >= 0.05 && rho <= 12) {
      constraints.max_density_g_cm3 = rho;
      notes.push(`capped density ≤ ${rho} g/cm³`);
    }
  }

  if (
    chips.has("gps / rf safe") ||
    (!isConductorQuery &&
      /\b(gps|rf|gnss|non-conductive|nonconductive|insulat|dielectric|antenna)\b/.test(
        text
      ))
  ) {
    constraints.require_non_conductive = true;
    notes.push("enforced non-conductive hard gate");
  }

  if (
    chips.has("college workshop / low budget") ||
    /\b(college|student|workshop|low budget|affordable|inexpensive)\b/.test(text)
  ) {
    constraints.max_cost_inr_per_kg = Math.min(
      constraints.max_cost_inr_per_kg ?? 2500,
      2500
    );
    weights.cost += 0.2;
    weights.machinability += 0.15;
    notes.push("applied workshop budget cap");
  }

  if (/\b(3d print|fdm|sls|mjf|additive)\b/.test(text)) {
    constraints.required_processes = [
      "FDM 3D Printing",
      "SLS 3D Printing",
      "MJF 3D Printing",
      "High-Temp FDM 3D Printing",
    ];
    notes.push("filtered to additive/3D printing");
  } else if (/\b(cnc|mill|machin|rout)\b/.test(text)) {
    constraints.required_processes = ["CNC Milling", "CNC Routing"];
    notes.push("filtered to CNC milling/routing");
  }

  const finalRequest: PredictionRequest = {
    profile_id: profileId,
    objective_label: objectiveLabel ?? baseRequest.objective_label,
    suggested_geometry:
      suggestedGeometry ?? (profileId === "custom" ? "astm_dogbone" : undefined),
    ashby_formula: customFormula ?? baseRequest.ashby_formula,
    hard_constraints: constraints,
    weights: normalizeWeights(weights),
  };

  const validated = validatePredictionRequest(finalRequest);
  const safeRequest = validated.ok ? validated.data : buildPresetRequest("rotor_arm");

  const reasoning =
    notes.length > 0
      ? `Mapped query to ${safeRequest.objective_label ?? safeRequest.profile_id}; ${notes.join("; ")}.`
      : `Loaded deterministic profile for ${safeRequest.objective_label ?? safeRequest.profile_id}.`;

  return {
    prediction_request: safeRequest,
    reasoning,
    domain_warning: domainWarning,
    source: "deterministic-fallback",
    ai_status: aiStatus,
    ...(parseError ? { parse_error: parseError } : {}),
  };
}

// ==================== DETERMINISTIC BRIEFING FALLBACK ====================

function deterministicExplainTradeoffs(
  input: z.infer<typeof ExplainTradeoffsInputSchema>,
  aiStatus: AiStatus,
  parseError?: string
): z.infer<typeof ExplainTradeoffsOutputSchema> & {
  source: "deterministic-fallback";
  ai_status: AiStatus;
  parse_error?: string;
} {
  const trace = input.audit_trace;

  if (input.overall_top3.length === 0) {
    const topRelax = input.relaxation_suggestions[0];
    return {
      headline: `0 of ${trace.catalog_total} materials passed hard constraints for ${trace.objective_label}`,
      winner_verdict: `Every catalog material was eliminated under active constraints (${trace.active_constraints_summary.join(", ") || "custom bounds"}). ${topRelax ? `Recommended fix: ${topRelax.action_description}` : "Relax one constraint bound to restore candidates."}`,
      runner_up_comparison:
        "No TOPSIS comparison is possible until at least one candidate passes.",
      pitfall_warnings: [
        "Over-constrained design space: open the Disqualified drawer to inspect exact numeric deficits.",
      ],
      validation_checklist: [
        "Confirm whether the tightest thermal, electrical, or cost bound is a strict physical limit.",
        "Apply the highest-impact single-constraint relaxation suggestion to inspect near-miss candidates.",
        "Verify process compatibility if a process filter eliminated viable materials.",
      ],
      disqualification_note: `${trace.disqualified_count} materials eliminated across active rules.`,
      category_insight:
        "Single-property leaders populate once at least one candidate survives screening.",
      source: "deterministic-fallback",
      ai_status: aiStatus,
      ...(parseError ? { parse_error: parseError } : {}),
    };
  }

  const first = input.overall_top3[0];
  const second = input.overall_top3[1];
  const third = input.overall_top3[2];
  const w = trace.normalized_weights;

  const headline = `${first.name} leads ${trace.objective_label} (C_i = ${first.topsis_score.toFixed(4)})`;

  const winnerVerdict =
    `${first.name} (${first.category}) ranked #1 with C_i = ${first.topsis_score.toFixed(4)} ` +
    `under ${trace.formula_string}, delivering ${first.ashby_index.toFixed(2)} ${trace.formula_unit.split(" ")[0]} ` +
    `at ₹${first.cost_inr_per_kg.toLocaleString("en-IN")}/kg, ${first.max_service_temp_c} °C thermal ceiling, ` +
    `σ_e = ${first.electrical_conductivity_ms_m} MS/m, k = ${first.thermal_conductivity_w_mk} W/m·K, ` +
    `and ${first.machinability_1_to_5}/5 machinability${first.is_pareto_optimal ? " (Pareto-optimal)." : "."}`;

  let runnerUpComparison =
    "Only one candidate satisfied all hard constraints, receiving C_i = 1.0000.";
  if (second && third) {
    runnerUpComparison =
      `#2 ${second.name} (C_i = ${second.topsis_score.toFixed(4)}, index = ${second.ashby_index.toFixed(2)}, ₹${second.cost_inr_per_kg.toLocaleString("en-IN")}/kg) ` +
      `and #3 ${third.name} (C_i = ${third.topsis_score.toFixed(4)}, index = ${third.ashby_index.toFixed(2)}, ₹${third.cost_inr_per_kg.toLocaleString("en-IN")}/kg) ` +
      `trailed #1 under active weights (Ashby ${(w.ashby * 100).toFixed(0)}%, Cost ${(w.cost * 100).toFixed(0)}%, Thermal ${(w.thermal * 100).toFixed(0)}%, Machinability ${(w.machinability * 100).toFixed(0)}%).`;
  } else if (second) {
    runnerUpComparison = `#2 ${second.name} scored C_i = ${second.topsis_score.toFixed(4)} (index = ${second.ashby_index.toFixed(2)}, ₹${second.cost_inr_per_kg.toLocaleString("en-IN")}/kg).`;
  }

  const pitfallWarnings: string[] = [];
  for (const m of input.overall_top3.slice(0, 3)) {
    if (m.known_pitfalls[0]) {
      pitfallWarnings.push(`[#${m.rank} ${m.name}] ${m.known_pitfalls[0]}`);
    }
  }
  if (first.known_pitfalls[1] && pitfallWarnings.length < 4) {
    pitfallWarnings.push(`[#1 Secondary Caveat] ${first.known_pitfalls[1]}`);
  }

  const validationChecklist = [
    `Verify ${first.name} meets operating load & current/thermal flux margins (σ_y = ${first.yield_strength_mpa} MPa, σ_e = ${first.electrical_conductivity_ms_m} MS/m, k = ${first.thermal_conductivity_w_mk} W/m·K).`,
    first.is_electrically_conductive
      ? `Validate electrical termination resistance, galvanic isolation at dissimilar joints, and RF clearance for ${first.name}.`
      : `Confirm dielectric standoff, abrasion resistance, and environmental sealing for ${first.name}.`,
    `Confirm continuous thermal margin below ${first.max_service_temp_c} °C (Tg/Tm ${first.melting_or_tg_c} °C) and shop capability for ${first.processes[0]}.`,
  ];

  const dqPreview = input.disqualified_sample
    .slice(0, 3)
    .map((d) => `${d.name} (${d.reasons[0]})`)
    .join("; ");
  const disqualificationNote =
    trace.disqualified_count > 0
      ? `${trace.disqualified_count} of ${trace.catalog_total} materials disqualified before ranking. Notable rejections: ${dqPreview}.`
      : `All ${trace.catalog_total} catalog materials passed active hard constraints.`;

  const sTop = input.category_leaders.stress_limit[0];
  const aTop = input.category_leaders.stiffness_to_weight[0];
  const tTop = input.category_leaders.thermal_limit[0];
  const categoryInsight =
    sTop && aTop && tTop
      ? `Single-axis leaders: ${sTop.material_name} leads Yield (${sTop.metric_display}), ${aTop.material_name} leads active Ashby (${aTop.metric_display}), and ${tTop.material_name} leads Thermal Limit (${tTop.metric_display}).`
      : "Single-property leaders reflect isolated extremes rather than balanced TOPSIS ranking.";

  return {
    headline,
    winner_verdict: winnerVerdict,
    runner_up_comparison: runnerUpComparison,
    pitfall_warnings:
      pitfallWarnings.length > 0
        ? pitfallWarnings
        : ["Verify supplier material certification prior to build."],
    validation_checklist: validationChecklist,
    disqualification_note: disqualificationNote,
    category_insight: categoryInsight,
    source: "deterministic-fallback",
    ai_status: aiStatus,
    ...(parseError ? { parse_error: parseError } : {}),
  };
}

// ==================== SHARED FRAMEWORK-AGNOSTIC HANDLERS ====================

export function handleHealth(): HandlerResult {
  const aiConfigured = getGeminiApiKey().length > 0;
  const model = getActiveGeminiModel();
  return {
    status: 200,
    body: {
      ok: true,
      aiConfigured,
      model: aiConfigured ? model : "deterministic-fallback",
      statusLabel: aiConfigured
        ? `Engine: Live Gemini (${model})`
        : "Engine: Offline Deterministic",
      engineVersion: "2.0.0",
    },
  };
}

export async function handleParseMission(rawBody: unknown): Promise<HandlerResult> {
  const parsed = ParseMissionInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid request payload",
        details: parsed.error.flatten(),
      },
    };
  }

  const input = parsed.data;
  if (!getGeminiApiKey()) {
    return { status: 200, body: deterministicParseMission(input, "offline") };
  }

  try {
    const systemInstruction = [
      "You are a principal materials selection engineer (Ashby methodology) translating ANY plain-English engineering query into a strict deterministic PredictionRequest over a 49-material catalog:",
      "- Composites (CFRP, GFRP, G10/FR-4, Kevlar, Basalt, Flax)",
      "- Metals (Aluminum 7075/6061/2024/5052/1350, Titanium Ti-6Al-4V, Magnesium ZK60A/AZ31B, 4130 Chromoly, 304 Stainless, Copper C11000/C10100, Brass C26000)",
      "- Polymers (Rigid PVC Schedule 40 ₹110/kg, PP, HDPE/XLPE, ABS, PETG, PLA, Polycarbonate, Nylon PA6/PA12, Acetal POM, PTFE, Silicone VMQ, PEEK, ULTEM)",
      "- Cores (Balsa, Rohacell PMI, Divinycell PVC foam, Nomex/Al honeycomb)",
      "- Ceramics (Alumina Al2O3 96%)",
      "",
      `Allowed profile_id: ${PROFILE_IDS.join(", ")}. Use a UAV preset ONLY if the user explicitly asks about a drone/UAV part; otherwise set profile_id="custom".`,
      `Allowed suggested_geometry: ${BUILTIN_GEOMETRY_IDS.join(", ")} ('pressurized_pipe' for pipes/tubes, 'electrical_conductor' for wires/cables/busbars, 'i_beam' for beams/girders, 'rotor_arm'/'motor_mount'/'landing_skid' for matching brackets/booms/skids, 'astm_dogbone' as clean default for general material queries).`,
      `Allowed ashby_preset_id: ${ASHBY_PRESET_IDS.join(", ")} (or null when using custom_numerator / custom_denominator).`,
      `Allowed numeric properties: ${NUMERIC_PROPERTY_KEYS.join(", ")}.`,
      `Allowed allowed_categories: ${MATERIAL_CATEGORIES.join(", ")} (or null to include all families).`,
      "",
      "FIRST-PRINCIPLES ENGINEERING RULES (GENERALIZE ACROSS ALL QUERIES):",
      "1. MASS-CRITICAL vs. COST-CRITICAL ASHBY INDEX (CRITICAL):",
      "   - Aerospace, UAV, portable, racing, weight-critical queries -> optimize per unit mass (divide by density_g_cm3, e.g. beam_stiffness, plate_stiffness, specific_strength, impact_toughness, thermal_dissipation).",
      "   - Budget-friendly, affordable, cheap, commercial, stationary, domestic, plumbing, everyday queries -> NEVER optimize aerospace σ_y / ρ (which favors expensive aerospace alloys like Al 7075 or Magnesium)! Instead set ashby_preset_id=null and use a COST-NORMALIZED Ashby index: custom_numerator='yield_strength_mpa' (or 'youngs_modulus_gpa' / 'fracture_toughness_mpa_m05'), custom_numerator_exp=1, custom_denominator='cost_inr_per_kg', custom_denominator_exp=1. Also set a realistic max_cost_inr_per_kg ceiling (e.g. 500–800 INR/kg for budget/commodity, 1200–2000 for moderate budget) and high weight_cost (0.45–0.60).",
      "2. PRACTICAL ENVIRONMENT & MATERIAL FAMILY SCREENING (allowed_categories):",
      "   - Water/plumbing/corrosion-sensitive fluid pipes (unless user asks for metal/high-temp steam): set suggested_geometry='pressurized_pipe', allowed_categories=['Polymers'] (excludes reactive Magnesium/Al 7075 that corrode in water; lets Rigid PVC Schedule 40, ABS, Nylon compete naturally), min_yield_strength_mpa=35, min_ductility_pct=5, and σ_y / cost_inr_per_kg when budget-friendly.",
      "   - High-current electrical wires / charging cables / busbars: set suggested_geometry='electrical_conductor', ashby_preset_id='electrical_conductor' (or 'specific_conductivity' if airborne), min_electrical_conductivity_ms_m=10, allowed_categories=['Metals'], min_service_temp_c=90.",
      "   - Insulators / cable jackets / RF-transparent radomes / electronics enclosures: set require_non_conductive=true.",
      "   - Heatsinks / thermal spreaders / cold plates: ashby_preset_id='thermal_dissipation' (k / rho), min_thermal_conductivity_w_mk=80.",
      "   - For general structural queries where multiple families are viable, leave allowed_categories=null so Metals, Polymers, Composites, and Ceramics compete fairly.",
      "3. OUT-OF-SCOPE GUARDRAIL: If the query requires unmodeled physics (optical refractive index, magnetic permeability, strong acid tanks, nuclear shielding, ISO-10993 implants), set domain_warning to a clear 1-2 sentence explanation; else null.",
      "4. CLEAR REASONING: Write a crisp, concrete 1-2 sentence explanation of WHY you chose this Ashby index, cost/category gates, and weights for the user's real-world application. Avoid generic filler like 'per domain guidelines'.",
      "5. Set unused optional numeric constraints to null; ensure all 5 weights are >= 0 and sum to 1.0.",
    ].join("\n");

    const { text: rawText, modelUsed } = await generateGeminiJson({
      contents: JSON.stringify(input),
      systemInstruction,
      responseJsonSchema: GEMINI_PARSE_MISSION_JSON_SCHEMA,
      temperature: 0.1,
    });

    const rawParsed = JSON.parse(rawText) as Record<string, unknown>;
    for (const posKey of [
      "max_cost_inr_per_kg",
      "max_density_g_cm3",
      "min_machinability_1_to_5",
      "custom_numerator_exp",
    ]) {
      if (typeof rawParsed[posKey] === "number" && rawParsed[posKey] <= 0) {
        rawParsed[posKey] = null;
      }
    }
    const flat = GeminiFlatMissionSchema.parse(rawParsed);

    let ashbyFormula: AshbyFormula;
    if (flat.ashby_preset_id) {
      ashbyFormula = {
        preset_id: flat.ashby_preset_id,
        label: flat.objective_label,
      };
    } else if (flat.custom_numerator && flat.custom_numerator_exp) {
      ashbyFormula = {
        numerator: flat.custom_numerator,
        numerator_exp: flat.custom_numerator_exp,
        denominator: flat.custom_denominator,
        denominator_exp: flat.custom_denominator_exp ?? 1,
        label: flat.objective_label,
      };
    } else {
      ashbyFormula = { preset_id: "specific_strength" };
    }

    const hardConstraints: HardConstraints = {
      require_non_conductive: flat.require_non_conductive,
    };
    if (flat.max_cost_inr_per_kg !== null)
      hardConstraints.max_cost_inr_per_kg = flat.max_cost_inr_per_kg;
    if (flat.min_service_temp_c !== null)
      hardConstraints.min_service_temp_c = flat.min_service_temp_c;
    if (flat.min_yield_strength_mpa !== null)
      hardConstraints.min_yield_strength_mpa = flat.min_yield_strength_mpa;
    if (flat.min_youngs_modulus_gpa !== null)
      hardConstraints.min_youngs_modulus_gpa = flat.min_youngs_modulus_gpa;
    if (flat.min_ductility_pct !== null)
      hardConstraints.min_ductility_pct = flat.min_ductility_pct;
    if (flat.min_fracture_toughness_mpa_m05 !== null)
      hardConstraints.min_fracture_toughness_mpa_m05 =
        flat.min_fracture_toughness_mpa_m05;
    if (flat.max_density_g_cm3 !== null)
      hardConstraints.max_density_g_cm3 = flat.max_density_g_cm3;
    if (flat.min_machinability_1_to_5 !== null)
      hardConstraints.min_machinability_1_to_5 = flat.min_machinability_1_to_5;
    if (flat.min_electrical_conductivity_ms_m !== null)
      hardConstraints.min_electrical_conductivity_ms_m =
        flat.min_electrical_conductivity_ms_m;
    if (flat.min_thermal_conductivity_w_mk !== null)
      hardConstraints.min_thermal_conductivity_w_mk =
        flat.min_thermal_conductivity_w_mk;
    if (flat.required_processes && flat.required_processes.length > 0)
      hardConstraints.required_processes = flat.required_processes;
    if (flat.allowed_categories && flat.allowed_categories.length > 0)
      hardConstraints.allowed_categories = flat.allowed_categories;

    const candidateReq = {
      profile_id: flat.profile_id,
      objective_label: flat.objective_label,
      ...(flat.suggested_geometry
        ? { suggested_geometry: flat.suggested_geometry }
        : flat.profile_id === "custom"
          ? { suggested_geometry: "astm_dogbone" as const }
          : {}),
      ashby_formula: ashbyFormula,
      hard_constraints: hardConstraints,
      weights: normalizeWeights({
        ashby: flat.weight_ashby,
        cost: flat.weight_cost,
        thermal: flat.weight_thermal,
        machinability: flat.weight_machinability,
        strength: flat.weight_strength,
      }),
    };

    const validated = validatePredictionRequest(candidateReq);
    if (!validated.ok) {
      throw new Error(
        `LLM output failed schema.ts validation: ${JSON.stringify(validated.errors)}`
      );
    }

    const domainWarning =
      flat.domain_warning ?? detectOutOfScopeDomain(input.brief);

    return {
      status: 200,
      body: {
        prediction_request: validated.data,
        reasoning: flat.reasoning,
        domain_warning: domainWarning,
        source: "gemini",
        ai_status: "live" as AiStatus,
        model_used: modelUsed,
      },
    };
  } catch (err) {
    const cleanError = formatGeminiError(err);
    console.warn("[/api/parse-mission] Gemini error:", cleanError);
    return {
      status: 200,
      body: deterministicParseMission(input, "fallback_error", cleanError),
    };
  }
}

export async function handleExplainTradeoffs(
  rawBody: unknown
): Promise<HandlerResult> {
  const parsed = ExplainTradeoffsInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: {
        error: "Invalid deterministic prediction payload",
        details: parsed.error.flatten(),
      },
    };
  }

  const input = parsed.data;
  if (!getGeminiApiKey() || input.overall_top3.length === 0) {
    return {
      status: 200,
      body: deterministicExplainTradeoffs(input, "offline"),
    };
  }

  try {
    const systemInstruction = [
      "You are a principal materials engineer writing a clear, practical, strictly grounded engineering recommendation from deterministic engine JSON.",
      "ABSOLUTE RULE: NEVER invent, alter, round inaccurately, or extrapolate ANY numeric value, unit, price, conductivity, temperature, or property. Cite ONLY exact numbers and known_pitfalls present in the input JSON.",
      "CLARITY & STRUCTURE:",
      "- headline: Direct, actionable verdict naming the #1 winner and why it wins (e.g. 'Rigid PVC Schedule 40 leads Pressurized Water Pipe on cost-to-strength at ₹110/kg').",
      "- winner_verdict: 2-3 clear sentences explaining WHY #1 is the most practical engineering choice for the stated objective, citing exact key metrics (cost, yield strength, modulus/Ashby index, thermal limit, manufacturability).",
      "- runner_up_comparison: Concrete contrast of #1 vs #2 and #3 — what you gain or give up if you switch to #2 or #3 (cost delta, strength/stiffness, process).",
      "- pitfall_warnings: 2-4 specific real-world caveats quoted/synthesized strictly from known_pitfalls of the Top 3.",
      "- validation_checklist: Exactly 3 concrete, actionable lab/design checks grounded in the winner's exact specs and pitfalls.",
      "- disqualification_note: Crisp 1-sentence summary of what the hard gates filtered out and why.",
      "- category_insight: 1-sentence contrast between the balanced TOPSIS #1 winner and single-property extremes.",
      "Tone: crystal clear, direct, practical engineering prose. Zero buzzwords or filler.",
    ].join("\n");

    const { text: rawText, modelUsed } = await generateGeminiJson({
      contents: JSON.stringify(input),
      systemInstruction,
      responseJsonSchema: GEMINI_EXPLAIN_JSON_SCHEMA,
      temperature: 0.15,
    });

    const validated = ExplainTradeoffsOutputSchema.parse(JSON.parse(rawText));
    return {
      status: 200,
      body: {
        ...validated,
        source: "gemini",
        ai_status: "live" as AiStatus,
        model_used: modelUsed,
      },
    };
  } catch (err) {
    const cleanError = formatGeminiError(err);
    console.warn("[/api/explain-tradeoffs] Gemini error:", cleanError);
    return {
      status: 200,
      body: deterministicExplainTradeoffs(input, "fallback_error", cleanError),
    };
  }
}
