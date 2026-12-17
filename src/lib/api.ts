import type { PredictionRequest, PredictionResult, ProfileId } from "../engine";

export type AiStatus = "live" | "fallback_error" | "offline";

export interface HealthStatus {
  ok: boolean;
  aiConfigured: boolean;
  model: string;
  statusLabel?: string;
  engineVersion?: string;
}

export interface ParseMissionResponse {
  prediction_request: PredictionRequest;
  reasoning: string;
  domain_warning?: string | null;
  source: "gemini" | "deterministic-fallback";
  ai_status: AiStatus;
  parse_error?: string;
  model_used?: string;
}

export interface TradeoffBriefingResponse {
  headline: string;
  winner_verdict: string;
  runner_up_comparison: string;
  pitfall_warnings: string[];
  validation_checklist: string[];
  disqualification_note: string;
  category_insight: string;
  source: "gemini" | "deterministic-fallback";
  ai_status?: AiStatus;
  parse_error?: string;
  model_used?: string;
}

export async function fetchHealth(): Promise<HealthStatus> {
  const res = await fetch("/api/health", {
    signal: AbortSignal.timeout(2500),
  });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return res.json() as Promise<HealthStatus>;
}

export async function parseMissionQuery(payload: {
  brief: string;
  selected_chips?: string[];
  current_profile_id?: ProfileId;
}): Promise<ParseMissionResponse> {
  const res = await fetch("/api/parse-mission", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Mission parse error (${res.status}): ${errText}`);
  }
  return res.json() as Promise<ParseMissionResponse>;
}

export async function explainTradeoffs(
  result: Extract<PredictionResult, { ok: true }>,
  signal?: AbortSignal
): Promise<TradeoffBriefingResponse> {
  const body = {
    audit_trace: result.audit_trace,
    overall_top3: result.ranked.slice(0, 3).map((r) => ({
      rank: r.rank,
      id: r.material.id,
      name: r.material.name,
      category: r.material.category,
      topsis_score: Number(r.topsis_score.toFixed(4)),
      ashby_index: Number(r.ashby_index.toFixed(3)),
      is_pareto_optimal: r.is_pareto_optimal,
      density_g_cm3: r.material.density_g_cm3,
      youngs_modulus_gpa: r.material.youngs_modulus_gpa,
      yield_strength_mpa: r.material.yield_strength_mpa,
      elongation_at_break_pct: r.material.elongation_at_break_pct,
      fracture_toughness_mpa_m05: r.material.fracture_toughness_mpa_m05,
      max_service_temp_c: r.material.max_service_temp_c,
      melting_or_tg_c: r.material.melting_or_tg_c,
      electrical_conductivity_ms_m: r.material.electrical_conductivity_ms_m,
      thermal_conductivity_w_mk: r.material.thermal_conductivity_w_mk,
      cost_inr_per_kg: r.material.cost_inr_per_kg,
      machinability_1_to_5: r.material.machinability_1_to_5,
      is_electrically_conductive: r.material.is_electrically_conductive,
      processes: r.material.processes,
      known_pitfalls: r.material.known_pitfalls,
    })),
    category_leaders: {
      stress_limit: result.category_leaders.stress_limit.entries.map((e) => ({
        rank: e.rank,
        material_name: e.material_name,
        metric_display: e.metric_display,
      })),
      ductility_impact: result.category_leaders.ductility_impact.entries.map(
        (e) => ({
          rank: e.rank,
          material_name: e.material_name,
          metric_display: e.metric_display,
        })
      ),
      stiffness_to_weight:
        result.category_leaders.stiffness_to_weight.entries.map((e) => ({
          rank: e.rank,
          material_name: e.material_name,
          metric_display: e.metric_display,
        })),
      thermal_limit: result.category_leaders.thermal_limit.entries.map((e) => ({
        rank: e.rank,
        material_name: e.material_name,
        metric_display: e.metric_display,
      })),
    },
    disqualified_sample: result.disqualified.slice(0, 10).map((d) => ({
      name: d.material.name,
      category: d.material.category,
      reasons: d.reasons,
    })),
    relaxation_suggestions: result.relaxation_suggestions
      .slice(0, 4)
      .map((s) => ({
        label: s.label,
        action_description: s.action_description,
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
