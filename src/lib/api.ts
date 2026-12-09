import type {
  ComponentId,
  EngineEvaluationResult,
  HardConstraints,
  TOPSISWeights,
} from "../engine";

export interface HealthStatus {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
}

export interface ParseMissionResponse {
  component_id: ComponentId;
  hard_constraints: {
    require_non_conductive: boolean;
    min_yield_strength_mpa: number | null;
    min_youngs_modulus_gpa: number | null;
    min_ductility_pct: number | null;
    min_fracture_toughness_mpa_m05: number | null;
    max_density_g_cm3: number | null;
    max_cost_inr: number | null;
    min_service_temp_c: number | null;
    allowed_processes: string[] | null;
  };
  weights: TOPSISWeights;
  reasoning: string;
  source: "gemini" | "deterministic-fallback";
}

export interface TradeoffBriefingResponse {
  headline: string;
  winner_verdict: string;
  runner_up_comparison: string;
  pitfall_warnings: string[];
  disqualification_note: string;
  category_insight: string;
  source: "gemini" | "deterministic-fallback";
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch("/api/health");
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json() as Promise<HealthStatus>;
}

export async function parseMissionBrief(payload: {
  brief: string;
  selected_chips: string[];
  current_component_id: ComponentId;
}): Promise<ParseMissionResponse> {
  const res = await fetch("/api/parse-mission", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Mission parse error (${res.status}): ${errText}`);
  }
  return res.json() as Promise<ParseMissionResponse>;
}

export function nullableConstraintsToHardConstraints(
  hc: ParseMissionResponse["hard_constraints"]
): HardConstraints {
  const out: HardConstraints = {
    require_non_conductive: hc.require_non_conductive,
  };
  if (hc.min_yield_strength_mpa !== null)
    out.min_yield_strength_mpa = hc.min_yield_strength_mpa;
  if (hc.min_youngs_modulus_gpa !== null)
    out.min_youngs_modulus_gpa = hc.min_youngs_modulus_gpa;
  if (hc.min_ductility_pct !== null)
    out.min_ductility_pct = hc.min_ductility_pct;
  if (hc.min_fracture_toughness_mpa_m05 !== null)
    out.min_fracture_toughness_mpa_m05 = hc.min_fracture_toughness_mpa_m05;
  if (hc.max_density_g_cm3 !== null)
    out.max_density_g_cm3 = hc.max_density_g_cm3;
  if (hc.max_cost_inr !== null) out.max_cost_inr = hc.max_cost_inr;
  if (hc.min_service_temp_c !== null)
    out.min_service_temp_c = hc.min_service_temp_c;
  if (hc.allowed_processes !== null && hc.allowed_processes.length > 0) {
    out.allowed_processes = hc.allowed_processes;
  }
  return out;
}

export async function explainTradeoffs(
  evaluation: EngineEvaluationResult,
  signal?: AbortSignal
): Promise<TradeoffBriefingResponse> {
  const body = {
    component_id: evaluation.component.id,
    component_name: evaluation.component.name,
    ashby_formula_label: evaluation.component.ashby_formula_label,
    ashby_unit: evaluation.component.ashby_unit,
    weights: evaluation.weights,
    passed_count: evaluation.passed.length,
    disqualified_count: evaluation.disqualified.length,
    overall_top3: evaluation.overallTop3.map((r) => ({
      rank: r.rank,
      id: r.material.id,
      name: r.material.name,
      category: r.material.category,
      topsis_score: Number(r.topsisScore.toFixed(4)),
      ashby_index: Number(r.ashbyIndex.toFixed(3)),
      is_pareto_optimal: r.isParetoOptimal,
      density_g_cm3: r.material.density_g_cm3,
      youngs_modulus_gpa: r.material.youngs_modulus_gpa,
      yield_strength_mpa: r.material.yield_strength_mpa,
      elongation_at_break_pct: r.material.elongation_at_break_pct,
      fracture_toughness_mpa_m05: r.material.fracture_toughness_mpa_m05,
      max_service_temp_c: r.material.max_service_temp_c,
      melting_or_tg_c: r.material.melting_or_tg_c,
      cost_per_kg_inr: r.material.cost_per_kg_inr,
      machinability_rating: r.material.machinability_rating,
      is_electrically_conductive: r.material.is_electrically_conductive,
      processes: r.material.processes,
      known_pitfalls: r.material.known_pitfalls,
    })),
    category_top3: {
      stress_limit: evaluation.categoryTop3.stressLimit.entries.map((e) => ({
        rank: e.rank,
        materialName: e.materialName,
        metricDisplay: e.metricDisplay,
      })),
      ductility_impact: evaluation.categoryTop3.ductilityImpact.entries.map(
        (e) => ({
          rank: e.rank,
          materialName: e.materialName,
          metricDisplay: e.metricDisplay,
        })
      ),
      stiffness_to_weight:
        evaluation.categoryTop3.stiffnessToWeight.entries.map((e) => ({
          rank: e.rank,
          materialName: e.materialName,
          metricDisplay: e.metricDisplay,
        })),
      thermal_limit: evaluation.categoryTop3.thermalLimit.entries.map((e) => ({
        rank: e.rank,
        materialName: e.materialName,
        metricDisplay: e.metricDisplay,
      })),
    },
    disqualified_sample: evaluation.disqualified.slice(0, 12).map((d) => ({
      name: d.material.name,
      category: d.material.category,
      reasons: d.reasons,
    })),
  };

  const res = await fetch("/api/explain-tradeoffs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Explain trade-offs failed (${res.status}): ${errText}`);
  }
  return res.json() as Promise<TradeoffBriefingResponse>;
}
