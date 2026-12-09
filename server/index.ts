import "dotenv/config";
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import {
  ASHBY_PRESET_IDS,
  buildCustomRequest,
  buildPresetRequest,
  normalizeWeights,
  NUMERIC_PROPERTY_KEYS,
  PROFILE_IDS,
  validatePredictionRequest,
  type AshbyFormula,
  type HardConstraints,
  type PredictionRequest,
  type ProfileId,
} from "../src/engine";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT ?? 3001);
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY ?? "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL ?? "gemini-2.5-flash").trim();

// ==================== REQUEST & RESPONSE SCHEMAS ====================

const ParseMissionInputSchema = z.object({
  brief: z.string().max(2500).default(""),
  selected_chips: z.array(z.string()).default([]),
  current_profile_id: z.enum(PROFILE_IDS).optional(),
});

// Flat JSON schema required by Gemini structured outputs (all required, nullable where optional)
const GeminiFlatMissionSchema = z.object({
  profile_id: z.enum(PROFILE_IDS),
  objective_label: z.string().min(2).max(120),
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
  required_processes: z.array(z.string().min(1)).nullable(),
  weight_ashby: z.number().min(0).max(1),
  weight_cost: z.number().min(0).max(1),
  weight_thermal: z.number().min(0).max(1),
  weight_machinability: z.number().min(0).max(1),
  weight_strength: z.number().min(0).max(1),
  reasoning: z.string().min(10),
});

const GEMINI_PARSE_MISSION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "profile_id",
    "objective_label",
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
    "required_processes",
    "weight_ashby",
    "weight_cost",
    "weight_thermal",
    "weight_machinability",
    "weight_strength",
    "reasoning",
  ],
  properties: {
    profile_id: { type: "string", enum: [...PROFILE_IDS] },
    objective_label: { type: "string" },
    ashby_preset_id: { type: ["string", "null"], enum: [...ASHBY_PRESET_IDS, null] },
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
    required_processes: { type: ["array", "null"], items: { type: "string" } },
    weight_ashby: { type: "number" },
    weight_cost: { type: "number" },
    weight_thermal: { type: "number" },
    weight_machinability: { type: "number" },
    weight_strength: { type: "number" },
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

// ==================== DETERMINISTIC GENERAL-PURPOSE PARSER ====================

function deterministicParseMission(
  input: z.infer<typeof ParseMissionInputSchema>
): {
  prediction_request: PredictionRequest;
  reasoning: string;
  source: "deterministic-fallback";
} {
  const brief = input.brief.trim();
  const text = `${brief} ${input.selected_chips.join(" ")}`.toLowerCase();
  const chips = new Set(input.selected_chips.map((c) => c.toLowerCase()));

  // Detect whether query matches a UAV preset or a general custom engineering objective
  let profileId: ProfileId = input.current_profile_id ?? "rotor_arm";
  let objectiveLabel: string | undefined;
  let customFormula: AshbyFormula | undefined;

  const explicitCustomIndicators =
    /\b(bracket|heat ?shield|manifold|enclosure|exhaust|turbine|gear|shaft|housing|implant|thermal plate|strut|custom|pressure vessel|heatsink|spring|fixture|jig)\b/.test(
      text
    );

  if (
    /\b(electronics bay|avionics bay|gps|gnss|radio|telemetry|radome|receiver|flight controller)\b/.test(
      text
    )
  ) {
    profileId = "electronics_bay";
  } else if (/\b(motor mount|firewall|stator mount)\b/.test(text)) {
    profileId = "motor_mount";
  } else if (/\b(landing skid|landing gear|undercarriage|belly land)\b/.test(text)) {
    profileId = "landing_skid";
  } else if (/\b(fuselage|center chassis|airframe hull)\b/.test(text)) {
    profileId = "fuselage_frame";
  } else if (/\b(rotor arm|boom|wing spar)\b/.test(text)) {
    profileId = "rotor_arm";
  } else if (explicitCustomIndicators || input.current_profile_id === "custom") {
    profileId = "custom";
  }

  const baseRequest: PredictionRequest =
    profileId === "custom"
      ? buildCustomRequest()
      : buildPresetRequest(profileId);

  const constraints: HardConstraints = { ...baseRequest.hard_constraints };
  const weights = { ...baseRequest.weights };
  const notes: string[] = [];

  // Infer custom Ashby formula if custom objective
  if (profileId === "custom") {
    if (/\b(stiff|rigid|deflection|beam|cantilever|boom|spar)\b/.test(text)) {
      customFormula = {
        numerator: "youngs_modulus_gpa",
        numerator_exp: 0.5,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Beam Stiffness-to-Weight",
      };
      objectiveLabel = "Custom Stiff Lightweight Structure";
    } else if (/\b(impact|crash|tough|shock|fracture)\b/.test(text)) {
      customFormula = {
        numerator: "fracture_toughness_mpa_m05",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Impact Toughness",
      };
      objectiveLabel = "Custom Impact-Tolerant Component";
    } else if (/\b(heat ?shield|thermal barrier|exhaust|insulator)\b/.test(text)) {
      customFormula = {
        numerator: "max_service_temp_c",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Thermal Ceiling",
      };
      objectiveLabel = "Custom High-Temperature Component";
    } else if (/\b(cheap|lowest cost|budget)\b/.test(text) && /\b(stiff|modulus)\b/.test(text)) {
      customFormula = {
        numerator: "youngs_modulus_gpa",
        numerator_exp: 0.5,
        denominator: "cost_inr_per_kg",
        denominator_exp: 1,
        label: "Stiffness per Unit Cost",
      };
      objectiveLabel = "Custom Cost-Optimized Stiff Part";
    } else {
      customFormula = {
        numerator: "yield_strength_mpa",
        numerator_exp: 1,
        denominator: "density_g_cm3",
        denominator_exp: 1,
        label: "Specific Yield Strength (σ_y / ρ)",
      };
      objectiveLabel = brief
        ? brief.slice(0, 64).replace(/\s+\S*$/, "")
        : "Custom Specific-Strength Query";
    }
    notes.push(`constructed custom objective (${customFormula.label})`);
  }

  // Extract explicit numeric bounds from plain-English text
  const tempMatch = text.match(
    /(?:temp(?:erature)?|heat|above|>=?|min|at least|service)\s*(?:of\s*)?(\d{2,3})\s*(?:°?\s*c\b|deg)/i
  ) ?? text.match(/(\d{2,3})\s*°?\s*c\b/i);
  if (tempMatch) {
    const t = Number(tempMatch[1]);
    if (t >= 40 && t <= 1000) {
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

  // Operational flags & chips
  if (
    chips.has("gps / rf safe") ||
    /\b(gps|rf|gnss|non-conductive|nonconductive|insulat|dielectric|antenna)\b/.test(
      text
    )
  ) {
    constraints.require_non_conductive = true;
    notes.push("enforced non-conductive / RF-transparent hard gate");
  }

  if (
    chips.has("crash resistant") ||
    /\b(crash|impact|tough|durable|hard landing|ductil)\b/.test(text)
  ) {
    constraints.min_fracture_toughness_mpa_m05 = Math.max(
      constraints.min_fracture_toughness_mpa_m05 ?? 0,
      4.0
    );
    constraints.min_ductility_pct = Math.max(
      constraints.min_ductility_pct ?? 0,
      2.0
    );
    weights.ashby += 0.1;
    notes.push("enforced K_Ic ≥ 4.0 MPa·m^0.5 and elongation ≥ 2.0%");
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
    notes.push("applied workshop budget cap & boosted cost/machinability weights");
  }

  if (
    chips.has("high heat near motors") ||
    /\b(high heat|high-temp|high temp|hot motor|exhaust|thermal)\b/.test(text)
  ) {
    constraints.min_service_temp_c = Math.max(
      constraints.min_service_temp_c ?? 0,
      115
    );
    weights.thermal += 0.2;
    notes.push("raised thermal weight & service temp floor");
  }

  if (/\b(3d print|fdm|sls|mjf|additive)\b/.test(text)) {
    constraints.required_processes = [
      "FDM 3D Printing",
      "SLS 3D Printing",
      "MJF 3D Printing",
      "High-Temp FDM 3D Printing",
    ];
    notes.push("filtered to additive/3D printing processes");
  } else if (/\b(cnc|mill|machin|rout)\b/.test(text)) {
    constraints.required_processes = ["CNC Milling", "CNC Routing"];
    notes.push("filtered to CNC milling/routing processes");
  }

  const finalRequest: PredictionRequest = {
    profile_id: profileId,
    objective_label: objectiveLabel ?? baseRequest.objective_label,
    ashby_formula: customFormula ?? baseRequest.ashby_formula,
    hard_constraints: constraints,
    weights: normalizeWeights(weights),
  };

  const validated = validatePredictionRequest(finalRequest);
  const safeRequest = validated.ok ? validated.data : buildPresetRequest("rotor_arm");

  const reasoning =
    notes.length > 0
      ? `Mapped query to ${safeRequest.objective_label ?? safeRequest.profile_id}; ${notes.join("; ")}.`
      : `Loaded verified deterministic profile for ${safeRequest.objective_label ?? safeRequest.profile_id}.`;

  return {
    prediction_request: safeRequest,
    reasoning,
    source: "deterministic-fallback",
  };
}

// ==================== DETERMINISTIC BRIEFING FALLBACK ====================

function deterministicExplainTradeoffs(
  input: z.infer<typeof ExplainTradeoffsInputSchema>
): z.infer<typeof ExplainTradeoffsOutputSchema> & {
  source: "deterministic-fallback";
} {
  const trace = input.audit_trace;

  if (input.overall_top3.length === 0) {
    const topRelax = input.relaxation_suggestions[0];
    return {
      headline: `0 of ${trace.catalog_total} materials passed hard constraints for ${trace.objective_label}`,
      winner_verdict: `Every catalog material was eliminated before ranking under active constraints (${trace.active_constraints_summary.join(", ") || "custom bounds"}). ${topRelax ? `Highest-impact fix: ${topRelax.action_description}` : "Relax one constraint threshold to restore feasible candidates."}`,
      runner_up_comparison:
        "No TOPSIS comparison is possible until at least one candidate survives the hard-constraint gate.",
      pitfall_warnings: [
        "Over-constrained design envelope: inspect the Disqualified drawer to review exact per-material elimination rules.",
      ],
      validation_checklist: [
        "Verify whether the tightest thermal, cost, or conductivity gate is a true hard physical limit or a soft target.",
        "Apply the top single-constraint relaxation suggestion to inspect near-miss candidates.",
        "Re-check manufacturing process compatibility if an additive or CNC-only filter eliminated viable alloys/composites.",
      ],
      disqualification_note: `${trace.disqualified_count} materials eliminated across active rules (${trace.active_constraints_summary.join(" · ") || "none"}).`,
      category_insight:
        "Independent single-property leaders populate automatically once at least one candidate passes screening.",
      source: "deterministic-fallback",
    };
  }

  const first = input.overall_top3[0];
  const second = input.overall_top3[1];
  const third = input.overall_top3[2];
  const w = trace.normalized_weights;

  const headline = `${first.name} leads ${trace.objective_label} (C_i = ${first.topsis_score.toFixed(4)})`;

  const winnerVerdict =
    `${first.name} (${first.category}) achieved the highest TOPSIS closeness score (C_i = ${first.topsis_score.toFixed(4)}) ` +
    `under ${trace.formula_string}, combining an Ashby index of ${first.ashby_index.toFixed(2)} ${trace.formula_unit.split(" ")[0]} ` +
    `with ₹${first.cost_inr_per_kg.toLocaleString("en-IN")}/kg unit cost, ${first.max_service_temp_c} °C continuous thermal ceiling, ` +
    `and ${first.machinability_1_to_5}/5 machinability${first.is_pareto_optimal ? " on the 2D Pareto frontier." : "."}`;

  let runnerUpComparison =
    "Only one material satisfied all hard constraints, receiving C_i = 1.0000 by default.";
  if (second && third) {
    runnerUpComparison =
      `#2 ${second.name} (C_i = ${second.topsis_score.toFixed(4)}, Ashby = ${second.ashby_index.toFixed(2)}, ₹${second.cost_inr_per_kg.toLocaleString("en-IN")}/kg) ` +
      `and #3 ${third.name} (C_i = ${third.topsis_score.toFixed(4)}, Ashby = ${third.ashby_index.toFixed(2)}, ₹${third.cost_inr_per_kg.toLocaleString("en-IN")}/kg) ` +
      `trailed #1 under the active weight vector (Ashby ${(w.ashby * 100).toFixed(0)}%, Cost ${(w.cost * 100).toFixed(0)}%, Thermal ${(w.thermal * 100).toFixed(0)}%, Machinability ${(w.machinability * 100).toFixed(0)}%).`;
  } else if (second) {
    runnerUpComparison =
      `#2 ${second.name} scored C_i = ${second.topsis_score.toFixed(4)} with Ashby = ${second.ashby_index.toFixed(2)} at ₹${second.cost_inr_per_kg.toLocaleString("en-IN")}/kg.`;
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
    `Validate ${first.name} joint/fastener bearing capacity under 1.5x peak flight/operating load (${first.yield_strength_mpa} MPa yield allowable).`,
    first.is_electrically_conductive
      ? `Isolate ${first.name} electrically at dissimilar-metal joints and verify GNSS/RF antenna standoff clearance.`
      : `Confirm RF transparency and moisture/UV environmental sealing for ${first.name} under field operating humidity.`,
    `Verify thermal margin against ${first.max_service_temp_c} °C continuous ceiling (Tg/Tm ${first.melting_or_tg_c} °C) and confirm shop tooling for ${first.processes[0]}.`,
  ];

  const dqPreview = input.disqualified_sample
    .slice(0, 3)
    .map((d) => `${d.name} (${d.reasons[0]})`)
    .join("; ");
  const disqualificationNote =
    trace.disqualified_count > 0
      ? `${trace.disqualified_count} of ${trace.catalog_total} materials disqualified before TOPSIS. Representative rejections: ${dqPreview}.`
      : `All ${trace.catalog_total} catalog materials satisfied active hard constraints.`;

  const sTop = input.category_leaders.stress_limit[0];
  const aTop = input.category_leaders.stiffness_to_weight[0];
  const tTop = input.category_leaders.thermal_limit[0];
  const categoryInsight =
    sTop && aTop && tTop
      ? `Independent single-axis extremes: ${sTop.material_name} leads Yield (${sTop.metric_display}), ${aTop.material_name} leads pure Ashby (${aTop.metric_display}), and ${tTop.material_name} leads Thermal Limit (${tTop.metric_display}).`
      : "Single-property leaders reflect isolated extremes rather than weighted multi-criteria balance.";

  return {
    headline,
    winner_verdict: winnerVerdict,
    runner_up_comparison: runnerUpComparison,
    pitfall_warnings:
      pitfallWarnings.length > 0
        ? pitfallWarnings
        : ["Verify supplier lot certificates prior to qualification."],
    validation_checklist: validationChecklist,
    disqualification_note: disqualificationNote,
    category_insight: categoryInsight,
    source: "deterministic-fallback",
  };
}

// ==================== EXPRESS ROUTES ====================

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: GEMINI_API_KEY.length > 0,
    model: GEMINI_API_KEY.length > 0 ? GEMINI_MODEL : "deterministic-fallback",
    engineVersion: "2.0.0",
  });
});

app.post("/api/parse-mission", async (req, res) => {
  const parsed = ParseMissionInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid request payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const input = parsed.data;
  if (!GEMINI_API_KEY) {
    res.json(deterministicParseMission(input));
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const systemInstruction = [
      "You are a senior aerospace & mechanical materials engineer translating ANY plain-English component/material query into a strict deterministic PredictionRequest.",
      `Allowed profile_id values: ${PROFILE_IDS.join(", ")}. Use a preset only if the query clearly targets that UAV subsystem; otherwise set profile_id="custom" and specify a safe structured Ashby formula using custom_numerator, custom_numerator_exp, custom_denominator, custom_denominator_exp (or an ashby_preset_id).`,
      `Allowed numeric properties for Ashby formulas: ${NUMERIC_PROPERTY_KEYS.join(", ")}.`,
      `Allowed ashby_preset_id values: ${ASHBY_PRESET_IDS.join(", ")}.`,
      "Set optional numeric constraint bounds to null when not implied; set realistic SI/INR numbers when requested (e.g., >=250°C -> min_service_temp_c=250).",
      "If RF transparency, GPS/GNSS safety, or electrical insulation is implied, set require_non_conductive=true.",
      "Weights (weight_ashby, weight_cost, weight_thermal, weight_machinability, weight_strength) must be non-negative and sum to 1.0.",
    ].join("\n");

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify(input),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: GEMINI_PARSE_MISSION_JSON_SCHEMA,
        temperature: 0.1,
      },
    });

    if (!response.text) throw new Error("Empty Gemini response");
    const flat = GeminiFlatMissionSchema.parse(JSON.parse(response.text));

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
    if (flat.required_processes && flat.required_processes.length > 0)
      hardConstraints.required_processes = flat.required_processes;

    const candidateReq = {
      profile_id: flat.profile_id,
      objective_label: flat.objective_label,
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

    res.json({
      prediction_request: validated.data,
      reasoning: flat.reasoning,
      source: "gemini",
    });
  } catch (err) {
    console.warn(
      "[/api/parse-mission] Falling back to deterministic parser:",
      err instanceof Error ? err.message : String(err)
    );
    res.json(deterministicParseMission(input));
  }
});

app.post("/api/explain-tradeoffs", async (req, res) => {
  const parsed = ExplainTradeoffsInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid deterministic prediction payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const input = parsed.data;
  if (!GEMINI_API_KEY || input.overall_top3.length === 0) {
    res.json(deterministicExplainTradeoffs(input));
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const systemInstruction = [
      "You are an aerospace materials engineering reviewer writing a concise, strictly grounded trade-off briefing from deterministic engine JSON.",
      "ABSOLUTE RULE: NEVER invent, alter, round inaccurately, or extrapolate ANY numeric value, unit, price, temperature, or property. Cite ONLY exact numbers and known_pitfalls present in the input JSON.",
      "Produce: headline, winner_verdict, runner_up_comparison, pitfall_warnings (quoting real pitfalls from top 3), validation_checklist (exactly 3 concise physical/shop checks grounded in the winner's specs & pitfalls), disqualification_note, and category_insight.",
      "Tone: calm, authoritative engineering editorial prose. Zero marketing hype.",
    ].join("\n");

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify(input),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: GEMINI_EXPLAIN_JSON_SCHEMA,
        temperature: 0.15,
      },
    });

    if (!response.text) throw new Error("Empty Gemini response");
    const validated = ExplainTradeoffsOutputSchema.parse(
      JSON.parse(response.text)
    );
    res.json({
      ...validated,
      source: "gemini",
    });
  } catch (err) {
    console.warn(
      "[/api/explain-tradeoffs] Falling back to deterministic briefing:",
      err instanceof Error ? err.message : String(err)
    );
    res.json(deterministicExplainTradeoffs(input));
  }
});

app.listen(PORT, () => {
  console.log(
    `[AeroMat API v2.0] http://localhost:${PORT} (AI: ${GEMINI_API_KEY ? GEMINI_MODEL : "deterministic-fallback"})`
  );
});
