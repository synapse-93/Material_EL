import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import materialsJson from "./data/materials.json";
import {
  buildCustomRequest,
  buildPresetRequest,
  parseMaterialCatalog,
  profileToFeaGeometry,
  runClosedFormFea,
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
  parseMissionQuery,
  type TradeoffBriefingResponse,
} from "./lib/api";
import {
  TopInstrumentHeader,
  type VivaPresetId,
} from "./components/TopInstrumentHeader";
import { ControlRail, type WorkbenchMode } from "./components/ControlRail";
import { StressLabSection } from "./components/StressLabSection";
import { StatusStrip } from "./components/StatusStrip";
import { RankedShortlistTable } from "./components/RankedShortlistTable";
import { AshbyParetoChart } from "./components/AshbyParetoChart";
import { GroundedBriefing } from "./components/GroundedBriefing";
import { SlideOverDrawer, type DrawerTab } from "./components/SlideOverDrawer";

const PARSED_CATALOG = parseMaterialCatalog(materialsJson);
const CATALOG: MaterialRecord[] = PARSED_CATALOG.ok ? PARSED_CATALOG.data : [];

function findMaterialOrFallback(id: string): MaterialRecord {
  return CATALOG.find((m) => m.id === id) ?? CATALOG[0];
}

export default function App() {
  const [mode, setMode] = useState<WorkbenchMode>("simple");
  const [activePreset, setActivePreset] = useState<VivaPresetId | null>(
    "rotor_snap"
  );
  const [request, setRequest] = useState<PredictionRequest>(() =>
    buildPresetRequest("rotor_arm")
  );
  const [queryText, setQueryText] = useState(
    "1.6m hexacopter rotor boom, 135N tip thrust, low deflection, max FoS"
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [parseNote, setParseNote] = useState<{
    reasoning: string;
    source: string;
    ai_status?: "live" | "fallback_error" | "offline";
    parse_error?: string;
    model_used?: string;
  } | null>(null);
  const [domainWarning, setDomainWarning] = useState<string | null>(null);

  // Dual-Bay 3D FEA Test Bench state (default: Preset 01 Rotor Snap)
  const [bayAOverrideId, setBayAOverrideId] = useState<string | null>(
    "cfrp_ud_t700"
  );
  const [bayBId, setBayBId] = useState<string>("abs_industrial");
  const [appliedLoadN, setAppliedLoadN] = useState<number>(135);
  const [operatingTempC, setOperatingTempC] = useState<number>(25);
  const [wallThicknessMm, setWallThicknessMm] = useState<number>(2.0);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [drawerTab, setDrawerTab] = useState<DrawerTab | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const [briefing, setBriefing] = useState<TradeoffBriefingResponse | null>(
    null
  );
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const briefingAbortRef = useRef<AbortController | null>(null);
  const stlExporterRef = useRef<(() => void) | null>(null);

  // 100% Local Deterministic MCDA Pipeline (60 FPS synchronous)
  const prediction = useMemo(
    () => runMaterialPrediction(request, CATALOG),
    [request]
  );

  // Active 3D FEA geometry mode derived from profile or custom Ashby numerator
  const geometryMode = useMemo(() => {
    const num = prediction.ok
      ? prediction.ashby.expression.numerator
      : undefined;
    return profileToFeaGeometry(request.profile_id, num);
  }, [request.profile_id, prediction]);

  // Resolve Bay A (user override or #1 TOPSIS winner) and Bay B (challenger)
  const bayAMaterial = useMemo(() => {
    if (bayAOverrideId) return findMaterialOrFallback(bayAOverrideId);
    if (prediction.ok && prediction.ranked[0]) {
      return prediction.ranked[0].material;
    }
    return CATALOG[0];
  }, [bayAOverrideId, prediction]);

  const bayBMaterial = useMemo(
    () => findMaterialOrFallback(bayBId),
    [bayBId]
  );

  // 100% Local Closed-Form FEA Mechanics for Bay A and Bay B (zero API latency)
  const feaBayA = useMemo(
    () =>
      runClosedFormFea({
        material: bayAMaterial,
        geometry_mode: geometryMode,
        applied_load_n: appliedLoadN,
        operating_temp_c: operatingTempC,
        wall_thickness_mm: wallThicknessMm,
      }),
    [bayAMaterial, geometryMode, appliedLoadN, operatingTempC, wallThicknessMm]
  );

  const feaBayB = useMemo(
    () =>
      runClosedFormFea({
        material: bayBMaterial,
        geometry_mode: geometryMode,
        applied_load_n: appliedLoadN,
        operating_temp_c: operatingTempC,
        wall_thickness_mm: wallThicknessMm,
      }),
    [bayBMaterial, geometryMode, appliedLoadN, operatingTempC, wallThicknessMm]
  );

  const bayATopsis = useMemo(() => {
    if (!prediction.ok) return undefined;
    return prediction.ranked.find((r) => r.material.id === bayAMaterial.id)
      ?.topsis_score;
  }, [prediction, bayAMaterial.id]);

  const bayBTopsis = useMemo(() => {
    if (!prediction.ok) return undefined;
    return prediction.ranked.find((r) => r.material.id === bayBMaterial.id)
      ?.topsis_score;
  }, [prediction, bayBMaterial.id]);

  const validCompareIds = useMemo(() => {
    if (!prediction.ok) return [];
    const passingSet = new Set(prediction.passing.map((m) => m.id));
    return compareIds.filter((id) => passingSet.has(id));
  }, [prediction, compareIds]);

  // Non-blocking debounced Grounded Briefing fetch (350ms + AbortController)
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

  // ==================== 5 ONE-CLICK VIVA DEMO PRESETS ====================
  const handleSelectVivaPreset = (presetId: VivaPresetId) => {
    setActivePreset(presetId);
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);

    switch (presetId) {
      case "rotor_snap":
        setRequest(buildPresetRequest("rotor_arm"));
        setQueryText(
          "1.6m hexacopter rotor boom, 135N tip thrust, low deflection, max FoS"
        );
        setBayAOverrideId("cfrp_ud_t700");
        setBayBId("abs_industrial");
        setAppliedLoadN(135);
        setOperatingTempC(25);
        setWallThicknessMm(2.0);
        break;

      case "thermal_fail":
        setRequest(buildPresetRequest("motor_mount"));
        setQueryText(
          "Heavy-lift brushless motor firewall mount at 185°C continuous heat, 70N torque load"
        );
        setBayAOverrideId("ti_6al_4v");
        setBayBId("cfrp_ud_t700");
        setAppliedLoadN(70);
        setOperatingTempC(185);
        setWallThicknessMm(3.0);
        break;

      case "drop_impact":
        setRequest(buildPresetRequest("landing_skid"));
        setQueryText(
          "Hard-landing UAV curved C-arch skid absorbing 160N impact shock without snapping"
        );
        setBayAOverrideId("kevlar_49_epoxy");
        setBayBId("al_7075_t6");
        setAppliedLoadN(160);
        setOperatingTempC(25);
        setWallThicknessMm(3.0);
        break;

      case "rf_gate":
        setRequest(buildPresetRequest("electronics_bay"));
        setQueryText(
          "GNSS & telemetry avionics bay enclosure requiring strict RF transparency (non-conductive)"
        );
        setBayAOverrideId("g10_fr4");
        setBayBId("cfrp_qi_t300");
        setAppliedLoadN(45);
        setOperatingTempC(55);
        setWallThicknessMm(2.5);
        break;

      case "cable_230w":
        setRequest(
          buildCustomRequest({
            objective_label: "230W High-Current Charging Cable Conductor",
            ashby_formula: { preset_id: "electrical_conductor" },
            hard_constraints: {
              min_electrical_conductivity_ms_m: 10,
              min_service_temp_c: 90,
            },
            weights: {
              ashby: 0.6,
              cost: 0.2,
              thermal: 0.1,
              machinability: 0.1,
              strength: 0,
            },
          })
        );
        setQueryText("A wire for 230W charging cable (20V / 11.5A, minimal Joule loss)");
        setBayAOverrideId("cu_c11000_etp");
        setBayBId("al_1350_h19");
        setAppliedLoadN(35);
        setOperatingTempC(65);
        setWallThicknessMm(2.5);
        break;
    }
  };

  const handleSelectProfile = (profileId: ProfileId) => {
    setActivePreset(null);
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);
    setBayAOverrideId(null);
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
    setBayAOverrideId(null);
    if (request.profile_id === "custom") {
      setRequest(buildCustomRequest());
    } else {
      setRequest(buildPresetRequest(request.profile_id));
    }
  };

  const handleConstraintsChange = (next: HardConstraints) => {
    setActivePreset(null);
    setRequest((prev) => ({ ...prev, hard_constraints: next }));
  };

  const handleWeightsChange = (next: PriorityWeights) => {
    setActivePreset(null);
    setRequest((prev) => ({ ...prev, weights: next }));
  };

  const handleFormulaChange = (next: AshbyFormula, objectiveLabel?: string) => {
    setActivePreset(null);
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
    setActivePreset(null);
    try {
      const res = await parseMissionQuery({
        brief: queryText,
        current_profile_id: request.profile_id,
      });
      setRequest(res.prediction_request);
      setBayAOverrideId(null);
      setCompareIds([]);
      setDomainWarning(res.domain_warning ?? null);
      setParseNote({
        reasoning: res.reasoning,
        source: res.source,
        ai_status: res.ai_status,
        parse_error: res.parse_error,
        model_used: res.model_used,
      });
    } catch (err) {
      setParseNote({
        reasoning: "Could not reach /api/parse-mission; keeping local engine settings.",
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

  const handleRegisterStlExporter = useCallback((fn: (() => void) | null) => {
    stlExporterRef.current = fn;
  }, []);

  const handleExportStl = () => {
    stlExporterRef.current?.();
  };

  const handlePrintDossier = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-[#F2F1EC] text-[#111214]">
      {/* Top 52px Tactile Instrument Header */}
      <TopInstrumentHeader
        activePresetId={activePreset}
        onSelectPreset={handleSelectVivaPreset}
        onExportStl={handleExportStl}
        onPrintDossier={handlePrintDossier}
      />

      {/* Main 2-Column Aerospace Test-Rig Workspace */}
      <div className="no-print flex flex-col lg:flex-row">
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

        <main className="drafting-dot-grid min-w-0 flex-1 px-4 py-5 lg:px-6 lg:py-6">
          {!prediction.ok ? (
            <div className="rounded-[4px] border border-[#FF4D00] bg-[#FFF7F4] p-5">
              <h2 className="text-[14px] font-bold text-[#111214]">
                Validation Error in Prediction Request
              </h2>
              <ul className="font-mono-num mt-2 space-y-1 text-[12px] text-[#57585C]">
                {prediction.validation_errors.map((e, idx) => (
                  <li key={idx}>
                    {e.path}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="mx-auto max-w-[1380px] space-y-5">
              {/* HERO SECTION 1: Dual-Bay 3D Live Stress & Break-Test Chamber */}
              <StressLabSection
                bayA={feaBayA}
                bayB={feaBayB}
                bayATopsis={bayATopsis}
                bayBTopsis={bayBTopsis}
                catalog={CATALOG}
                onSelectBayA={(id) => setBayAOverrideId(id)}
                onSelectBayB={(id) => setBayBId(id)}
                appliedLoadN={appliedLoadN}
                onLoadChange={setAppliedLoadN}
                operatingTempC={operatingTempC}
                onTempChange={setOperatingTempC}
                wallThicknessMm={wallThicknessMm}
                onWallChange={setWallThicknessMm}
                onRegisterStlExporter={handleRegisterStlExporter}
              />

              {/* Compact Deterministic Status Strip */}
              <StatusStrip
                trace={prediction.audit_trace}
                compareCount={validCompareIds.length}
                onOpenDisqualified={() => setDrawerTab("disqualified")}
                onOpenCompare={() => setDrawerTab("compare")}
                onOpenCategoryLeaders={() => setDrawerTab("leaders")}
              />

              {/* Out-of-Scope Physics Guardrail Banner */}
              {domainWarning && (
                <div className="rounded-[4px] border border-[#FF4D00] bg-[#FFF7F4] px-4 py-3 text-[12px] leading-[1.5] text-[#111214]">
                  <div className="font-mono-num mb-0.5 text-[10px] font-bold tracking-[0.06em] text-[#FF4D00] uppercase">
                    Domain Scope Warning
                  </div>
                  {domainWarning}
                </div>
              )}

              {/* SECTION 2: Precision Ranked Shortlist & 2D Ashby/Pareto Map */}
              <div className="grid grid-cols-1 gap-4 2xl:grid-cols-12">
                <div className="2xl:col-span-7">
                  <RankedShortlistTable
                    ranked={prediction.ranked}
                    ashby={prediction.ashby}
                    geometryMode={geometryMode}
                    appliedLoadN={appliedLoadN}
                    operatingTempC={operatingTempC}
                    wallThicknessMm={wallThicknessMm}
                    bayAId={bayAMaterial.id}
                    bayBId={bayBMaterial.id}
                    relaxationSuggestions={prediction.relaxation_suggestions}
                    compareIds={validCompareIds}
                    onToggleCompare={handleToggleCompare}
                    onInspectMaterial={handleInspectMaterial}
                    onAssignBayA={(id) => setBayAOverrideId(id)}
                    onAssignBayB={(id) => setBayBId(id)}
                    onApplyRelaxation={handleApplyRelaxation}
                    onOpenDisqualified={() => setDrawerTab("disqualified")}
                  />
                </div>
                <div className="2xl:col-span-5">
                  <AshbyParetoChart
                    ashby={prediction.ashby}
                    ranked={prediction.ranked}
                    paretoFrontier={prediction.pareto_frontier}
                    onSelectMaterial={handleInspectMaterial}
                  />
                </div>
              </div>

              {/* SECTION 3: Grounded Engineering Briefing */}
              <GroundedBriefing
                trace={prediction.audit_trace}
                briefing={briefing}
                isLoading={isLoadingBriefing}
                onRefresh={triggerBriefing}
              />

              {/* Shared Slide-Over Inspection Drawer */}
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

      {/* Dedicated Clean 1-Page Print Validation Dossier (@media print) */}
      {prediction.ok && (
        <div className="print-only space-y-4 bg-white p-2 text-[#111214]">
          <div className="flex items-baseline justify-between border-b-2 border-[#111214] pb-2">
            <div>
              <h1 className="font-display text-[18px] font-bold uppercase">
                AEROMAT // STRUCTURAL MATERIAL VALIDATION DOSSIER
              </h1>
              <p className="font-mono-num text-[10px] text-[#57585C]">
                RVCE Mechanical / Materials Engineering Test Sheet · Engine v2.0.0 ·
                Audit Hash #{prediction.audit_trace.input_hash}
              </p>
            </div>
            <div className="font-mono-num text-right text-[10px]">
              <div>Objective: {prediction.audit_trace.objective_label}</div>
              <div>
                Ashby Index: {prediction.ashby.formula_string} [
                {prediction.ashby.unit_string}]
              </div>
            </div>
          </div>

          {/* Head-to-Head FEA Summary Table */}
          <div>
            <h2 className="font-mono-num mb-1.5 text-[11px] font-bold uppercase">
              1. Closed-Form Structural Test Bench ({feaBayA.geometry_summary} ·
              Load {appliedLoadN} N · Temp {operatingTempC} °C)
            </h2>
            <table className="font-mono-num w-full border-collapse border border-[#111214] text-[10.5px]">
              <thead>
                <tr className="bg-[#F2F1EC] text-left">
                  <th className="border border-[#D4D3CC] p-1.5">Chamber</th>
                  <th className="border border-[#D4D3CC] p-1.5">Material</th>
                  <th className="border border-[#D4D3CC] p-1.5">σ_max (MPa)</th>
                  <th className="border border-[#D4D3CC] p-1.5">δ_max (mm)</th>
                  <th className="border border-[#D4D3CC] p-1.5">Mass (g)</th>
                  <th className="border border-[#D4D3CC] p-1.5">FoS</th>
                  <th className="border border-[#D4D3CC] p-1.5">Burst (N)</th>
                  <th className="border border-[#D4D3CC] p-1.5">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: "Bay A (Winner)", f: feaBayA },
                  { label: "Bay B (Challenger)", f: feaBayB },
                ].map(({ label, f }) => (
                  <tr key={label}>
                    <td className="border border-[#D4D3CC] p-1.5 font-semibold">
                      {label}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {f.material_name}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {f.max_stress_mpa.toFixed(1)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {f.max_deflection_mm.toFixed(2)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {f.mass_g.toFixed(1)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5 font-bold">
                      {f.fos >= 99 ? "99+" : f.fos.toFixed(2)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {f.burst_load_n.toFixed(0)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5 font-bold">
                      {f.failure_mode}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Substituted Closed-Form Equations */}
          <div>
            <h2 className="font-mono-num mb-1.5 text-[11px] font-bold uppercase">
              2. Substituted Analytical Equations (Bay A)
            </h2>
            <div className="font-mono-num grid grid-cols-3 gap-2 text-[10px]">
              {feaBayA.equations.map((eq) => (
                <div
                  key={eq.symbol}
                  className="border border-[#D4D3CC] p-2"
                >
                  <div className="font-bold">
                    {eq.symbol} = {eq.formula}
                  </div>
                  <div className="text-[#57585C]">= {eq.substituted}</div>
                  <div className="mt-0.5 font-bold">{eq.value_display}</div>
                </div>
              ))}
            </div>
          </div>

          {/* TOPSIS Shortlist Top 5 */}
          <div>
            <h2 className="font-mono-num mb-1.5 text-[11px] font-bold uppercase">
              3. Multi-Criteria TOPSIS Shortlist ({prediction.passing.length}{" "}
              Passing · {prediction.disqualified.length} Disqualified)
            </h2>
            <table className="font-mono-num w-full border-collapse border border-[#111214] text-[10px]">
              <thead>
                <tr className="bg-[#F2F1EC] text-left">
                  <th className="border border-[#D4D3CC] p-1.5">Rank</th>
                  <th className="border border-[#D4D3CC] p-1.5">Material</th>
                  <th className="border border-[#D4D3CC] p-1.5">C_i</th>
                  <th className="border border-[#D4D3CC] p-1.5">Ashby</th>
                  <th className="border border-[#D4D3CC] p-1.5">Cost (₹/kg)</th>
                  <th className="border border-[#D4D3CC] p-1.5">Pareto</th>
                </tr>
              </thead>
              <tbody>
                {prediction.ranked.slice(0, 5).map((r) => (
                  <tr key={r.material.id}>
                    <td className="border border-[#D4D3CC] p-1.5 font-bold">
                      #{r.rank}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {r.material.name}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {r.topsis_score.toFixed(4)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {r.ashby_index.toFixed(2)}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      ₹{r.material.cost_inr_per_kg.toLocaleString("en-IN")}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {r.is_pareto_optimal ? "YES" : "NO"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pitfalls & Validation Checklist */}
          {briefing && (
            <div className="border-t border-[#111214] pt-2 text-[10.5px]">
              <div className="font-mono-num font-bold uppercase">
                4. Verified Engineering Pitfalls &amp; Validation Checklist
              </div>
              <p className="mt-1">{briefing.winner_verdict}</p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[10px]">
                {briefing.pitfall_warnings.slice(0, 3).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
