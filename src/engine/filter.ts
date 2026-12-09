import type {
  DisqualifiedMaterial,
  FilterResult,
  HardConstraints,
  Material,
} from "./types";

/**
 * Pure deterministic hard-constraint pass/fail filter.
 * Every disqualified candidate receives exact, human-readable engineering failure reasons.
 */
export function filterMaterials(
  materials: readonly Material[],
  constraints: HardConstraints
): FilterResult {
  const passed: Material[] = [];
  const disqualified: DisqualifiedMaterial[] = [];

  for (const material of materials) {
    const reasons: string[] = [];

    if (
      constraints.require_non_conductive === true &&
      material.is_electrically_conductive
    ) {
      reasons.push(
        "Electrically conductive — blocks/attenuates GNSS, RC, and telemetry RF signals and risks shorting avionics."
      );
    }

    if (
      constraints.min_yield_strength_mpa !== undefined &&
      material.yield_strength_mpa < constraints.min_yield_strength_mpa
    ) {
      reasons.push(
        `Yield strength ${material.yield_strength_mpa} MPa < required minimum ${constraints.min_yield_strength_mpa} MPa.`
      );
    }

    if (
      constraints.min_youngs_modulus_gpa !== undefined &&
      material.youngs_modulus_gpa < constraints.min_youngs_modulus_gpa
    ) {
      reasons.push(
        `Young's modulus ${material.youngs_modulus_gpa} GPa < required minimum ${constraints.min_youngs_modulus_gpa} GPa.`
      );
    }

    if (
      constraints.min_ductility_pct !== undefined &&
      material.elongation_at_break_pct < constraints.min_ductility_pct
    ) {
      reasons.push(
        `Elongation at break ${material.elongation_at_break_pct}% < required minimum ${constraints.min_ductility_pct}%.`
      );
    }

    if (
      constraints.min_fracture_toughness_mpa_m05 !== undefined &&
      material.fracture_toughness_mpa_m05 <
        constraints.min_fracture_toughness_mpa_m05
    ) {
      reasons.push(
        `Fracture toughness ${material.fracture_toughness_mpa_m05} MPa·m^0.5 < required minimum ${constraints.min_fracture_toughness_mpa_m05} MPa·m^0.5.`
      );
    }

    if (
      constraints.max_density_g_cm3 !== undefined &&
      material.density_g_cm3 > constraints.max_density_g_cm3
    ) {
      reasons.push(
        `Density ${material.density_g_cm3} g/cm³ > maximum limit ${constraints.max_density_g_cm3} g/cm³.`
      );
    }

    if (
      constraints.max_cost_inr !== undefined &&
      material.cost_per_kg_inr > constraints.max_cost_inr
    ) {
      reasons.push(
        `Material cost ₹${material.cost_per_kg_inr.toLocaleString("en-IN")}/kg > budget ceiling ₹${constraints.max_cost_inr.toLocaleString("en-IN")}/kg.`
      );
    }

    if (
      constraints.min_service_temp_c !== undefined &&
      material.max_service_temp_c < constraints.min_service_temp_c
    ) {
      reasons.push(
        `Max service temperature ${material.max_service_temp_c} °C < required minimum ${constraints.min_service_temp_c} °C.`
      );
    }

    if (
      constraints.allowed_processes !== undefined &&
      constraints.allowed_processes.length > 0
    ) {
      const wanted = constraints.allowed_processes.map((p) =>
        p.trim().toLowerCase()
      );
      const matchesAny = material.processes.some((proc) => {
        const lp = proc.toLowerCase();
        return wanted.some((w) => lp.includes(w) || w.includes(lp));
      });
      if (!matchesAny) {
        reasons.push(
          `Not manufacturable via allowed process(es): ${constraints.allowed_processes.join(", ")} (supports: ${material.processes.join(", ")}).`
        );
      }
    }

    if (
      constraints.allowed_categories !== undefined &&
      constraints.allowed_categories.length > 0 &&
      !constraints.allowed_categories.includes(material.category)
    ) {
      reasons.push(
        `Category "${material.category}" excluded (allowed: ${constraints.allowed_categories.join(", ")}).`
      );
    }

    if (reasons.length === 0) {
      passed.push(material);
    } else {
      disqualified.push({ material, reasons });
    }
  }

  return { passed, disqualified };
}
