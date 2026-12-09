import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import materialsJson from "./data/materials.json";
import {
  buildCustomRequest,
  buildPresetRequest,
  parseMaterialCatalog,
  runMaterialPrediction,
  type AshbyFormula,
  type HardConstraints,
  type MaterialRecord,
  type PredictionRequest,
  type PriorityWeights,
  type ProfileId,
} from "./engine";
import {
  explainTradeoffs,
  fetchHealth,
  parseMissionQuery,
  type HealthStatus,
  type TradeoffBriefingResponse,
} from "./lib/api";
import { ControlRail, type WorkbenchMode } from "./components/ControlRail";
import { StatusStrip } from "./components/StatusStrip";
import { RankedShortlistTable } from "./components/RankedShortlistTable";
import { AshbyParetoChart } from "./components/AshbyParetoChart";
import { GroundedBriefing } from "./components/GroundedBriefing";
import { SlideOverDrawer, type DrawerTab } from "./components/SlideOverDrawer";

const PARSED_CATALOG = parseMaterialCatalog(materialsJson);
const CATALOG: MaterialRecord[] = PARSED_CATALOG.ok ? PARSED_CATALOG.data : [];

export default function App() {
  const [mode, setMode] = useState<WorkbenchMode>("simple");
  const [request, setRequest] = useState<PredictionRequest>(() =>
    buildPresetRequest("rotor_arm")
  );
  const [queryText, setQueryText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [parseNote, setParseNote] = useState<{
    reasoning: string;
    source: string;
    ai_status?: "live" | "fallback_error" | "offline";
    parse_error?: string;
    model_used?: string;
  } | null>(null);
  const [domainWarning, setDomainWarning] = useState<string | null>(null);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [drawerTab, setDrawerTab] = useState<DrawerTab | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [briefing, setBriefing] = useState<TradeoffBriefingResponse | null>(
    null
  );
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const briefingAbortRef = useRef<AbortController | null>(null);

  // Single pure deterministic entry point
  const prediction = useMemo(
    () => runMaterialPrediction(request, CATALOG),
    [request]
  );

  // Keep selected compare IDs valid when constraints change
  const validCompareIds = useMemo(() => {
    if (!prediction.ok) return [];
    const passingSet = new Set(prediction.passing.map((m) => m.id));
    return compareIds.filter((id) => passingSet.has(id));
  }, [prediction, compareIds]);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() =>
        setHealth({ ok: false, aiConfigured: false, model: "offline" })
      );
  }, []);

  const triggerBriefing = useCallback(async () => {
    if (!prediction.ok) return;
    briefingAbortRef.current?.abort();
    const controller = new AbortController();
    briefingAbortRef.current = controller;
    setIsLoadingBriefing(true);
    try {
      const res = await explainTradeoffs(prediction, controller.signal);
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
  }, [prediction]);

  const traceHash = prediction.ok ? prediction.audit_trace.input_hash : "err";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void triggerBriefing();
    }, 350);
    return () => {
      window.clearTimeout(timer);
      briefingAbortRef.current?.abort();
    };
  }, [traceHash, triggerBriefing]);

  const handleSelectProfile = (profileId: ProfileId) => {
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);
    if (profileId === "custom") {
      setRequest(buildCustomRequest());
    } else {
      setRequest(buildPresetRequest(profileId));
    }
  };

  const handleResetProfile = () => {
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);
    if (request.profile_id === "custom") {
      setRequest(buildCustomRequest());
    } else {
      setRequest(buildPresetRequest(request.profile_id));
    }
  };

  const handleConstraintsChange = (next: HardConstraints) => {
    setRequest((prev) => ({ ...prev, hard_constraints: next }));
  };

  const handleWeightsChange = (next: PriorityWeights) => {
    setRequest((prev) => ({ ...prev, weights: next }));
  };

  const handleFormulaChange = (next: AshbyFormula, objectiveLabel?: string) => {
    setRequest((prev) => ({
      ...prev,
      profile_id: "custom",
      objective_label: objectiveLabel ?? prev.objective_label,
      ashby_formula: next,
    }));
  };

  const handleApplyRelaxation = (patch: Partial<HardConstraints>) => {
    setRequest((prev) => {
      const updated: HardConstraints = { ...prev.hard_constraints };
      for (const [k, v] of Object.entries(patch)) {
        const key = k as keyof HardConstraints;
        if (v === undefined) {
          delete updated[key];
        } else {
          (updated as Record<string, unknown>)[key] = v;
        }
      }
      return { ...prev, hard_constraints: updated };
    });
  };

  const handleAnalyzeQuery = async () => {
    setIsAnalyzing(true);
    try {
      const res = await parseMissionQuery({
        brief: queryText,
        current_profile_id: request.profile_id,
      });
      setRequest(res.prediction_request);
      setCompareIds([]);
      setDomainWarning(res.domain_warning ?? null);
      setParseNote({
        reasoning: res.reasoning,
        source: res.source,
        ai_status: res.ai_status,
        parse_error: res.parse_error,
        model_used: res.model_used,
      });
      if (res.model_used) {
        setHealth((prev) =>
          prev ? { ...prev, ok: true, aiConfigured: true, model: res.model_used! } : prev
        );
      }
    } catch (err) {
      setParseNote({
        reasoning: "Could not reach /api/parse-mission; keeping current settings.",
        source: "deterministic-fallback",
        ai_status: "fallback_error",
        parse_error:
          err instanceof Error ? err.message : "Network error calling API",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleCompare = (materialId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(materialId)) {
        return prev.filter((id) => id !== materialId);
      }
      if (prev.length >= 3) return prev;
      return [...prev, materialId];
    });
  };

  const handleInspectMaterial = (materialId: string) => {
    setInspectedId(materialId);
    setDrawerTab("inspect");
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0A0A0A] lg:flex-row">
      {/* Left Sticky Control Rail (300px, #FAFAFA) */}
      <ControlRail
        mode={mode}
        onModeChange={setMode}
        request={request}
        onSelectProfile={handleSelectProfile}
        onConstraintsChange={handleConstraintsChange}
        onWeightsChange={handleWeightsChange}
        onFormulaChange={handleFormulaChange}
        queryText={queryText}
        onQueryTextChange={setQueryText}
        onAnalyzeQuery={handleAnalyzeQuery}
        isAnalyzing={isAnalyzing}
        parseNote={parseNote}
        onResetProfile={handleResetProfile}
      />

      {/* Main Editorial Workspace (Pure #FFFFFF, generous 32px–48px padding) */}
      <main className="min-w-0 flex-1 px-6 py-8 lg:px-10 xl:px-12">
        {!prediction.ok ? (
          <div className="rounded-[4px] border border-[#0A0A0A] bg-[#FAFAFA] p-6">
            <h2 className="text-[15px] font-semibold text-[#0A0A0A]">
              Validation Error in Prediction Request
            </h2>
            <ul className="font-mono-num mt-3 space-y-1 text-[12px] text-[#52525B]">
              {prediction.validation_errors.map((e, idx) => (
                <li key={idx}>
                  {e.path}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mx-auto max-w-[1120px] space-y-10">
            <StatusStrip
              trace={prediction.audit_trace}
              aiConfigured={Boolean(health?.ok && health?.aiConfigured)}
              aiModel={health?.aiConfigured ? health.model : null}
              compareCount={validCompareIds.length}
              onOpenDisqualified={() => setDrawerTab("disqualified")}
              onOpenCompare={() => setDrawerTab("compare")}
              onOpenCategoryLeaders={() => setDrawerTab("leaders")}
            />

            {domainWarning && (
              <div className="rounded-[4px] border border-[#0A0A0A] bg-[#FAFAFA] px-4 py-3 text-[12.5px] leading-[1.5] text-[#0A0A0A]">
                <div className="font-mono-num mb-0.5 text-[10px] font-semibold tracking-[0.06em] text-[#52525B] uppercase">
                  Domain Scope Warning
                </div>
                {domainWarning}
              </div>
            )}

            <RankedShortlistTable
              ranked={prediction.ranked}
              ashby={prediction.ashby}
              relaxationSuggestions={prediction.relaxation_suggestions}
              compareIds={validCompareIds}
              onToggleCompare={handleToggleCompare}
              onInspectMaterial={handleInspectMaterial}
              onApplyRelaxation={handleApplyRelaxation}
              onOpenDisqualified={() => setDrawerTab("disqualified")}
            />

            <AshbyParetoChart
              ashby={prediction.ashby}
              ranked={prediction.ranked}
              paretoFrontier={prediction.pareto_frontier}
              onSelectMaterial={handleInspectMaterial}
            />

            <GroundedBriefing
              trace={prediction.audit_trace}
              briefing={briefing}
              isLoading={isLoadingBriefing}
              onRefresh={triggerBriefing}
            />

            <SlideOverDrawer
              openTab={drawerTab}
              onChangeTab={setDrawerTab}
              onClose={() => setDrawerTab(null)}
              trace={prediction.audit_trace}
              ashby={prediction.ashby}
              disqualified={prediction.disqualified}
              ranked={prediction.ranked}
              compareIds={validCompareIds}
              onToggleCompare={handleToggleCompare}
              categoryLeaders={prediction.category_leaders}
              inspectedMaterialId={inspectedId}
              catalog={CATALOG}
            />
          </div>
        )}
      </main>
    </div>
  );
}
