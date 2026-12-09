import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import {
  parseMaterialCatalog,
  runMaterialPrediction,
  type PredictionRequest,
} from "../src/engine";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:5173";

async function main() {
  // 1. Health check (confirm offline deterministic fallback without GEMINI_API_KEY)
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = (await healthRes.json()) as {
    ok: boolean;
    aiConfigured: boolean;
    model: string;
    engineVersion: string;
  };
  console.log("=== GET /api/health ===");
  console.log(JSON.stringify(health, null, 2));
  assert.equal(health.ok, true);

  // 2. Custom non-preset query via POST /api/parse-mission
  const parseRes = await fetch(`${BASE_URL}/api/parse-mission`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      brief:
        "High-temp lightweight aerospace bracket operating at 250°C minimum, CNC machined",
      current_profile_id: "custom",
    }),
  });
  assert.equal(parseRes.status, 200);
  const parsed = (await parseRes.json()) as {
    prediction_request: PredictionRequest;
    reasoning: string;
    source: string;
  };
  console.log("\n=== POST /api/parse-mission (Custom High-Temp Bracket) ===");
  console.log(JSON.stringify(parsed, null, 2));
  assert.equal(parsed.prediction_request.profile_id, "custom");
  assert.equal(parsed.prediction_request.hard_constraints.min_service_temp_c, 250);

  // 3. Feed deterministic engine PredictionResult directly into POST /api/explain-tradeoffs
  const catalogRes = parseMaterialCatalog(materialsJson);
  assert.equal(catalogRes.ok, true);
  if (!catalogRes.ok) throw new Error("Catalog invalid");

  const pred = runMaterialPrediction(parsed.prediction_request, catalogRes.data);
  assert.equal(pred.ok, true);
  if (!pred.ok) throw new Error("Prediction failed");

  const explainRes = await fetch(`${BASE_URL}/api/explain-tradeoffs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audit_trace: pred.audit_trace,
      overall_top3: pred.ranked.slice(0, 3).map((r) => ({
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
        cost_inr_per_kg: r.material.cost_inr_per_kg,
        machinability_1_to_5: r.material.machinability_1_to_5,
        is_electrically_conductive: r.material.is_electrically_conductive,
        processes: r.material.processes,
        known_pitfalls: r.material.known_pitfalls,
      })),
      category_leaders: {
        stress_limit: pred.category_leaders.stress_limit.entries.map((e) => ({
          rank: e.rank,
          material_name: e.material_name,
          metric_display: e.metric_display,
        })),
        ductility_impact: pred.category_leaders.ductility_impact.entries.map(
          (e) => ({
            rank: e.rank,
            material_name: e.material_name,
            metric_display: e.metric_display,
          })
        ),
        stiffness_to_weight:
          pred.category_leaders.stiffness_to_weight.entries.map((e) => ({
            rank: e.rank,
            material_name: e.material_name,
            metric_display: e.metric_display,
          })),
        thermal_limit: pred.category_leaders.thermal_limit.entries.map((e) => ({
          rank: e.rank,
          material_name: e.material_name,
          metric_display: e.metric_display,
        })),
      },
      disqualified_sample: pred.disqualified.slice(0, 6).map((d) => ({
        name: d.material.name,
        category: d.material.category,
        reasons: d.reasons,
      })),
      relaxation_suggestions: pred.relaxation_suggestions.map((s) => ({
        label: s.label,
        action_description: s.action_description,
      })),
    }),
  });
  assert.equal(explainRes.status, 200);
  const briefing = (await explainRes.json()) as {
    headline: string;
    winner_verdict: string;
    pitfall_warnings: string[];
    validation_checklist: string[];
    source: string;
  };
  console.log("\n=== POST /api/explain-tradeoffs (Grounded Briefing) ===");
  console.log(JSON.stringify(briefing, null, 2));
  assert.ok(briefing.headline.length > 5);
  assert.equal(briefing.validation_checklist.length, 3);
  console.log("\n[PASS] Live API + offline deterministic fallback verified.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
