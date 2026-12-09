import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import {
  buildCustomRequest,
  buildPresetRequest,
  parseMaterialCatalog,
  runMaterialPrediction,
  type MaterialRecord,
} from "../src/engine";

const catalogResult = parseMaterialCatalog(materialsJson);
assert.equal(catalogResult.ok, true, "Catalog must pass strict Zod validation");
if (!catalogResult.ok) throw new Error("Invalid catalog");
const catalog = catalogResult.data;
console.log(`[PASS] Catalog validated via schema.ts: ${catalog.length} materials.`);

// ------------------------------------------------------------------
// TEST 1: Rotor Arm Preset
// ------------------------------------------------------------------
const rotorRes = runMaterialPrediction(buildPresetRequest("rotor_arm"), catalog);
assert.equal(rotorRes.ok, true);
if (!rotorRes.ok) throw new Error("Rotor arm prediction failed");

assert.ok(
  rotorRes.ranked[0].material.id.startsWith("cfrp_"),
  `Expected CFRP #1 for rotor_arm, got ${rotorRes.ranked[0].material.name}`
);
assert.ok(rotorRes.pareto_frontier.length >= 2);
// Verify Pareto frontier is sorted by ascending cost and strictly non-dominated
for (let i = 1; i < rotorRes.pareto_frontier.length; i++) {
  assert.ok(
    rotorRes.pareto_frontier[i].material.cost_inr_per_kg >=
      rotorRes.pareto_frontier[i - 1].material.cost_inr_per_kg,
    "Pareto frontier must be sorted ascending by cost"
  );
}
for (const p of rotorRes.pareto_frontier) {
  for (const other of rotorRes.ranked) {
    const isDominated: boolean =
      other.material.cost_inr_per_kg <= p.material.cost_inr_per_kg &&
      other.ashby_index >= p.ashby_index &&
      (other.material.cost_inr_per_kg < p.material.cost_inr_per_kg ||
        other.ashby_index > p.ashby_index);
    if (isDominated) {
      throw new Error(
        `Pareto point ${p.material.id} dominated by ${other.material.id}`
      );
    }
  }
}

console.log("\n=== TEST 1: ROTOR ARM PRESET ===");
console.log(
  `Formula: ${rotorRes.ashby.formula_string} [${rotorRes.ashby.unit_string}] | Hash: #${rotorRes.audit_trace.input_hash}`
);
console.log(
  `Passing: ${rotorRes.passing.length} | Disqualified: ${rotorRes.disqualified.length} | Pareto: ${rotorRes.pareto_frontier.length}`
);
for (const r of rotorRes.ranked.slice(0, 3)) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsis_score.toFixed(4)} | Ashby=${r.ashby_index.toFixed(2)} | ₹${r.material.cost_inr_per_kg}/kg | Pareto=${r.is_pareto_optimal}`
  );
}

// ------------------------------------------------------------------
// TEST 2: Electronics Bay RF Non-Conductive Hard Gate
// ------------------------------------------------------------------
const elecRes = runMaterialPrediction(
  buildPresetRequest("electronics_bay"),
  catalog
);
assert.equal(elecRes.ok, true);
if (!elecRes.ok) throw new Error("Electronics bay prediction failed");

for (const m of elecRes.passing) {
  assert.equal(m.is_electrically_conductive, false);
  assert.notEqual(m.category, "Metals");
}
const cfrpAndMetals = catalog.filter(
  (m) => m.category === "Metals" || m.id.startsWith("cfrp_")
);
for (const m of cfrpAndMetals) {
  const dq = elecRes.disqualified.find((d) => d.material.id === m.id);
  assert.ok(dq, `Expected ${m.id} to be disqualified`);
  assert.ok(
    dq.structured_reasons.some((r) => r.rule === "require_non_conductive"),
    `Missing require_non_conductive reason for ${m.id}`
  );
}
console.log("\n=== TEST 2: ELECTRONICS BAY (RF NON-CONDUCTIVE GATE) ===");
console.log(
  `Passing: ${elecRes.passing.length} | Disqualified: ${elecRes.disqualified.length} (all ${cfrpAndMetals.length} CFRP & Metals blocked)`
);
console.log(
  `  #1 ${elecRes.ranked[0].material.name} | C_i=${elecRes.ranked[0].topsis_score.toFixed(4)} | RF-Safe=${!elecRes.ranked[0].material.is_electrically_conductive}`
);

// ------------------------------------------------------------------
// TEST 3: Custom Non-Preset Query (High-Temp Lightweight Bracket: σ_y / ρ, T >= 250°C)
// ------------------------------------------------------------------
const customBracketReq = buildCustomRequest({
  objective_label: "High-Temp Lightweight Bracket",
  ashby_formula: {
    numerator: "yield_strength_mpa",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Yield Strength (Bracket)",
  },
  hard_constraints: {
    min_service_temp_c: 250,
  },
  weights: {
    ashby: 0.5,
    cost: 0.2,
    thermal: 0.2,
    machinability: 0.1,
    strength: 0,
  },
});
const customRes = runMaterialPrediction(customBracketReq, catalog);
assert.equal(customRes.ok, true);
if (!customRes.ok) throw new Error("Custom bracket prediction failed");

assert.equal(customRes.ashby.formula_string, "M = σ_y / ρ");
assert.ok(customRes.passing.length >= 4);
for (const m of customRes.passing) {
  assert.ok(m.max_service_temp_c >= 250);
}
console.log("\n=== TEST 3: CUSTOM NON-PRESET QUERY (High-Temp Bracket: σ_y / ρ, T >= 250°C) ===");
console.log(
  `Formula: ${customRes.ashby.formula_string} [${customRes.ashby.unit_string}] | Passing: ${customRes.passing.length}`
);
for (const r of customRes.ranked.slice(0, 3)) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsis_score.toFixed(4)} | σ_y/ρ=${r.ashby_index.toFixed(1)} | Temp=${r.material.max_service_temp_c}°C | ₹${r.material.cost_inr_per_kg}/kg`
  );
}

// ------------------------------------------------------------------
// TEST 4: Edge Case — 0 Passing Materials + Relaxation Suggestions
// ------------------------------------------------------------------
const zeroRes = runMaterialPrediction(
  buildCustomRequest({
    objective_label: "Impossible Over-Constrained Query",
    hard_constraints: {
      max_cost_inr_per_kg: 500,
      min_service_temp_c: 250,
      require_non_conductive: true,
    },
  }),
  catalog
);
assert.equal(zeroRes.ok, true);
if (!zeroRes.ok) throw new Error("Zero survivor test failed");
assert.equal(zeroRes.passing.length, 0);
assert.equal(zeroRes.ranked.length, 0);
assert.ok(
  zeroRes.relaxation_suggestions.length >= 2,
  "Expected actionable relaxation suggestions when 0 materials pass"
);
console.log("\n=== TEST 4: EDGE CASE — 0 PASSING MATERIALS ===");
console.log(
  `Passing: 0 | Relaxation Suggestions: ${zeroRes.relaxation_suggestions.length}`
);
for (const s of zeroRes.relaxation_suggestions) {
  console.log(`  - [${s.label}] ${s.action_description}`);
}

// ------------------------------------------------------------------
// TEST 5: Edge Case — Exactly 1 Passing Material (C_i === 1.0, no NaN)
// ------------------------------------------------------------------
const singleRes = runMaterialPrediction(
  buildCustomRequest({
    objective_label: "High-Temp RF-Transparent Insulator (>=250°C)",
    hard_constraints: {
      min_service_temp_c: 250,
      require_non_conductive: true,
    },
  }),
  catalog
);
assert.equal(singleRes.ok, true);
if (!singleRes.ok) throw new Error("Single survivor test failed");
assert.equal(singleRes.passing.length, 1);
assert.equal(singleRes.ranked.length, 1);
assert.equal(singleRes.ranked[0].topsis_score, 1.0);
assert.equal(Number.isNaN(singleRes.ranked[0].topsis_score), false);
console.log("\n=== TEST 5: EDGE CASE — 1 PASSING MATERIAL ===");
console.log(
  `Sole survivor: ${singleRes.ranked[0].material.name} | C_i=${singleRes.ranked[0].topsis_score.toFixed(4)} | Pareto=${singleRes.ranked[0].is_pareto_optimal}`
);

// ------------------------------------------------------------------
// TEST 6: Edge Case — Identical-Column Zero-Variance TOPSIS & All-Zero Weights
// ------------------------------------------------------------------
const syntheticCatalog: MaterialRecord[] = [
  {
    ...catalog[0],
    id: "syn_a",
    name: "Synthetic Alloy A",
    cost_inr_per_kg: 1000,
    max_service_temp_c: 200,
    machinability_1_to_5: 3.0,
    yield_strength_mpa: 400,
    density_g_cm3: 2.0,
  },
  {
    ...catalog[0],
    id: "syn_b",
    name: "Synthetic Alloy B",
    cost_inr_per_kg: 1000, // identical cost
    max_service_temp_c: 200, // identical thermal
    machinability_1_to_5: 3.0, // identical machinability
    yield_strength_mpa: 800, // strictly higher Ashby
    density_g_cm3: 2.0,
  },
];

const zeroVarRes = runMaterialPrediction(
  buildCustomRequest({
    ashby_formula: {
      numerator: "yield_strength_mpa",
      numerator_exp: 1,
      denominator: "density_g_cm3",
      denominator_exp: 1,
    },
    weights: {
      ashby: 0,
      cost: 0,
      thermal: 0,
      machinability: 0,
      strength: 0,
    },
  }),
  syntheticCatalog
);
assert.equal(zeroVarRes.ok, true);
if (!zeroVarRes.ok) throw new Error("Zero variance test failed");

assert.equal(zeroVarRes.ranked[0].material.id, "syn_b");
assert.ok(zeroVarRes.ranked[0].topsis_score >= 0 && zeroVarRes.ranked[0].topsis_score <= 1);
assert.ok(zeroVarRes.audit_trace.zero_variance_columns.includes("cost"));
assert.ok(zeroVarRes.audit_trace.zero_variance_columns.includes("thermal"));
assert.ok(zeroVarRes.audit_trace.zero_variance_columns.includes("machinability"));
const wSum =
  zeroVarRes.audit_trace.normalized_weights.ashby +
  zeroVarRes.audit_trace.normalized_weights.cost +
  zeroVarRes.audit_trace.normalized_weights.thermal +
  zeroVarRes.audit_trace.normalized_weights.machinability +
  zeroVarRes.audit_trace.normalized_weights.strength;
assert.ok(Math.abs(wSum - 1.0) < 1e-9, "All-zero weights must auto-normalize to 1.0");
console.log("\n=== TEST 6: EDGE CASE — ZERO-VARIANCE COLUMNS & ALL-ZERO WEIGHTS ===");
console.log(
  `Zero-variance columns skipped: [${zeroVarRes.audit_trace.zero_variance_columns.join(", ")}] | Winner: ${zeroVarRes.ranked[0].material.name} (C_i=${zeroVarRes.ranked[0].topsis_score.toFixed(4)})`
);

// ------------------------------------------------------------------
// TEST 7: Structured Validation Error on Malformed Input (No Crash)
// ------------------------------------------------------------------
const badRes = runMaterialPrediction(
  {
    profile_id: "unknown_profile",
    ashby_formula: { numerator: "not_a_real_prop", numerator_exp: 0 },
    weights: { ashby: -5 },
  },
  catalog
);
assert.equal(badRes.ok, false);
if (!badRes.ok) {
  assert.ok(badRes.validation_errors.length >= 2);
  console.log("\n=== TEST 7: STRUCTURED VALIDATION ERROR ===");
  console.log(
    `Gracefully returned ${badRes.validation_errors.length} structured errors without crashing.`
  );
}

console.log("\nALL 7 ENGINE & EDGE-CASE TESTS PASSED.");
