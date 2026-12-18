import type { MaterialRecord, ProfileId } from "./schema";

export type FeaGeometryMode =
  | "rotor_arm"
  | "fuselage_frame"
  | "electronics_bay"
  | "landing_skid"
  | "motor_mount"
  | "electrical_conductor"
  | "pressurized_pipe"
  | "i_beam"
  | "astm_dogbone";

export type FailureMode =
  | "SAFE"
  | "BRITTLE_FRACTURE"
  | "DUCTILE_YIELD"
  | "THERMAL_SOFTENING";

export interface FeaInput {
  material: MaterialRecord;
  geometry_mode: FeaGeometryMode;
  applied_load_n: number;
  operating_temp_c: number;
  wall_thickness_mm: number;
}

export interface StressStrainPoint {
  strain_pct: number;
  stress_mpa: number;
}

export interface ConductivityTempPoint {
  temp_c: number;
  conductivity_ms_m: number;
  joule_loss_w: number;
}

export interface ElectricalConductorTelemetry {
  power_w: number;
  voltage_v: number;
  current_a: number;
  length_mm: number;
  base_conductivity_ms_m: number;
  effective_conductivity_ms_m: number;
  conductivity_change_pct: number;
  temp_coeff_alpha_per_k: number;
  resistance_ohm: number;
  joule_loss_w: number;
  voltage_drop_v: number;
  efficiency_pct: number;
  conductivity_vs_temp_curve: ConductivityTempPoint[];
}

export interface ClosedFormEquation {
  symbol: string;
  formula: string;
  substituted: string;
  value_display: string;
}

export interface FeaResult {
  material_id: string;
  material_name: string;
  geometry_mode: FeaGeometryMode;
  geometry_summary: string;
  length_mm: number;
  wall_thickness_mm: number;
  moment_of_inertia_mm4: number;
  cross_section_area_mm2: number;
  mass_g: number;
  operating_temp_c: number;
  max_service_temp_c: number;
  thermal_modulus_factor: number;
  thermal_strength_factor: number;
  effective_modulus_gpa: number;
  effective_yield_mpa: number;
  applied_load_n: number;
  max_stress_mpa: number;
  max_deflection_mm: number;
  strain_energy_mj: number;
  fos: number;
  burst_load_n: number;
  failure_mode: FailureMode;
  electrical: ElectricalConductorTelemetry | null;
  deflection_profile_mm: number[];
  stress_ratio_profile: number[];
  stress_strain_curve: StressStrainPoint[];
  operating_point: StressStrainPoint;
  equations: ClosedFormEquation[];
}

export function profileToFeaGeometry(
  profileId: ProfileId,
  ashbyNumerator?: string,
  suggestedGeometry?: string
): FeaGeometryMode {
  if (
    suggestedGeometry === "pressurized_pipe" ||
    suggestedGeometry === "i_beam" ||
    suggestedGeometry === "astm_dogbone" ||
    suggestedGeometry === "electrical_conductor" ||
    suggestedGeometry === "rotor_arm" ||
    suggestedGeometry === "motor_mount" ||
    suggestedGeometry === "landing_skid"
  ) {
    return suggestedGeometry;
  }
  if (ashbyNumerator === "electrical_conductivity_ms_m") {
    return "electrical_conductor";
  }
  switch (profileId) {
    case "rotor_arm":
      return "rotor_arm";
    case "fuselage_frame":
      return "fuselage_frame";
    case "electronics_bay":
      return "electronics_bay";
    case "landing_skid":
      return "landing_skid";
    case "motor_mount":
      return "motor_mount";
    case "custom":
    default:
      return "astm_dogbone";
  }
}

function computeThermalFactors(
  operatingTempC: number,
  maxServiceTempC: number
): {
  modulusFactor: number;
  strengthFactor: number;
  thermallySoftened: boolean;
} {
  const safeTmax = Math.max(40, maxServiceTempC);
  const onsetTemp = 0.7 * safeTmax;

  if (operatingTempC <= onsetTemp) {
    return {
      modulusFactor: 1.0,
      strengthFactor: 1.0,
      thermallySoftened: false,
    };
  }

  if (operatingTempC <= safeTmax) {
    const u = (operatingTempC - onsetTemp) / (safeTmax - onsetTemp);
    return {
      modulusFactor: Math.max(0.55, 1.0 - 0.38 * u * u),
      strengthFactor: Math.max(0.52, 1.0 - 0.42 * u * u),
      thermallySoftened: false,
    };
  }

  const overheatSpan = Math.max(30, 0.35 * safeTmax);
  const v = Math.min(1.0, (operatingTempC - safeTmax) / overheatSpan);
  return {
    modulusFactor: Math.max(0.08, 0.62 * (1 - 0.85 * v)),
    strengthFactor: Math.max(0.05, 0.58 * (1 - 0.9 * v)),
    thermallySoftened: true,
  };
}

function buildStressStrainCurve(
  effectiveModulusGpa: number,
  effectiveYieldMpa: number,
  elongationAtBreakPct: number,
  maxStressMpa: number
): { curve: StressStrainPoint[]; operatingPoint: StressStrainPoint } {
  const eMpa = Math.max(10, effectiveModulusGpa * 1000);
  const sy = Math.max(0.5, effectiveYieldMpa);
  const yieldStrainPct = (sy / eMpa) * 100;
  const rawElong = Math.max(yieldStrainPct * 1.05, elongationAtBreakPct);
  const plottedMaxStrain = Math.min(24, rawElong);
  const isBrittle = elongationAtBreakPct < 5.0;

  const curve: StressStrainPoint[] = [];
  const totalPoints = 40;

  if (isBrittle) {
    const elasticCount = 34;
    const fractureStrain = Math.min(
      plottedMaxStrain,
      Math.max(yieldStrainPct * 1.08, elongationAtBreakPct)
    );
    const fractureStress = sy * 1.03;

    for (let i = 0; i < elasticCount; i++) {
      const frac = i / (elasticCount - 1);
      const eps = frac * fractureStrain;
      const sigma =
        eps <= yieldStrainPct
          ? (eps / 100) * eMpa
          : sy +
            ((eps - yieldStrainPct) /
              Math.max(1e-6, fractureStrain - yieldStrainPct)) *
              (fractureStress - sy);
      curve.push({
        strain_pct: Number(eps.toFixed(3)),
        stress_mpa: Number(Math.max(0, sigma).toFixed(2)),
      });
    }
    for (let i = elasticCount; i < totalPoints; i++) {
      const dropFrac = (i - elasticCount + 1) / (totalPoints - elasticCount);
      curve.push({
        strain_pct: Number((fractureStrain + dropFrac * 0.08).toFixed(3)),
        stress_mpa: Number(
          (fractureStress * Math.max(0, 1 - dropFrac)).toFixed(2)
        ),
      });
    }
  } else {
    const elasticCount = 12;
    for (let i = 0; i < elasticCount; i++) {
      const frac = i / (elasticCount - 1);
      const eps = frac * yieldStrainPct;
      curve.push({
        strain_pct: Number(eps.toFixed(3)),
        stress_mpa: Number(((eps / 100) * eMpa).toFixed(2)),
      });
    }
    const plasticCount = totalPoints - elasticCount;
    const uts = sy * 1.18;
    const plasticSpan = Math.max(1.5, plottedMaxStrain - yieldStrainPct);

    for (let i = 1; i <= plasticCount; i++) {
      const u = i / plasticCount;
      const eps = yieldStrainPct + u * plasticSpan;
      let sigma: number;
      if (u <= 0.72) {
        const h = u / 0.72;
        sigma = sy + (uts - sy) * Math.pow(h, 0.45);
      } else {
        const neck = (u - 0.72) / 0.28;
        sigma = uts - (uts - sy * 0.88) * neck * neck;
      }
      curve.push({
        strain_pct: Number(eps.toFixed(3)),
        stress_mpa: Number(Math.max(0, sigma).toFixed(2)),
      });
    }
  }

  let opStrainPct: number;
  let opStressMpa: number;
  if (maxStressMpa <= sy) {
    opStressMpa = maxStressMpa;
    opStrainPct = (maxStressMpa / eMpa) * 100;
  } else if (isBrittle) {
    opStressMpa = sy * 1.03;
    opStrainPct = Math.min(
      plottedMaxStrain,
      Math.max(yieldStrainPct * 1.08, elongationAtBreakPct)
    );
  } else {
    const overloadRatio = Math.min(
      1,
      (maxStressMpa - sy) / Math.max(1, sy * 0.8)
    );
    opStrainPct =
      yieldStrainPct +
      overloadRatio * Math.max(1.5, plottedMaxStrain - yieldStrainPct) * 0.85;
    opStressMpa = Math.min(sy * 1.18, sy + sy * 0.18 * Math.sqrt(overloadRatio));
  }

  return {
    curve,
    operatingPoint: {
      strain_pct: Number(opStrainPct.toFixed(3)),
      stress_mpa: Number(opStressMpa.toFixed(2)),
    },
  };
}

/**
 * Pure closed-form Strength of Materials & Thermal/Electrical FEA evaluator.
 * Runs 100% deterministically in <0.05 ms per frame at 60 FPS.
 */
export function runClosedFormFea(input: FeaInput): FeaResult {
  const { material, geometry_mode } = input;
  const F = Math.max(0, input.applied_load_n);
  const T = input.operating_temp_c;
  const t = Math.min(6.0, Math.max(1.0, input.wall_thickness_mm));

  const { modulusFactor, strengthFactor, thermallySoftened } =
    computeThermalFactors(T, material.max_service_temp_c);

  const eEffGpa = Math.max(0.005, material.youngs_modulus_gpa * modulusFactor);
  const eEffMpa = eEffGpa * 1000;
  const syEffMpa = Math.max(0.1, material.yield_strength_mpa * strengthFactor);

  let lengthMm = 240;
  let geometrySummary = "";
  let I = 1;
  let A = 1;
  let massG = 1;
  let maxStressMpa = 0;
  let maxDeflectionMm = 0;
  let burstLoadN = 0;
  let electrical: ElectricalConductorTelemetry | null = null;
  const equations: ClosedFormEquation[] = [];

  const profileSamples = 21;
  const deflectionProfileMm: number[] = [];
  const stressRatioProfile: number[] = [];

  if (geometry_mode === "rotor_arm") {
    const L = 240;
    const Do = 22;
    const Di = Math.max(2.0, Do - 2 * t);
    lengthMm = L;
    I = (Math.PI / 64) * (Math.pow(Do, 4) - Math.pow(Di, 4));
    A = (Math.PI / 4) * (Do * Do - Di * Di);
    massG = (material.density_g_cm3 / 1000) * A * L;
    const c = Do / 2;
    maxStressMpa = (F * L * c) / I;
    maxDeflectionMm = (F * Math.pow(L, 3)) / (3 * eEffMpa * I);
    burstLoadN = (syEffMpa * I) / (L * c);
    geometrySummary = `Hollow Cantilever Tube · L=${L}mm · Do=${Do}mm · Di=${Di.toFixed(1)}mm · t=${t.toFixed(1)}mm`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const x = s * L;
      const dx = (F * x * x * (3 * L - x)) / (6 * eEffMpa * I);
      const sx = (F * (L - x) * c) / I;
      deflectionProfileMm.push(dx);
      stressRatioProfile.push(sx / syEffMpa);
    }

    equations.push(
      {
        symbol: "I",
        formula: "π(D_o⁴ − D_i⁴) / 64",
        substituted: `π(${Do}⁴ − ${Di.toFixed(1)}⁴) / 64`,
        value_display: `${I.toFixed(0)} mm⁴`,
      },
      {
        symbol: "σ_max",
        formula: "F·L·(D_o/2) / I",
        substituted: `${F.toFixed(0)}×${L}×${c} / ${I.toFixed(0)}`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "δ_max",
        formula: "F·L³ / (3·E_eff·I)",
        substituted: `${F.toFixed(0)}×${L}³ / (3×${eEffGpa.toFixed(1)}GPa×${I.toFixed(0)})`,
        value_display: `${maxDeflectionMm.toFixed(2)} mm`,
      }
    );
  } else if (
    geometry_mode === "fuselage_frame" ||
    geometry_mode === "electronics_bay"
  ) {
    const L = 180;
    const b = 120;
    const h = t;
    lengthMm = L;
    I = (b * Math.pow(h, 3)) / 12;
    A = b * h;
    massG = (material.density_g_cm3 / 1000) * A * L;
    maxStressMpa = (3 * F * L) / (2 * b * h * h);
    maxDeflectionMm =
      (F * Math.pow(L, 3)) / (16 * eEffMpa * b * Math.pow(h, 3));
    burstLoadN = (2 * b * h * h * syEffMpa) / (3 * L);
    geometrySummary = `Clamped Structural Plate · L=${L}mm · b=${b}mm · h=${h.toFixed(1)}mm`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const dFactor = Math.pow(Math.sin(Math.PI * s), 2);
      const sFactor = Math.abs(1 - 2 * s);
      deflectionProfileMm.push(maxDeflectionMm * dFactor);
      stressRatioProfile.push(
        (maxStressMpa * (0.35 + 0.65 * sFactor)) / syEffMpa
      );
    }

    equations.push(
      {
        symbol: "I",
        formula: "b·h³ / 12",
        substituted: `${b}×${h.toFixed(1)}³ / 12`,
        value_display: `${I.toFixed(1)} mm⁴`,
      },
      {
        symbol: "σ_max",
        formula: "3·F·L / (2·b·h²)",
        substituted: `3×${F.toFixed(0)}×${L} / (2×${b}×${h.toFixed(1)}²)`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "δ_max",
        formula: "F·L³ / (16·E_eff·b·h³)",
        substituted: `${F.toFixed(0)}×${L}³ / (16×${eEffGpa.toFixed(1)}GPa×${b}×${h.toFixed(1)}³)`,
        value_display: `${maxDeflectionMm.toFixed(2)} mm`,
      }
    );
  } else if (geometry_mode === "landing_skid") {
    const L = 160;
    const b = 18;
    const h = t;
    const R = L / 2;
    const arcLen = Math.PI * R;
    const km = 0.72;
    lengthMm = L;
    I = (b * Math.pow(h, 3)) / 12;
    A = b * h;
    massG = (material.density_g_cm3 / 1000) * A * arcLen;
    maxStressMpa = (6 * km * F * L) / (b * h * h);
    maxDeflectionMm = (Math.PI * F * Math.pow(R, 3)) / (4 * eEffMpa * I);
    burstLoadN = (syEffMpa * b * h * h) / (6 * km * L);
    geometrySummary = `Curved C-Arch Skid · Span=${L}mm · b=${b}mm · h=${h.toFixed(1)}mm`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const bendProfile = Math.sin(Math.PI * s);
      deflectionProfileMm.push(maxDeflectionMm * bendProfile);
      stressRatioProfile.push(
        (maxStressMpa * (0.3 + 0.7 * bendProfile)) / syEffMpa
      );
    }

    equations.push(
      {
        symbol: "I",
        formula: "b·h³ / 12",
        substituted: `${b}×${h.toFixed(1)}³ / 12`,
        value_display: `${I.toFixed(1)} mm⁴`,
      },
      {
        symbol: "σ_max",
        formula: "6·k_m·F·L / (b·h²)",
        substituted: `6×0.72×${F.toFixed(0)}×${L} / (${b}×${h.toFixed(1)}²)`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "U_abs",
        formula: "½ · F · δ_max",
        substituted: `0.5 × ${F.toFixed(0)}N × ${maxDeflectionMm.toFixed(2)}mm`,
        value_display: `${(0.5 * F * maxDeflectionMm).toFixed(1)} mJ`,
      }
    );
  } else if (geometry_mode === "motor_mount") {
    const L = 65;
    const b = 65;
    const h = t;
    const Kt = 2.2;
    lengthMm = L;
    I = (b * Math.pow(h, 3)) / 12;
    const netPlanArea = b * L - Math.PI * 11 * 11;
    A = b * h;
    massG = (material.density_g_cm3 / 1000) * netPlanArea * h;
    maxStressMpa = Kt * ((6 * F * L) / (b * h * h));
    maxDeflectionMm = (F * Math.pow(L, 3)) / (3 * eEffMpa * I);
    burstLoadN = (syEffMpa * b * h * h) / (6 * Kt * L);
    geometrySummary = `Firewall Mount · ${L}×${b}mm · h=${h.toFixed(1)}mm · K_t=${Kt}`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const x = s * L;
      const dx = (F * x * x * (3 * L - x)) / (6 * eEffMpa * I);
      const boltPeak = 1 - 0.65 * s;
      deflectionProfileMm.push(dx);
      stressRatioProfile.push((maxStressMpa * boltPeak) / syEffMpa);
    }

    equations.push(
      {
        symbol: "σ_max",
        formula: "K_t · 6·F·L / (b·h²)",
        substituted: `2.2×6×${F.toFixed(0)}×${L} / (${b}×${h.toFixed(1)}²)`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "δ_max",
        formula: "F·L³ / (3·E_eff·I)",
        substituted: `${F.toFixed(0)}×${L}³ / (3×${eEffGpa.toFixed(1)}GPa×${I.toFixed(1)})`,
        value_display: `${maxDeflectionMm.toFixed(3)} mm`,
      },
      {
        symbol: "T_margin",
        formula: "T_max − T_op",
        substituted: `${material.max_service_temp_c}°C − ${T}°C`,
        value_display: `${(material.max_service_temp_c - T).toFixed(0)} °C`,
      }
    );
  } else if (geometry_mode === "pressurized_pipe") {
    const L = 220;
    const Do = 34;
    const Di = Math.max(8, Do - 2 * t);
    const pBar = Math.max(0, F * 0.2);
    const pMpa = pBar * 0.1;
    lengthMm = L;
    I = (Math.PI / 64) * (Math.pow(Do, 4) - Math.pow(Di, 4));
    A = (Math.PI / 4) * (Do * Do - Di * Di);
    massG = (material.density_g_cm3 / 1000) * A * L;
    const hoopMpa = (pMpa * Do) / (2 * t);
    maxStressMpa = hoopMpa * 0.866;
    const radialExpansionMm =
      ((pMpa * (Do / 2) * (Do / 2)) / (eEffMpa * t)) *
      (1 - material.poisson_ratio / 2);
    maxDeflectionMm = radialExpansionMm;
    burstLoadN = ((syEffMpa / 0.866) * 2 * t) / (Do * 0.02);
    geometrySummary = `Pressurized Pipe · L=${L}mm · OD=${Do}mm · t=${t.toFixed(1)}mm · P=${pBar.toFixed(1)} bar`;

    for (let i = 0; i < profileSamples; i++) {
      deflectionProfileMm.push(radialExpansionMm);
      stressRatioProfile.push(maxStressMpa / syEffMpa);
    }

    equations.push(
      {
        symbol: "σ_θ",
        formula: "P · D_o / (2·t)  (Barlow)",
        substituted: `${pMpa.toFixed(2)}MPa × ${Do} / (2×${t.toFixed(1)})`,
        value_display: `${hoopMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "σ_v",
        formula: "(√3 / 2) · σ_θ",
        substituted: `0.866 × ${hoopMpa.toFixed(1)} MPa`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "Δr",
        formula: "P·r²(1 − ν/2) / (E_eff·t)",
        substituted: `${pMpa.toFixed(2)}×17²×(1−${(material.poisson_ratio / 2).toFixed(2)}) / (${eEffGpa.toFixed(1)}GPa×${t.toFixed(1)})`,
        value_display: `${(radialExpansionMm * 1000).toFixed(1)} μm`,
      }
    );
  } else if (geometry_mode === "i_beam") {
    const L = 240;
    const H = 28;
    const B = 20;
    const tf = Math.min(4.5, t);
    const tw = Math.min(4.0, t * 0.85);
    lengthMm = L;
    const hw = Math.max(4, H - 2 * tf);
    I = (B * Math.pow(H, 3) - (B - tw) * Math.pow(hw, 3)) / 12;
    A = 2 * B * tf + hw * tw;
    massG = (material.density_g_cm3 / 1000) * A * L;
    maxStressMpa = (F * L * (H / 2)) / I;
    maxDeflectionMm = (F * Math.pow(L, 3)) / (3 * eEffMpa * I);
    burstLoadN = (syEffMpa * I) / (L * (H / 2));
    geometrySummary = `Cantilever I-Beam · L=${L}mm · H=${H}mm · B=${B}mm · t=${t.toFixed(1)}mm`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const x = s * L;
      deflectionProfileMm.push((F * x * x * (3 * L - x)) / (6 * eEffMpa * I));
      stressRatioProfile.push(((F * (L - x) * (H / 2)) / I) / syEffMpa);
    }

    equations.push(
      {
        symbol: "I_xx",
        formula: "[BH³ − (B−t_w)h_w³] / 12",
        substituted: `[${B}×${H}³ − ${(B - tw).toFixed(1)}×${hw.toFixed(1)}³] / 12`,
        value_display: `${I.toFixed(0)} mm⁴`,
      },
      {
        symbol: "σ_max",
        formula: "F·L·(H/2) / I_xx",
        substituted: `${F.toFixed(0)}×${L}×${H / 2} / ${I.toFixed(0)}`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "δ_max",
        formula: "F·L³ / (3·E_eff·I_xx)",
        substituted: `${F.toFixed(0)}×${L}³ / (3×${eEffGpa.toFixed(1)}GPa×${I.toFixed(0)})`,
        value_display: `${maxDeflectionMm.toFixed(2)} mm`,
      }
    );
  } else if (geometry_mode === "astm_dogbone") {
    const L = 165;
    const gaugeL = 50;
    const gaugeW = 13;
    const axialForceN = F * 12;
    lengthMm = L;
    A = gaugeW * t;
    I = (gaugeW * Math.pow(t, 3)) / 12;
    massG = (material.density_g_cm3 / 1000) * (A * 70 + 19 * t * 95);
    maxStressMpa = axialForceN / A;
    maxDeflectionMm = (axialForceN * gaugeL) / (A * eEffMpa);
    burstLoadN = (syEffMpa * A) / 12;
    geometrySummary = `ASTM D638 Tensile Coupon · Gauge 50×13×${t.toFixed(1)}mm · Pull=${axialForceN.toFixed(0)}N`;

    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      deflectionProfileMm.push(maxDeflectionMm * s);
      const inGauge = s >= 0.25 && s <= 0.75 ? 1.0 : 0.68;
      stressRatioProfile.push((maxStressMpa * inGauge) / syEffMpa);
    }

    equations.push(
      {
        symbol: "A_0",
        formula: "w_gauge · t",
        substituted: `13mm × ${t.toFixed(1)}mm`,
        value_display: `${A.toFixed(1)} mm²`,
      },
      {
        symbol: "σ_axial",
        formula: "F_UTM / A_0",
        substituted: `${axialForceN.toFixed(0)}N / ${A.toFixed(1)}mm²`,
        value_display: `${maxStressMpa.toFixed(1)} MPa`,
      },
      {
        symbol: "ΔL",
        formula: "F_UTM · L_0 / (A_0 · E_eff)",
        substituted: `${axialForceN.toFixed(0)}×50 / (${A.toFixed(1)}×${eEffGpa.toFixed(1)}GPa)`,
        value_display: `${maxDeflectionMm.toFixed(3)} mm`,
      }
    );
  } else {
    const L = 1000;
    const D = t;
    const powerW = 230;
    const voltageV = 20;
    const currentA = powerW / voltageV;
    lengthMm = L;
    A = (Math.PI / 4) * D * D;
    I = (Math.PI / 64) * Math.pow(D, 4);
    massG = (material.density_g_cm3 / 1000) * A * L;

    // Material-specific temperature coefficient of resistivity α (1/K)
    const alphaPerK =
      material.id.startsWith("cu_")
        ? 0.00393
        : material.id.startsWith("al_")
          ? 0.00403
          : material.id.startsWith("brass_")
            ? 0.0015
            : material.category === "Composites"
              ? -0.0005
              : 0.0035;

    const baseSigmaMsM = material.electrical_conductivity_ms_m;
    const sigmaAtTemp = (tempC: number): number => {
      if (baseSigmaMsM <= 0) return 0;
      const denom = Math.max(0.25, 1 + alphaPerK * (tempC - 20));
      return baseSigmaMsM / denom;
    };

    const sigmaEffMsM = sigmaAtTemp(T);
    const conductivityChangePct =
      baseSigmaMsM > 1e-6 ? ((sigmaEffMsM - baseSigmaMsM) / baseSigmaMsM) * 100 : 0;

    const resistanceOhm =
      sigmaEffMsM > 1e-6 ? L / (sigmaEffMsM * 1000 * A) : 1e6;
    const jouleLossW = Math.min(powerW * 4, currentA * currentA * resistanceOhm);
    const voltageDropV = Math.min(voltageV, currentA * resistanceOhm);
    const efficiencyPct = Math.max(
      0,
      Math.min(100, ((powerW - jouleLossW) / powerW) * 100)
    );

    const condCurve: ConductivityTempPoint[] = [];
    for (let tc = 25; tc <= 280; tc += 15) {
      const sT = sigmaAtTemp(tc);
      const rT = sT > 1e-6 ? L / (sT * 1000 * A) : 1e6;
      const pT = Math.min(powerW * 4, currentA * currentA * rT);
      condCurve.push({
        temp_c: tc,
        conductivity_ms_m: Number(sT.toFixed(3)),
        joule_loss_w: Number(pT.toFixed(3)),
      });
    }

    electrical = {
      power_w: powerW,
      voltage_v: voltageV,
      current_a: Number(currentA.toFixed(2)),
      length_mm: L,
      base_conductivity_ms_m: Number(baseSigmaMsM.toFixed(3)),
      effective_conductivity_ms_m: Number(sigmaEffMsM.toFixed(3)),
      conductivity_change_pct: Number(conductivityChangePct.toFixed(1)),
      temp_coeff_alpha_per_k: alphaPerK,
      resistance_ohm: Number(resistanceOhm.toFixed(5)),
      joule_loss_w: Number(jouleLossW.toFixed(3)),
      voltage_drop_v: Number(voltageDropV.toFixed(4)),
      efficiency_pct: Number(efficiencyPct.toFixed(2)),
      conductivity_vs_temp_curve: condCurve,
    };

    const span = 120;
    maxStressMpa = F / Math.max(0.1, A);
    maxDeflectionMm = (F * 0.04 * Math.pow(span, 3)) / (3 * eEffMpa * I);
    burstLoadN = syEffMpa * A;
    geometrySummary = `230W Power Conductor · L=1.0m · Ø=${D.toFixed(1)}mm · 20V / 11.5A`;

    const jouleThermalRatio = jouleLossW / 10.0;
    for (let i = 0; i < profileSamples; i++) {
      const s = i / (profileSamples - 1);
      const x = s * span;
      const dx = (F * 0.04 * x * x * (3 * span - x)) / (6 * eEffMpa * I);
      deflectionProfileMm.push(dx);
      const mechRatio = maxStressMpa / syEffMpa;
      stressRatioProfile.push(Math.max(mechRatio, jouleThermalRatio));
    }

    equations.push(
      {
        symbol: "R",
        formula: "L / (σ_e · A)",
        substituted: `1.0m / (${sigmaEffMsM.toFixed(1)}MS/m × ${A.toFixed(2)}mm²)`,
        value_display:
          resistanceOhm < 1
            ? `${(resistanceOhm * 1000).toFixed(2)} mΩ`
            : `${resistanceOhm.toFixed(2)} Ω`,
      },
      {
        symbol: "P_loss",
        formula: "I² · R (at 11.5 A)",
        substituted: `11.5² × ${resistanceOhm < 1 ? (resistanceOhm * 1000).toFixed(2) + "mΩ" : resistanceOhm.toFixed(2) + "Ω"}`,
        value_display: `${jouleLossW.toFixed(2)} W/m`,
      },
      {
        symbol: "ΔV",
        formula: "I · R",
        substituted: `11.5A × ${resistanceOhm < 1 ? (resistanceOhm * 1000).toFixed(2) + "mΩ" : resistanceOhm.toFixed(2) + "Ω"}`,
        value_display: `${(voltageDropV * 1000).toFixed(1)} mV`,
      }
    );
  }

  const fos =
    maxStressMpa <= 1e-6 ? 99.9 : syEffMpa / Math.max(maxStressMpa, 1e-6);

  let failureMode: FailureMode = "SAFE";
  if (
    thermallySoftened ||
    (electrical && electrical.joule_loss_w > 25)
  ) {
    failureMode = "THERMAL_SOFTENING";
  } else if (fos < 1.0) {
    failureMode =
      material.elongation_at_break_pct < 5.0
        ? "BRITTLE_FRACTURE"
        : "DUCTILE_YIELD";
  }

  const strainEnergyMj = 0.5 * F * maxDeflectionMm;

  const { curve, operatingPoint } = buildStressStrainCurve(
    eEffGpa,
    syEffMpa,
    material.elongation_at_break_pct,
    maxStressMpa
  );

  return {
    material_id: material.id,
    material_name: material.name,
    geometry_mode,
    geometry_summary: geometrySummary,
    length_mm: lengthMm,
    wall_thickness_mm: t,
    moment_of_inertia_mm4: I,
    cross_section_area_mm2: A,
    mass_g: massG,
    operating_temp_c: T,
    max_service_temp_c: material.max_service_temp_c,
    thermal_modulus_factor: modulusFactor,
    thermal_strength_factor: strengthFactor,
    effective_modulus_gpa: eEffGpa,
    effective_yield_mpa: syEffMpa,
    applied_load_n: F,
    max_stress_mpa: maxStressMpa,
    max_deflection_mm: maxDeflectionMm,
    strain_energy_mj: strainEnergyMj,
    fos: Math.min(99.9, fos),
    burst_load_n: burstLoadN,
    failure_mode: failureMode,
    electrical,
    deflection_profile_mm: deflectionProfileMm,
    stress_ratio_profile: stressRatioProfile,
    stress_strain_curve: curve,
    operating_point: operatingPoint,
    equations,
  };
}

