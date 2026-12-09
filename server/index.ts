import "dotenv/config";
import express from "express";
import cors from "cors";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import componentsJson from "../src/data/components.json";
import type { ComponentId, UAVComponentProfile } from "../src/engine";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = Number(process.env.PORT ?? 3001);
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY ?? "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL ?? "gemini-2.5-flash").trim();

const COMPONENTS = componentsJson as UAVComponentProfile[];

const COMPONENT_IDS = [
  "rotor_arm",
  "fuselage_frame",
  "landing_skid",
  "electronics_bay",
  "motor_mount",
] as const;

// ==================== ZOD SCHEMAS ====================

const ParseMissionRequestSchema = z.object({
  brief: z.string().max(2000).default(""),
  selected_chips: z.array(z.string()).default([]),
  current_component_id: z.enum(COMPONENT_IDS).optional(),
});

// Flat schema returned by Gemini (all fields required, nullable where optional)
const GeminiParseMissionFlatSchema = z.object({
  component_id: z.enum(COMPONENT_IDS),
  require_non_conductive: z.boolean(),
  min_yield_strength_mpa: z.number().min(0).max(3000).nullable(),
  min_youngs_modulus_gpa: z.number().min(0).max(400).nullable(),
  min_ductility_pct: z.number().min(0).max(500).nullable(),
  min_fracture_toughness_mpa_m05: z.number().min(0).max(200).nullable(),
  max_density_g_cm3: z.number().min(0.05).max(15).nullable(),
  max_cost_inr: z.number().min(100).max(50000).nullable(),
  min_service_temp_c: z.number().min(20).max(900).nullable(),
  allowed_processes: z.array(z.string()).nullable(),
  weight_ashby_index: z.number().min(0).max(1),
  weight_cost: z.number().min(0).max(1),
  weight_temp_resistance: z.number().min(0).max(1),
  weight_machinability: z.number().min(0).max(1),
  reasoning: z.string().min(10),
});

const ParseMissionResponseSchema = z.object({
  component_id: z.enum(COMPONENT_IDS),
  hard_constraints: z.object({
    require_non_conductive: z.boolean(),
    min_yield_strength_mpa: z.number().nullable(),
    min_youngs_modulus_gpa: z.number().nullable(),
    min_ductility_pct: z.number().nullable(),
    min_fracture_toughness_mpa_m05: z.number().nullable(),
    max_density_g_cm3: z.number().nullable(),
    max_cost_inr: z.number().nullable(),
    min_service_temp_c: z.number().nullable(),
    allowed_processes: z.array(z.string()).nullable(),
  }),
  weights: z.object({
    ashby_index: z.number(),
    cost: z.number(),
    temp_resistance: z.number(),
    machinability: z.number(),
  }),
  reasoning: z.string(),
  source: z.enum(["gemini", "deterministic-fallback"]),
});

const RankedMaterialSummarySchema = z.object({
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
  cost_per_kg_inr: z.number(),
  machinability_rating: z.number(),
  is_electrically_conductive: z.boolean(),
  processes: z.array(z.string()),
  known_pitfalls: z.array(z.string()),
});

const CategoryEntrySummarySchema = z.object({
  rank: z.number(),
  materialName: z.string(),
  metricDisplay: z.string(),
});

const ExplainTradeoffsRequestSchema = z.object({
  component_id: z.enum(COMPONENT_IDS),
  component_name: z.string(),
  ashby_formula_label: z.string(),
  ashby_unit: z.string(),
  weights: z.object({
    ashby_index: z.number(),
    cost: z.number(),
    temp_resistance: z.number(),
    machinability: z.number(),
  }),
  passed_count: z.number(),
  disqualified_count: z.number(),
  overall_top3: z.array(RankedMaterialSummarySchema),
  category_top3: z.object({
    stress_limit: z.array(CategoryEntrySummarySchema),
    ductility_impact: z.array(CategoryEntrySummarySchema),
    stiffness_to_weight: z.array(CategoryEntrySummarySchema),
    thermal_limit: z.array(CategoryEntrySummarySchema),
  }),
  disqualified_sample: z.array(
    z.object({
      name: z.string(),
      category: z.string(),
      reasons: z.array(z.string()),
    })
  ),
});

const ExplainTradeoffsOutputSchema = z.object({
  headline: z.string().min(5),
  winner_verdict: z.string().min(10),
  runner_up_comparison: z.string().min(10),
  pitfall_warnings: z.array(z.string()).min(1).max(6),
  disqualification_note: z.string().min(5),
  category_insight: z.string().min(5),
});

// ==================== FLAT JSON SCHEMAS FOR GEMINI ====================

const PARSE_MISSION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "component_id",
    "require_non_conductive",
    "min_yield_strength_mpa",
    "min_youngs_modulus_gpa",
    "min_ductility_pct",
    "min_fracture_toughness_mpa_m05",
    "max_density_g_cm3",
    "max_cost_inr",
    "min_service_temp_c",
    "allowed_processes",
    "weight_ashby_index",
    "weight_cost",
    "weight_temp_resistance",
    "weight_machinability",
    "reasoning",
  ],
  properties: {
    component_id: {
      type: "string",
      enum: [...COMPONENT_IDS],
    },
    require_non_conductive: { type: "boolean" },
    min_yield_strength_mpa: { type: ["number", "null"] },
    min_youngs_modulus_gpa: { type: ["number", "null"] },
    min_ductility_pct: { type: ["number", "null"] },
    min_fracture_toughness_mpa_m05: { type: ["number", "null"] },
    max_density_g_cm3: { type: ["number", "null"] },
    max_cost_inr: { type: ["number", "null"] },
    min_service_temp_c: { type: ["number", "null"] },
    allowed_processes: {
      type: ["array", "null"],
      items: { type: "string" },
    },
    weight_ashby_index: { type: "number" },
    weight_cost: { type: "number" },
    weight_temp_resistance: { type: "number" },
    weight_machinability: { type: "number" },
    reasoning: { type: "string" },
  },
};

const EXPLAIN_TRADEOFFS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline",
    "winner_verdict",
    "runner_up_comparison",
    "pitfall_warnings",
    "disqualification_note",
    "category_insight",
  ],
  properties: {
    headline: { type: "string" },
    winner_verdict: { type: "string" },
    runner_up_comparison: { type: "string" },
    pitfall_warnings: {
      type: "array",
      items: { type: "string" },
    },
    disqualification_note: { type: "string" },
    category_insight: { type: "string" },
  },
};

// ==================== HELPERS ====================

function normalizeWeightQuad(
  ashby: number,
  cost: number,
  temp: number,
  mach: number
) {
  const a = Math.max(0.05, ashby);
  const c = Math.max(0.05, cost);
  const t = Math.max(0.05, temp);
  const m = Math.max(0.05, mach);
  const s = a + c + t + m;
  return {
    ashby_index: Number((a / s).toFixed(2)),
    cost: Number((c / s).toFixed(2)),
    temp_resistance: Number((t / s).toFixed(2)),
    machinability: Number((1 - Number((a / s).toFixed(2)) - Number((c / s).toFixed(2)) - Number((t / s).toFixed(2))).toFixed(2)),
  };
}

function getDefaultComponent(id: ComponentId): UAVComponentProfile {
  return COMPONENTS.find((c) => c.id === id) ?? COMPONENTS[0];
}

// ==================== DETERMINISTIC FALLBACKS ====================

function deterministicParseMission(
  input: z.infer<typeof ParseMissionRequestSchema>
): z.infer<typeof ParseMissionResponseSchema> {
  const text = `${input.brief} ${input.selected_chips.join(" ")}`.toLowerCase();
  const chips = new Set(input.selected_chips.map((c) => c.toLowerCase()));

  // Infer component_id from brief if mentioned explicitly, else respect current_component_id
  let componentId: ComponentId = input.current_component_id ?? "rotor_arm";
  if (/\b(electronics|avionics|gps|gnss|radio|telemetry|radome|receiver|flight controller)\b/.test(text)) {
    componentId = "electronics_bay";
  } else if (/\b(motor mount|firewall|stator|esc heat|engine mount)\b/.test(text)) {
    componentId = "motor_mount";
  } else if (/\b(landing|skid|undercarriage|belly land|gear)\b/.test(text)) {
    componentId = "landing_skid";
  } else if (/\b(fuselage|chassis|hull|airframe body|center plate)\b/.test(text)) {
    componentId = "fuselage_frame";
  } else if (/\b(rotor arm|boom|arm|spar|cantilever)\b/.test(text)) {
    componentId = "rotor_arm";
  }

  const profile = getDefaultComponent(componentId);
  const base = profile.default_hard_constraints;

  let requireNonConductive = Boolean(base.require_non_conductive);
  let minYield = base.min_yield_strength_mpa ?? null;
  let minModulus = base.min_youngs_modulus_gpa ?? null;
  let minDuctility: number | null = base.min_ductility_pct ?? null;
  let minKic = base.min_fracture_toughness_mpa_m05 ?? null;
  let maxDensity: number | null = base.max_density_g_cm3 ?? null;
  let maxCost: number | null = base.max_cost_inr ?? null;
  let minTemp = base.min_service_temp_c ?? null;
  let allowedProcesses: string[] | null = null;

  let wAshby = profile.default_weights.ashby_index;
  let wCost = profile.default_weights.cost;
  let wTemp = profile.default_weights.temp_resistance;
  let wMach = profile.default_weights.machinability;

  const appliedNotes: string[] = [];

  if (
    chips.has("gps / rf safe") ||
    /\b(gps|rf|gnss|non-conductive|insulat|antenna|radio)\b/.test(text)
  ) {
    requireNonConductive = true;
    appliedNotes.push("enforced non-conductive RF-transparent hard gate");
  }

  if (
    chips.has("crash resistant") ||
    /\b(crash|impact|tough|durable|hard landing|ductil)\b/.test(text)
  ) {
    minKic = Math.max(minKic ?? 0, 4.0);
    minDuctility = Math.max(minDuctility ?? 0, 2.0);
    wAshby += 0.1;
    appliedNotes.push("raised fracture toughness (≥4.0 MPa·m^0.5) & ductility (≥2.0%) for crash tolerance");
  }

  if (
    chips.has("college workshop / low budget") ||
    /\b(college|student|budget|cheap|low cost|workshop|inexpensive|affordable)\b/.test(text)
  ) {
    maxCost = Math.min(maxCost ?? 2500, 2500);
    wCost += 0.2;
    wMach += 0.15;
    wAshby = Math.max(0.25, wAshby - 0.15);
    appliedNotes.push("capped material budget at ₹2,500/kg and elevated cost + workshop machinability weights");
  }

  if (
    chips.has("high heat near motors") ||
    /\b(heat|hot|thermal|motor|exhaust|desert|high temp|120c|150c)\b/.test(text)
  ) {
    minTemp = Math.max(minTemp ?? 0, 115);
    wTemp += 0.18;
    appliedNotes.push("enforced continuous thermal floor ≥115 °C and elevated thermal weight");
  }

  if (/\b(3d print|fdm|sls|additive)\b/.test(text)) {
    allowedProcesses = ["FDM 3D Printing", "SLS 3D Printing", "MJF 3D Printing", "High-Temp FDM 3D Printing"];
    appliedNotes.push("restricted manufacturing to 3D printing processes");
  } else if (/\b(cnc|mill|machin)\b/.test(text)) {
    allowedProcesses = ["CNC Milling", "CNC Routing"];
    appliedNotes.push("restricted manufacturing to CNC milling/routing");
  }

  // Parse explicit INR budget like "under 1500" or "₹3000"
  const budgetMatch = text.match(/(?:under|below|max|<=?|₹|rs\.?)\s*(\d{3,5})\s*(?:inr|rs|\/kg|per kg)?/i);
  if (budgetMatch) {
    const parsed = Number(budgetMatch[1]);
    if (parsed >= 250 && parsed <= 25000) {
      maxCost = parsed;
      appliedNotes.push(`applied explicit cost cap ₹${parsed}/kg`);
    }
  }

  const weights = normalizeWeightQuad(wAshby, wCost, wTemp, wMach);

  const reasoning =
    appliedNotes.length > 0
      ? `Mapped mission to ${profile.name} (${profile.ashby_formula_label}); ${appliedNotes.join("; ")}.`
      : `Applied verified default aerospace constraints and TOPSIS priority weights for ${profile.name} (${profile.ashby_formula_label}).`;

  return {
    component_id: componentId,
    hard_constraints: {
      require_non_conductive: requireNonConductive,
      min_yield_strength_mpa: minYield,
      min_youngs_modulus_gpa: minModulus,
      min_ductility_pct: minDuctility,
      min_fracture_toughness_mpa_m05: minKic,
      max_density_g_cm3: maxDensity,
      max_cost_inr: maxCost,
      min_service_temp_c: minTemp,
      allowed_processes: allowedProcesses,
    },
    weights,
    reasoning,
    source: "deterministic-fallback",
  };
}

function deterministicExplainTradeoffs(
  input: z.infer<typeof ExplainTradeoffsRequestSchema>
): z.infer<typeof ExplainTradeoffsOutputSchema> & {
  source: "deterministic-fallback";
} {
  if (input.overall_top3.length === 0) {
    return {
      headline: `No materials satisfied all active constraints for ${input.component_name}.`,
      winner_verdict: `All ${input.disqualified_count} materials in the catalog were screened out by the current hard bounds. Relax one or more constraint thresholds (such as budget cap, minimum modulus, or process filter) to restore feasible candidates.`,
      runner_up_comparison:
        "No runner-up comparison is available until at least two candidates pass the hard-constraint gate.",
      pitfall_warnings: [
        "Over-constrained design space: inspect the Disqualified drawer to see which bound eliminated viable aerospace alloys or composites.",
      ],
      disqualification_note: `${input.disqualified_count} of ${input.passed_count + input.disqualified_count} materials failed screening.`,
      category_insight:
        "Independent single-property leaders require at least one passing candidate.",
      source: "deterministic-fallback",
    };
  }

  const first = input.overall_top3[0];
  const second = input.overall_top3[1];
  const third = input.overall_top3[2];

  const headline = `${first.name} leads ${input.component_name} (TOPSIS C_i = ${first.topsis_score.toFixed(3)})`;

  const winnerVerdict =
    `${first.name} (${first.category}) ranked #1 with closeness score C_i = ${first.topsis_score.toFixed(3)}, ` +
    `delivering an Ashby index of ${first.ashby_index.toFixed(2)} ${input.ashby_unit} at ₹${first.cost_per_kg_inr.toLocaleString("en-IN")}/kg, ` +
    `${first.max_service_temp_c} °C service ceiling, and ${first.machinability_rating}/5 machinability` +
    `${first.is_pareto_optimal ? " (Pareto-optimal on Cost vs. Ashby)." : "."}`;

  let runnerUpComparison = "Only one candidate passed all hard constraints.";
  if (second && third) {
    runnerUpComparison =
      `#2 ${second.name} (C_i = ${second.topsis_score.toFixed(3)}, Ashby = ${second.ashby_index.toFixed(2)}, ₹${second.cost_per_kg_inr.toLocaleString("en-IN")}/kg) ` +
      `and #3 ${third.name} (C_i = ${third.topsis_score.toFixed(3)}, Ashby = ${third.ashby_index.toFixed(2)}, ₹${third.cost_per_kg_inr.toLocaleString("en-IN")}/kg) ` +
      `trailed #1 under the active weight vector (Ashby ${(input.weights.ashby_index * 100).toFixed(0)}%, Cost ${(input.weights.cost * 100).toFixed(0)}%, Thermal ${(input.weights.temp_resistance * 100).toFixed(0)}%, Machinability ${(input.weights.machinability * 100).toFixed(0)}%).`;
  } else if (second) {
    runnerUpComparison =
      `#2 ${second.name} scored C_i = ${second.topsis_score.toFixed(3)} with Ashby = ${second.ashby_index.toFixed(2)} at ₹${second.cost_per_kg_inr.toLocaleString("en-IN")}/kg.`;
  }

  const pitfallWarnings: string[] = [];
  for (const m of input.overall_top3.slice(0, 3)) {
    if (m.known_pitfalls[0]) {
      pitfallWarnings.push(`[#${m.rank} ${m.name}] ${m.known_pitfalls[0]}`);
    }
  }
  if (first.known_pitfalls[1] && pitfallWarnings.length < 4) {
    pitfallWarnings.push(`[#1 Caution] ${first.known_pitfalls[1]}`);
  }

  const sampleDq = input.disqualified_sample
    .slice(0, 3)
    .map((d) => `${d.name} (${d.reasons[0]})`)
    .join("; ");
  const disqualificationNote =
    input.disqualified_count > 0
      ? `${input.disqualified_count} materials disqualified before ranking. Notable rejections: ${sampleDq}.`
      : "All catalog materials satisfied the active hard constraints.";

  const stressTop = input.category_top3.stress_limit[0];
  const ashbyTop = input.category_top3.stiffness_to_weight[0];
  const thermalTop = input.category_top3.thermal_limit[0];
  const categoryInsight =
    stressTop && ashbyTop && thermalTop
      ? `Single-property leaders differ from the balanced TOPSIS winner: ${stressTop.materialName} leads Stress Limit (${stressTop.metricDisplay}), ${ashbyTop.materialName} leads pure Ashby performance (${ashbyTop.metricDisplay}), and ${thermalTop.materialName} leads Thermal Limit (${thermalTop.metricDisplay}).`
      : "Independent single-property leaders reflect extreme single-axis performance rather than multi-criteria balance.";

  return {
    headline,
    winner_verdict: winnerVerdict,
    runner_up_comparison: runnerUpComparison,
    pitfall_warnings: pitfallWarnings.length > 0 ? pitfallWarnings : ["Inspect material datasheets before flight qualification."],
    disqualification_note: disqualificationNote,
    category_insight: categoryInsight,
    source: "deterministic-fallback",
  };
}

// ==================== ROUTES ====================

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: GEMINI_API_KEY.length > 0,
    model: GEMINI_API_KEY.length > 0 ? GEMINI_MODEL : "deterministic-fallback",
  });
});

app.post("/api/parse-mission", async (req, res) => {
  const parsedReq = ParseMissionRequestSchema.safeParse(req.body);
  if (!parsedReq.success) {
    res.status(400).json({
      error: "Invalid request payload",
      details: parsedReq.error.flatten(),
    });
    return;
  }

  const input = parsedReq.data;

  if (!GEMINI_API_KEY) {
    res.json(deterministicParseMission(input));
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const systemInstruction = [
      "You are a senior UAV aerospace structures engineer translating a user's plain-English mission brief and quick-toggle chips into deterministic material-screening parameters.",
      "Available component_id values: rotor_arm, fuselage_frame, landing_skid, electronics_bay, motor_mount.",
      "Available manufacturing process names include: Autoclave Prepreg, Roll Wrapping, Filament Winding, Wet Layup, Vacuum Infusion, CNC Routing, CNC Milling, Waterjet, Sheet Bending, Injection Molding, FDM 3D Printing, SLS 3D Printing, MJF 3D Printing, High-Temp FDM 3D Printing.",
      "Rules:",
      "1. If electronics_bay or GPS/RF safety is requested, set require_non_conductive=true.",
      "2. Set numeric constraints to null if the user did not imply a hard bound, or to realistic aerospace SI numbers if implied.",
      "3. The four weights (weight_ashby_index, weight_cost, weight_temp_resistance, weight_machinability) must be positive numbers summing to 1.0.",
      "4. Keep reasoning concise (1-2 sentences) explaining how the brief mapped to constraints and weights.",
    ].join("\n");

    const prompt = JSON.stringify({
      brief: input.brief,
      selected_chips: input.selected_chips,
      current_component_id: input.current_component_id ?? "rotor_arm",
    });

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: PARSE_MISSION_JSON_SCHEMA,
        temperature: 0.1,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Empty Gemini response");
    }

    const flat = GeminiParseMissionFlatSchema.parse(JSON.parse(rawText));
    const weights = normalizeWeightQuad(
      flat.weight_ashby_index,
      flat.weight_cost,
      flat.weight_temp_resistance,
      flat.weight_machinability
    );

    const formatted = ParseMissionResponseSchema.parse({
      component_id: flat.component_id,
      hard_constraints: {
        require_non_conductive: flat.require_non_conductive,
        min_yield_strength_mpa: flat.min_yield_strength_mpa,
        min_youngs_modulus_gpa: flat.min_youngs_modulus_gpa,
        min_ductility_pct: flat.min_ductility_pct,
        min_fracture_toughness_mpa_m05: flat.min_fracture_toughness_mpa_m05,
        max_density_g_cm3: flat.max_density_g_cm3,
        max_cost_inr: flat.max_cost_inr,
        min_service_temp_c: flat.min_service_temp_c,
        allowed_processes: flat.allowed_processes,
      },
      weights,
      reasoning: flat.reasoning,
      source: "gemini",
    });

    res.json(formatted);
  } catch (err) {
    console.warn(
      "[/api/parse-mission] Gemini call failed, using deterministic fallback:",
      err instanceof Error ? err.message : String(err)
    );
    res.json(deterministicParseMission(input));
  }
});

app.post("/api/explain-tradeoffs", async (req, res) => {
  const parsedReq = ExplainTradeoffsRequestSchema.safeParse(req.body);
  if (!parsedReq.success) {
    res.status(400).json({
      error: "Invalid engine output payload",
      details: parsedReq.error.flatten(),
    });
    return;
  }

  const input = parsedReq.data;

  if (!GEMINI_API_KEY || input.overall_top3.length === 0) {
    res.json(deterministicExplainTradeoffs(input));
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const systemInstruction = [
      "You are an aerospace materials engineering reviewer producing a grounded trade-off briefing strictly from deterministic TOPSIS/Ashby engine output.",
      "STRICT GROUNDING RULE: NEVER invent, extrapolate, or modify ANY numeric material property, cost, temperature, rank, or failure mode. Cite ONLY values and known_pitfalls explicitly present in the provided JSON.",
      "Explain clearly why #1 beat #2 and #3 under the provided weights, highlight the most critical real engineering pitfalls from known_pitfalls, summarize key disqualifications, and contrast overall TOPSIS winners with the independent single-property category leaders.",
      "Write crisp, authoritative engineering prose without hype or fluff.",
    ].join("\n");

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: JSON.stringify(input),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: EXPLAIN_TRADEOFFS_JSON_SCHEMA,
        temperature: 0.15,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Empty Gemini response");
    }

    const validated = ExplainTradeoffsOutputSchema.parse(JSON.parse(rawText));
    res.json({
      ...validated,
      source: "gemini",
    });
  } catch (err) {
    console.warn(
      "[/api/explain-tradeoffs] Gemini call failed, using deterministic fallback:",
      err instanceof Error ? err.message : String(err)
    );
    res.json(deterministicExplainTradeoffs(input));
  }
});

app.listen(PORT, () => {
  console.log(
    `[AeroMat API] Listening on http://localhost:${PORT} (Gemini: ${GEMINI_API_KEY ? GEMINI_MODEL : "deterministic-fallback"})`
  );
});
