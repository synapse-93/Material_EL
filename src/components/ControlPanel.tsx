import {
  Cpu,
  Flame,
  IndianRupee,
  Radio,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  normalizeWeights,
  type ComponentId,
  type HardConstraints,
  type TOPSISWeights,
  type UAVComponentProfile,
} from "../engine";

export type ControlTab = "simple" | "advanced";

export const QUICK_TOGGLES = [
  {
    id: "Crash Resistant",
    label: "Crash Resistant",
    hint: "K_Ic ≥ 4.0 · Ductility ≥ 2%",
    icon: ShieldAlert,
  },
  {
    id: "College Workshop / Low Budget",
    label: "College Workshop / Low Budget",
    hint: "≤ ₹2,500/kg · High Machinability",
    icon: IndianRupee,
  },
  {
    id: "High Heat Near Motors",
    label: "High Heat Near Motors",
    hint: "Service Temp ≥ 115 °C",
    icon: Flame,
  },
  {
    id: "GPS / RF Safe",
    label: "GPS / RF Safe",
    hint: "Non-Conductive Only",
    icon: Radio,
  },
] as const;

export const MANUFACTURING_PROCESSES = [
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

interface ControlPanelProps {
  activeTab: ControlTab;
  onTabChange: (tab: ControlTab) => void;
  components: UAVComponentProfile[];
  selectedComponentId: ComponentId;
  onSelectComponent: (id: ComponentId) => void;
  constraints: HardConstraints;
  onConstraintsChange: (next: HardConstraints) => void;
  weights: TOPSISWeights;
  onWeightsChange: (next: TOPSISWeights) => void;
  missionBrief: string;
  onMissionBriefChange: (value: string) => void;
  selectedChips: string[];
  onToggleChip: (chipId: string) => void;
  onAnalyzeMission: () => void;
  isAnalyzingMission: boolean;
  missionReasoning: string | null;
  missionSource: "gemini" | "deterministic-fallback" | null;
  onResetDefaults: () => void;
}

export function ControlPanel({
  activeTab,
  onTabChange,
  components,
  selectedComponentId,
  onSelectComponent,
  constraints,
  onConstraintsChange,
  weights,
  onWeightsChange,
  missionBrief,
  onMissionBriefChange,
  selectedChips,
  onToggleChip,
  onAnalyzeMission,
  isAnalyzingMission,
  missionReasoning,
  missionSource,
  onResetDefaults,
}: ControlPanelProps) {
  const normW = normalizeWeights(weights);

  const updateNumericConstraint = (
    key: keyof HardConstraints,
    raw: string
  ) => {
    const trimmed = raw.trim();
    const next = { ...constraints };
    if (trimmed === "") {
      delete next[key];
    } else {
      const parsed = Number(trimmed);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        (next as Record<string, unknown>)[key] = parsed;
      }
    }
    onConstraintsChange(next);
  };

  const toggleProcess = (proc: string) => {
    const current = constraints.allowed_processes ?? [];
    const exists = current.includes(proc);
    const updated = exists
      ? current.filter((p) => p !== proc)
      : [...current, proc];
    const next = { ...constraints };
    if (updated.length === 0) {
      delete next.allowed_processes;
    } else {
      next.allowed_processes = updated;
    }
    onConstraintsChange(next);
  };

  const sliderConfigs: Array<{
    key: keyof TOPSISWeights;
    label: string;
    sublabel: string;
  }> = [
    {
      key: "ashby_index",
      label: "Ashby Index",
      sublabel: "Physics Performance / Mass",
    },
    {
      key: "cost",
      label: "Cost Efficiency",
      sublabel: "Minimize ₹/kg",
    },
    {
      key: "temp_resistance",
      label: "Thermal Margin",
      sublabel: "Maximize °C Limit",
    },
    {
      key: "machinability",
      label: "Machinability",
      sublabel: "Workshop Ease (1–5)",
    },
  ];

  return (
    <aside className="flex flex-col border-b border-slate-800 bg-slate-900/80 lg:w-[380px] lg:shrink-0 lg:border-r lg:border-b-0">
      {/* Mode Switcher */}
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-3 py-2.5">
        <div className="grid w-full grid-cols-2 gap-1 rounded bg-slate-900 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => onTabChange("simple")}
            className={`flex items-center justify-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold tracking-wide uppercase transition ${
              activeTab === "simple"
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Simple Mode
          </button>
          <button
            type="button"
            onClick={() => onTabChange("advanced")}
            className={`flex items-center justify-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold tracking-wide uppercase transition ${
              activeTab === "advanced"
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            Advanced Mode
          </button>
        </div>
      </div>

      {/* Scrollable Control Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* Component Selector (shared across both modes) */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Target UAV Subsystem
            </label>
            <button
              type="button"
              onClick={onResetDefaults}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
              title="Restore default component constraints and weights"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {components.map((comp) => {
              const active = comp.id === selectedComponentId;
              return (
                <button
                  key={comp.id}
                  type="button"
                  onClick={() => onSelectComponent(comp.id)}
                  className={`flex items-center justify-between rounded border px-3 py-2 text-left transition ${
                    active
                      ? "border-sky-500/70 bg-sky-950/40 text-slate-100"
                      : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <div>
                    <div className="text-xs font-semibold">{comp.name}</div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      {comp.ashby_formula_label.split("(")[0].trim()}
                    </div>
                  </div>
                  {comp.default_hard_constraints.require_non_conductive && (
                    <span className="rounded border border-emerald-500/40 bg-emerald-950/60 px-1.5 py-0.5 font-mono-num text-[10px] font-medium text-emerald-300">
                      RF-SAFE
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {activeTab === "simple" ? (
          <>
            {/* Plain-English Mission Brief */}
            <section className="space-y-2">
              <label
                htmlFor="mission-brief"
                className="block text-[11px] font-semibold tracking-wider text-slate-400 uppercase"
              >
                Mission Brief (Plain English)
              </label>
              <textarea
                id="mission-brief"
                rows={3}
                value={missionBrief}
                onChange={(e) => onMissionBriefChange(e.target.value)}
                placeholder="e.g., 5kg agricultural quadcopter rotor boom for a college team under ₹2,000/kg, CNC machined, must survive rough field landings..."
                className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={onAnalyzeMission}
                disabled={isAnalyzingMission}
                className="flex w-full items-center justify-center gap-2 rounded border border-sky-500/60 bg-sky-600/25 px-3 py-2 text-xs font-semibold tracking-wide text-sky-200 uppercase transition hover:bg-sky-600/35 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Cpu className="h-3.5 w-3.5" />
                {isAnalyzingMission ? "Parsing Mission..." : "Analyze Mission"}
              </button>
              {missionReasoning && (
                <div className="rounded border border-slate-700/80 bg-slate-950/90 p-2.5 text-[11px] leading-relaxed text-slate-300">
                  <div className="mb-1 flex items-center justify-between font-mono-num text-[10px] uppercase">
                    <span className="text-sky-400">Auto-Applied Parameters</span>
                    <span className="text-slate-500">{missionSource}</span>
                  </div>
                  {missionReasoning}
                </div>
              )}
            </section>

            {/* Quick Constraint Toggles */}
            <section className="space-y-2">
              <div className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Operational Quick Toggles
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {QUICK_TOGGLES.map((chip) => {
                  const Icon = chip.icon;
                  const active = selectedChips.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => onToggleChip(chip.id)}
                      className={`flex items-center justify-between rounded border px-3 py-2 text-left transition ${
                        active
                          ? "border-amber-500/70 bg-amber-950/35 text-amber-100"
                          : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={`h-3.5 w-3.5 ${
                            active ? "text-amber-400" : "text-slate-500"
                          }`}
                        />
                        <div>
                          <div className="text-xs font-medium">{chip.label}</div>
                          <div className="font-mono-num text-[10px] text-slate-400">
                            {chip.hint}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`h-2.5 w-2.5 rounded-sm border ${
                          active
                            ? "border-amber-400 bg-amber-400"
                            : "border-slate-600 bg-slate-900"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Advanced Mode Numeric Bounds */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Hard Constraint Bounds (SI)
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                  <input
                    type="checkbox"
                    checked={Boolean(constraints.require_non_conductive)}
                    onChange={(e) =>
                      onConstraintsChange({
                        ...constraints,
                        require_non_conductive: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 accent-emerald-500"
                  />
                  RF-Safe Only
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <NumericField
                  label="Min Yield Strength"
                  unit="MPa"
                  value={constraints.min_yield_strength_mpa}
                  onChange={(v) =>
                    updateNumericConstraint("min_yield_strength_mpa", v)
                  }
                  placeholder="e.g. 150"
                />
                <NumericField
                  label="Min Modulus (E)"
                  unit="GPa"
                  value={constraints.min_youngs_modulus_gpa}
                  onChange={(v) =>
                    updateNumericConstraint("min_youngs_modulus_gpa", v)
                  }
                  placeholder="e.g. 20"
                />
                <NumericField
                  label="Min Ductility"
                  unit="%"
                  value={constraints.min_ductility_pct}
                  onChange={(v) =>
                    updateNumericConstraint("min_ductility_pct", v)
                  }
                  placeholder="e.g. 2.0"
                />
                <NumericField
                  label="Max Density (ρ)"
                  unit="g/cm³"
                  step="0.1"
                  value={constraints.max_density_g_cm3}
                  onChange={(v) =>
                    updateNumericConstraint("max_density_g_cm3", v)
                  }
                  placeholder="e.g. 3.0"
                />
                <NumericField
                  label="Max Cost Cap"
                  unit="₹/kg"
                  step="100"
                  value={constraints.max_cost_inr}
                  onChange={(v) => updateNumericConstraint("max_cost_inr", v)}
                  placeholder="e.g. 5000"
                />
                <NumericField
                  label="Min Service Temp"
                  unit="°C"
                  value={constraints.min_service_temp_c}
                  onChange={(v) =>
                    updateNumericConstraint("min_service_temp_c", v)
                  }
                  placeholder="e.g. 100"
                />
              </div>

              {/* Allowed Processes Multi-Select */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                    <Wrench className="h-3 w-3" />
                    Allowed Processes
                  </span>
                  {constraints.allowed_processes &&
                    constraints.allowed_processes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...constraints };
                          delete next.allowed_processes;
                          onConstraintsChange(next);
                        }}
                        className="text-[10px] text-sky-400 hover:text-sky-300"
                      >
                        Clear ({constraints.allowed_processes.length})
                      </button>
                    )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {MANUFACTURING_PROCESSES.map((proc) => {
                    const selected = (
                      constraints.allowed_processes ?? []
                    ).includes(proc);
                    return (
                      <button
                        key={proc}
                        type="button"
                        onClick={() => toggleProcess(proc)}
                        className={`rounded border px-2 py-1 text-[10px] font-medium transition ${
                          selected
                            ? "border-sky-500/70 bg-sky-500/20 text-sky-200"
                            : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                        }`}
                      >
                        {proc}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </>
        )}

        {/* Live TOPSIS Priority Weight Sliders (shared across Simple & Advanced) */}
        <section className="space-y-3 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              TOPSIS Priority Weights
            </span>
            <span className="font-mono-num text-[10px] text-slate-400">
              Σw = 1.00
            </span>
          </div>

          <div className="space-y-2.5">
            {sliderConfigs.map((cfg) => {
              const rawVal = weights[cfg.key];
              const pct = Math.round(normW[cfg.key] * 100);
              return (
                <div key={cfg.key} className="space-y-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <div>
                      <span className="font-medium text-slate-200">
                        {cfg.label}
                      </span>
                      <span className="ml-1.5 text-[10px] text-slate-500">
                        {cfg.sublabel}
                      </span>
                    </div>
                    <span className="font-mono-num text-xs font-semibold text-sky-300">
                      {pct}%{" "}
                      <span className="text-[10px] font-normal text-slate-500">
                        ({normW[cfg.key].toFixed(2)})
                      </span>
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(rawVal * 100)}
                    onChange={(e) => {
                      const nextVal = Number(e.target.value) / 100;
                      onWeightsChange({
                        ...weights,
                        [cfg.key]: nextVal,
                      });
                    }}
                    className="eng-slider w-full"
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}

interface NumericFieldProps {
  label: string;
  unit: string;
  value: number | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  step?: string;
}

function NumericField({
  label,
  unit,
  value,
  onChange,
  placeholder,
  step = "any",
}: NumericFieldProps) {
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between text-[10px] font-medium text-slate-400">
        <span>{label}</span>
        <span className="font-mono-num text-slate-500">{unit}</span>
      </div>
      <input
        type="number"
        step={step}
        min={0}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono-num w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-sky-500 focus:outline-none"
      />
    </label>
  );
}
