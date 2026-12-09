import type { AshbyMode, Material } from "./types";

export interface AshbyModeMetadata {
  mode: AshbyMode;
  label: string;
  formula: string;
  unit: string;
}

const ASHBY_METADATA: Record<AshbyMode, AshbyModeMetadata> = {
  beam_stiffness: {
    mode: "beam_stiffness",
    label: "Beam Stiffness-to-Weight",
    formula: "E^(1/2) / ρ",
    unit: "GPa^0.5 / (g/cm³)",
  },
  plate_stiffness: {
    mode: "plate_stiffness",
    label: "Plate Stiffness-to-Weight",
    formula: "E^(1/3) / ρ",
    unit: "GPa^(1/3) / (g/cm³)",
  },
  impact_toughness: {
    mode: "impact_toughness",
    label: "Specific Impact Toughness",
    formula: "K_Ic / ρ",
    unit: "(MPa·m^0.5) / (g/cm³)",
  },
  specific_strength: {
    mode: "specific_strength",
    label: "Specific Yield Strength",
    formula: "σ_y / ρ",
    unit: "MPa / (g/cm³)",
  },
};

export function getAshbyMetadata(mode: AshbyMode): AshbyModeMetadata {
  return ASHBY_METADATA[mode];
}

/**
 * Pure deterministic component-specific Ashby Performance Index calculator.
 */
export function computeAshbyIndex(
  material: Material,
  mode: AshbyMode
): number {
  if (material.density_g_cm3 <= 0) {
    throw new Error(
      `Invalid density (${material.density_g_cm3}) on material "${material.id}".`
    );
  }

  switch (mode) {
    case "beam_stiffness":
      return Math.pow(material.youngs_modulus_gpa, 0.5) / material.density_g_cm3;
    case "plate_stiffness":
      return (
        Math.pow(material.youngs_modulus_gpa, 1 / 3) / material.density_g_cm3
      );
    case "impact_toughness":
      return material.fracture_toughness_mpa_m05 / material.density_g_cm3;
    case "specific_strength":
      return material.yield_strength_mpa / material.density_g_cm3;
    default: {
      const exhaustive: never = mode;
      throw new Error(`Unsupported Ashby mode: ${String(exhaustive)}`);
    }
  }
}
