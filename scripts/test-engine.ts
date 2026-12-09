import assert from "node:assert/strict";
import materialsJson from "../src/data/materials.json";
import componentsJson from "../src/data/components.json";
import {
  computeAshbyIndex,
  evaluateMaterials,
  type Material,
  type UAVComponentProfile,
} from "../src/engine";

const materials = materialsJson as Material[];
const components = componentsJson as UAVComponentProfile[];

function getComponent(id: UAVComponentProfile["id"]): UAVComponentProfile {
  const c = components.find((item) => item.id === id);
  assert.ok(c, `Missing component profile: ${id}`);
  return c;
}

// 1. Dataset Schema Verification
assert.ok(
  materials.length >= 35 && materials.length <= 50,
  `Expected 35-50 materials, found ${materials.length}`
);
for (const m of materials) {
  assert.ok(m.id && m.name && m.category && m.source_ref);
  assert.ok(m.density_g_cm3 > 0);
  assert.ok(m.youngs_modulus_gpa > 0);
  assert.ok(m.yield_strength_mpa > 0);
  assert.ok(m.elongation_at_break_pct > 0);
  assert.ok(m.fracture_toughness_mpa_m05 > 0);
  assert.ok(m.max_service_temp_c > 0);
  assert.ok(m.melting_or_tg_c > 0);
  assert.equal(typeof m.is_electrically_conductive, "boolean");
  assert.ok(m.cost_per_kg_inr > 0);
  assert.ok(m.processes.length > 0);
  assert.ok(m.machinability_rating >= 1 && m.machinability_rating <= 5);
  assert.ok(m.known_pitfalls.length >= 2 && m.known_pitfalls.length <= 3);
  assert.ok(m.uav_use_cases.length > 0);
}
console.log(`[PASS] Dataset verified: ${materials.length} UAV materials across 4 families.`);

// 2. Test 1: Rotor Arm — CFRP #1 with Al 7075 / G10 as viable trade-offs
const rotorArm = getComponent("rotor_arm");
const rotorResult = evaluateMaterials(materials, rotorArm);

assert.ok(
  rotorResult.overallTop3[0].material.id.startsWith("cfrp_"),
  `Expected CFRP #1 for rotor_arm, got ${rotorResult.overallTop3[0].material.name}`
);

const al7075Rank = rotorResult.ranked.find((r) => r.material.id === "al_7075_t6");
const g10Rank = rotorResult.ranked.find((r) => r.material.id === "g10_fr4");
assert.ok(al7075Rank, "Expected Aluminum 7075-T6 to pass as rotor_arm trade-off");
assert.ok(g10Rank, "Expected G10 / FR-4 to pass as rotor_arm cost/RF trade-off");

// Verify Pareto optimality invariant
for (const p of rotorResult.paretoFrontier) {
  assert.equal(p.isParetoOptimal, true);
  for (const other of rotorResult.ranked) {
    const dominated =
      other.material.cost_per_kg_inr <= p.material.cost_per_kg_inr &&
      other.ashbyIndex >= p.ashbyIndex &&
      (other.material.cost_per_kg_inr < p.material.cost_per_kg_inr ||
        other.ashbyIndex > p.ashbyIndex);
    assert.equal(dominated, false, `Pareto member ${p.material.id} dominated by ${other.material.id}`);
  }
}

console.log("\n=== TEST 1: ROTOR ARM (beam_stiffness: E^0.5 / ρ) ===");
console.log(
  `Passed: ${rotorResult.passed.length} | Disqualified: ${rotorResult.disqualified.length} | Pareto Frontier: ${rotorResult.paretoFrontier.length}`
);
console.log("Overall Top 3 (TOPSIS Winners):");
for (const r of rotorResult.overallTop3) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsisScore.toFixed(4)} | Ashby=${r.ashbyIndex.toFixed(3)} ${rotorArm.ashby_unit} | ₹${r.material.cost_per_kg_inr}/kg | Pareto=${r.isParetoOptimal}`
  );
}
console.log("Key Trade-Off Candidates (Cost / Machinability / RF):");
console.log(
  `  #${al7075Rank.rank} ${al7075Rank.material.name} | C_i=${al7075Rank.topsisScore.toFixed(4)} | Ashby=${al7075Rank.ashbyIndex.toFixed(3)} | ₹${al7075Rank.material.cost_per_kg_inr}/kg | Machinability=${al7075Rank.material.machinability_rating}/5`
);
console.log(
  `  #${g10Rank.rank} ${g10Rank.material.name} | C_i=${g10Rank.topsisScore.toFixed(4)} | Ashby=${g10Rank.ashbyIndex.toFixed(3)} | ₹${g10Rank.material.cost_per_kg_inr}/kg | Non-Conductive=${!g10Rank.material.is_electrically_conductive}`
);
console.log("Independent Category Top 1 Leaders:");
console.log(
  `  Stress Limit:       ${rotorResult.categoryTop3.stressLimit.entries[0].materialName} (${rotorResult.categoryTop3.stressLimit.entries[0].metricDisplay})`
);
console.log(
  `  Ductility / Impact: ${rotorResult.categoryTop3.ductilityImpact.entries[0].materialName} (${rotorResult.categoryTop3.ductilityImpact.entries[0].metricDisplay})`
);
console.log(
  `  Stiffness/Weight:   ${rotorResult.categoryTop3.stiffnessToWeight.entries[0].materialName} (${rotorResult.categoryTop3.stiffnessToWeight.entries[0].metricDisplay})`
);
console.log(
  `  Thermal Limit:      ${rotorResult.categoryTop3.thermalLimit.entries[0].materialName} (${rotorResult.categoryTop3.thermalLimit.entries[0].metricDisplay})`
);

// 3. Test 2: Electronics Bay — Disqualifies CFRP and ALL Metals with explicit reasons
const electronicsBay = getComponent("electronics_bay");
const elecResult = evaluateMaterials(materials, electronicsBay);

assert.equal(electronicsBay.default_hard_constraints.require_non_conductive, true);
for (const m of elecResult.passed) {
  assert.equal(
    m.is_electrically_conductive,
    false,
    `Conductive material ${m.id} passed electronics_bay!`
  );
  assert.notEqual(
    m.category,
    "Metals",
    `Metal ${m.id} unexpectedly passed electronics_bay!`
  );
}

const allMetalsAndCfrp = materials.filter(
  (m) => m.category === "Metals" || m.id.startsWith("cfrp_")
);
assert.ok(allMetalsAndCfrp.length >= 15);
for (const m of allMetalsAndCfrp) {
  const dq = elecResult.disqualified.find((d) => d.material.id === m.id);
  assert.ok(dq, `Expected ${m.id} to be disqualified for electronics_bay`);
  assert.ok(
    dq.reasons.some((r) => /conductive/i.test(r) && /rf|gnss/i.test(r)),
    `Missing conductivity/RF reason for ${m.id}: ${dq.reasons.join(" | ")}`
  );
}

console.log("\n=== TEST 2: ELECTRONICS BAY (plate_stiffness + RF Transparency) ===");
console.log(
  `Passed: ${elecResult.passed.length} | Disqualified: ${elecResult.disqualified.length} (including all ${allMetalsAndCfrp.length} CFRP & Metal entries)`
);
console.log("Sample Disqualifications:");
for (const id of ["cfrp_ud_as4", "cfrp_qi_t300", "al_7075_t6", "al_6061_t6", "ti_6al_4v"]) {
  const dq = elecResult.disqualified.find((d) => d.material.id === id)!;
  console.log(`  [X] ${dq.material.name} -> ${dq.reasons[0]}`);
}
console.log("Overall Top 3 RF-Safe Winners:");
for (const r of elecResult.overallTop3) {
  console.log(
    `  #${r.rank} ${r.material.name} | C_i=${r.topsisScore.toFixed(4)} | Ashby=${r.ashbyIndex.toFixed(3)} ${electronicsBay.ashby_unit} | ₹${r.material.cost_per_kg_inr}/kg | Pareto=${r.isParetoOptimal}`
  );
}

// 4. Sanity Check: Ashby exact math & remaining components
const sample = materials.find((m) => m.id === "al_6061_t6")!;
assert.ok(
  Math.abs(
    computeAshbyIndex(sample, "beam_stiffness") -
      Math.sqrt(sample.youngs_modulus_gpa) / sample.density_g_cm3
  ) < 1e-12
);
assert.ok(
  Math.abs(
    computeAshbyIndex(sample, "specific_strength") -
      sample.yield_strength_mpa / sample.density_g_cm3
  ) < 1e-12
);

for (const id of ["fuselage_frame", "landing_skid", "motor_mount"] as const) {
  const comp = getComponent(id);
  const res = evaluateMaterials(materials, comp);
  assert.ok(res.overallTop3.length === 3);
  console.log(
    `\n[PASS] ${id} (${comp.ashby_mode}): #1 = ${res.overallTop3[0].material.name} (C_i=${res.overallTop3[0].topsisScore.toFixed(4)})`
  );
}

console.log("\nALL UNIT TESTS PASSED.");
