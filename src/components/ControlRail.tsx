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
  "Wire Drawing",
  "Wire Extrusion",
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
    { key: "cost", label: "Unit Cost (₹/kg)" },
    { key: "thermal", label: "Thermal Stability" },
    { key: "machinability", label: "Machinability" },
  ];

  return (
    <aside className="no-print flex flex-col border-b border-[#D4D3CC] bg-[#EAE9E3] lg:sticky lg:top-[52px] lg:h-[calc(100vh-52px)] lg:w-[310px] lg:shrink-0 lg:border-r lg:border-b-0">
      <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-4 py-4">
        {/* Console Title + Simple/Technical Switch */}
        <div className="flex items-center justify-between gap-2 border-b border-[#D4D3CC] pb-3">
          <div>
            <div className="font-display text-[12px] font-bold tracking-[0.04em] text-[#111214] uppercase">
              Control Console
            </div>
            <div className="font-mono-num text-[9.5px] tracking-[0.05em] text-[#57585C] uppercase">
              TOPSIS Calibration Rig
            </div>
          </div>
          <div className="flex items-center gap-1">
            <div className="inline-flex rounded-[3px] border border-[#D4D3CC] bg-[#DFDED7] p-0.5 font-mono-num text-[10px]">
              <button
                type="button"
                onClick={() => onModeChange("simple")}
                className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                  mode === "simple"
                    ? "bg-[#111214] text-[#F2F1EC]"
                    : "text-[#57585C] hover:text-[#111214]"
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => onModeChange("technical")}
                className={`rounded-[2px] px-2 py-0.5 font-medium transition ${
                  mode === "technical"
                    ? "bg-[#111214] text-[#F2F1EC]"
                    : "text-[#57585C] hover:text-[#111214]"
                }`}
              >
                Tech
              </button>
            </div>
            <button
              type="button"
              onClick={onResetProfile}
              title="Reset profile defaults"
              className="flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#D4D3CC] bg-[#F2F1EC] text-[#57585C] transition hover:border-[#111214] hover:text-[#111214] active:scale-95"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Mission / Material Query Input + Safety Orange Execute Button */}
        <section className="space-y-2">
          <label
            htmlFor="nl-mission-query"
            className="font-mono-num block text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase"
          >
            Mission / Material Query
          </label>
          <textarea
            id="nl-mission-query"
            rows={3}
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            placeholder="e.g., A wire for 230W charging cable, or 1.6m hexacopter rotor boom 135N thrust..."
            className="font-mono-num w-full resize-none rounded-[3px] border border-[#111214]/40 bg-[#F7F6F2] px-2.5 py-2 text-[11.5px] leading-[1.45] text-[#111214] placeholder:text-[#8A8B8E] focus:border-[#111214] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            onClick={onAnalyzeQuery}
            disabled={isAnalyzing}
            className="font-mono-num flex w-full items-center justify-between rounded-[3px] bg-[#FF4D00] px-3 py-2 text-[11.5px] font-bold tracking-[0.06em] text-white uppercase transition duration-150 hover:bg-[#E04400] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{isAnalyzing ? "PARSING QUERY..." : "EXECUTE QUERY"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {parseNote && (
            <div className="space-y-1 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 py-2 text-[11px] leading-[1.4] text-[#57585C]">
              <div className="font-mono-num flex items-center justify-between text-[9.5px] font-semibold tracking-[0.05em] uppercase">
                <span className="text-[#111214]">
                  {parseNote.ai_status === "live"
                    ? "QUERY PARSED · HYBRID ENGINE"
                    : parseNote.ai_status === "fallback_error"
                      ? "PARSED · DETERMINISTIC FALLBACK"
                      : "PARSED · LOCAL DETERMINISTIC"}
                </span>
              </div>
              <p>{parseNote.reasoning}</p>
              {parseNote.parse_error && (
                <div className="font-mono-num border-t border-[#D4D3CC] pt-1 text-[9.5px] text-[#B91C1C]">
                  Fallback note: {parseNote.parse_error}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 2-Column 6-Mode Subsystem / Objective Selector */}
        <section className="space-y-2 border-t border-[#D4D3CC] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase">
              Subsystem / Objective
            </span>
            <span className="font-mono-num text-[9.5px] text-[#8A8B8E]">
              06 MODES
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {COMPONENT_PRESETS.map((preset) => {
              const active = request.profile_id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectProfile(preset.id)}
                  className={`truncate rounded-[3px] border px-2.5 py-2 text-left text-[11.5px] font-medium transition duration-150 active:scale-[0.97] ${
                    active
                      ? "border-[#111214] bg-[#111214] font-semibold text-[#F2F1EC]"
                      : "border-[#D4D3CC] bg-[#F7F6F2] text-[#57585C] hover:border-[#111214]/40 hover:text-[#111214]"
                  }`}
                >
                  {preset.id === "electronics_bay"
                    ? "Electronics Bay"
                    : preset.id === "motor_mount"
                      ? "Motor Mount"
                      : preset.name.split(" / ")[0]}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => onSelectProfile("custom")}
              className={`truncate rounded-[3px] border px-2.5 py-2 text-left text-[11.5px] font-medium transition duration-150 active:scale-[0.97] ${
                request.profile_id === "custom"
                  ? "border-[#111214] bg-[#111214] font-semibold text-[#F2F1EC]"
                  : "border-[#D4D3CC] bg-[#F7F6F2] text-[#57585C] hover:border-[#111214]/40 hover:text-[#111214]"
              }`}
            >
              Custom Query
            </button>
          </div>
        </section>

        {/* Custom Structured Ashby Objective Formula (Technical mode or Custom profile) */}
        {(mode === "technical" || request.profile_id === "custom") && (
          <section className="space-y-2 border-t border-[#D4D3CC] pt-3.5">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase">
                Ashby Formula
              </span>
              <span className="font-mono-num truncate text-[10px] font-semibold text-[#FF4D00]">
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
                  className="min-w-0 flex-1 truncate rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 py-1.5 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none"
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
                  className="font-mono-num w-12 shrink-0 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1 py-1.5 text-center text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none"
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
                  className="min-w-0 flex-1 truncate rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 py-1.5 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none"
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
                  className="font-mono-num w-12 shrink-0 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1 py-1.5 text-center text-[11px] text-[#111214] disabled:bg-[#E1E0D9] disabled:text-[#8A8B8E] focus:border-[#111214] focus:outline-none"
                />
              </div>
            </div>
          </section>
        )}

        {/* Hardware-Styled Calibrated TOPSIS Priority Weight Sliders */}
        <section className="space-y-3 border-t border-[#D4D3CC] pt-3.5">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase">
              TOPSIS Priority Weights
            </span>
            <span className="font-mono-num text-[10.5px] font-bold text-[#111214]">
              Σ = 1.00
            </span>
          </div>

          <div className="space-y-3">
            {weightRows.map((row) => (
              <div key={row.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-medium text-[#111214]">{row.label}</span>
                  <span className="font-mono-num rounded-[2px] bg-[#111214] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#F2F1EC]">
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
                  className="console-slider w-full"
                />
                {/* Calibrated etched vertical ticks */}
                <div
                  className="flex justify-between px-0.5"
                  aria-hidden="true"
                >
                  {Array.from({ length: 11 }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`block w-[1px] ${
                        idx % 5 === 0 ? "h-1.5 bg-[#57585C]" : "h-1 bg-[#C0BFB7]"
                      }`}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Collapsible Hard Constraints Accordion */}
        <section className="border-t border-[#D4D3CC] pt-3.5">
          <button
            type="button"
            onClick={() => setConstraintsOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#111214] uppercase">
              Hard Constraints
            </span>
            {constraintsOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#57585C]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#57585C]" />
            )}
          </button>

          {constraintsOpen && (
            <div className="mt-2.5 space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5">
                <ConstraintInput
                  label="MAX ₹/KG"
                  value={request.hard_constraints.max_cost_inr_per_kg}
                  placeholder="Any"
                  step="100"
                  onChange={(v) => updateNum("max_cost_inr_per_kg", v)}
                />
                <ConstraintInput
                  label="MIN °C"
                  value={request.hard_constraints.min_service_temp_c}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_service_temp_c", v)}
                />
                <ConstraintInput
                  label="MIN MPa"
                  value={request.hard_constraints.min_yield_strength_mpa}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_yield_strength_mpa", v)}
                />
              </div>

              {/* RF-Safe Dielectric Hardware Toggle */}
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
                className="flex w-full items-center justify-between rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 py-2 text-[11.5px] font-medium text-[#111214] transition hover:border-[#111214]/40 active:scale-[0.99]"
              >
                <span>RF-Safe Dielectric Only</span>
                <span
                  className={`inline-flex h-4 w-7 items-center rounded-[2px] border p-0.5 transition ${
                    request.hard_constraints.require_non_conductive
                      ? "border-[#FF4D00] bg-[#FF4D00]"
                      : "border-[#B6B5AE] bg-[#DFDED7]"
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-[1px] bg-white transition-transform ${
                      request.hard_constraints.require_non_conductive
                        ? "translate-x-3"
                        : "translate-x-0"
                    }`}
                  />
                </span>
              </button>

              {mode === "technical" && (
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <ConstraintInput
                    label="MIN E (GPa)"
                    value={request.hard_constraints.min_youngs_modulus_gpa}
                    placeholder="Any"
                    onChange={(v) => updateNum("min_youngs_modulus_gpa", v)}
                  />
                  <ConstraintInput
                    label="MAX ρ (g/cm³)"
                    value={request.hard_constraints.max_density_g_cm3}
                    placeholder="Any"
                    step="0.1"
                    onChange={(v) => updateNum("max_density_g_cm3", v)}
                  />
                  <ConstraintInput
                    label="MIN σ_e (MS/m)"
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
                    label="MIN k (W/m·K)"
                    value={
                      request.hard_constraints.min_thermal_conductivity_w_mk
                    }
                    placeholder="Any"
                    step="5"
                    onChange={(v) =>
                      updateNum("min_thermal_conductivity_w_mk", v)
                    }
                  />
                  <ConstraintInput
                    label="MIN K_Ic"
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
                    label="MIN ELONG (%)"
                    value={request.hard_constraints.min_ductility_pct}
                    placeholder="Any"
                    step="0.5"
                    onChange={(v) => updateNum("min_ductility_pct", v)}
                  />
                </div>
              )}

              <div>
                <label className="font-mono-num mb-1 block text-[9.5px] font-semibold tracking-[0.05em] text-[#57585C] uppercase">
                  Process Filter
                </label>
                <select
                  value={selectedProcess}
                  onChange={(e) => handleProcessChange(e.target.value)}
                  className="w-full rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 py-1.5 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none"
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
      </div>

      {/* Console Hardware Status Footer */}
      <div className="font-mono-num flex items-center justify-between border-t border-[#D4D3CC] bg-[#E2E1DA] px-4 py-2 text-[9.5px] font-semibold tracking-[0.05em] text-[#57585C] uppercase">
        <span>SOLVER: EULER-BERNOULLI</span>
        <span className="text-[#111214]">READY</span>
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
    <label className="block min-w-0">
      <span className="font-mono-num mb-0.5 block truncate text-[9px] font-semibold tracking-[0.04em] text-[#57585C] uppercase">
        {label}
      </span>
      <input
        type="number"
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono-num h-[28px] w-full rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1.5 text-[11px] text-[#111214] placeholder:text-[#A1A1AA] focus:border-[#111214] focus:bg-white focus:outline-none"
      />
    </label>
  );
}
