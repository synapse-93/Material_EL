import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import componentsJson from "../src/data/components.json";
import {
  evaluateMaterials,
  type Material,
  type UAVComponentProfile,
} from "../src/engine";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:5173";

async function main() {
  // 1. GET /api/health (via Vite proxy -> Express)
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200, "Expected 200 from /api/health");
  const health = (await healthRes.json()) as {
    ok: boolean;
    aiConfigured: boolean;
    model: string;
  };
  console.log("=== GET /api/health ===");
  console.log(JSON.stringify(health, null, 2));
  assert.equal(health.ok, true);

  // 2. POST /api/parse-mission
  const parseRes = await fetch(`${BASE_URL}/api/parse-mission`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      brief:
        "College UAV avionics bay housing GPS and telemetry radio, under 2000 INR/kg, CNC routed",
      selected_chips: ["GPS / RF Safe", "College Workshop / Low Budget"],
      current_component_id: "rotor_arm",
    }),
  });
  assert.equal(parseRes.status, 200, "Expected 200 from /api/parse-mission");
  const parsed = (await parseRes.json()) as {
    component_id: string;
    hard_constraints: {
      require_non_conductive: boolean;
      max_cost_inr: number | null;
    };
    weights: {
      ashby_index: number;
      cost: number;
      temp_resistance: number;
      machinability: number;
    };
    reasoning: string;
    source: string;
  };
  console.log("\n=== POST /api/parse-mission ===");
  console.log(JSON.stringify(parsed, null, 2));
  assert.equal(parsed.component_id, "electronics_bay");
  assert.equal(parsed.hard_constraints.require_non_conductive, true);
  assert.equal(parsed.hard_constraints.max_cost_inr, 2000);
  const wSum =
    parsed.weights.ashby_index +
    parsed.weights.cost +
    parsed.weights.temp_resistance +
    parsed.weights.machinability;
  assert.ok(Math.abs(wSum - 1) < 0.02, `Expected weights sum ~1, got ${wSum}`);

  // 3. POST /api/explain-tradeoffs (strictly deterministic engine JSON input)
  const rotorComp = (componentsJson as UAVComponentProfile[]).find(
    (c) => c.id === "rotor_arm"
  )!;
  const ev = evaluateMaterials(materialsJson as Material[], rotorComp);

  const explainPayload = {
    component_id: ev.component.id,
    component_name: ev.component.name,
    ashby_formula_label: ev.component.ashby_formula_label,
    ashby_unit: ev.component.ashby_unit,
    weights: ev.weights,
    passed_count: ev.passed.length,
    disqualified_count: ev.disqualified.length,
    overall_top3: ev.overallTop3.map((r) => ({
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
      stress_limit: ev.categoryTop3.stressLimit.entries.map((e) => ({
        rank: e.rank,
        materialName: e.materialName,
        metricDisplay: e.metricDisplay,
      })),
      ductility_impact: ev.categoryTop3.ductilityImpact.entries.map((e) => ({
        rank: e.rank,
        materialName: e.materialName,
        metricDisplay: e.metricDisplay,
      })),
      stiffness_to_weight: ev.categoryTop3.stiffnessToWeight.entries.map(
        (e) => ({
          rank: e.rank,
          materialName: e.materialName,
          metricDisplay: e.metricDisplay,
        })
      ),
      thermal_limit: ev.categoryTop3.thermalLimit.entries.map((e) => ({
        rank: e.rank,
        materialName: e.materialName,
        metricDisplay: e.metricDisplay,
      })),
    },
    disqualified_sample: ev.disqualified.slice(0, 6).map((d) => ({
      name: d.material.name,
      category: d.material.category,
      reasons: d.reasons,
    })),
  };

  const explainRes = await fetch(`${BASE_URL}/api/explain-tradeoffs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(explainPayload),
  });
  assert.equal(
    explainRes.status,
    200,
    "Expected 200 from /api/explain-tradeoffs"
  );
  const briefing = (await explainRes.json()) as {
    headline: string;
    winner_verdict: string;
    runner_up_comparison: string;
    pitfall_warnings: string[];
    disqualification_note: string;
    category_insight: string;
    source: string;
  };
  console.log("\n=== POST /api/explain-tradeoffs ===");
  console.log(JSON.stringify(briefing, null, 2));
  assert.ok(briefing.headline.length > 5);
  assert.ok(briefing.winner_verdict.length > 10);
  assert.ok(briefing.pitfall_warnings.length >= 1);

  console.log("\n[PASS] All proxied API endpoints returned valid JSON.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
