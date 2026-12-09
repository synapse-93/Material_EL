import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Compass, Layers, Server } from "lucide-react";
import materialsJson from "./data/materials.json";
import componentsJson from "./data/components.json";
import {
  evaluateMaterials,
  normalizeWeights,
  type ComponentId,
  type HardConstraints,
  type Material,
  type TOPSISWeights,
  type UAVComponentProfile,
} from "./engine";
import {
  explainTradeoffs,
  fetchHealth,
  nullableConstraintsToHardConstraints,
  parseMissionBrief,
  type HealthStatus,
  type TradeoffBriefingResponse,
} from "./lib/api";
import { ControlPanel, type ControlTab } from "./components/ControlPanel";
import { VerdictBar } from "./components/VerdictBar";
import { TopWinnersSection } from "./components/TopWinnersSection";
import { CategoryTop3Strip } from "./components/CategoryTop3Strip";
import { AshbyParetoChart } from "./components/AshbyParetoChart";

const MATERIALS = materialsJson as Material[];
const COMPONENTS = componentsJson as UAVComponentProfile[];

function getProfile(id: ComponentId): UAVComponentProfile {
  return COMPONENTS.find((c) => c.id === id) ?? COMPONENTS[0];
}

function applyChipsToDefaults(
  profile: UAVComponentProfile,
  chips: string[]
): { constraints: HardConstraints; weights: TOPSISWeights } {
  const c: HardConstraints = { ...profile.default_hard_constraints };
  const w: TOPSISWeights = { ...profile.default_weights };
  const active = new Set(chips);

  if (active.has("Crash Resistant")) {
    c.min_fracture_toughness_mpa_m05 = Math.max(
      c.min_fracture_toughness_mpa_m05 ?? 0,
      4.0
    );
    c.min_ductility_pct = Math.max(c.min_ductility_pct ?? 0, 2.0);
    w.ashby_index += 0.1;
  }

  if (active.has("College Workshop / Low Budget")) {
    c.max_cost_inr = Math.min(c.max_cost_inr ?? 2500, 2500);
    w.cost += 0.2;
    w.machinability += 0.15;
    w.ashby_index = Math.max(0.25, w.ashby_index - 0.15);
  }

  if (active.has("High Heat Near Motors")) {
    c.min_service_temp_c = Math.max(c.min_service_temp_c ?? 0, 115);
    w.temp_resistance += 0.2;
  }

  if (active.has("GPS / RF Safe")) {
    c.require_non_conductive = true;
  }

  return { constraints: c, weights: normalizeWeights(w) };
}

export default function App() {
  const initialProfile = COMPONENTS[0];

  const [activeTab, setActiveTab] = useState<ControlTab>("simple");
  const [selectedComponentId, setSelectedComponentId] = useState<ComponentId>(
    initialProfile.id
  );
  const [constraints, setConstraints] = useState<HardConstraints>({
    ...initialProfile.default_hard_constraints,
  });
  const [weights, setWeights] = useState<TOPSISWeights>({
    ...initialProfile.default_weights,
  });

  // Simple Mode AI state
  const [missionBrief, setMissionBrief] = useState("");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [isAnalyzingMission, setIsAnalyzingMission] = useState(false);
  const [missionReasoning, setMissionReasoning] = useState<string | null>(null);
  const [missionSource, setMissionSource] = useState<
    "gemini" | "deterministic-fallback" | null
  >(null);

  // Server health + Grounded AI Tradeoff Briefing state
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [briefing, setBriefing] = useState<TradeoffBriefingResponse | null>(
    null
  );
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const briefingAbortRef = useRef<AbortController | null>(null);

  const selectedComponent = useMemo(
    () => getProfile(selectedComponentId),
    [selectedComponentId]
  );

  // Pure deterministic evaluation — instantaneous in-browser physics & TOPSIS
  const evaluation = useMemo(
    () =>
      evaluateMaterials(MATERIALS, selectedComponent, constraints, weights),
    [selectedComponent, constraints, weights]
  );

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => {
        setHealth({ ok: false, aiConfigured: false, model: "offline" });
      });
  }, []);

  const triggerBriefing = useCallback(async () => {
    briefingAbortRef.current?.abort();
    const controller = new AbortController();
    briefingAbortRef.current = controller;
    setIsLoadingBriefing(true);
    try {
      const res = await explainTradeoffs(evaluation, controller.signal);
      if (!controller.signal.aborted) {
        setBriefing(res);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        console.warn("Briefing fetch failed:", err);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingBriefing(false);
      }
    }
  }, [evaluation]);

  // Auto-refresh grounded briefing on deterministic output changes (debounced)
  const evaluationFingerprint = useMemo(
    () =>
      JSON.stringify({
        c: evaluation.component.id,
        p: evaluation.passed.length,
        d: evaluation.disqualified.length,
        t: evaluation.overallTop3.map((r) => [
          r.material.id,
          r.topsisScore.toFixed(3),
        ]),
        w: [
          evaluation.weights.ashby_index.toFixed(2),
          evaluation.weights.cost.toFixed(2),
          evaluation.weights.temp_resistance.toFixed(2),
          evaluation.weights.machinability.toFixed(2),
        ],
      }),
    [evaluation]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void triggerBriefing();
    }, 350);
    return () => {
      window.clearTimeout(timer);
      briefingAbortRef.current?.abort();
    };
  }, [evaluationFingerprint, triggerBriefing]);

  const handleSelectComponent = (id: ComponentId) => {
    const profile = getProfile(id);
    setSelectedComponentId(id);
    setSelectedChips([]);
    setMissionReasoning(null);
    setMissionSource(null);
    setConstraints({ ...profile.default_hard_constraints });
    setWeights({ ...profile.default_weights });
  };

  const handleResetDefaults = () => {
    const profile = getProfile(selectedComponentId);
    setSelectedChips([]);
    setMissionReasoning(null);
    setMissionSource(null);
    setConstraints({ ...profile.default_hard_constraints });
    setWeights({ ...profile.default_weights });
  };

  const handleToggleChip = (chipId: string) => {
    const nextChips = selectedChips.includes(chipId)
      ? selectedChips.filter((c) => c !== chipId)
      : [...selectedChips, chipId];
    setSelectedChips(nextChips);
    const applied = applyChipsToDefaults(selectedComponent, nextChips);
    setConstraints(applied.constraints);
    setWeights(applied.weights);
  };

  const handleAnalyzeMission = async () => {
    setIsAnalyzingMission(true);
    try {
      const parsed = await parseMissionBrief({
        brief: missionBrief,
        selected_chips: selectedChips,
        current_component_id: selectedComponentId,
      });
      setSelectedComponentId(parsed.component_id);
      setConstraints(nullableConstraintsToHardConstraints(parsed.hard_constraints));
      setWeights(parsed.weights);
      setMissionReasoning(parsed.reasoning);
      setMissionSource(parsed.source);
    } catch (err) {
      setMissionReasoning(
        err instanceof Error
          ? err.message
          : "Failed to parse mission brief."
      );
      setMissionSource("deterministic-fallback");
    } finally {
      setIsAnalyzingMission(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Crisp Engineering Header */}
      <header className="blueprint-grid flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded border border-sky-500/50 bg-sky-500/10 text-sky-400">
            <Compass className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-wider text-slate-100 uppercase">
                AeroMat Workbench
              </h1>
              <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-num text-[10px] text-sky-300">
                ASHBY · TOPSIS · PARETO
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Deterministic UAV Aerospace Material Selection Engine ({MATERIALS.length}{" "}
              Verified Materials)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-[11px]">
            <Layers className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-semibold text-slate-200">
              {selectedComponent.name}
            </span>
            <span className="text-slate-600">|</span>
            <span className="font-mono-num text-sky-300">
              {selectedComponent.ashby_formula_label.split("(")[0].trim()}
            </span>
          </div>

          <div
            className={`flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono-num text-[10px] ${
              health?.aiConfigured
                ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-300"
                : "border-slate-700 bg-slate-900 text-slate-400"
            }`}
          >
            <Server className="h-3 w-3" />
            {health?.aiConfigured
              ? `API: ${health.model}`
              : "API: DETERMINISTIC FALLBACK"}
          </div>
        </div>
      </header>

      {/* Single-Screen Workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        <ControlPanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          components={COMPONENTS}
          selectedComponentId={selectedComponentId}
          onSelectComponent={handleSelectComponent}
          constraints={constraints}
          onConstraintsChange={setConstraints}
          weights={weights}
          onWeightsChange={setWeights}
          missionBrief={missionBrief}
          onMissionBriefChange={setMissionBrief}
          selectedChips={selectedChips}
          onToggleChip={handleToggleChip}
          onAnalyzeMission={handleAnalyzeMission}
          isAnalyzingMission={isAnalyzingMission}
          missionReasoning={missionReasoning}
          missionSource={missionSource}
          onResetDefaults={handleResetDefaults}
        />

        {/* Main Results Workspace */}
        <main className="flex-1 space-y-4 overflow-y-auto p-4">
          <VerdictBar
            component={selectedComponent}
            passedCount={evaluation.passed.length}
            disqualified={evaluation.disqualified}
            paretoCount={evaluation.paretoFrontier.length}
            totalCatalog={MATERIALS.length}
          />

          <TopWinnersSection
            component={selectedComponent}
            overallTop3={evaluation.overallTop3}
            briefing={briefing}
            isLoadingBriefing={isLoadingBriefing}
            onRefreshBriefing={triggerBriefing}
          />

          <CategoryTop3Strip categoryTop3={evaluation.categoryTop3} />

          <AshbyParetoChart
            component={selectedComponent}
            ranked={evaluation.ranked}
            paretoFrontier={evaluation.paretoFrontier}
          />
        </main>
      </div>
    </div>
  );
}
