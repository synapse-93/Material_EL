import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import {
  buildCustomRequest,
  buildPresetRequest,
  parseMaterialCatalog,
  profileToFeaGeometry,
  runClosedFormFea,
  runMaterialPrediction,
  scaleHex8Solution,
  solveHex8VoxelFea,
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
    objective_label: "Ultra-High-Temp RF-Transparent Ceramic (>=500°C)",
    hard_constraints: {
      min_service_temp_c: 500,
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

// ------------------------------------------------------------------
// TEST 8: "A wire for 230W charging cable" (Electrical Conductor)
// ------------------------------------------------------------------
const wireRes = runMaterialPrediction(
  buildCustomRequest({
    objective_label: "A wire for 230W charging cable",
    ashby_formula: { preset_id: "electrical_conductor" },
    hard_constraints: {
      min_electrical_conductivity_ms_m: 10,
      min_service_temp_c: 90,
    },
    weights: {
      ashby: 0.6,
      cost: 0.2,
      thermal: 0.1,
      machinability: 0.1,
      strength: 0,
    },
  }),
  catalog
);
if (!wireRes.ok) throw new Error("230W wire prediction failed");
assert.ok(
  wireRes.ranked[0].material.id.startsWith("cu_"),
  `Expected Copper #1 for 230W wire, got ${wireRes.ranked[0].material.name}`
);
const top3WireIds = wireRes.ranked.slice(0, 3).map((r) => r.material.id);
assert.ok(
  top3WireIds.includes("cu_c11000_etp") || top3WireIds.includes("cu_c10100_ofhc")
);
assert.ok(top3WireIds.includes("al_1350_h19"));
// Ensure CFRP & polymers are disqualified
for (const m of wireRes.passing) {
  assert.ok(m.electrical_conductivity_ms_m >= 10);
  assert.notEqual(m.category, "Composites");
  assert.notEqual(m.category, "Polymers");
}
console.log("\n=== TEST 8: 230W CHARGING CABLE CONDUCTOR ===");
for (const r of wireRes.ranked.slice(0, 3)) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsis_score.toFixed(4)} | σ_e=${r.material.electrical_conductivity_ms_m} MS/m | ₹${r.material.cost_inr_per_kg}/kg`
  );
}

// ------------------------------------------------------------------
// TEST 9: "Lightweight heatsink for 100W ESC" (Thermal Dissipation k / ρ)
// ------------------------------------------------------------------
const heatsinkRes = runMaterialPrediction(
  buildCustomRequest({
    objective_label: "Lightweight heatsink for 100W ESC",
    ashby_formula: { preset_id: "thermal_dissipation" },
    hard_constraints: {
      min_thermal_conductivity_w_mk: 80,
      min_service_temp_c: 100,
    },
    weights: {
      ashby: 0.55,
      cost: 0.2,
      thermal: 0.15,
      machinability: 0.1,
      strength: 0,
    },
  }),
  catalog
);
if (!heatsinkRes.ok) throw new Error("ESC heatsink prediction failed");
assert.equal(heatsinkRes.ranked[0].material.id, "al_1350_h19");
console.log("\n=== TEST 9: LIGHTWEIGHT HEATSINK FOR 100W ESC (k / ρ) ===");
for (const r of heatsinkRes.ranked.slice(0, 3)) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsis_score.toFixed(4)} | k/ρ=${r.ashby_index.toFixed(1)} | k=${r.material.thermal_conductivity_w_mk} W/m·K | ₹${r.material.cost_inr_per_kg}/kg`
  );
}

// ------------------------------------------------------------------
// TEST 10: Flexible High-Temp Cable Jacket / Insulation
// ------------------------------------------------------------------
const jacketRes = runMaterialPrediction(
  buildCustomRequest({
    objective_label: "Flexible cable jacket / wire insulation",
    ashby_formula: { preset_id: "thermal_lightweight" },
    hard_constraints: {
      require_non_conductive: true,
      min_ductility_pct: 40,
      min_service_temp_c: 90,
    },
    weights: {
      ashby: 0.4,
      cost: 0.25,
      thermal: 0.25,
      machinability: 0.1,
      strength: 0,
    },
  }),
  catalog
);
if (!jacketRes.ok) throw new Error("Cable jacket prediction failed");
const jacketIds = jacketRes.passing.map((m) => m.id);
assert.ok(jacketIds.includes("ptfe_teflon"));
assert.ok(jacketIds.includes("silicone_vmq"));
assert.ok(jacketIds.includes("xlpe_insulation"));
console.log("\n=== TEST 10: CABLE JACKET / INSULATION ===");
for (const r of jacketRes.ranked.slice(0, 3)) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsis_score.toFixed(4)} | T_max=${r.material.max_service_temp_c}°C | ε=${r.material.elongation_at_break_pct}% | ₹${r.material.cost_inr_per_kg}/kg`
  );
}

// ------------------------------------------------------------------
// TEST 11: FEA Exact Beam Math (Rotor Snap Preset — CFRP vs ABS @ 135 N)
// ------------------------------------------------------------------
const cfrpT700 = catalog.find((m) => m.id === "cfrp_ud_t700")!;
const absMat = catalog.find((m) => m.id === "abs_industrial")!;
const balsaMat = catalog.find((m) => m.id === "balsa_end_grain")!;
const ti64Mat = catalog.find((m) => m.id === "ti_6al_4v")!;
const cu11000 = catalog.find((m) => m.id === "cu_c11000_etp")!;
const al1350 = catalog.find((m) => m.id === "al_1350_h19")!;

const feaCfrp = runClosedFormFea({
  material: cfrpT700,
  geometry_mode: "rotor_arm",
  applied_load_n: 135,
  operating_temp_c: 25,
  wall_thickness_mm: 2.0,
});
const feaAbs = runClosedFormFea({
  material: absMat,
  geometry_mode: "rotor_arm",
  applied_load_n: 135,
  operating_temp_c: 25,
  wall_thickness_mm: 2.0,
});

const expectedI = (Math.PI / 64) * (22 ** 4 - 18 ** 4);
const expectedSigma = (135 * 240 * 11) / expectedI;
const expectedDeltaCfrp = (135 * 240 ** 3) / (3 * (125 * 1000) * expectedI);

assert.ok(Math.abs(feaCfrp.moment_of_inertia_mm4 - expectedI) < 1e-6);
assert.ok(Math.abs(feaCfrp.max_stress_mpa - expectedSigma) < 1e-6);
assert.ok(Math.abs(feaCfrp.max_deflection_mm - expectedDeltaCfrp) < 1e-6);
assert.equal(feaCfrp.failure_mode, "SAFE");
assert.ok(feaCfrp.fos > 5.0);
assert.equal(feaAbs.failure_mode, "DUCTILE_YIELD");
assert.ok(feaAbs.fos < 1.0);
assert.equal(feaCfrp.stress_strain_curve.length, 40);
console.log("\n=== TEST 11: FEA CLOSED-FORM BEAM MATH (Preset 01: Rotor Snap) ===");
console.log(
  `  CFRP T700S: I=${feaCfrp.moment_of_inertia_mm4.toFixed(1)}mm⁴, σ_max=${feaCfrp.max_stress_mpa.toFixed(1)}MPa, δ_max=${feaCfrp.max_deflection_mm.toFixed(2)}mm, FoS=${feaCfrp.fos.toFixed(2)}, Mode=${feaCfrp.failure_mode}`
);
console.log(
  `  ABS:        σ_max=${feaAbs.max_stress_mpa.toFixed(1)}MPa, FoS=${feaAbs.fos.toFixed(2)}, Burst=${feaAbs.burst_load_n.toFixed(1)}N, Mode=${feaAbs.failure_mode}`
);

// ------------------------------------------------------------------
// TEST 12: FEA Brittle Fracture Trigger (elongation < 5%, FoS < 1.0)
// ------------------------------------------------------------------
const feaBalsa = runClosedFormFea({
  material: balsaMat,
  geometry_mode: "rotor_arm",
  applied_load_n: 80,
  operating_temp_c: 25,
  wall_thickness_mm: 2.0,
});
assert.equal(feaBalsa.failure_mode, "BRITTLE_FRACTURE");
assert.ok(feaBalsa.fos < 1.0);
console.log("\n=== TEST 12: FEA BRITTLE FRACTURE TRIGGER ===");
console.log(
  `  Balsa @ 80N: σ_max=${feaBalsa.max_stress_mpa.toFixed(1)}MPa vs σ_y=${balsaMat.yield_strength_mpa}MPa, ε=${balsaMat.elongation_at_break_pct}% -> ${feaBalsa.failure_mode}`
);

// ------------------------------------------------------------------
// TEST 13: FEA Thermal Softening Trigger (Preset 02: Thermal Fail @ 185 °C)
// ------------------------------------------------------------------
const feaTiHot = runClosedFormFea({
  material: ti64Mat,
  geometry_mode: "motor_mount",
  applied_load_n: 70,
  operating_temp_c: 185,
  wall_thickness_mm: 3.0,
});
const feaCfrpHot = runClosedFormFea({
  material: cfrpT700,
  geometry_mode: "motor_mount",
  applied_load_n: 70,
  operating_temp_c: 185,
  wall_thickness_mm: 3.0,
});
assert.equal(feaTiHot.failure_mode, "SAFE");
assert.equal(feaCfrpHot.failure_mode, "THERMAL_SOFTENING");
console.log("\n=== TEST 13: FEA THERMAL SOFTENING (Preset 02: 185 °C Motor Mount) ===");
console.log(
  `  Ti-6Al-4V (T_max=${ti64Mat.max_service_temp_c}°C): FoS=${feaTiHot.fos.toFixed(2)} -> ${feaTiHot.failure_mode}`
);
console.log(
  `  CFRP T700 (T_max=${cfrpT700.max_service_temp_c}°C): E_eff=${feaCfrpHot.effective_modulus_gpa.toFixed(1)}GPa -> ${feaCfrpHot.failure_mode}`
);

// ------------------------------------------------------------------
// TEST 14: FEA 230W Cable Joule Loss vs Mass (Preset 05: Copper vs Al 1350)
// ------------------------------------------------------------------
const feaCuWire = runClosedFormFea({
  material: cu11000,
  geometry_mode: "electrical_conductor",
  applied_load_n: 35,
  operating_temp_c: 65,
  wall_thickness_mm: 2.5,
});
const feaAlWire = runClosedFormFea({
  material: al1350,
  geometry_mode: "electrical_conductor",
  applied_load_n: 35,
  operating_temp_c: 65,
  wall_thickness_mm: 2.5,
});
const feaCfrpWire = runClosedFormFea({
  material: cfrpT700,
  geometry_mode: "electrical_conductor",
  applied_load_n: 35,
  operating_temp_c: 65,
  wall_thickness_mm: 2.5,
});
assert.ok(feaCuWire.electrical && feaAlWire.electrical && feaCfrpWire.electrical);
assert.ok(
  feaCuWire.electrical.joule_loss_w < feaAlWire.electrical.joule_loss_w,
  "Copper C11000 must beat Al 1350 on Joule power loss"
);
assert.ok(
  feaAlWire.mass_g < feaCuWire.mass_g,
  "Aluminum 1350 must beat Copper C11000 on mass"
);
assert.equal(feaCuWire.failure_mode, "SAFE");
assert.equal(feaAlWire.failure_mode, "SAFE");
assert.equal(feaCfrpWire.failure_mode, "THERMAL_SOFTENING");
console.log("\n=== TEST 14: FEA 230W CABLE JOULE LOSS & MASS (Preset 05) ===");
console.log(
  `  Copper C11000: R=${(feaCuWire.electrical.resistance_ohm * 1000).toFixed(2)}mΩ, P_loss=${feaCuWire.electrical.joule_loss_w.toFixed(2)}W/m, Mass=${feaCuWire.mass_g.toFixed(1)}g/m, Mode=${feaCuWire.failure_mode}`
);
console.log(
  `  Al 1350-H19:   R=${(feaAlWire.electrical.resistance_ohm * 1000).toFixed(2)}mΩ, P_loss=${feaAlWire.electrical.joule_loss_w.toFixed(2)}W/m, Mass=${feaAlWire.mass_g.toFixed(1)}g/m, Mode=${feaAlWire.failure_mode}`
);
console.log(
  `  CFRP T700S:    R=${feaCfrpWire.electrical.resistance_ohm.toFixed(2)}Ω, P_loss=${feaCfrpWire.electrical.joule_loss_w.toFixed(1)}W/m -> ${feaCfrpWire.failure_mode}`
);

// ------------------------------------------------------------------
// TEST 15: 3D Hex8 Voxel FEA Cantilever Beam Benchmark vs Euler-Bernoulli
// ------------------------------------------------------------------
function makeBoxTriangles(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number
): number[] {
  const v = [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
  const faces = [
    [0, 2, 1], [0, 3, 2], // -Z
    [4, 5, 6], [4, 6, 7], // +Z
    [0, 1, 5], [0, 5, 4], // -Y
    [2, 3, 7], [2, 7, 6], // +Y
    [0, 4, 7], [0, 7, 3], // -X
    [1, 2, 6], [1, 6, 5], // +X
  ];
  const out: number[] = [];
  for (const [a, b, c] of faces) {
    out.push(...v[a], ...v[b], ...v[c]);
  }
  return out;
}

const benchL = 160;
const benchB = 26;
const benchH = 26;
const benchF = 500;
const al6061 = catalog.find((m) => m.id === "al_6061_t6")!;
const boxTris = new Float32Array(
  makeBoxTriangles(
    -benchL / 2,
    benchL / 2,
    -benchH / 2,
    benchH / 2,
    -benchB / 2,
    benchB / 2
  )
);

const hexSol = solveHex8VoxelFea({
  triangles: boxTris,
  surfacePositions: boxTris,
  resolution: 24,
  youngsModulusMpa: al6061.youngs_modulus_gpa * 1000,
  poissonRatio: al6061.poisson_ratio,
  refLoadN: benchF,
  boundaryConditions: {
    supportPreset: "min_x",
    loadDirection: "-Y",
    fixedPoint: null,
    loadPoint: null,
  },
  meshVolumeCm3: (benchL * benchB * benchH) / 1000,
});

const benchI = (benchB * benchH ** 3) / 12;
const analDispMm =
  (benchF * benchL ** 3) / (3 * (al6061.youngs_modulus_gpa * 1000) * benchI);
const analStressMpa = (benchF * benchL * (benchH / 2)) / benchI;
const dispRatio = hexSol.maxDispRefMm / analDispMm;
const stressRatio = hexSol.maxVonMisesRefMpa / analStressMpa;

assert.ok(hexSol.elementCount >= 200, "Benchmark mesh must have >= 200 Hex8 elements");
assert.ok(Number.isFinite(hexSol.maxDispRefMm) && hexSol.maxDispRefMm > 0);
assert.ok(Number.isFinite(hexSol.maxVonMisesRefMpa) && hexSol.maxVonMisesRefMpa > 0);
assert.ok(
  dispRatio > 0.55 && dispRatio < 1.35,
  `Hex8 tip deflection ratio out of physically valid range: ${dispRatio.toFixed(3)}`
);
assert.ok(
  stressRatio > 0.55 && stressRatio < 1.5,
  `Hex8 Von Mises stress ratio out of physically valid range: ${stressRatio.toFixed(3)}`
);

const scaledEval = scaleHex8Solution(hexSol, al6061, benchF, 25);
assert.equal(scaledEval.failureMode, "SAFE");
assert.ok(scaledEval.fos > 1.0);

console.log("\n=== TEST 15: 3D HEX8 VOXEL FEA CANTILEVER BENCHMARK (Al 6061-T6) ===");
console.log(
  `  Elements: ${hexSol.elementCount} (${hexSol.nodeCount} nodes) | Solve Time: ${hexSol.solveTimeMs} ms | PCG iters: ${hexSol.iterations} (res=${hexSol.residual.toExponential(2)})`
);
console.log(
  `  Tip Deflection: Analytical=${analDispMm.toFixed(3)} mm vs Hex8 FEA=${hexSol.maxDispRefMm.toFixed(3)} mm (ratio=${dispRatio.toFixed(2)})`
);
console.log(
  `  Peak Stress:    Analytical=${analStressMpa.toFixed(2)} MPa vs Hex8 Von Mises=${hexSol.maxVonMisesRefMpa.toFixed(2)} MPa (ratio=${stressRatio.toFixed(2)})`
);

// ------------------------------------------------------------------
// TEST 16: Disconnected Floating STL Debris Cleanup (No Singular PCG)
// ------------------------------------------------------------------
const strayIsland = makeBoxTriangles(260, 290, 40, 70, 0, 30);
const dirtyTris = new Float32Array(boxTris.length + strayIsland.length);
dirtyTris.set(boxTris, 0);
dirtyTris.set(strayIsland, boxTris.length);

const dirtySol = solveHex8VoxelFea({
  triangles: dirtyTris,
  surfacePositions: dirtyTris,
  resolution: 18,
  youngsModulusMpa: 70000,
  poissonRatio: 0.33,
  refLoadN: 200,
  boundaryConditions: {
    supportPreset: "min_x",
    loadDirection: "-Y",
    fixedPoint: null,
    loadPoint: null,
  },
});
assert.ok(
  dirtySol.droppedDisconnectedVoxels > 0,
  "Disconnected floating STL debris must be removed by largest-component filter"
);
assert.ok(Number.isFinite(dirtySol.maxDispRefMm) && dirtySol.maxDispRefMm > 0);
console.log("\n=== TEST 16: DISCONNECTED STL DEBRIS CLEANUP ===");
console.log(
  `  Dropped ${dirtySol.droppedDisconnectedVoxels} floating voxels | Kept ${dirtySol.elementCount} connected elements | Converged=${dirtySol.converged} in ${dirtySol.solveTimeMs} ms`
);

// ------------------------------------------------------------------
// TEST 17: Pressurized Water Pipe Geometry & Rigid PVC Verification
// ------------------------------------------------------------------
const pvcMat = catalog.find((m) => m.id === "pvc_sch40_rigid");
assert.ok(pvcMat, "PVC Schedule 40 (Rigid) must be in verified catalog");
assert.equal(
  profileToFeaGeometry("custom", "yield_strength_mpa", "pressurized_pipe"),
  "pressurized_pipe"
);
assert.equal(
  profileToFeaGeometry("custom", "yield_strength_mpa"),
  "astm_dogbone"
);
const pipeFea = runClosedFormFea({
  material: pvcMat,
  geometry_mode: "pressurized_pipe",
  applied_load_n: 500,
  operating_temp_c: 40,
  wall_thickness_mm: 3.5,
});
assert.ok(Number.isFinite(pipeFea.max_stress_mpa) && pipeFea.max_stress_mpa > 0);
console.log("\n=== TEST 17: PRESSURIZED PIPE & ASTM FALLBACK ===");
console.log(
  `  PVC Schedule 40 Pipe @ 50 bar: σ_v=${pipeFea.max_stress_mpa.toFixed(1)} MPa, FoS=${pipeFea.fos.toFixed(2)}, Mode=${pipeFea.failure_mode}`
);

console.log("\nALL 17 ENGINE, HEX8 VOXEL FEA & EDGE-CASE TESTS PASSED.");
