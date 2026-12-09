import { useState } from "react";
import { ArrowRight, ChevronDown, ChevronUp, RotateCcw } from "lucide-react";
import {
  COMPONENT_PRESETS,
  describeAshbyFormula,
  normalizeWeights,
  NUMERIC_PROPERTY_KEYS,
  PROPERTY_METADATA,
  resolveAshbyExpression,
  type AshbyFormula,
  type HardConstraints,
  type NumericPropertyKey,
  type PredictionRequest,
  type PriorityWeights,
  type ProfileId,
} from "../engine";

export type WorkbenchMode = "simple" | "technical";

const PROCESS_OPTIONS = [
  "All Processes",
  "CNC Milling",
  "CNC Routing",
  "Autoclave Prepreg",
  "Roll Wrapping",
  "Vacuum Infusion",
  "Wet Layup",
  "FDM 3D Printing",
  "SLS 3D Printing",
  "High-Temp FDM 3D Printing",
  "Injection Molding",
  "Waterjet",
  "Sheet Bending",
];

interface ControlRailProps {
  mode: WorkbenchMode;
  onModeChange: (mode: WorkbenchMode) => void;
  request: PredictionRequest;
  onSelectProfile: (profileId: ProfileId) => void;
  onConstraintsChange: (next: HardConstraints) => void;
  onWeightsChange: (next: PriorityWeights) => void;
  onFormulaChange: (next: AshbyFormula, objectiveLabel?: string) => void;
  queryText: string;
  onQueryTextChange: (value: string) => void;
  onAnalyzeQuery: () => void;
  isAnalyzing: boolean;
  parseNote: {
    reasoning: string;
    source: string;
    ai_status?: "live" | "fallback_error" | "offline";
    parse_error?: string;
    model_used?: string;
  } | null;
  onResetProfile: () => void;
}

export function ControlRail({
  mode,
  onModeChange,
  request,
  onSelectProfile,
  onConstraintsChange,
  onWeightsChange,
  onFormulaChange,
  queryText,
  onQueryTextChange,
  onAnalyzeQuery,
  isAnalyzing,
  parseNote,
  onResetProfile,
}: ControlRailProps) {
  const [constraintsOpen, setConstraintsOpen] = useState(true);
  const normW = normalizeWeights(request.weights);
  const resolvedExpr = resolveAshbyExpression(request.ashby_formula);

  const updateNum = (key: keyof HardConstraints, raw: string) => {
    const trimmed = raw.trim();
    const next: HardConstraints = { ...request.hard_constraints };
    if (trimmed === "") {
      delete next[key];
    } else {
      const parsed = Number(trimmed);
      if (!Number.isNaN(parsed)) {
        (next as Record<string, unknown>)[key] = parsed;
      }
    }
    onConstraintsChange(next);
  };

  const handleProcessChange = (val: string) => {
    const next: HardConstraints = { ...request.hard_constraints };
    if (val === "All Processes") {
      delete next.required_processes;
    } else {
      next.required_processes = [val];
    }
    onConstraintsChange(next);
  };

  const selectedProcess =
    request.hard_constraints.required_processes &&
    request.hard_constraints.required_processes.length > 0
      ? request.hard_constraints.required_processes[0]
      : "All Processes";

  const weightRows: Array<{
    key: "ashby" | "cost" | "thermal" | "machinability";
    label: string;
  }> = [
    { key: "ashby", label: "Ashby Index" },
    { key: "cost", label: "Cost Efficiency" },
    { key: "thermal", label: "Thermal Margin" },
    { key: "machinability", label: "Machinability" },
  ];

  return (
    <aside className="flex flex-col border-b border-[#E4E4E7] bg-[#FAFAFA] lg:sticky lg:top-0 lg:h-screen lg:w-[300px] lg:shrink-0 lg:border-r lg:border-b-0">
      {/* Scrollable Rail Inner */}
      <div className="flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-5 py-5">
        {/* Brand Header */}
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-[14px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">
              AeroMat Workbench
            </h1>
            <p className="font-mono-num mt-0.5 text-[10px] tracking-[0.06em] text-[#71717A] uppercase">
              Deterministic Material Engine
            </p>
          </div>
          <button
            type="button"
            onClick={onResetProfile}
            title="Reset profile defaults"
            className="rounded p-1 text-[#71717A] transition hover:bg-[#EFEFF1] hover:text-[#0A0A0A]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Mode Segmented Control: Simple | Technical */}
        <div className="grid grid-cols-2 rounded-[4px] border border-[#E4E4E7] bg-[#EFEFF1] p-0.5">
          <button
            type="button"
            onClick={() => onModeChange("simple")}
            className={`rounded-[3px] py-1.5 text-[12px] font-medium transition ${
              mode === "simple"
                ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B] hover:text-[#0A0A0A]"
            }`}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => onModeChange("technical")}
            className={`rounded-[3px] py-1.5 text-[12px] font-medium transition ${
              mode === "technical"
                ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                : "text-[#52525B] hover:text-[#0A0A0A]"
            }`}
          >
            Technical
          </button>
        </div>

        {/* Natural-Language Mission / Material Query */}
        <section className="space-y-2">
          <label
            htmlFor="nl-mission-query"
            className="font-mono-num block text-[10px] font-medium tracking-[0.06em] text-[#71717A] uppercase"
          >
            Mission / Material Query
          </label>
          <textarea
            id="nl-mission-query"
            rows={3}
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            placeholder="e.g., High-temp lightweight bracket ≥ 250°C, or RF-safe UAV avionics bay under ₹2,000/kg..."
            className="w-full resize-none rounded-[4px] border border-[#E4E4E7] bg-white px-3 py-2 text-[12.5px] leading-[1.45] text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
          />
          <button
            type="button"
            onClick={onAnalyzeQuery}
            disabled={isAnalyzing}
            className="flex w-full items-center justify-center gap-1.5 rounded-[4px] bg-[#0A0A0A] px-3 py-2 text-[12px] font-medium text-white transition hover:bg-[#27272A] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{isAnalyzing ? "Analyzing Query..." : "Analyze"}</span>
            {!isAnalyzing && <ArrowRight className="h-3.5 w-3.5" />}
          </button>
          {parseNote && (
            <div className="space-y-1.5 rounded-[4px] border border-[#E4E4E7] bg-white px-2.5 py-2 text-[11px] leading-[1.45] text-[#52525B]">
              <div className="font-mono-num flex items-center justify-between text-[9.5px] tracking-[0.05em] uppercase">
                <span className="font-semibold text-[#0A0A0A]">
                  {parseNote.ai_status === "live"
                    ? `Live Gemini${parseNote.model_used ? ` · ${parseNote.model_used}` : ""}`
                    : parseNote.ai_status === "fallback_error"
                      ? "Fallback · Gemini Error"
                      : "Parsed · Offline Deterministic"}
                </span>
              </div>
              <p>{parseNote.reasoning}</p>
              {parseNote.parse_error && (
                <div className="font-mono-num border-t border-[#E4E4E7] pt-1.5 text-[10px] leading-[1.4] text-[#0A0A0A]">
                  <span className="font-semibold">API Error: </span>
                  {parseNote.parse_error}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Component / Objective Selector */}
        <section className="space-y-1.5">
          <div className="font-mono-num text-[10px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
            Component / Objective
          </div>
          <div className="divide-y divide-[#E4E4E7] overflow-hidden rounded-[4px] border border-[#E4E4E7] bg-white">
            {COMPONENT_PRESETS.map((preset) => {
              const active = request.profile_id === preset.id;
              const desc = describeAshbyFormula({
                preset_id: preset.ashby_preset_id,
              });
              const shortFormula = desc.formula_string.replace(/^M\s*=\s*/, "");
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectProfile(preset.id)}
                  className={`relative flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition ${
                    active
                      ? "bg-[#F7F7F8] font-semibold text-[#0A0A0A]"
                      : "bg-white font-normal text-[#52525B] hover:bg-[#FAFAFA] hover:text-[#0A0A0A]"
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#0A0A0A]" />
                  )}
                  <span className="truncate pr-2">
                    {preset.id === "electronics_bay"
                      ? "Electronics Bay (RF-Safe)"
                      : preset.name.split(" / ")[0]}
                  </span>
                  <span className="font-mono-num shrink-0 text-[10px] text-[#71717A]">
                    {shortFormula}
                  </span>
                </button>
              );
            })}

            {/* Custom Material Query Option */}
            <button
              type="button"
              onClick={() => onSelectProfile("custom")}
              className={`relative flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition ${
                request.profile_id === "custom"
                  ? "bg-[#F7F7F8] font-semibold text-[#0A0A0A]"
                  : "bg-white font-normal text-[#52525B] hover:bg-[#FAFAFA] hover:text-[#0A0A0A]"
              }`}
            >
              {request.profile_id === "custom" && (
                <span className="absolute top-0 bottom-0 left-0 w-[2px] bg-[#0A0A0A]" />
              )}
              <span>Custom Material Query</span>
              <span className="font-mono-num text-[10px] text-[#71717A]">
                Custom M
              </span>
            </button>
          </div>
        </section>

        {/* Custom Structured Ashby Formula Builder (shown in Technical mode or Custom profile) */}
        {(mode === "technical" || request.profile_id === "custom") && (
          <section className="space-y-2 border-t border-[#E4E4E7] pt-4">
            <div className="flex items-center justify-between">
              <span className="font-mono-num text-[10px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                Ashby Objective Formula
              </span>
              <span className="font-mono-num text-[10px] font-medium text-[#0A0A0A]">
                {describeAshbyFormula(request.ashby_formula).formula_string}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <select
                  value={resolvedExpr.numerator}
                  onChange={(e) =>
                    onFormulaChange({
                      ...resolvedExpr,
                      numerator: e.target.value as NumericPropertyKey,
                      label: "Custom Structured Objective",
                    })
                  }
                  className="min-w-0 flex-1 truncate rounded-[4px] border border-[#E4E4E7] bg-white px-2 py-1.5 text-[11.5px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                >
                  {NUMERIC_PROPERTY_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Num: {PROPERTY_METADATA[k].label} ({PROPERTY_METADATA[k].symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.1"
                  min={-3}
                  max={3}
                  value={Number(resolvedExpr.numerator_exp.toFixed(2))}
                  onChange={(e) => {
                    const exp = Number(e.target.value);
                    if (!Number.isNaN(exp) && exp !== 0) {
                      onFormulaChange({
                        ...resolvedExpr,
                        numerator_exp: exp,
                        label: "Custom Structured Objective",
                      });
                    }
                  }}
                  title="Numerator exponent"
                  className="font-mono-num w-12 shrink-0 rounded-[4px] border border-[#E4E4E7] bg-white px-1.5 py-1.5 text-center text-[11.5px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <select
                  value={resolvedExpr.denominator ?? "none"}
                  onChange={(e) => {
                    const val = e.target.value;
                    onFormulaChange({
                      ...resolvedExpr,
                      denominator:
                        val === "none" ? null : (val as NumericPropertyKey),
                      denominator_exp:
                        val === "none" ? 0 : resolvedExpr.denominator_exp || 1,
                      label: "Custom Structured Objective",
                    });
                  }}
                  className="min-w-0 flex-1 truncate rounded-[4px] border border-[#E4E4E7] bg-white px-2 py-1.5 text-[11.5px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                >
                  <option value="none">Den: None (1)</option>
                  {NUMERIC_PROPERTY_KEYS.map((k) => (
                    <option key={k} value={k}>
                      Den: {PROPERTY_METADATA[k].label} ({PROPERTY_METADATA[k].symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={3}
                  disabled={!resolvedExpr.denominator}
                  value={
                    resolvedExpr.denominator
                      ? Number(resolvedExpr.denominator_exp.toFixed(2))
                      : 0
                  }
                  onChange={(e) => {
                    const exp = Number(e.target.value);
                    if (!Number.isNaN(exp) && exp >= 0) {
                      onFormulaChange({
                        ...resolvedExpr,
                        denominator_exp: exp,
                        label: "Custom Structured Objective",
                      });
                    }
                  }}
                  title="Denominator exponent"
                  className="font-mono-num w-12 shrink-0 rounded-[4px] border border-[#E4E4E7] bg-white px-1.5 py-1.5 text-center text-[11.5px] text-[#0A0A0A] disabled:bg-[#F4F4F5] disabled:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>
            </div>
          </section>
        )}

        {/* Collapsible Hard Constraints Accordion */}
        <section className="border-t border-[#E4E4E7] pt-4">
          <button
            type="button"
            onClick={() => setConstraintsOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="font-mono-num text-[10px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
              Hard Constraints
            </span>
            {constraintsOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#71717A]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#71717A]" />
            )}
          </button>

          {constraintsOpen && (
            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <ConstraintInput
                  label="Max Cost (₹/kg)"
                  value={request.hard_constraints.max_cost_inr_per_kg}
                  placeholder="Any"
                  step="100"
                  onChange={(v) => updateNum("max_cost_inr_per_kg", v)}
                />
                <ConstraintInput
                  label="Min Temp (°C)"
                  value={request.hard_constraints.min_service_temp_c}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_service_temp_c", v)}
                />
                <ConstraintInput
                  label="Min Yield (MPa)"
                  value={request.hard_constraints.min_yield_strength_mpa}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_yield_strength_mpa", v)}
                />

                {/* Non-Conductive RF-Safe Monochrome Toggle */}
                <div className="flex flex-col justify-end">
                  <span className="mb-1 text-[10.5px] font-medium text-[#52525B]">
                    Non-Conductive
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(
                      request.hard_constraints.require_non_conductive
                    )}
                    onClick={() =>
                      onConstraintsChange({
                        ...request.hard_constraints,
                        require_non_conductive:
                          !request.hard_constraints.require_non_conductive,
                      })
                    }
                    className="flex h-[30px] items-center justify-between rounded-[4px] border border-[#E4E4E7] bg-white px-2.5 text-[11px] font-medium text-[#0A0A0A] transition hover:border-[#A1A1AA]"
                  >
                    <span className="font-mono-num text-[10.5px]">RF-Safe</span>
                    <span
                      className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                        request.hard_constraints.require_non_conductive
                          ? "bg-[#0A0A0A]"
                          : "bg-[#D4D4D8]"
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full bg-white transition-transform ${
                          request.hard_constraints.require_non_conductive
                            ? "translate-x-3"
                            : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>

              {/* Extra Technical Numeric Bounds */}
              {mode === "technical" && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <ConstraintInput
                    label="Min Modulus (GPa)"
                    value={request.hard_constraints.min_youngs_modulus_gpa}
                    placeholder="Any"
                    onChange={(v) => updateNum("min_youngs_modulus_gpa", v)}
                  />
                  <ConstraintInput
                    label="Max Density (g/cm³)"
                    value={request.hard_constraints.max_density_g_cm3}
                    placeholder="Any"
                    step="0.1"
                    onChange={(v) => updateNum("max_density_g_cm3", v)}
                  />
                  <ConstraintInput
                    label="Min K_Ic (MPa√m)"
                    value={
                      request.hard_constraints.min_fracture_toughness_mpa_m05
                    }
                    placeholder="Any"
                    step="0.5"
                    onChange={(v) =>
                      updateNum("min_fracture_toughness_mpa_m05", v)
                    }
                  />
                  <ConstraintInput
                    label="Min Ductility (%)"
                    value={request.hard_constraints.min_ductility_pct}
                    placeholder="Any"
                    step="0.5"
                    onChange={(v) => updateNum("min_ductility_pct", v)}
                  />
                  <ConstraintInput
                    label="Min Elec Cond (MS/m)"
                    value={
                      request.hard_constraints.min_electrical_conductivity_ms_m
                    }
                    placeholder="Any"
                    step="1"
                    onChange={(v) =>
                      updateNum("min_electrical_conductivity_ms_m", v)
                    }
                  />
                  <ConstraintInput
                    label="Min Therm k (W/m·K)"
                    value={
                      request.hard_constraints.min_thermal_conductivity_w_mk
                    }
                    placeholder="Any"
                    step="5"
                    onChange={(v) =>
                      updateNum("min_thermal_conductivity_w_mk", v)
                    }
                  />
                </div>
              )}

              {/* Process Filter Dropdown */}
              <div>
                <label className="mb-1 block text-[10.5px] font-medium text-[#52525B]">
                  Process Filter
                </label>
                <select
                  value={selectedProcess}
                  onChange={(e) => handleProcessChange(e.target.value)}
                  className="w-full rounded-[4px] border border-[#E4E4E7] bg-white px-2.5 py-1.5 text-[11.5px] text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
                >
                  {PROCESS_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </section>

        {/* Compact 4-Slider TOPSIS Weight Balancer */}
        <section className="space-y-3 border-t border-[#E4E4E7] pt-4">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
              Priority Weights
            </span>
            <span className="font-mono-num text-[10.5px] font-medium text-[#0A0A0A]">
              Σ = 1.00
            </span>
          </div>

          <div className="space-y-2.5">
            {weightRows.map((row) => (
              <div key={row.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[#52525B]">{row.label}</span>
                  <span className="font-mono-num font-medium text-[#0A0A0A]">
                    {normW[row.key].toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round((request.weights[row.key] ?? 0) * 100)}
                  onChange={(e) => {
                    const rawVal = Number(e.target.value) / 100;
                    onWeightsChange({
                      ...request.weights,
                      [row.key]: rawVal,
                    });
                  }}
                  className="mono-slider w-full"
                />
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}

interface ConstraintInputProps {
  label: string;
  value: number | undefined;
  placeholder: string;
  step?: string;
  onChange: (value: string) => void;
}

function ConstraintInput({
  label,
  value,
  placeholder,
  step = "any",
  onChange,
}: ConstraintInputProps) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10.5px] font-medium text-[#52525B]">
        {label}
      </span>
      <input
        type="number"
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono-num h-[30px] w-full rounded-[4px] border border-[#E4E4E7] bg-white px-2 text-[11.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
      />
    </label>
  );
}
