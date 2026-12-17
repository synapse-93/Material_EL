import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  RotateCcw,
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
} from "../engine";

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

// Minimal ambient typings for Web Speech API (Chrome/Edge)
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
  mode: WorkbenchMode;
  onModeChange: (mode: WorkbenchMode) => void;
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
  const [advancedWeightsOpen, setAdvancedWeightsOpen] = useState(false);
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

  // Determine which of the 3 clean priority presets best matches active weights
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
    <aside className="no-print flex flex-col border-b border-[#D4D3CC] bg-[#EAE9E3] transition-colors dark:border-[#282E38] dark:bg-[#13161B] lg:sticky lg:top-[54px] lg:h-[calc(100vh-54px)] lg:w-[304px] lg:shrink-0 lg:border-r lg:border-b-0">
      <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-3.5 py-4">
        {/* Console Title + Simple/Technical Switch */}
        <div className="flex items-center justify-between gap-2 border-b border-[#D4D3CC] pb-3 dark:border-[#282E38]">
          <div>
            <div className="font-display text-[12px] font-bold tracking-[0.04em] text-[#111214] uppercase dark:text-[#F3F4F6]">
              Control Console
            </div>
            <div className="font-mono-num text-[9.5px] tracking-[0.05em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
              Screening &amp; Priority Rig
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex h-6 items-center rounded-[3px] border border-[#D4D3CC] bg-[#DFDED7] p-0.5 font-mono-num text-[10px] dark:border-[#282E38] dark:bg-[#0F1217]">
              <button
                type="button"
                onClick={() => onModeChange("simple")}
                className={`h-full rounded-[2px] px-2 font-medium transition ${
                  mode === "simple"
                    ? "bg-[#111214] text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                    : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => onModeChange("technical")}
                className={`h-full rounded-[2px] px-2 font-medium transition ${
                  mode === "technical"
                    ? "bg-[#111214] text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                    : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
                }`}
              >
                Tech
              </button>
            </div>
            <button
              type="button"
              onClick={onResetProfile}
              title="Reset profile defaults"
              className="flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#D4D3CC] bg-[#F2F1EC] text-[#57585C] transition hover:border-[#111214] hover:text-[#111214] active:scale-95 dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB] dark:hover:border-[#9AA0AB] dark:hover:text-[#F3F4F6]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Mission / Material Query Input + Voice Mic + Execute */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="nl-mission-query"
              className="font-mono-num block text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase dark:text-[#9AA0AB]"
            >
              Mission / Part Query
            </label>
            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleVoice}
                title={
                  isListening
                    ? "Stop voice input"
                    : "Speak engineering query (Web Speech API)"
                }
                className={`font-mono-num inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9.5px] font-semibold transition active:scale-95 ${
                  isListening
                    ? "animate-pulse border-[#FF4D00] bg-[#FF4D00] text-white"
                    : "border-[#D4D3CC] bg-[#F7F6F2] text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:hover:border-[#FF4D00]"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-3 w-3" />
                    LISTENING
                  </>
                ) : (
                  <>
                    <Mic className="h-3 w-3 text-[#FF4D00]" />
                    VOICE
                  </>
                )}
              </button>
            )}
          </div>
          <textarea
            id="nl-mission-query"
            rows={3}
            value={queryText}
            onChange={(e) => onQueryTextChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onAnalyzeQuery();
              }
            }}
            placeholder="e.g., Pressurized cold water pipe, A wire for 230W charging cable, or lightweight 250°C bracket..."
            className="font-mono-num w-full resize-none rounded-[3px] border border-[#111214]/40 bg-[#F7F6F2] px-2.5 py-2 text-[11.5px] leading-[1.45] text-[#111214] placeholder:text-[#8A8B8E] focus:border-[#111214] focus:bg-white focus:outline-none dark:border-[#282E38] dark:bg-[#0F1217] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280] dark:focus:border-[#FF4D00] dark:focus:bg-[#191D24]"
          />
          <button
            type="button"
            onClick={() => onAnalyzeQuery()}
            disabled={isAnalyzing}
            className="font-mono-num flex w-full items-center justify-between rounded-[3px] bg-[#111214] px-3 py-2 text-[11.5px] font-bold tracking-[0.06em] text-[#F2F1EC] uppercase transition duration-150 hover:bg-[#FF4D00] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#FF4D00] dark:text-white dark:hover:bg-[#E04400]"
          >
            <span>{isAnalyzing ? "PARSING QUERY..." : "ANALYZE QUERY"}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>

          {parseNote && (
            <div className="space-y-1 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 py-2 text-[11px] leading-[1.4] text-[#57585C] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#B4BAC5]">
              <div className="font-mono-num flex items-center justify-between text-[9.5px] font-semibold tracking-[0.05em] uppercase">
                <span className="text-[#111214] dark:text-[#F3F4F6]">
                  {parseNote.ai_status === "live"
                    ? "PARSED · LIVE AI"
                    : parseNote.ai_status === "fallback_error"
                      ? "PARSED · FALLBACK ENGINE"
                      : "PARSED · LOCAL DETERMINISTIC"}
                </span>
              </div>
              <p>{parseNote.reasoning}</p>
              {parseNote.parse_error && (
                <div className="font-mono-num border-t border-[#D4D3CC] pt-1 text-[9.5px] text-[#B91C1C] dark:border-[#282E38] dark:text-[#F87171]">
                  Fallback: {parseNote.parse_error}
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3 Clean Priority Mode Buttons + Collapsible Advanced Weights */}
        <section className="space-y-2 border-t border-[#D4D3CC] pt-3.5 dark:border-[#282E38]">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
              Optimization Priority
            </span>
            <span className="font-mono-num text-[9.5px] font-semibold text-[#111214] dark:text-[#F3F4F6]">
              Σ = 1.00
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1">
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
                  className={`font-mono-num h-7 rounded-[3px] border px-1.5 text-[10.5px] font-semibold transition active:scale-[0.97] ${
                    active
                      ? "border-[#FF4D00] bg-[#FF4D00] text-white"
                      : "border-[#D4D3CC] bg-[#F7F6F2] text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#D4D6DC] dark:hover:border-[#FF4D00]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setAdvancedWeightsOpen((o) => !o)}
            className="font-mono-num flex w-full items-center justify-between pt-1 text-[10px] font-semibold tracking-[0.05em] text-[#57585C] uppercase hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
          >
            <span>Advanced Weights</span>
            {advancedWeightsOpen ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {(advancedWeightsOpen || mode === "technical") && (
            <div className="space-y-2.5 pt-1">
              {weightRows.map((row) => {
                const rawPct = Math.round((request.weights[row.key] ?? 0) * 100);
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-medium text-[#111214] dark:text-[#D4D6DC]">
                        {row.label}
                      </span>
                      <span className="font-mono-num min-w-[38px] rounded-[2px] bg-[#111214] px-1.5 py-0.5 text-center text-[10px] font-semibold text-[#F2F1EC] dark:bg-[#0C0E11] dark:ring-1 dark:ring-[#282E38]">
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
                        background: `linear-gradient(to right, var(--accent-orange) 0%, var(--accent-orange) ${rawPct}%, var(--slider-track) ${rawPct}%, var(--slider-track) 100%)`,
                      }}
                      className="console-slider w-full"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2-Column Subsystem / Objective Selector */}
        <section className="space-y-2 border-t border-[#D4D3CC] pt-3.5 dark:border-[#282E38]">
          <div className="flex items-center justify-between">
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
              Objective Profile
            </span>
            <span className="font-mono-num text-[9.5px] text-[#8A8B8E] dark:text-[#6B7280]">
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
                  className={`h-7 truncate rounded-[3px] border px-2 text-left text-[11px] font-medium transition duration-150 active:scale-[0.97] ${
                    active
                      ? "border-[#111214] bg-[#111214] font-semibold text-[#F2F1EC] dark:border-[#FF4D00] dark:bg-[#FF4D00] dark:text-white"
                      : "border-[#D4D3CC] bg-[#F7F6F2] text-[#57585C] hover:border-[#111214]/40 hover:text-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB] dark:hover:border-[#4B5563] dark:hover:text-[#F3F4F6]"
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
              className={`h-7 truncate rounded-[3px] border px-2 text-left text-[11px] font-medium transition duration-150 active:scale-[0.97] ${
                request.profile_id === "custom"
                  ? "border-[#111214] bg-[#111214] font-semibold text-[#F2F1EC] dark:border-[#FF4D00] dark:bg-[#FF4D00] dark:text-white"
                  : "border-[#D4D3CC] bg-[#F7F6F2] text-[#57585C] hover:border-[#111214]/40 hover:text-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB] dark:hover:border-[#4B5563] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Custom Query
            </button>
          </div>
        </section>

        {/* Structured Ashby Formula Builder (Tech Mode or Custom Profile) */}
        {(mode === "technical" || request.profile_id === "custom") && (
          <section className="space-y-2 border-t border-[#D4D3CC] pt-3.5 dark:border-[#282E38]">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
                Ashby Formula
              </span>
              <span className="font-mono-num truncate text-[10px] font-semibold text-[#FF4D00]">
                {describeAshbyFormula(request.ashby_formula).formula_string}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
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
                  className="h-7 min-w-0 flex-1 truncate rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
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
                  title="Numerator exponent"
                  className="font-mono-num h-7 w-12 shrink-0 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1 text-center text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
                />
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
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
                  className="h-7 min-w-0 flex-1 truncate rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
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
                  title="Denominator exponent"
                  className="font-mono-num h-7 w-12 shrink-0 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1 text-center text-[11px] text-[#111214] disabled:bg-[#E1E0D9] disabled:text-[#8A8B8E] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:disabled:bg-[#0F1217] dark:disabled:text-[#4B5563] dark:focus:border-[#FF4D00]"
                />
              </div>
            </div>
          </section>
        )}

        {/* Collapsible Hard Constraints Accordion */}
        <section className="border-t border-[#D4D3CC] pt-3.5 dark:border-[#282E38]">
          <button
            type="button"
            onClick={() => setConstraintsOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left"
          >
            <span className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#111214] uppercase dark:text-[#F3F4F6]">
              Hard Constraints
            </span>
            {constraintsOpen ? (
              <ChevronUp className="h-3.5 w-3.5 text-[#57585C] dark:text-[#9AA0AB]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-[#57585C] dark:text-[#9AA0AB]" />
            )}
          </button>

          {constraintsOpen && (
            <div className="mt-2.5 space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                <ConstraintInput
                  label="MAX ₹/KG"
                  value={request.hard_constraints.max_cost_inr_per_kg}
                  placeholder="Any"
                  step="100"
                  onChange={(v) => updateNum("max_cost_inr_per_kg", v)}
                />
                <ConstraintInput
                  label="MIN TEMP (°C)"
                  value={request.hard_constraints.min_service_temp_c}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_service_temp_c", v)}
                />
                <ConstraintInput
                  label="MIN σ_y (MPa)"
                  value={request.hard_constraints.min_yield_strength_mpa}
                  placeholder="Any"
                  onChange={(v) => updateNum("min_yield_strength_mpa", v)}
                />
                <ConstraintInput
                  label="MIN σ_e (MS/m)"
                  value={request.hard_constraints.min_electrical_conductivity_ms_m}
                  placeholder="Any"
                  step="1"
                  onChange={(v) =>
                    updateNum("min_electrical_conductivity_ms_m", v)
                  }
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
                className="flex w-full items-center justify-between rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 py-2 text-[11px] font-medium text-[#111214] transition hover:border-[#111214]/40 active:scale-[0.99] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:hover:border-[#4B5563]"
              >
                <span>RF-Safe Non-Conductive</span>
                <span
                  className={`inline-flex h-4 w-7 items-center rounded-[2px] border p-0.5 transition ${
                    request.hard_constraints.require_non_conductive
                      ? "border-[#FF4D00] bg-[#FF4D00]"
                      : "border-[#B6B5AE] bg-[#DFDED7] dark:border-[#374151] dark:bg-[#0F1217]"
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
                    label="MIN k (W/m·K)"
                    value={request.hard_constraints.min_thermal_conductivity_w_mk}
                    placeholder="Any"
                    step="5"
                    onChange={(v) =>
                      updateNum("min_thermal_conductivity_w_mk", v)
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
                <label className="font-mono-num mb-1 block text-[9.5px] font-semibold tracking-[0.05em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
                  Process Filter
                </label>
                <select
                  aria-label="Process Filter"
                  value={selectedProcess}
                  onChange={(e) => handleProcessChange(e.target.value)}
                  className="h-7 w-full rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 text-[11px] text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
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
      <div className="font-mono-num flex items-center justify-between border-t border-[#D4D3CC] bg-[#E2E1DA] px-3.5 py-2 text-[9.5px] font-semibold tracking-[0.05em] text-[#57585C] uppercase dark:border-[#282E38] dark:bg-[#0F1217] dark:text-[#9AA0AB]">
        <span>SOLVER: 3D HEX8 FEA</span>
        <span className="text-[#111214] dark:text-[#34D399]">READY</span>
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
      <span className="font-mono-num mb-0.5 block truncate text-[9px] font-semibold tracking-[0.04em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
        {label}
      </span>
      <input
        type="number"
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="font-mono-num h-[28px] w-full rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-1.5 text-[11px] text-[#111214] placeholder:text-[#A1A1AA] focus:border-[#111214] focus:bg-white focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280] dark:focus:border-[#FF4D00] dark:focus:bg-[#1E232C]"
      />
    </label>
  );
}
