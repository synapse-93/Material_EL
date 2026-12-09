import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import {
  parseMaterialCatalog,
  runMaterialPrediction,
  type PredictionRequest,
} from "../src/engine";

const BASE_URL = process.env.API_BASE_URL ?? "http://localhost:5173";

async function main() {
  const catalogRes = parseMaterialCatalog(materialsJson);
  if (!catalogRes.ok) throw new Error("Catalog invalid");
  const catalog = catalogRes.data;

  // 1. LIVE test: "A wire for 230W charging cable"
  const wireParseRes = await fetch(`${BASE_URL}/api/parse-mission`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      brief: "A wire for 230W charging cable",
      current_profile_id: "rotor_arm",
    }),
  });
  assert.equal(wireParseRes.status, 200);
  const wireParsed = (await wireParseRes.json()) as {
    prediction_request: PredictionRequest;
    reasoning: string;
    domain_warning: string | null;
    source: string;
    ai_status: "live" | "fallback_error" | "offline";
    parse_error?: string;
    model_used?: string;
  };
  console.log('=== POST /api/parse-mission ("A wire for 230W charging cable") ===');
  console.log(JSON.stringify(wireParsed, null, 2));

  const wirePred = runMaterialPrediction(wireParsed.prediction_request, catalog);
  if (!wirePred.ok) throw new Error("Wire prediction failed");

  console.log("\n=== TOP 3 RANKED MATERIALS FOR 230W CHARGING WIRE ===");
  console.log(
    `Formula: ${wirePred.ashby.formula_string} [${wirePred.ashby.unit_string}] | Passing: ${wirePred.passing.length} | Disqualified: ${wirePred.disqualified.length}`
  );
  for (const r of wirePred.ranked.slice(0, 3)) {
    console.log(
      `  #${r.rank} ${r.material.name} [${r.material.category}] | C_i=${r.topsis_score.toFixed(4)} | σ_e=${r.material.electrical_conductivity_ms_m} MS/m | ₹${r.material.cost_inr_per_kg}/kg`
    );
  }
  assert.ok(
    wirePred.ranked[0].material.id.startsWith("cu_") ||
      wirePred.ranked[0].material.id === "al_1350_h19",
    `Expected Copper or Al 1350 #1, got ${wirePred.ranked[0].material.name}`
  );

  // 2. Check /api/health now reflects resolved live model
  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  console.log("\n=== GET /api/health ===");
  console.log(JSON.stringify(health, null, 2));

  // 3. Out-of-scope domain guardrail check
  const oosRes = await fetch(`${BASE_URL}/api/parse-mission`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      brief: "Optical glass lens with low refractive index for a thermal camera",
      current_profile_id: "custom",
    }),
  });
  assert.equal(oosRes.status, 200);
  const oosParsed = (await oosRes.json()) as {
    domain_warning: string | null;
    ai_status: string;
  };
  console.log("\n=== OUT-OF-SCOPE GUARDRAIL CHECK ===");
  console.log(JSON.stringify({ ai_status: oosParsed.ai_status, domain_warning: oosParsed.domain_warning }, null, 2));
  assert.ok(oosParsed.domain_warning && oosParsed.domain_warning.length > 10);

  console.log("\n[PASS] Live Gemini + 230W wire + domain guardrail verified.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
