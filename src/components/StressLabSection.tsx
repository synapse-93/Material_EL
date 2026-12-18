import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Anchor,
  ArrowDown,
  Columns2,
  Crosshair,
  Grid3x3,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Zap,
} from "lucide-react";
import {
  BUILTIN_GEOMETRIES,
  type BuiltInGeometryId,
  type FeaResult,
  type Hex8BoundaryConditions,
  type Hex8ScaledEvaluation,
  type LoadDirectionMode,
  type LoadedMeshAsset,
  type MaterialRecord,
  type VoxelResolution,
} from "../engine";
import { CadStressViewport, type BcPickMode } from "./CadStressViewport";

interface StressLabSectionProps {
  meshAsset: LoadedMeshAsset;
  onSelectBuiltInGeometry: (id: BuiltInGeometryId) => void;
  onUploadFile: (file: File) => void;
  uploadError: string | null;
  partLengthMm: number;
  onPartLengthChange: (mm: number) => void;
  resolution: VoxelResolution;
  onResolutionChange: (res: VoxelResolution) => void;
  boundaryConditions: Hex8BoundaryConditions;
  onBoundaryConditionsChange: (next: Hex8BoundaryConditions) => void;
  onResetBoundaryConditions: () => void;
  bayAMaterial: MaterialRecord;
  bayBMaterial: MaterialRecord;
  evalBayA: Hex8ScaledEvaluation | null;
  evalBayB: Hex8ScaledEvaluation | null;
  analyticalBayA: FeaResult;
  analyticalBayB: FeaResult;
  isSolvingFea: boolean;
  bayAMatchPct?: number;
  bayBMatchPct?: number;
  catalog: MaterialRecord[];
  onSelectBayA: (id: string) => void;
  onSelectBayB: (id: string) => void;
  appliedLoadN: number;
  onLoadChange: (val: number) => void;
  operatingTempC: number;
  onTempChange: (val: number) => void;
  deformationScale: number;
  onDeformationScaleChange: (val: number) => void;
  isRunningDestructiveTest: boolean;
  onToggleDestructiveTest: () => void;
}

export function StressLabSection({
  meshAsset,
  onSelectBuiltInGeometry,
  onUploadFile,
  uploadError,
  partLengthMm,
  onPartLengthChange,
  resolution,
  onResolutionChange,
  boundaryConditions,
  onBoundaryConditionsChange,
  onResetBoundaryConditions,
  bayAMaterial,
  bayBMaterial,
  evalBayA,
  evalBayB,
  analyticalBayA,
  analyticalBayB,
  isSolvingFea,
  bayAMatchPct,
  bayBMatchPct,
  catalog,
  onSelectBayA,
  onSelectBayB,
  appliedLoadN,
  onLoadChange,
  operatingTempC,
  onTempChange,
  deformationScale,
  onDeformationScaleChange,
  isRunningDestructiveTest,
  onToggleDestructiveTest,
}: StressLabSectionProps) {
  const [viewMode, setViewMode] = useState<"dual" | "single">("dual");
  const [showFeMesh, setShowFeMesh] = useState(false);
  const [pickMode, setPickMode] = useState<BcPickMode>("orbit");
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    if (pickMode === "orbit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPickMode("orbit");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pickMode]);

  const handlePickPoint = (
    mode: "support" | "load",
    pointMm: [number, number, number]
  ) => {
    if (mode === "support") {
      onBoundaryConditionsChange({
        ...boundaryConditions,
        fixedPoint: pointMm,
      });
    } else {
      onBoundaryConditionsChange({
        ...boundaryConditions,
        loadDirection:
          boundaryConditions.loadDirection === "internal_pressure"
            ? "-Y"
            : boundaryConditions.loadDirection,
        loadPoint: pointMm,
      });
    }
    setPickMode("orbit");
  };

  // Memoize oscilloscope stress–strain curves strictly on material + thermal state
  const curveA = evalBayA?.stressStrainCurve ?? analyticalBayA.stress_strain_curve;
  const curveB = evalBayB?.stressStrainCurve ?? analyticalBayB.stress_strain_curve;
  const curveKey = `${bayAMaterial.id}|${bayBMaterial.id}|${operatingTempC}|${Boolean(evalBayA)}|${Boolean(evalBayB)}`;

  const oscData = useMemo(() => {
    const strains = new Set<number>();
    curveA.forEach((p) => strains.add(Number(p.strain_pct.toFixed(3))));
    curveB.forEach((p) => strains.add(Number(p.strain_pct.toFixed(3))));
    const sorted = Array.from(strains).sort((a, b) => a - b);

    const interp = (
      curve: Array<{ strain_pct: number; stress_mpa: number }>,
      x: number
    ): number | null => {
      if (curve.length === 0) return null;
      const last = curve[curve.length - 1];
      if (x > last.strain_pct + 1e-4) return null;
      for (let i = 0; i < curve.length - 1; i++) {
        const p0 = curve[i];
        const p1 = curve[i + 1];
        if (x >= p0.strain_pct - 1e-6 && x <= p1.strain_pct + 1e-6) {
          const span = Math.max(p1.strain_pct - p0.strain_pct, 1e-6);
          const f = (x - p0.strain_pct) / span;
          return Number((p0.stress_mpa + (p1.stress_mpa - p0.stress_mpa) * f).toFixed(1));
        }
      }
      return last.stress_mpa;
    };

    return sorted.map((s) => ({
      strain_pct: s,
      bayA: interp(curveA, s),
      bayB: interp(curveB, s),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curveKey]);

  const opPointA = evalBayA?.operatingPoint ?? analyticalBayA.operating_point;
  const opPointB = evalBayB?.operatingPoint ?? analyticalBayB.operating_point;

  // Temperature-dependent Electrical Conductivity curve σ_e(T) for 230W Cable mode
  const condTempData = useMemo(() => {
    const eA = analyticalBayA.electrical;
    const eB = analyticalBayB.electrical;
    if (!eA || !eB) return [];
    return eA.conductivity_vs_temp_curve.map((pt, idx) => ({
      temp_c: pt.temp_c,
      bayA: pt.conductivity_ms_m,
      bayB: eB.conductivity_vs_temp_curve[idx]?.conductivity_ms_m ?? 0,
    }));
  }, [analyticalBayA.electrical, analyticalBayB.electrical]);

  const massA = evalBayA?.partMassG ?? analyticalBayA.mass_g;
  const massB = evalBayB?.partMassG ?? analyticalBayB.mass_g;
  const massDeltaPct = massB > 0 ? ((massB - massA) / massB) * 100 : 0;

  const activeBase = evalBayA?.base ?? evalBayB?.base ?? null;
  const isPressureMode =
    boundaryConditions.loadDirection === "internal_pressure" &&
    !boundaryConditions.loadPoint;
  const pressureBar = (appliedLoadN / 10).toFixed(1);

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onUploadFile(file);
      }}
      className={`space-y-4 rounded-[16px] border bg-[var(--bg-surface)] p-4 transition-colors lg:p-5 ${
        dragOver
          ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/30"
          : "border-[var(--border-hairline)]"
      }`}
    >
      {/* Top Stage Header: Active Mesh Info + Bay Selectors + Dual/Single */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[19px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
            3D Stress &amp; Break-Test Chamber
          </h1>
          <p className="font-mono-num mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
            <span className="text-[var(--ink-primary)]">{meshAsset.name}</span> ·{" "}
            {meshAsset.triangleCount.toLocaleString()} tris ·{" "}
            {meshAsset.boundsMm.size.map((s) => s.toFixed(0)).join(" × ")} mm · Vol{" "}
            {meshAsset.volumeCm3.toFixed(1)} cm³
            {activeBase && (
              <>
                {" "}
                · {activeBase.elementCount.toLocaleString()} Hex8 elements (
                {activeBase.solveTimeMs} ms)
              </>
            )}
          </p>
        </div>

        {/* Bay A / Bay B Material Pickers + Dual/Single Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Bay A Material"
            value={bayAMaterial.id}
            onChange={(e) => onSelectBayA(e.target.value)}
            className="h-8 max-w-[205px] truncate rounded-[8px] border border-[var(--accent)]/50 bg-[var(--bg-subtle)] px-2.5 text-[12px] font-semibold text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            {catalog.map((m) => (
              <option key={m.id} value={m.id}>
                Bay A: {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Bay B Challenger Material"
            value={bayBMaterial.id}
            onChange={(e) => onSelectBayB(e.target.value)}
            className="h-8 max-w-[205px] truncate rounded-[8px] border border-[var(--signal-amber)]/40 bg-[var(--bg-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] focus:border-[var(--signal-amber)] focus:outline-none"
          >
            {catalog.map((m) => (
              <option key={m.id} value={m.id}>
                Bay B: {m.name}
              </option>
            ))}
          </select>

          <div className="inline-flex h-8 items-center rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setViewMode("dual")}
              className={`inline-flex h-full items-center gap-1 rounded-[6px] px-2.5 font-semibold transition ${
                viewMode === "dual"
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Dual
            </button>
            <button
              type="button"
              onClick={() => setViewMode("single")}
              className={`inline-flex h-full items-center gap-1 rounded-[6px] px-2.5 font-semibold transition ${
                viewMode === "single"
                  ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Single
            </button>
          </div>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-[10px] border border-[var(--signal-rose)]/50 bg-[var(--signal-rose)]/10 px-3.5 py-2 text-[12px] font-medium text-[var(--signal-rose)]">
          Mesh upload error: {uploadError}
        </div>
      )}

      {/* MASSIVE 3D HEX8 FEA VIEWPORTS */}
      <div
        className={
          viewMode === "dual"
            ? "grid grid-cols-1 gap-4 xl:grid-cols-2"
            : "grid grid-cols-1"
        }
      >
        <CadStressViewport
          bayLabel="Bay A · Primary"
          material={bayAMaterial}
          meshAsset={meshAsset}
          evaluation={evalBayA}
          isSolving={isSolvingFea}
          matchScorePct={bayAMatchPct}
          deformationScale={deformationScale}
          showFeMesh={showFeMesh}
          pickMode={pickMode}
          onPickPoint={handlePickPoint}
          heightClass={viewMode === "single" ? "h-[460px]" : "h-[380px]"}
        />
        {viewMode === "dual" && (
          <CadStressViewport
            bayLabel="Bay B · Challenger"
            material={bayBMaterial}
            meshAsset={meshAsset}
            evaluation={evalBayB}
            isSolving={isSolvingFea}
            matchScorePct={bayBMatchPct}
            deformationScale={deformationScale}
            showFeMesh={showFeMesh}
            pickMode={pickMode}
            onPickPoint={handlePickPoint}
            heightClass="h-[380px]"
          />
        )}
      </div>

      {/* Single Clean CAD Dock: Geometry + Boundary Conditions + Von Mises Scale */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-y border-[var(--border-hairline)] py-3">
        {/* Geometry Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Built-in 3D Geometry"
            value={
              meshAsset.source === "builtin"
                ? meshAsset.builtinId ?? "astm_dogbone"
                : "__uploaded__"
            }
            onChange={(e) => {
              if (e.target.value !== "__uploaded__") {
                onSelectBuiltInGeometry(e.target.value as BuiltInGeometryId);
              }
            }}
            className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            {meshAsset.source === "uploaded" && (
              <option value="__uploaded__">Uploaded: {meshAsset.name}</option>
            )}
            {BUILTIN_GEOMETRIES.map((g) => (
              <option key={g.id} value={g.id}>
                Part: {g.shortLabel}
              </option>
            ))}
          </select>

          <label className="font-mono-num inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[11.5px] text-[var(--ink-muted)]">
            <span>L</span>
            <input
              type="number"
              min={30}
              max={1000}
              step={10}
              value={partLengthMm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isNaN(v) && v >= 30 && v <= 1000) {
                  onPartLengthChange(v);
                }
              }}
              className="w-12 bg-transparent font-semibold text-[var(--ink-primary)] focus:outline-none"
            />
            <span>mm</span>
          </label>

          <select
            aria-label="Voxel Mesh Resolution"
            value={resolution}
            onChange={(e) =>
              onResolutionChange(Number(e.target.value) as VoxelResolution)
            }
            className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value={18}>Grid: Fast (18)</option>
            <option value={24}>Grid: Standard (24)</option>
            <option value={28}>Grid: Fine (28)</option>
          </select>

          <button
            type="button"
            onClick={() => setShowFeMesh((v) => !v)}
            title="Overlay the Hex8 finite-element voxel wireframe"
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 text-[12px] font-medium transition active:scale-95 ${
              showFeMesh
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Grid3x3 className="h-3.5 w-3.5" />
            <span>Wireframe</span>
          </button>
        </div>

        {/* Boundary Condition Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setPickMode((m) => (m === "support" ? "orbit" : "support"))
            }
            title="Click anywhere on the 3D part to pin a fixed support clamp"
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-semibold transition active:scale-95 ${
              pickMode === "support"
                ? "border-[#38BDF8] bg-[#38BDF8] text-[var(--accent-ink)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[#38BDF8]"
            }`}
          >
            <Anchor className="h-3.5 w-3.5" />
            <span>Pin Support</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setPickMode((m) => (m === "load" ? "orbit" : "load"))
            }
            title="Click anywhere on the 3D part to apply the load vector at that exact point"
            className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-3 text-[12px] font-semibold transition active:scale-95 ${
              pickMode === "load"
                ? "border-[var(--signal-amber)] bg-[var(--signal-amber)] text-[var(--accent-ink)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--signal-amber)]"
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Place Load</span>
          </button>

          <select
            aria-label="Load Vector Direction"
            value={boundaryConditions.loadDirection}
            onChange={(e) =>
              onBoundaryConditionsChange({
                ...boundaryConditions,
                loadDirection: e.target.value as LoadDirectionMode,
              })
            }
            className="h-8 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="-Y">Load: −Y Bending</option>
            <option value="+X">Load: +X Tension</option>
            <option value="-Z">Load: −Z Lateral</option>
            <option value="internal_pressure">Load: Internal Pressure</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setPickMode("orbit");
              onResetBoundaryConditions();
            }}
            title="Reset supports and load vector to automatic defaults"
            className="inline-flex h-8 items-center gap-1 rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)] active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Virtual UTM Sliders & Destructive Test Deck */}
      <div className="grid grid-cols-1 items-center gap-5 py-1 lg:grid-cols-12">
        <div className="flex flex-col gap-1.5 lg:col-span-3">
          <button
            type="button"
            onClick={onToggleDestructiveTest}
            className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-[10px] px-4 text-[13px] font-semibold transition active:scale-[0.98] ${
              isRunningDestructiveTest
                ? "border border-[var(--signal-amber)] bg-[var(--signal-amber)]/15 text-[var(--signal-amber)]"
                : "bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            }`}
          >
            {isRunningDestructiveTest ? (
              <>
                <Pause className="h-4 w-4" />
                <span>Pause Break Test</span>
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                <span>Run Break Test</span>
              </>
            )}
          </button>
          <div className="flex items-center justify-center gap-3 font-mono-num text-[10.5px] text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#38BDF8]" /> Support
            </span>
            <span className="inline-flex items-center gap-1">
              <ArrowDown className="h-3 w-3 text-[var(--signal-amber)]" /> Load
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3 lg:col-span-9">
          <HardwareSlider
            label={isPressureMode ? "Internal Pressure" : "Applied Load"}
            readout={
              isPressureMode
                ? `${appliedLoadN} N (${pressureBar} bar)`
                : `${appliedLoadN} N`
            }
            min={0}
            max={1200}
            step={5}
            value={appliedLoadN}
            onChange={onLoadChange}
            stops={[
              { label: "0 N", val: 0 },
              { label: "135 N", val: 135 },
              { label: "450 N", val: 450 },
              { label: "900 N", val: 900 },
            ]}
          />
          <HardwareSlider
            label="Operating Temp"
            readout={`${operatingTempC} °C`}
            min={25}
            max={280}
            step={5}
            value={operatingTempC}
            onChange={onTempChange}
            stops={[
              { label: "25 °C", val: 25 },
              { label: "100 °C", val: 100 },
              { label: "185 °C", val: 185 },
              { label: "260 °C", val: 260 },
            ]}
          />
          <HardwareSlider
            label="Deformation Scale"
            readout={`${deformationScale}×`}
            min={1}
            max={25}
            step={1}
            value={deformationScale}
            onChange={onDeformationScaleChange}
            stops={[
              { label: "1×", val: 1 },
              { label: "5×", val: 5 },
              { label: "12×", val: 12 },
              { label: "25×", val: 25 },
            ]}
          />
        </div>
      </div>

      {/* Slim Von Mises Color Scale */}
      <div className="flex items-center gap-3 font-mono-num text-[10.5px] text-[var(--ink-muted)]">
        <span className="shrink-0 font-semibold text-[var(--ink-secondary)]">
          Von Mises
        </span>
        <span>0 MPa</span>
        <div
          className="h-2 flex-1 rounded-full"
          style={{
            background:
              "linear-gradient(90deg, #2563EB 0%, #06B6D4 25%, #10B981 50%, #F59E0B 78%, #EF4444 100%)",
          }}
        />
        <span className="shrink-0 font-semibold text-[var(--signal-rose)]">
          Yield Limit (σ_y,eff)
        </span>
      </div>

      {/* Coupled Stress–Strain Oscilloscope + Analytical Verification */}
      <div className="grid grid-cols-1 gap-4 pt-2 xl:grid-cols-12">
        {/* Live Coupled Stress–Strain Oscilloscope */}
        <div className="rounded-[12px] border border-[rgba(148,179,224,0.14)] bg-[#050810] p-4 text-[#F1F5FB] xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-display text-[14px] font-semibold text-white">
                Engineering Stress–Strain Curve (σ–ε)
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[#22D3EE]">
                  <span className="h-2 w-2 rounded-full bg-[#22D3EE]" />
                  {bayAMaterial.name}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[#F59E0B]">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  {bayBMaterial.name}
                </span>
              </div>
            </div>
            <div className="font-mono-num text-[11.5px] text-[#94A3B8]">
              Mass Δ:{" "}
              <span
                className={
                  massDeltaPct >= 0
                    ? "font-semibold text-[#34D399]"
                    : "font-semibold text-[#F59E0B]"
                }
              >
                {massDeltaPct >= 0
                  ? `${massDeltaPct.toFixed(0)}% lighter`
                  : `${Math.abs(massDeltaPct).toFixed(0)}% heavier`}
              </span>
            </div>
          </div>

          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={oscData}
                margin={{ top: 8, right: 16, bottom: 14, left: 0 }}
              >
                <CartesianGrid stroke="#162036" strokeDasharray="3 3" />
                <XAxis
                  dataKey="strain_pct"
                  type="number"
                  domain={[0, "dataMax"]}
                  tick={{ fill: "#94A3B8", fontSize: 10.5, fontFamily: "JetBrains Mono" }}
                  stroke="#1E293B"
                  label={{
                    value: "Strain ε (%)",
                    position: "insideBottomRight",
                    offset: -4,
                    fill: "#94A3B8",
                    fontSize: 10.5,
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <YAxis
                  tick={{ fill: "#94A3B8", fontSize: 10.5, fontFamily: "JetBrains Mono" }}
                  stroke="#1E293B"
                  width={46}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0C1220",
                    border: "1px solid rgba(148,179,224,0.25)",
                    borderRadius: "8px",
                    fontSize: "11.5px",
                    fontFamily: "JetBrains Mono",
                    color: "#F1F5FB",
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `${Number(value).toFixed(1)} MPa`,
                    name === "bayA" ? "Bay A" : "Bay B",
                  ]}
                  labelFormatter={(l: unknown) =>
                    `Strain ε = ${Number(l).toFixed(2)}%`
                  }
                />
                <Line
                  type="monotone"
                  dataKey="bayA"
                  stroke="#22D3EE"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="bayB"
                  stroke="#F59E0B"
                  strokeWidth={2.2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <ReferenceDot
                  x={opPointA.strain_pct}
                  y={opPointA.stress_mpa}
                  r={5.5}
                  fill="#22D3EE"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <ReferenceDot
                  x={opPointB.strain_pct}
                  y={opPointB.stress_mpa}
                  r={5.5}
                  fill="#F59E0B"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Analytical Closed-Form Verification Reference */}
        <div className="flex flex-col justify-between rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-4 xl:col-span-5">
          <div>
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-hairline)] pb-2">
              <span className="font-display text-[14px] font-semibold text-[var(--ink-primary)]">
                Closed-Form Analytical Check · Bay A
              </span>
              {activeBase && (
                <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  PCG {activeBase.iterations} iters
                </span>
              )}
            </div>

            <div className="divide-y divide-[var(--border-hairline)] font-mono-num text-[11px]">
              {analyticalBayA.equations.slice(0, 4).map((eq) => (
                <div
                  key={eq.symbol}
                  className="flex items-baseline justify-between gap-2 py-2 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      {eq.symbol} = {eq.formula}
                    </span>
                    <div className="truncate text-[10px] text-[var(--ink-muted)]">
                      = {eq.substituted}
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-[var(--accent)]">
                    {eq.value_display}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {analyticalBayA.electrical && analyticalBayB.electrical && (
            <div className="mt-3 rounded-[10px] border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-2.5 font-mono-num text-[11px]">
              <div className="flex items-center justify-between font-semibold text-[var(--accent)]">
                <span>230W Cable @ {operatingTempC} °C (20V / 11.5A)</span>
                <span>σ_e(T) = σ₀ / [1 + α(T − 20)]</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-2 text-[var(--ink-primary)]">
                <div>
                  <span className="text-[var(--ink-secondary)]">Bay A: </span>
                  <strong>
                    {analyticalBayA.electrical.effective_conductivity_ms_m.toFixed(1)} MS/m
                  </strong>{" "}
                  ({analyticalBayA.electrical.joule_loss_w.toFixed(2)} W)
                </div>
                <div>
                  <span className="text-[var(--ink-secondary)]">Bay B: </span>
                  <strong>
                    {analyticalBayB.electrical.effective_conductivity_ms_m.toFixed(1)} MS/m
                  </strong>{" "}
                  ({analyticalBayB.electrical.joule_loss_w.toFixed(2)} W)
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Live Thermal–Electrical Conductivity Panel (230W Cable Mode) */}
      {analyticalBayA.electrical &&
        analyticalBayB.electrical &&
        condTempData.length > 0 && (
          <div className="grid grid-cols-1 gap-4 rounded-[12px] border border-[rgba(148,179,224,0.16)] bg-[#050810] p-4 text-[#F1F5FB] xl:grid-cols-12">
            {/* Left: Live Conductivity vs. Temperature Curve */}
            <div className="xl:col-span-7">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-[#22D3EE]" />
                  <h3 className="font-display text-[14px] font-semibold text-white">
                    Electrical Conductivity vs. Temperature — σ_e(T)
                  </h3>
                </div>
                <span className="font-mono-num rounded-full bg-white/10 px-2.5 py-0.5 text-[10.5px] text-[#67E8F9]">
                  T_op = {operatingTempC} °C
                </span>
              </div>

              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={condTempData}
                    margin={{ top: 8, right: 18, bottom: 14, left: 0 }}
                  >
                    <CartesianGrid stroke="#162036" strokeDasharray="3 3" />
                    <XAxis
                      dataKey="temp_c"
                      type="number"
                      domain={[25, 280]}
                      tick={{
                        fill: "#94A3B8",
                        fontSize: 10.5,
                        fontFamily: "JetBrains Mono",
                      }}
                      stroke="#1E293B"
                      label={{
                        value: "Operating Temp T (°C)",
                        position: "insideBottomRight",
                        offset: -4,
                        fill: "#94A3B8",
                        fontSize: 10.5,
                        fontFamily: "JetBrains Mono",
                      }}
                    />
                    <YAxis
                      tick={{
                        fill: "#94A3B8",
                        fontSize: 10.5,
                        fontFamily: "JetBrains Mono",
                      }}
                      stroke="#1E293B"
                      width={46}
                      label={{
                        value: "σ_e (MS/m)",
                        angle: -90,
                        position: "insideLeft",
                        fill: "#94A3B8",
                        fontSize: 10,
                        fontFamily: "JetBrains Mono",
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#0C1220",
                        border: "1px solid rgba(148,179,224,0.25)",
                        borderRadius: "8px",
                        fontSize: "11.5px",
                        fontFamily: "JetBrains Mono",
                        color: "#F1F5FB",
                      }}
                      formatter={(value: unknown, name: unknown) => [
                        `${Number(value).toFixed(2)} MS/m`,
                        name === "bayA" ? bayAMaterial.name : bayBMaterial.name,
                      ]}
                      labelFormatter={(l: unknown) => `Temperature = ${l} °C`}
                    />
                    <Line
                      type="monotone"
                      dataKey="bayA"
                      stroke="#22D3EE"
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="bayB"
                      stroke="#F59E0B"
                      strokeWidth={2.2}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <ReferenceDot
                      x={operatingTempC}
                      y={analyticalBayA.electrical.effective_conductivity_ms_m}
                      r={5.5}
                      fill="#22D3EE"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                    <ReferenceDot
                      x={operatingTempC}
                      y={analyticalBayB.electrical.effective_conductivity_ms_m}
                      r={5.5}
                      fill="#F59E0B"
                      stroke="#FFFFFF"
                      strokeWidth={1.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Right: Live Bay A vs Bay B Thermal Conductivity & Joule Telemetry */}
            <div className="flex flex-col justify-center gap-2.5 xl:col-span-5">
              {[
                {
                  bay: "Bay A",
                  accent: "#22D3EE",
                  mat: bayAMaterial,
                  elec: analyticalBayA.electrical,
                },
                {
                  bay: "Bay B",
                  accent: "#F59E0B",
                  mat: bayBMaterial,
                  elec: analyticalBayB.electrical,
                },
              ].map(({ bay, accent, mat, elec }) => (
                <div
                  key={bay}
                  className="rounded-[10px] border border-white/10 bg-[#0C1220] p-3 font-mono-num"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 truncate text-[11.5px] font-semibold text-white">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                      />
                      {bay}: {mat.name}
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        elec.conductivity_change_pct < -15
                          ? "bg-[#F43F5E]/20 text-[#FDA4AF]"
                          : elec.conductivity_change_pct < 0
                            ? "bg-[#F59E0B]/20 text-[#FCD34D]"
                            : "bg-white/10 text-[#94A3B8]"
                      }`}
                    >
                      {elec.conductivity_change_pct >= 0 ? "+" : ""}
                      {elec.conductivity_change_pct.toFixed(1)}% vs 20 °C
                    </span>
                  </div>

                  <div className="mt-2 grid grid-cols-4 gap-2 text-[11px]">
                    <div>
                      <div className="text-[9.5px] text-[#64748B]">σ_e(T)</div>
                      <div className="font-bold text-white">
                        {elec.effective_conductivity_ms_m.toFixed(1)} MS/m
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-[#64748B]">R(T)</div>
                      <div className="font-semibold text-[#CBD5E1]">
                        {elec.resistance_ohm < 1
                          ? `${(elec.resistance_ohm * 1000).toFixed(2)} mΩ`
                          : `${elec.resistance_ohm.toFixed(2)} Ω`}
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-[#64748B]">I²R Loss</div>
                      <div
                        className={`font-bold ${
                          elec.joule_loss_w > 10
                            ? "text-[#FDA4AF]"
                            : "text-[#34D399]"
                        }`}
                      >
                        {elec.joule_loss_w.toFixed(2)} W
                      </div>
                    </div>
                    <div>
                      <div className="text-[9.5px] text-[#64748B]">ΔV Drop</div>
                      <div className="font-semibold text-[#CBD5E1]">
                        {(elec.voltage_drop_v * 1000).toFixed(0)} mV
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
    </section>
  );
}

interface HardwareSliderProps {
  label: string;
  readout: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  stops: Array<{ label: string; val: number }>;
}

function HardwareSlider({
  label,
  readout,
  min,
  max,
  step,
  value,
  onChange,
  stops,
}: HardwareSliderProps) {
  const pct = Math.max(
    0,
    Math.min(100, ((value - min) / Math.max(max - min, 1)) * 100)
  );
  return (
    <div className="flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[var(--ink-secondary)]">
          {label}
        </span>
        <span className="font-mono-num min-w-[74px] rounded-[6px] bg-[var(--bg-subtle)] px-2 py-0.5 text-center text-[11.5px] font-semibold text-[var(--ink-primary)]">
          {readout}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{
          background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`,
        }}
        className="console-slider w-full"
      />
      <div className="flex items-center justify-between gap-1 font-mono-num text-[10px]">
        {stops.map((s) => {
          const active = Math.abs(value - s.val) < step * 0.5 + 1e-6;
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => onChange(s.val)}
              className={`rounded-[6px] px-1.5 py-0.5 transition active:scale-95 ${
                active
                  ? "bg-[var(--accent)] font-semibold text-[var(--accent-ink)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
