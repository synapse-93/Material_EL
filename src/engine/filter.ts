import type {
  DisqualificationReason,
  DisqualifiedMaterial,
  FilterGateResult,
  HardConstraints,
  MaterialRecord,
  RelaxationSuggestion,
} from "./schema";

function evaluateSingleMaterial(
  material: MaterialRecord,
  constraints: HardConstraints
): DisqualificationReason[] {
  const failures: DisqualificationReason[] = [];

  if (
    constraints.require_non_conductive === true &&
    material.is_electrically_conductive
  ) {
    failures.push({
      rule: "require_non_conductive",
      tag: "CONDUCTIVITY / RF",
      detail:
        "Electrically conductive — blocks/attenuates GNSS, RC, and telemetry RF signals and risks shorting avionics.",
    });
  }

  if (
    constraints.max_cost_inr_per_kg !== undefined &&
    material.cost_inr_per_kg > constraints.max_cost_inr_per_kg
  ) {
    const delta = material.cost_inr_per_kg - constraints.max_cost_inr_per_kg;
    failures.push({
      rule: "max_cost_inr_per_kg",
      tag: "COST",
      detail: `Unit cost ₹${material.cost_inr_per_kg.toLocaleString("en-IN")}/kg exceeds ceiling ₹${constraints.max_cost_inr_per_kg.toLocaleString("en-IN")}/kg (+₹${delta.toLocaleString("en-IN")}/kg over).`,
    });
  }

  if (
    constraints.min_service_temp_c !== undefined &&
    material.max_service_temp_c < constraints.min_service_temp_c
  ) {
    const delta = constraints.min_service_temp_c - material.max_service_temp_c;
    failures.push({
      rule: "min_service_temp_c",
      tag: "THERMAL",
      detail: `Max service temperature ${material.max_service_temp_c} °C < required ${constraints.min_service_temp_c} °C (−${delta} °C deficit).`,
    });
  }

  if (
    constraints.min_yield_strength_mpa !== undefined &&
    material.yield_strength_mpa < constraints.min_yield_strength_mpa
  ) {
    const delta = Number(
      (constraints.min_yield_strength_mpa - material.yield_strength_mpa).toFixed(1)
    );
    failures.push({
      rule: "min_yield_strength_mpa",
      tag: "STRENGTH",
      detail: `Yield strength ${material.yield_strength_mpa} MPa < required ${constraints.min_yield_strength_mpa} MPa (−${delta} MPa deficit).`,
    });
  }

  if (
    constraints.min_youngs_modulus_gpa !== undefined &&
    material.youngs_modulus_gpa < constraints.min_youngs_modulus_gpa
  ) {
    failures.push({
      rule: "min_youngs_modulus_gpa",
      tag: "STIFFNESS",
      detail: `Young's modulus ${material.youngs_modulus_gpa} GPa < required minimum ${constraints.min_youngs_modulus_gpa} GPa.`,
    });
  }

  if (
    constraints.min_ductility_pct !== undefined &&
    material.elongation_at_break_pct < constraints.min_ductility_pct
  ) {
    failures.push({
      rule: "min_ductility_pct",
      tag: "DUCTILITY",
      detail: `Elongation at break ${material.elongation_at_break_pct}% < required minimum ${constraints.min_ductility_pct}%.`,
    });
  }

  if (
    constraints.min_fracture_toughness_mpa_m05 !== undefined &&
    material.fracture_toughness_mpa_m05 <
      constraints.min_fracture_toughness_mpa_m05
  ) {
    failures.push({
      rule: "min_fracture_toughness_mpa_m05",
      tag: "TOUGHNESS",
      detail: `Fracture toughness ${material.fracture_toughness_mpa_m05} MPa·m^0.5 < required minimum ${constraints.min_fracture_toughness_mpa_m05} MPa·m^0.5.`,
    });
  }

  if (
    constraints.max_density_g_cm3 !== undefined &&
    material.density_g_cm3 > constraints.max_density_g_cm3
  ) {
    failures.push({
      rule: "max_density_g_cm3",
      tag: "DENSITY",
      detail: `Density ${material.density_g_cm3} g/cm³ exceeds maximum limit ${constraints.max_density_g_cm3} g/cm³.`,
    });
  }

  if (
    constraints.min_machinability_1_to_5 !== undefined &&
    material.machinability_1_to_5 < constraints.min_machinability_1_to_5
  ) {
    failures.push({
      rule: "min_machinability_1_to_5",
      tag: "MACHINABILITY",
      detail: `Machinability ${material.machinability_1_to_5}/5 < required minimum ${constraints.min_machinability_1_to_5}/5.`,
    });
  }

  if (
    constraints.min_electrical_conductivity_ms_m !== undefined &&
    material.electrical_conductivity_ms_m <
      constraints.min_electrical_conductivity_ms_m
  ) {
    const delta = Number(
      (
        constraints.min_electrical_conductivity_ms_m -
        material.electrical_conductivity_ms_m
      ).toFixed(2)
    );
    failures.push({
      rule: "min_electrical_conductivity_ms_m",
      tag: "CONDUCTIVITY",
      detail: `Electrical conductivity ${material.electrical_conductivity_ms_m} MS/m < required ${constraints.min_electrical_conductivity_ms_m} MS/m (−${delta} MS/m deficit).`,
    });
  }

  if (
    constraints.min_thermal_conductivity_w_mk !== undefined &&
    material.thermal_conductivity_w_mk <
      constraints.min_thermal_conductivity_w_mk
  ) {
    const delta = Number(
      (
        constraints.min_thermal_conductivity_w_mk -
        material.thermal_conductivity_w_mk
      ).toFixed(1)
    );
    failures.push({
      rule: "min_thermal_conductivity_w_mk",
      tag: "THERMAL COND.",
      detail: `Thermal conductivity ${material.thermal_conductivity_w_mk} W/m·K < required ${constraints.min_thermal_conductivity_w_mk} W/m·K (−${delta} W/m·K deficit).`,
    });
  }

  if (
    constraints.required_processes !== undefined &&
    constraints.required_processes.length > 0
  ) {
    const wanted = constraints.required_processes.map((p) =>
      p.trim().toLowerCase()
    );
    const matchesAny = material.processes.some((proc) => {
      const lp = proc.toLowerCase();
      return wanted.some((w) => lp.includes(w) || w.includes(lp));
    });
    if (!matchesAny) {
      failures.push({
        rule: "required_processes",
        tag: "PROCESS",
        detail: `Does not support required process (${constraints.required_processes.join(", ")}); supports: ${material.processes.join(", ")}.`,
      });
    }
  }

  if (
    constraints.allowed_categories !== undefined &&
    constraints.allowed_categories.length > 0 &&
    !constraints.allowed_categories.includes(material.category)
  ) {
    failures.push({
      rule: "allowed_categories",
      tag: "FAMILY",
      detail: `Material family "${material.category}" is excluded (allowed: ${constraints.allowed_categories.join(", ")}).`,
    });
  }

  return failures;
}

const RULE_LABELS: Record<keyof HardConstraints, string> = {
  require_non_conductive: "Non-Conductive (RF-Safe)",
  max_cost_inr_per_kg: "Max Unit Cost (₹/kg)",
  min_service_temp_c: "Min Service Temp (°C)",
  min_yield_strength_mpa: "Min Yield Strength (MPa)",
  min_youngs_modulus_gpa: "Min Modulus (GPa)",
  min_ductility_pct: "Min Ductility (%)",
  min_fracture_toughness_mpa_m05: "Min Toughness (MPa·m^0.5)",
  max_density_g_cm3: "Max Density (g/cm³)",
  min_machinability_1_to_5: "Min Machinability (/5)",
  min_electrical_conductivity_ms_m: "Min Elec Conductivity (MS/m)",
  min_thermal_conductivity_w_mk: "Min Thermal Cond. (W/m·K)",
  required_processes: "Process Filter",
  allowed_categories: "Allowed Families",
};

function buildRelaxationSuggestions(
  catalog: readonly MaterialRecord[],
  disqualified: readonly DisqualifiedMaterial[],
  constraints: HardConstraints
): RelaxationSuggestion[] {
  const activeKeys = (Object.keys(constraints) as Array<keyof HardConstraints>).filter(
    (key) => {
      const val = constraints[key];
      if (val === undefined || val === false) return false;
      if (Array.isArray(val) && val.length === 0) return false;
      return true;
    }
  );

  const suggestions: RelaxationSuggestion[] = [];

  for (const key of activeKeys) {
    const eliminatedCount = disqualified.filter((d) =>
      d.structured_reasons.some((r) => r.rule === key)
    ).length;

    if (eliminatedCount === 0) continue;

    // Simulate clearing ONLY this single constraint
    const relaxedConstraints: HardConstraints = { ...constraints };
    if (key === "require_non_conductive") {
      relaxedConstraints.require_non_conductive = false;
    } else {
      delete relaxedConstraints[key];
    }

    const newlyPassing = catalog.filter(
      (m) => evaluateSingleMaterial(m, relaxedConstraints).length === 0
    );
    const soleBlockerCount = newlyPassing.length;

    let suggestedPatch: Partial<HardConstraints> =
      key === "require_non_conductive"
        ? { require_non_conductive: false }
        : { [key]: undefined };

    let actionDescription =
      soleBlockerCount > 0
        ? `Clear ${RULE_LABELS[key]} to immediately unlock ${soleBlockerCount} feasible material${soleBlockerCount === 1 ? "" : "s"} (${eliminatedCount} eliminated overall).`
        : `Relax ${RULE_LABELS[key]} (blocked ${eliminatedCount} of ${catalog.length} catalog materials).`;

    // For numeric bounds with sole-blocker survivors, target a threshold unlocking >=3 candidates (or all available if <3)
    if (soleBlockerCount > 0) {
      const targetIdx = Math.min(2, newlyPassing.length - 1);
      if (key === "max_cost_inr_per_kg") {
        const sortedCosts = [...newlyPassing]
          .map((m) => m.cost_inr_per_kg)
          .sort((a, b) => a - b);
        const cap = Math.ceil(sortedCosts[targetIdx] / 100) * 100;
        const unlocked = newlyPassing.filter(
          (m) => m.cost_inr_per_kg <= cap
        ).length;
        suggestedPatch = { max_cost_inr_per_kg: cap };
        actionDescription = `Raise Max Cost cap to ₹${cap.toLocaleString("en-IN")}/kg to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      } else if (key === "min_service_temp_c") {
        const sortedTemps = [...newlyPassing]
          .map((m) => m.max_service_temp_c)
          .sort((a, b) => b - a);
        const floor = sortedTemps[targetIdx];
        const unlocked = newlyPassing.filter(
          (m) => m.max_service_temp_c >= floor
        ).length;
        suggestedPatch = { min_service_temp_c: floor };
        actionDescription = `Lower Min Service Temp to ${floor} °C to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      } else if (key === "min_yield_strength_mpa") {
        const sortedYields = [...newlyPassing]
          .map((m) => m.yield_strength_mpa)
          .sort((a, b) => b - a);
        const floor = Math.floor(sortedYields[targetIdx]);
        const unlocked = newlyPassing.filter(
          (m) => m.yield_strength_mpa >= floor
        ).length;
        suggestedPatch = { min_yield_strength_mpa: floor };
        actionDescription = `Lower Min Yield Strength to ${floor} MPa to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      } else if (key === "max_density_g_cm3") {
        const sortedRho = [...newlyPassing]
          .map((m) => m.density_g_cm3)
          .sort((a, b) => a - b);
        const cap = Number((sortedRho[targetIdx] + 0.05).toFixed(2));
        const unlocked = newlyPassing.filter(
          (m) => m.density_g_cm3 <= cap
        ).length;
        suggestedPatch = { max_density_g_cm3: cap };
        actionDescription = `Raise Max Density limit to ${cap} g/cm³ to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      } else if (key === "min_electrical_conductivity_ms_m") {
        const sortedEc = [...newlyPassing]
          .map((m) => m.electrical_conductivity_ms_m)
          .sort((a, b) => b - a);
        const floor = Number(sortedEc[targetIdx].toFixed(2));
        const unlocked = newlyPassing.filter(
          (m) => m.electrical_conductivity_ms_m >= floor
        ).length;
        suggestedPatch = { min_electrical_conductivity_ms_m: floor };
        actionDescription = `Lower Min Electrical Conductivity to ${floor} MS/m to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      } else if (key === "min_thermal_conductivity_w_mk") {
        const sortedTc = [...newlyPassing]
          .map((m) => m.thermal_conductivity_w_mk)
          .sort((a, b) => b - a);
        const floor = Number(sortedTc[targetIdx].toFixed(1));
        const unlocked = newlyPassing.filter(
          (m) => m.thermal_conductivity_w_mk >= floor
        ).length;
        suggestedPatch = { min_thermal_conductivity_w_mk: floor };
        actionDescription = `Lower Min Thermal Conductivity to ${floor} W/m·K to unlock ${unlocked} candidate${unlocked === 1 ? "" : "s"}.`;
      }
    }

    suggestions.push({
      constraint_key: key,
      label: RULE_LABELS[key],
      eliminated_count: eliminatedCount,
      sole_blocker_count: soleBlockerCount,
      suggested_patch: suggestedPatch,
      action_description: actionDescription,
    });
  }

  suggestions.sort((a, b) => {
    if (b.sole_blocker_count !== a.sole_blocker_count) {
      return b.sole_blocker_count - a.sole_blocker_count;
    }
    return b.eliminated_count - a.eliminated_count;
  });

  return suggestions;
}

/**
 * Pure deterministic Hard Constraint Gate.
 * Computes exhaustive per-material rejection diagnostics and, when zero
 * materials survive, returns ranked single-constraint relaxation suggestions.
 */
export function filterMaterials(
  catalog: readonly MaterialRecord[],
  constraints: HardConstraints
): FilterGateResult {
  const passing: MaterialRecord[] = [];
  const disqualified: DisqualifiedMaterial[] = [];

  for (const material of catalog) {
    const structuredReasons = evaluateSingleMaterial(material, constraints);
    if (structuredReasons.length === 0) {
      passing.push(material);
    } else {
      disqualified.push({
        material,
        reasons: structuredReasons.map((r) => r.detail),
        structured_reasons: structuredReasons,
      });
    }
  }

  const relaxation_suggestions =
    passing.length === 0
      ? buildRelaxationSuggestions(catalog, disqualified, constraints)
      : [];

  return {
    passing,
    disqualified,
    relaxation_suggestions,
  };
}

export function summarizeActiveConstraints(
  constraints: HardConstraints
): string[] {
  const items: string[] = [];
  if (constraints.require_non_conductive) {
    items.push("Non-Conductive Required");
  }
  if (constraints.max_cost_inr_per_kg !== undefined) {
    items.push(
      `Cost ≤ ₹${constraints.max_cost_inr_per_kg.toLocaleString("en-IN")}/kg`
    );
  }
  if (constraints.min_service_temp_c !== undefined) {
    items.push(`Service Temp ≥ ${constraints.min_service_temp_c} °C`);
  }
  if (constraints.min_yield_strength_mpa !== undefined) {
    items.push(`Yield ≥ ${constraints.min_yield_strength_mpa} MPa`);
  }
  if (constraints.min_youngs_modulus_gpa !== undefined) {
    items.push(`Modulus ≥ ${constraints.min_youngs_modulus_gpa} GPa`);
  }
  if (constraints.min_ductility_pct !== undefined) {
    items.push(`Elongation ≥ ${constraints.min_ductility_pct}%`);
  }
  if (constraints.min_fracture_toughness_mpa_m05 !== undefined) {
    items.push(`K_Ic ≥ ${constraints.min_fracture_toughness_mpa_m05} MPa·m^0.5`);
  }
  if (constraints.max_density_g_cm3 !== undefined) {
    items.push(`Density ≤ ${constraints.max_density_g_cm3} g/cm³`);
  }
  if (constraints.min_machinability_1_to_5 !== undefined) {
    items.push(`Machinability ≥ ${constraints.min_machinability_1_to_5}/5`);
  }
  if (constraints.min_electrical_conductivity_ms_m !== undefined) {
    items.push(
      `Elec Cond ≥ ${constraints.min_electrical_conductivity_ms_m} MS/m`
    );
  }
  if (constraints.min_thermal_conductivity_w_mk !== undefined) {
    items.push(`Thermal Cond ≥ ${constraints.min_thermal_conductivity_w_mk} W/m·K`);
  }
  if (
    constraints.required_processes &&
    constraints.required_processes.length > 0
  ) {
    items.push(`Process: ${constraints.required_processes.join(", ")}`);
  }
  if (
    constraints.allowed_categories &&
    constraints.allowed_categories.length > 0
  ) {
    items.push(`Families: ${constraints.allowed_categories.join(", ")}`);
  }
  return items;
}
