import {
  PROPERTY_METADATA,
  type AshbyDescriptor,
  type AshbyFormula,
  type AshbyPresetId,
  type MaterialRecord,
  type StructuredAshbyFormula,
} from "./schema";

export const ASHBY_PRESET_EXPRESSIONS: Record<
  AshbyPresetId,
  StructuredAshbyFormula & { label: string }
> = {
  beam_stiffness: {
    numerator: "youngs_modulus_gpa",
    numerator_exp: 0.5,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Light, Stiff Beam in Bending",
  },
  plate_stiffness: {
    numerator: "youngs_modulus_gpa",
    numerator_exp: 1 / 3,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Light, Stiff Plate in Bending",
  },
  impact_toughness: {
    numerator: "fracture_toughness_mpa_m05",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Impact Toughness",
  },
  specific_strength: {
    numerator: "yield_strength_mpa",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Yield Strength",
  },
  thermal_lightweight: {
    numerator: "max_service_temp_c",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Thermal Ceiling",
  },
  cost_stiffness: {
    numerator: "youngs_modulus_gpa",
    numerator_exp: 0.5,
    denominator: "cost_inr_per_kg",
    denominator_exp: 1,
    label: "Stiffness per Unit Cost",
  },
  cost_strength: {
    numerator: "yield_strength_mpa",
    numerator_exp: 1,
    denominator: "cost_inr_per_kg",
    denominator_exp: 1,
    label: "Strength per Unit Cost",
  },
  electrical_conductor: {
    numerator: "electrical_conductivity_ms_m",
    numerator_exp: 1,
    denominator: null,
    denominator_exp: 0,
    label: "Volumetric Electrical Conductivity",
  },
  specific_conductivity: {
    numerator: "electrical_conductivity_ms_m",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Electrical Conductivity",
  },
  thermal_dissipation: {
    numerator: "thermal_conductivity_w_mk",
    numerator_exp: 1,
    denominator: "density_g_cm3",
    denominator_exp: 1,
    label: "Specific Thermal Conductivity",
  },
};

export function resolveAshbyExpression(
  formula: AshbyFormula
): StructuredAshbyFormula {
  if ("preset_id" in formula) {
    const preset = ASHBY_PRESET_EXPRESSIONS[formula.preset_id];
    return {
      ...preset,
      label: formula.label ?? preset.label,
    };
  }
  return formula;
}

function formatExponent(exp: number): string {
  if (Math.abs(exp - 1) < 1e-6) return "";
  if (Math.abs(exp - 0.5) < 1e-3) return "^(1/2)";
  if (Math.abs(exp - 1 / 3) < 1e-2) return "^(1/3)";
  if (Math.abs(exp - 2 / 3) < 1e-2) return "^(2/3)";
  return `^${Number(exp.toFixed(2))}`;
}

function formatUnitWithExp(unit: string, exp: number): string {
  const formattedExp = formatExponent(exp);
  if (!formattedExp) return unit;
  const needsParens = unit.includes("·") || unit.includes("/") || unit.includes("^");
  return needsParens ? `(${unit})${formattedExp}` : `${unit}${formattedExp}`;
}

export function describeAshbyFormula(formula: AshbyFormula): AshbyDescriptor {
  const expr = resolveAshbyExpression(formula);
  const numMeta = PROPERTY_METADATA[expr.numerator];
  const numPart = `${numMeta.symbol}${formatExponent(expr.numerator_exp)}`;
  const numUnit = formatUnitWithExp(numMeta.unit, expr.numerator_exp);

  if (!expr.denominator || expr.denominator_exp === 0) {
    return {
      expression: expr,
      formula_string: `M = ${numPart}`,
      unit_string: expr.unit ?? numUnit,
      human_label: expr.label ?? numMeta.label,
    };
  }

  const denMeta = PROPERTY_METADATA[expr.denominator];
  const denPart = `${denMeta.symbol}${formatExponent(expr.denominator_exp)}`;
  const denUnit = formatUnitWithExp(denMeta.unit, expr.denominator_exp);

  return {
    expression: expr,
    formula_string: `M = ${numPart} / ${denPart}`,
    unit_string: expr.unit ?? `${numUnit} / (${denUnit})`,
    human_label:
      expr.label ?? `${numMeta.label} per ${denMeta.label}`,
  };
}

/**
 * Pure deterministic Ashby performance index evaluator.
 * Evaluates structured safe expressions without eval(), guarding divide-by-zero
 * and non-positive values cleanly.
 */
export function computeAshbyIndex(
  material: MaterialRecord,
  formula: AshbyFormula
): number {
  const expr = resolveAshbyExpression(formula);
  const numVal = material[expr.numerator];

  if (!Number.isFinite(numVal) || numVal < 0) {
    throw new Error(
      `Invalid numerator value (${numVal}) for property "${expr.numerator}" on material "${material.id}".`
    );
  }
  if (numVal === 0) {
    if (expr.numerator_exp <= 0) {
      throw new Error(
        `Zero numerator with non-positive exponent (${expr.numerator_exp}) on material "${material.id}".`
      );
    }
    return 0;
  }

  const numeratorTerm = Math.pow(numVal, expr.numerator_exp);
  if (!Number.isFinite(numeratorTerm)) {
    throw new Error(
      `Non-finite numerator computation for "${material.id}" (${numVal}^${expr.numerator_exp}).`
    );
  }

  if (!expr.denominator || expr.denominator_exp === 0) {
    return numeratorTerm;
  }

  const denVal = material[expr.denominator];
  if (!Number.isFinite(denVal) || denVal <= 0) {
    throw new Error(
      `Divide-by-zero or non-positive denominator (${denVal}) for "${expr.denominator}" on material "${material.id}".`
    );
  }

  const denominatorTerm = Math.pow(denVal, expr.denominator_exp);
  if (!Number.isFinite(denominatorTerm) || denominatorTerm === 0) {
    throw new Error(
      `Zero denominator for "${expr.denominator}" on material "${material.id}".`
    );
  }

  const result = numeratorTerm / denominatorTerm;
  if (!Number.isFinite(result)) {
    throw new Error(
      `Non-finite Ashby index result on material "${material.id}".`
    );
  }

  return result;
}
