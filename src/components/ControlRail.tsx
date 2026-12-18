import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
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
  type RankedMaterial,
} from "../engine";
import { VIVA_DEMO_PRESETS, type VivaPresetId } from "./TopInstrumentHeader";

export type WorkbenchMode = "simple" | "technical";
export type PriorityPresetMode = "performance" | "balanced" | "low_cost";

const PRIORITY_PRESET_WEIGHTS: Record<PriorityPresetMode, PriorityWeights> = {
  performance: {
    ashby: 0.65,
    cost: 0.05,
    thermal: 0.2,
    machinability: 0.1,
    strength: 0,
  },
  balanced: {
    ashby: 0.45,
    cost: 0.25,
    thermal: 0.15,
    machinability: 0.15,
    strength: 0,
  },
  low_cost: {
    ashby: 0.25,
    cost: 0.5,
    thermal: 0.1,
    machinability: 0.15,
    strength: 0,
  },
};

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
  "Pipe Extrusion",
  "Waterjet",
  "Sheet Bending",
  "Wire Drawing",
  "Wire Extrusion",
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface ControlRailProps {
  activePresetId: VivaPresetId | null;
  onSelectPreset: (presetId: VivaPresetId) => void;
  request: PredictionRequest;
  onSelectProfile: (profileId: ProfileId) => void;
  onConstraintsChange: (next: HardConstraints) => void;
  onWeightsChange: (next: PriorityWeights) => void;
  onFormulaChange: (next: AshbyFormula, objectiveLabel?: string) => void;
  queryText: string;
  onQueryTextChange: (value: string) => void;
  onAnalyzeQuery: (overrideBrief?: string) => void;
  isAnalyzing: boolean;
  parseNote: {
    reasoning: string;
    source: string;
    ai_status?: "live" | "fallback_error" | "offline";
    parse_error?: string;
    model_used?: string;
  } | null;
  onResetProfile: () => void;
  top3: RankedMaterial[];
  bayAId: string;
  bayBId: string;
  onAssignBayA: (id: string) => void;
  onAssignBayB: (id: string) => void;
  activeConstraintsSummary: string[];
}

export function ControlRail({
  activePresetId,
  onSelectPreset,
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
  top3,
  bayAId,
  bayBId,
  onAssignBayA,
  onAssignBayB,
  activeConstraintsSummary,
}: ControlRailProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const speechSupported = getSpeechRecognitionCtor() !== null;

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const normW = normalizeWeights(request.weights);
  const resolvedExpr = resolveAshbyExpression(request.ashby_formula);

  const activePriorityPreset: PriorityPresetMode | null = (() => {
    for (const key of ["performance", "balanced", "low_cost"] as const) {
      const target = PRIORITY_PRESET_WEIGHTS[key];
      const dist =
        Math.abs(normW.ashby - target.ashby) +
        Math.abs(normW.cost - target.cost) +
        Math.abs(normW.thermal - target.thermal) +
        Math.abs(normW.machinability - target.machinability);
      if (dist < 0.08) return key;
    }
    return null;
  })();

  const handleToggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onQueryTextChange(transcript);
        onAnalyzeQuery(transcript);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);

    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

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
    { key: "thermal", label: "Thermal Limit" },
    { key: "machinability", label: "Machinability" },
  ];

  return (
    <section className="no-print space-y-3">
      {/* Main Full-Width Mission Command Bar */}
      <div className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-[0_12px_36px_-22px_rgba(0,0,0,0.45)]">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          {/* Natural-Language Query Input */}
          <div className="flex flex-1 items-center gap-2.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 transition focus-within:border-[var(--accent)]">
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
            <input
              id="nl-mission-query"
              type="text"
              value={queryText}
              onChange={(e) => onQueryTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAnalyzeQuery();
                }
              }}
              placeholder="Describe your part or requirements (e.g. Budget corrosion-free water pipe, 185 °C motor mount)…"
              className="h-8 w-full bg-transparent text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleVoice}
                title={isListening ? "Stop voice input" : "Speak query"}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-medium transition active:scale-95 ${
                  isListening
                    ? "animate-pulse bg-[var(--signal-rose)] text-white"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-3.5 w-3.5" />
                    <span>Listening</span>
                  </>
                ) : (
                  <Mic className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>

          {/* Primary Action + Collapsible Filter Trigger */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onAnalyzeQuery()}
              disabled={isAnalyzing}
              className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-[var(--accent)] px-5 text-[13px] font-semibold text-[var(--accent-ink)] transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-60"
            >
              <span>{isAnalyzing ? "Analyzing…" : "Analyze"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex h-11 items-center gap-2 rounded-[10px] border px-3.5 text-[12.5px] font-semibold transition active:scale-[0.98] ${
                filtersOpen
                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters &amp; Weights</span>
              {activeConstraintsSummary.length > 0 && (
                <span className="font-mono-num rounded-full bg-[var(--accent)]/20 px-1.5 py-0.5 text-[10.5px] text-[var(--accent)]">
                  {activeConstraintsSummary.length}
                </span>
              )}
              {filtersOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Second Row: Scenario Pills + Active Formula / Constraints Summary */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
              Scenarios:
            </span>
            {VIVA_DEMO_PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  title={preset.hint}
                  className={`h-7 rounded-full border px-3 text-[12px] font-medium transition active:scale-[0.97] ${
                    active
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="font-mono-num flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
            <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[var(--ink-primary)]">
              {describeAshbyFormula(request.ashby_formula).formula_string}
            </span>
            {activeConstraintsSummary.slice(0, 3).map((item) => (
              <span
                key={item}
                className="rounded-full border border-[var(--border-hairline)] px-2.5 py-0.5"
              >
                {item}
              </span>
            ))}
            {activeConstraintsSummary.length > 3 && (
              <button
                type="button"
                onClick={() => setFiltersOpen(true)}
                className="rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[var(--accent)] hover:border-[var(--accent)]"
              >
                +{activeConstraintsSummary.length - 3} more
              </button>
            )}
          </div>
        </div>

        {/* Live AI Parse Reasoning Banner (when query parsed) */}
        {parseNote && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-2 text-[12.5px]">
            <div className="flex items-start gap-2 text-[var(--ink-primary)]">
              <span className="font-mono-num mt-0.5 shrink-0 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-ink)]">
                {parseNote.ai_status === "live"
                  ? "AeroMat AI"
                  : parseNote.ai_status === "fallback_error"
                    ? "AeroMat Engine"
                    : "Deterministic"}
              </span>
              <span className="leading-snug text-[var(--ink-primary)]">
                {parseNote.reasoning}
              </span>
            </div>
            {parseNote.parse_error && (
              <span className="font-mono-num text-[11px] text-[var(--signal-rose)]">
                {parseNote.parse_error}
              </span>
            )}
          </div>
        )}

        {/* Collapsible 3-Column Filters, Ashby Formula & Priority Weights Panel */}
        {filtersOpen && (
          <div className="mt-3 grid grid-cols-1 gap-5 border-t border-[var(--border-hairline)] pt-4 lg:grid-cols-12">
            {/* Column 1: Optimization Priority & Weights */}
            <div className="space-y-3 lg:col-span-4">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                  Priority Weights
                </span>
                <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                  Σ = 1.00
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "performance", label: "Max Perf" },
                    { id: "balanced", label: "Balanced" },
                    { id: "low_cost", label: "Low Cost" },
                  ] as const
                ).map((opt) => {
                  const active = activePriorityPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onWeightsChange({ ...PRIORITY_PRESET_WEIGHTS[opt.id] })
                      }
                      className={`h-8 rounded-[8px] border text-[12px] font-semibold transition active:scale-[0.97] ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-1">
                {weightRows.map((row) => {
                  const rawPct = Math.round((request.weights[row.key] ?? 0) * 100);
                  return (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-[var(--ink-secondary)]">
                          {row.label}
                        </span>
                        <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                          {normW[row.key].toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={row.label}
                        min={0}
                        max={100}
                        step={5}
                        value={rawPct}
                        onChange={(e) => {
                          const rawVal = Number(e.target.value) / 100;
                          onWeightsChange({
                            ...request.weights,
                            [row.key]: rawVal,
                          });
                        }}
                        style={{
                          background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${rawPct}%, var(--slider-track) ${rawPct}%, var(--slider-track) 100%)`,
                        }}
                        className="console-slider w-full"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Column 2: Objective Profile & Custom Ashby Formula */}
            <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                  Objective &amp; Ashby Index
                </span>
                <button
                  type="button"
                  onClick={onResetProfile}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--accent)]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset defaults
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {COMPONENT_PRESETS.map((preset) => {
                  const active = request.profile_id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectProfile(preset.id)}
                      className={`h-8 truncate rounded-[8px] border px-2.5 text-left text-[12px] font-medium transition ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
                  className={`h-8 truncate rounded-[8px] border px-2.5 text-left text-[12px] font-medium transition ${
                    request.profile_id === "custom"
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  Custom Formula
                </button>
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Ashby Numerator"
                    value={resolvedExpr.numerator}
                    onChange={(e) =>
                      onFormulaChange({
                        ...resolvedExpr,
                        numerator: e.target.value as NumericPropertyKey,
                        label: "Custom Structured Objective",
                      })
                    }
                    className="h-8 min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  >
                    {NUMERIC_PROPERTY_KEYS.map((k) => (
                      <option key={k} value={k}>
                        Num: {PROPERTY_METADATA[k].label} ({PROPERTY_METADATA[k].symbol})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    aria-label="Numerator exponent"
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
                    className="font-mono-num h-8 w-14 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1 text-center text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Ashby Denominator"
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
                    className="h-8 min-w-0 flex-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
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
                    aria-label="Denominator exponent"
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
                    className="font-mono-num h-8 w-14 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1 text-center text-[12px] text-[var(--ink-primary)] disabled:opacity-40 focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Column 3: Hard Screening Gates */}
            <div className="space-y-3 border-t border-[var(--border-hairline)] pt-4 lg:col-span-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <span className="block text-[12.5px] font-semibold text-[var(--ink-primary)]">
                Hard Screening Constraints
              </span>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <ConstraintInput
                  label="Max ₹/kg"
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
                  label="Min σ_y (MPa)"
                  value={request.hard_constraints.min_yield_strength_mpa}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_yield_strength_mpa", v)}
                />
                <ConstraintInput
                  label="Min E (GPa)"
                  value={request.hard_constraints.min_youngs_modulus_gpa}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_youngs_modulus_gpa", v)}
                />
                <ConstraintInput
                  label="Max ρ (g/cm³)"
                  value={request.hard_constraints.max_density_g_cm3}
                  placeholder="Any"
                  step="0.1"
                  onChange={(v) => updateNum("max_density_g_cm3", v)}
                />
                <ConstraintInput
                  label="Min σ_e (MS/m)"
                  value={request.hard_constraints.min_electrical_conductivity_ms_m}
                  placeholder="Any"
                  step="1"
                  onChange={(v) =>
                    updateNum("min_electrical_conductivity_ms_m", v)
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                  className="flex h-8 items-center justify-between rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] transition hover:border-[var(--border-strong)]"
                >
                  <span>RF-Safe Insulator</span>
                  <span
                    className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                      request.hard_constraints.require_non_conductive
                        ? "bg-[var(--accent)]"
                        : "bg-[var(--slider-track)]"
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

                <select
                  aria-label="Process Filter"
                  value={selectedProcess}
                  onChange={(e) => handleProcessChange(e.target.value)}
                  className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
                >
                  {PROCESS_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Top-3 Material Winners Ribbon (always visible after screening) */}
      {top3.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          {top3.map((row) => {
            const m = row.material;
            const isA = bayAId === m.id;
            const isB = bayBId === m.id;
            const pct = Math.round(row.topsis_score * 100);
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-3 rounded-[12px] border px-3.5 py-2.5 transition ${
                  row.rank === 1
                    ? "border-[var(--accent)]/40 bg-[var(--bg-surface)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-surface)]/80"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono-num text-[11px] font-bold ${
                        row.rank === 1
                          ? "text-[var(--accent)]"
                          : "text-[var(--ink-muted)]"
                      }`}
                    >
                      #{row.rank}
                    </span>
                    <span className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                      {m.name}
                    </span>
                  </div>
                  <div className="font-mono-num mt-0.5 flex items-center gap-2 text-[11px] text-[var(--ink-secondary)]">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {pct}% match
                    </span>
                    <span>·</span>
                    <span>₹{m.cost_inr_per_kg.toLocaleString("en-IN")}/kg</span>
                    <span>·</span>
                    <span>{m.category}</span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAssignBayA(m.id)}
                    className={`font-mono-num h-7 rounded-[7px] border px-2 text-[11px] font-semibold transition active:scale-95 ${
                      isA
                        ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Bay A
                  </button>
                  <button
                    type="button"
                    onClick={() => onAssignBayB(m.id)}
                    className={`font-mono-num h-7 rounded-[7px] border px-2 text-[11px] font-semibold transition active:scale-95 ${
                      isB
                        ? "border-[var(--signal-amber)] bg-[var(--signal-amber)] text-[var(--accent-ink)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--signal-amber)] hover:text-[var(--ink-primary)]"
                    }`}
                  >
                    Bay B
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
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
      <span className="mb-1 block truncate text-[11px] font-medium text-[var(--ink-muted)]">
        {label}
      </span>
      <input
        type="number"
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono-num h-8 w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
      />
    </label>
  );
}
