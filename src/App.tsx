import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import materialsJson from "./data/materials.json";
import {
  buildCustomRequest,
  buildPresetRequest,
  createBuiltInMeshAsset,
  exportGeometryToStlFile,
  hex8FeaClient,
  parseMaterialCatalog,
  parseUploadedMeshFile,
  profileToFeaGeometry,
  rescaleAssetLength,
  runClosedFormFea,
  runMaterialPrediction,
  scaleHex8Solution,
  type AshbyFormula,
  type BuiltInGeometryId,
  type HardConstraints,
  type Hex8BaseSolution,
  type Hex8BoundaryConditions,
  type LoadedMeshAsset,
  type MaterialRecord,
  type PredictionRequest,
  type PriorityWeights,
  type ProfileId,
  type VoxelResolution,
} from "./engine";
import {
  explainTradeoffs,
  parseMissionQuery,
  type TradeoffBriefingResponse,
} from "./lib/api";
import {
  TopInstrumentHeader,
  type StudioTab,
  type VivaPresetId,
} from "./components/TopInstrumentHeader";
import { ControlRail } from "./components/ControlRail";
import { LandingPage } from "./components/LandingPage";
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

function defaultBcForAsset(asset: LoadedMeshAsset): Hex8BoundaryConditions {
  return {
    supportPreset: asset.defaultSupportPreset,
    loadDirection: asset.defaultLoadDirection,
    fixedPoint: null,
    loadPoint: null,
  };
}

export default function App() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof document !== "undefined") {
      return document.documentElement.classList.contains("dark")
        ? "dark"
        : "light";
    }
    return "light";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem("aeromat-theme-v2", theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const [activeView, setActiveView] = useState<"landing" | "studio">("landing");
  const [studioTab, setStudioTab] = useState<StudioTab>("simulation");
  const [activePreset, setActivePreset] = useState<VivaPresetId | null>(
    "rotor_arm_demo"
  );
  const [request, setRequest] = useState<PredictionRequest>(() =>
    buildPresetRequest("rotor_arm")
  );
  const [queryText, setQueryText] = useState(
    "1.6m hexacopter rotor boom, high stiffness-to-weight, low tip deflection"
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

  // Active 3D Mesh Asset (Built-In Procedural OR Uploaded .STL/.OBJ)
  const [meshAsset, setMeshAsset] = useState<LoadedMeshAsset>(() =>
    createBuiltInMeshAsset("rotor_arm", 220)
  );
  const [partLengthMm, setPartLengthMm] = useState<number>(220);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [resolution, setResolution] = useState<VoxelResolution>(24);
  const [boundaryConditions, setBoundaryConditions] =
    useState<Hex8BoundaryConditions>(() => ({
      supportPreset: "min_x",
      loadDirection: "-Y",
      fixedPoint: null,
      loadPoint: null,
    }));

  // Dual-Bay Materials & Virtual UTM Test Bench Sliders
  const [bayAOverrideId, setBayAOverrideId] = useState<string | null>(
    "cfrp_ud_t700"
  );
  const [bayBId, setBayBId] = useState<string>("abs_industrial");
  const [appliedLoadN, setAppliedLoadN] = useState<number>(380);
  const [operatingTempC, setOperatingTempC] = useState<number>(25);
  const [deformationScale, setDeformationScale] = useState<number>(8);
  const [isRunningDestructiveTest, setIsRunningDestructiveTest] =
    useState(false);

  // Off-thread Hex8 Base Solutions for Bay A and Bay B (tagged with meshId to prevent stale-mesh glitches)
  const [solvedA, setSolvedA] = useState<{
    meshId: string;
    sol: Hex8BaseSolution;
  } | null>(null);
  const [solvedB, setSolvedB] = useState<{
    meshId: string;
    sol: Hex8BaseSolution;
  } | null>(null);
  const [isSolvingFea, setIsSolvingFea] = useState(false);
  const lengthDebounceRef = useRef<number | null>(null);
  const loadRef = useRef<number>(appliedLoadN);
  loadRef.current = appliedLoadN;

  const baseSolA = solvedA?.meshId === meshAsset.id ? solvedA.sol : null;
  const baseSolB = solvedB?.meshId === meshAsset.id ? solvedB.sol : null;

  // Defer table FoS recalculation so 3D FEA sliders stay locked at 60 FPS
  const deferredLoadN = useDeferredValue(appliedLoadN);
  const deferredTempC = useDeferredValue(operatingTempC);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [drawerTab, setDrawerTab] = useState<DrawerTab | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const [briefing, setBriefing] = useState<TradeoffBriefingResponse | null>(
    null
  );
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const briefingAbortRef = useRef<AbortController | null>(null);

  // 100% Local Deterministic MCDA Pipeline (60 FPS synchronous)
  const prediction = useMemo(
    () => runMaterialPrediction(request, CATALOG),
    [request]
  );

  // Resolve Bay A (override or #1 winner) and Bay B (challenger)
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

  // Off-thread Hex8 Voxel FEA Solve (only re-runs when mesh, grid, BCs, or Poisson ratio changes!)
  const nuA = bayAMaterial.poisson_ratio;
  const nuB = bayBMaterial.poisson_ratio;

  useEffect(() => {
    let cancelled = false;

    const cachedA = hex8FeaClient.getCached(
      meshAsset.id,
      resolution,
      boundaryConditions,
      nuA
    );
    const cachedB = hex8FeaClient.getCached(
      meshAsset.id,
      resolution,
      boundaryConditions,
      nuB
    );
    if (cachedA && cachedB) {
      setSolvedA({ meshId: meshAsset.id, sol: cachedA });
      setSolvedB({ meshId: meshAsset.id, sol: cachedB });
      setIsSolvingFea(false);
      return;
    }

    setIsSolvingFea(true);
    Promise.all([
      hex8FeaClient.solve(meshAsset, resolution, boundaryConditions, nuA),
      hex8FeaClient.solve(meshAsset, resolution, boundaryConditions, nuB),
    ])
      .then(([solA, solB]) => {
        if (!cancelled) {
          setSolvedA({ meshId: meshAsset.id, sol: solA });
          setSolvedB({ meshId: meshAsset.id, sol: solB });
          setIsSolvingFea(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn("Hex8 worker solve failed:", err);
          setIsSolvingFea(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [meshAsset, resolution, boundaryConditions, nuA, nuB]);

  // 60 FPS Linear Elasticity Scaling + Thermal Derating (Zero PCG wait on Load/Temp sliders!)
  const evalBayA = useMemo(
    () =>
      baseSolA
        ? scaleHex8Solution(baseSolA, bayAMaterial, appliedLoadN, operatingTempC)
        : null,
    [baseSolA, bayAMaterial, appliedLoadN, operatingTempC]
  );

  const evalBayB = useMemo(
    () =>
      baseSolB
        ? scaleHex8Solution(baseSolB, bayBMaterial, appliedLoadN, operatingTempC)
        : null,
    [baseSolB, bayBMaterial, appliedLoadN, operatingTempC]
  );

  // Closed-form analytical reference check (Barlow hoop stress / Euler-Bernoulli / 230W Joule loss)
  const analyticalGeometry = useMemo(() => {
    if (meshAsset.source === "builtin" && meshAsset.builtinId) {
      return meshAsset.builtinId;
    }
    const num = prediction.ok
      ? prediction.ashby.expression.numerator
      : undefined;
    return profileToFeaGeometry(
      request.profile_id,
      num,
      request.suggested_geometry
    );
  }, [meshAsset, prediction, request.profile_id, request.suggested_geometry]);

  const analyticalBayA = useMemo(
    () =>
      runClosedFormFea({
        material: bayAMaterial,
        geometry_mode: analyticalGeometry,
        applied_load_n: appliedLoadN,
        operating_temp_c: operatingTempC,
        wall_thickness_mm: 2.5,
      }),
    [bayAMaterial, analyticalGeometry, appliedLoadN, operatingTempC]
  );

  const analyticalBayB = useMemo(
    () =>
      runClosedFormFea({
        material: bayBMaterial,
        geometry_mode: analyticalGeometry,
        applied_load_n: appliedLoadN,
        operating_temp_c: operatingTempC,
        wall_thickness_mm: 2.5,
      }),
    [bayBMaterial, analyticalGeometry, appliedLoadN, operatingTempC]
  );

  // Virtual UTM ▶ RUN DESTRUCTIVE TEST smooth load ramper (clean ref-driven loop, auto-pauses on manual drag)
  useEffect(() => {
    if (!isRunningDestructiveTest) return;
    let rafId = 0;
    let lastTs = performance.now();
    let accumLoad = loadRef.current;

    const step = (now: number) => {
      const dtSec = Math.min((now - lastTs) / 1000, 0.08);
      lastTs = now;
      accumLoad = Math.min(1200, accumLoad + dtSec * 220);
      const rounded = Math.round(accumLoad / 5) * 5;
      if (rounded !== loadRef.current) {
        loadRef.current = rounded;
        setAppliedLoadN(rounded);
      }

      if (accumLoad >= 1200) {
        setAppliedLoadN(1200);
        setIsRunningDestructiveTest(false);
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isRunningDestructiveTest]);

  const handleManualLoadChange = useCallback((val: number) => {
    setIsRunningDestructiveTest(false);
    setAppliedLoadN(val);
  }, []);

  const handleToggleDestructiveTest = () => {
    if (isRunningDestructiveTest) {
      setIsRunningDestructiveTest(false);
    } else {
      if (appliedLoadN >= 1150) setAppliedLoadN(0);
      setIsRunningDestructiveTest(true);
    }
  };

  const bayAMatchPct = useMemo(() => {
    if (!prediction.ok) return undefined;
    const hit = prediction.ranked.find((r) => r.material.id === bayAMaterial.id);
    return hit ? hit.topsis_score * 100 : undefined;
  }, [prediction, bayAMaterial.id]);

  const bayBMatchPct = useMemo(() => {
    if (!prediction.ok) return undefined;
    const hit = prediction.ranked.find((r) => r.material.id === bayBMaterial.id);
    return hit ? hit.topsis_score * 100 : undefined;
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

  // Helper to switch built-in geometry + default BCs cleanly
  const applyBuiltInGeometry = useCallback(
    (geomId: BuiltInGeometryId, lengthOverrideMm?: number) => {
      const asset = createBuiltInMeshAsset(geomId, lengthOverrideMm);
      setMeshAsset(asset);
      setPartLengthMm(
        Math.round(
          Math.max(
            asset.boundsMm.size[0],
            asset.boundsMm.size[1],
            asset.boundsMm.size[2]
          )
        )
      );
      setBoundaryConditions(defaultBcForAsset(asset));
      setUploadError(null);
    },
    []
  );

  // ==================== 4 ONE-CLICK DEMO PRESETS ====================
  const handleSelectVivaPreset = (presetId: VivaPresetId) => {
    setIsRunningDestructiveTest(false);
    setActivePreset(presetId);
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);

    switch (presetId) {
      case "rotor_arm_demo":
        setRequest(buildPresetRequest("rotor_arm"));
        setQueryText(
          "1.6m hexacopter rotor boom, high stiffness-to-weight, low tip deflection"
        );
        applyBuiltInGeometry("rotor_arm", 220);
        setBayAOverrideId("cfrp_ud_t700");
        setBayBId("abs_industrial");
        setAppliedLoadN(380);
        setOperatingTempC(25);
        setDeformationScale(8);
        break;

      case "thermal_mount_demo":
        setRequest(buildPresetRequest("motor_mount"));
        setQueryText(
          "Heavy-lift brushless motor firewall mount at 185°C continuous heat"
        );
        applyBuiltInGeometry("motor_mount", 84);
        setBayAOverrideId("ti_6al_4v");
        setBayBId("cfrp_ud_t700");
        setAppliedLoadN(320);
        setOperatingTempC(185);
        setDeformationScale(10);
        break;

      case "water_pipe_demo":
        setRequest(
          buildCustomRequest({
            objective_label: "Pressurized Water Pipe",
            suggested_geometry: "pressurized_pipe",
            ashby_formula: {
              numerator: "yield_strength_mpa",
              numerator_exp: 1,
              denominator: "cost_inr_per_kg",
              denominator_exp: 1,
              label: "Hoop Strength per Rupee (σ_y / C)",
            },
            hard_constraints: {
              max_cost_inr_per_kg: 1200,
              min_yield_strength_mpa: 35,
              min_ductility_pct: 5,
            },
            weights: {
              ashby: 0.4,
              cost: 0.45,
              thermal: 0.05,
              machinability: 0.1,
              strength: 0,
            },
          })
        );
        setQueryText(
          "Pressurized water pipe under internal hoop pressure, budget-friendly and corrosion-safe"
        );
        applyBuiltInGeometry("pressurized_pipe", 180);
        setBayAOverrideId("pvc_sch40_rigid");
        setBayBId("al_6061_t6");
        setAppliedLoadN(520);
        setOperatingTempC(45);
        setDeformationScale(12);
        break;

      case "cable_230w_demo":
        setRequest(
          buildCustomRequest({
            objective_label: "230W High-Current Charging Cable Conductor",
            suggested_geometry: "electrical_conductor",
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
        setQueryText(
          "A wire for 230W charging cable (20V / 11.5A, minimal Joule heating)"
        );
        applyBuiltInGeometry("electrical_conductor", 160);
        setBayAOverrideId("cu_c11000_etp");
        setBayBId("al_1350_h19");
        setAppliedLoadN(180);
        setOperatingTempC(65);
        setDeformationScale(8);
        break;
    }
  };

  const handleUploadFile = async (file: File) => {
    setIsRunningDestructiveTest(false);
    setUploadError(null);
    try {
      const asset = await parseUploadedMeshFile(file, 150);
      setMeshAsset(asset);
      setPartLengthMm(150);
      setBoundaryConditions(defaultBcForAsset(asset));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to parse uploaded 3D mesh."
      );
    }
  };

  const handlePartLengthChange = (nextMm: number) => {
    setPartLengthMm(nextMm);
    if (lengthDebounceRef.current !== null) {
      window.clearTimeout(lengthDebounceRef.current);
    }
    lengthDebounceRef.current = window.setTimeout(() => {
      setMeshAsset((prev) => rescaleAssetLength(prev, nextMm));
      lengthDebounceRef.current = null;
    }, 180);
  };

  const handleSelectProfile = (profileId: ProfileId) => {
    setIsRunningDestructiveTest(false);
    setActivePreset(null);
    setParseNote(null);
    setDomainWarning(null);
    setCompareIds([]);
    setBayAOverrideId(null);

    if (profileId === "custom") {
      setRequest(buildCustomRequest());
      if (meshAsset.source === "builtin") applyBuiltInGeometry("astm_dogbone");
    } else {
      setRequest(buildPresetRequest(profileId));
      if (meshAsset.source === "builtin") {
        const mapped = profileToFeaGeometry(profileId);
        applyBuiltInGeometry(
          mapped === "fuselage_frame" || mapped === "electronics_bay"
            ? "i_beam"
            : (mapped as BuiltInGeometryId)
        );
      }
    }
  };

  const handleResetProfile = () => {
    setIsRunningDestructiveTest(false);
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

  const handleAnalyzeQuery = async (overrideBrief?: string) => {
    const activeBrief = (overrideBrief ?? queryText).trim();
    if (!activeBrief) return;
    setIsRunningDestructiveTest(false);
    setIsAnalyzing(true);
    setActivePreset(null);
    try {
      const res = await parseMissionQuery({
        brief: activeBrief,
        current_profile_id: request.profile_id,
      });
      setRequest(res.prediction_request);
      setBayAOverrideId(null);
      setCompareIds([]);
      setDomainWarning(res.domain_warning ?? null);

      // Auto-route geometry to suggested part (or ASTM Dog-Bone fallback) if not using uploaded STL
      if (meshAsset.source === "builtin") {
        const geom = res.prediction_request.suggested_geometry ?? "astm_dogbone";
        applyBuiltInGeometry(geom);
      }

      setParseNote({
        reasoning: res.reasoning,
        source: res.source,
        ai_status: res.ai_status,
        parse_error: res.parse_error,
        model_used: res.model_used,
      });
    } catch (err) {
      setParseNote({
        reasoning:
          "Could not reach /api/parse-mission; keeping local engine settings.",
        source: "deterministic-fallback",
        ai_status: "fallback_error",
        parse_error:
          err instanceof Error ? err.message : "Network error calling API",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleToggleCompare = useCallback((materialId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(materialId)) {
        return prev.filter((id) => id !== materialId);
      }
      if (prev.length >= 3) return prev;
      return [...prev, materialId];
    });
  }, []);

  const handleInspectMaterial = useCallback((materialId: string) => {
    setInspectedId(materialId);
    setDrawerTab("inspect");
  }, []);

  const handleExportStl = () => {
    const safeName = meshAsset.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    exportGeometryToStlFile(
      meshAsset.geometry,
      `aeromat_${safeName || "part"}_${bayAMaterial.id}.stl`
    );
  };

  const handlePrintDossier = () => {
    window.print();
  };

  const handleLaunchQueryFromLanding = (q: string) => {
    setQueryText(q);
    setActiveView("studio");
    setStudioTab("rankings");
    void handleAnalyzeQuery(q);
  };

  const handleLaunchPresetFromLanding = (presetId: VivaPresetId) => {
    handleSelectVivaPreset(presetId);
    setActiveView("studio");
    setStudioTab("simulation");
  };

  const handleUploadFromLanding = async (file: File) => {
    setActiveView("studio");
    setStudioTab("simulation");
    await handleUploadFile(file);
  };

  if (activeView === "landing") {
    return (
      <LandingPage
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onEnterStudio={() => setActiveView("studio")}
        onLaunchQuery={handleLaunchQueryFromLanding}
        onLaunchPreset={handleLaunchPresetFromLanding}
        onUploadAndLaunch={handleUploadFromLanding}
      />
    );
  }

  return (
    <div className="studio-backdrop min-h-screen text-[var(--ink-primary)] transition-colors">
      {/* Minimal 56px Studio Header */}
      <TopInstrumentHeader
        studioTab={studioTab}
        onChangeStudioTab={setStudioTab}
        passingCount={prediction.ok ? prediction.audit_trace.passing_count : 0}
        totalCount={CATALOG.length}
        onGoHome={() => setActiveView("landing")}
        onUploadFile={handleUploadFile}
        onExportStl={handleExportStl}
        onPrintDossier={handlePrintDossier}
        isSolvingFea={isSolvingFea}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      {/* Full-Width Spatial Engineering Studio */}
      <main className="no-print mx-auto max-w-[1520px] space-y-4 px-4 py-5 lg:px-6 lg:py-6">
        {/* Full-Width Mission Command Bar + Collapsible Filters & Weights + Top 3 Ribbon */}
        <ControlRail
          activePresetId={activePreset}
          onSelectPreset={handleSelectVivaPreset}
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
          top3={prediction.ok ? prediction.ranked.slice(0, 3) : []}
          bayAId={bayAMaterial.id}
          bayBId={bayBMaterial.id}
          onAssignBayA={(id) => {
            setBayAOverrideId(id);
            setStudioTab("simulation");
          }}
          onAssignBayB={(id) => {
            setBayBId(id);
            setStudioTab("simulation");
          }}
          activeConstraintsSummary={
            prediction.ok ? prediction.audit_trace.active_constraints_summary : []
          }
        />

        {!prediction.ok ? (
          <div className="rounded-[14px] border border-[var(--signal-rose)]/50 bg-[var(--signal-rose)]/10 p-5">
            <h2 className="font-display text-[15px] font-bold text-[var(--ink-primary)]">
              Validation Error in Prediction Request
            </h2>
            <ul className="font-mono-num mt-2 space-y-1 text-[12px] text-[var(--ink-secondary)]">
              {prediction.validation_errors.map((e, idx) => (
                <li key={idx}>
                  {e.path}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Out-of-Scope Physics Guardrail Banner */}
            {domainWarning && (
              <div className="rounded-[12px] border border-[var(--signal-amber)]/45 bg-[var(--signal-amber)]/10 px-4 py-3 text-[13px] leading-[1.55] text-[var(--ink-primary)]">
                <span className="font-semibold text-[var(--signal-amber)]">
                  Domain Scope Notice:{" "}
                </span>
                {domainWarning}
              </div>
            )}

            {/* WORKSPACE TAB 1: 3D Stress & Break-Test Chamber */}
            {studioTab === "simulation" && (
              <>
                <StressLabSection
                  meshAsset={meshAsset}
                  onSelectBuiltInGeometry={(id) => applyBuiltInGeometry(id)}
                  onUploadFile={handleUploadFile}
                  uploadError={uploadError}
                  partLengthMm={partLengthMm}
                  onPartLengthChange={handlePartLengthChange}
                  resolution={resolution}
                  onResolutionChange={setResolution}
                  boundaryConditions={boundaryConditions}
                  onBoundaryConditionsChange={setBoundaryConditions}
                  onResetBoundaryConditions={() =>
                    setBoundaryConditions(defaultBcForAsset(meshAsset))
                  }
                  bayAMaterial={bayAMaterial}
                  bayBMaterial={bayBMaterial}
                  evalBayA={evalBayA}
                  evalBayB={evalBayB}
                  analyticalBayA={analyticalBayA}
                  analyticalBayB={analyticalBayB}
                  isSolvingFea={isSolvingFea}
                  bayAMatchPct={bayAMatchPct}
                  bayBMatchPct={bayBMatchPct}
                  catalog={CATALOG}
                  onSelectBayA={(id) => setBayAOverrideId(id)}
                  onSelectBayB={(id) => setBayBId(id)}
                  appliedLoadN={appliedLoadN}
                  onLoadChange={handleManualLoadChange}
                  operatingTempC={operatingTempC}
                  onTempChange={setOperatingTempC}
                  deformationScale={deformationScale}
                  onDeformationScaleChange={setDeformationScale}
                  isRunningDestructiveTest={isRunningDestructiveTest}
                  onToggleDestructiveTest={handleToggleDestructiveTest}
                />

                <StatusStrip
                  trace={prediction.audit_trace}
                  compareCount={validCompareIds.length}
                  onOpenDisqualified={() => setDrawerTab("disqualified")}
                  onOpenCompare={() => setDrawerTab("compare")}
                  onOpenCategoryLeaders={() => setDrawerTab("leaders")}
                />
              </>
            )}

            {/* WORKSPACE TAB 2: Ranked Shortlist, 2D Pareto Map & Grounded Briefing */}
            {studioTab === "rankings" && (
              <>
                <StatusStrip
                  trace={prediction.audit_trace}
                  compareCount={validCompareIds.length}
                  onOpenDisqualified={() => setDrawerTab("disqualified")}
                  onOpenCompare={() => setDrawerTab("compare")}
                  onOpenCategoryLeaders={() => setDrawerTab("leaders")}
                />

                <div className="grid grid-cols-1 gap-4 2xl:grid-cols-12">
                  <div className="2xl:col-span-7">
                    <RankedShortlistTable
                      ranked={prediction.ranked}
                      ashby={prediction.ashby}
                      baseSolution={baseSolA}
                      meshVolumeCm3={meshAsset.volumeCm3}
                      appliedLoadN={deferredLoadN}
                      operatingTempC={deferredTempC}
                      bayAId={bayAMaterial.id}
                      bayBId={bayBMaterial.id}
                      relaxationSuggestions={prediction.relaxation_suggestions}
                      compareIds={validCompareIds}
                      onToggleCompare={handleToggleCompare}
                      onInspectMaterial={handleInspectMaterial}
                      onAssignBayA={(id) => {
                        setBayAOverrideId(id);
                        setStudioTab("simulation");
                      }}
                      onAssignBayB={(id) => {
                        setBayBId(id);
                        setStudioTab("simulation");
                      }}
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
                      isDark={theme === "dark"}
                    />
                  </div>
                </div>

                <GroundedBriefing
                  trace={prediction.audit_trace}
                  briefing={briefing}
                  isLoading={isLoadingBriefing}
                  onRefresh={triggerBriefing}
                />
              </>
            )}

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

      {/* Dedicated Clean 1-Page Print Lab Validation Report (@media print) */}
      {prediction.ok && (
        <div className="print-only space-y-4 bg-white p-2 text-[#111214]">
          <div className="flex items-baseline justify-between border-b-2 border-[#111214] pb-2">
            <div>
              <h1 className="font-display text-[18px] font-bold uppercase">
                AEROMAT // 3D HEX8 FEA &amp; MATERIALS VALIDATION REPORT
              </h1>
              <p className="font-mono-num text-[10px] text-[#57585C]">
                RVCE Mechanical / Materials Engineering Test Sheet · 3D Hex8 EbE-PCG
                Solver · Audit Hash #{prediction.audit_trace.input_hash}
              </p>
            </div>
            <div className="font-mono-num text-right text-[10px]">
              <div>Part Mesh: {meshAsset.name}</div>
              <div>
                Ashby Index: {prediction.ashby.formula_string} [
                {prediction.ashby.unit_string}]
              </div>
            </div>
          </div>

          {/* Head-to-Head 3D Hex8 FEA Summary Table */}
          <div>
            <h2 className="font-mono-num mb-1.5 text-[11px] font-bold uppercase">
              1. 3D Hex8 Voxel FEA Test Results ({baseSolA?.elementCount ?? "—"}{" "}
              Elements · Load {appliedLoadN} N · Temp {operatingTempC} °C)
            </h2>
            <table className="font-mono-num w-full border-collapse border border-[#111214] text-[10.5px]">
              <thead>
                <tr className="bg-[#F2F1EC] text-left">
                  <th className="border border-[#D4D3CC] p-1.5">Chamber</th>
                  <th className="border border-[#D4D3CC] p-1.5">Material</th>
                  <th className="border border-[#D4D3CC] p-1.5">σ_v Max (MPa)</th>
                  <th className="border border-[#D4D3CC] p-1.5">δ_max (mm)</th>
                  <th className="border border-[#D4D3CC] p-1.5">Mass (g)</th>
                  <th className="border border-[#D4D3CC] p-1.5">FoS</th>
                  <th className="border border-[#D4D3CC] p-1.5">Yield Load (N)</th>
                  <th className="border border-[#D4D3CC] p-1.5">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: "Bay A (#1 Winner)", ev: evalBayA, mat: bayAMaterial },
                  { label: "Bay B (Challenger)", ev: evalBayB, mat: bayBMaterial },
                ].map(({ label, ev, mat }) => (
                  <tr key={label}>
                    <td className="border border-[#D4D3CC] p-1.5 font-semibold">
                      {label}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">{mat.name}</td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {ev ? ev.maxVonMisesMpa.toFixed(1) : "—"}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {ev ? ev.maxDisplacementMm.toFixed(2) : "—"}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {ev ? ev.partMassG.toFixed(1) : "—"}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5 font-bold">
                      {ev ? (ev.fos >= 99 ? "99+" : ev.fos.toFixed(2)) : "—"}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5">
                      {ev ? ev.yieldLoadN.toFixed(0) : "—"}
                    </td>
                    <td className="border border-[#D4D3CC] p-1.5 font-bold">
                      {ev ? ev.failureMode : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Analytical Closed-Form Equations */}
          <div>
            <h2 className="font-mono-num mb-1.5 text-[11px] font-bold uppercase">
              2. Analytical Reference Equations (Bay A)
            </h2>
            <div className="font-mono-num grid grid-cols-3 gap-2 text-[10px]">
              {analyticalBayA.equations.map((eq) => (
                <div key={eq.symbol} className="border border-[#D4D3CC] p-2">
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
              3. Multi-Criteria Ranked Shortlist ({prediction.passing.length}{" "}
              Passing · {prediction.disqualified.length} Disqualified)
            </h2>
            <table className="font-mono-num w-full border-collapse border border-[#111214] text-[10px]">
              <thead>
                <tr className="bg-[#F2F1EC] text-left">
                  <th className="border border-[#D4D3CC] p-1.5">Rank</th>
                  <th className="border border-[#D4D3CC] p-1.5">Material</th>
                  <th className="border border-[#D4D3CC] p-1.5">Match %</th>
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
                      {Math.round(r.topsis_score * 100)}%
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
