import { useEffect, useMemo, useRef, useState } from "react";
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
  Upload,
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
  const dropInputRef = useRef<HTMLInputElement | null>(null);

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
        // If pipe was in full-cavity internal_pressure mode, switch to -Y point load so clicked spot activates immediately
        loadDirection:
          boundaryConditions.loadDirection === "internal_pressure"
            ? "-Y"
            : boundaryConditions.loadDirection,
        loadPoint: pointMm,
      });
    }
    setPickMode("orbit");
  };

  // Coupled Engineering Stress–Strain Oscilloscope data (aligned on strain %)
  // Memoized strictly on material + thermal state so dragging Applied Load does NOT rebuild curves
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

  const massA = evalBayA?.partMassG ?? analyticalBayA.mass_g;
  const massB = evalBayB?.partMassG ?? analyticalBayB.mass_g;
  const massDeltaPct =
    massB > 0 ? ((massB - massA) / massB) * 100 : 0;

  const activeBase = evalBayA?.base ?? evalBayB?.base ?? null;
  const isPressureMode = boundaryConditions.loadDirection === "internal_pressure";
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
      className={`space-y-3 rounded-[4px] border bg-[#F7F6F2] p-4 transition-colors dark:bg-[#13161B] ${
        dragOver
          ? "border-[#FF4D00] ring-2 ring-[#FF4D00]/25"
          : "border-[#D4D3CC] dark:border-[#282E38]"
      }`}
    >
      {/* Top Row: Chamber Heading + Bay Material Selectors + Dual/Single Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#D4D3CC] pb-3 dark:border-[#282E38]">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-num rounded-[2px] bg-[#111214] px-1.5 py-0.5 text-[9.5px] font-bold tracking-[0.06em] text-[#F2F1EC] uppercase dark:bg-[#FF4D00] dark:text-white">
              3D HEX8 FEA LAB
            </span>
            <h1 className="font-display text-[15px] font-bold tracking-[0.02em] text-[#111214] uppercase dark:text-[#F3F4F6]">
              Virtual Universal Testing Machine &amp; Break-Test Chamber
            </h1>
          </div>
          <p className="font-mono-num text-[10.5px] text-[#57585C] dark:text-[#9AA0AB]">
            Active Mesh:{" "}
            <strong className="text-[#111214] dark:text-[#F3F4F6]">
              {meshAsset.name}
            </strong>{" "}
            · {meshAsset.triangleCount.toLocaleString()} tris ·{" "}
            {meshAsset.boundsMm.size.map((s) => s.toFixed(0)).join(" × ")} mm · Vol{" "}
            {meshAsset.volumeCm3.toFixed(1)} cm³
          </p>
        </div>

        {/* Bay A / Bay B Material Selectors + Dual/Single */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Bay A Material"
            value={bayAMaterial.id}
            onChange={(e) => onSelectBayA(e.target.value)}
            className="font-mono-num h-7 max-w-[195px] truncate rounded-[3px] border border-[#111214]/40 bg-white px-2 text-[11px] font-semibold text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#38BDF8]/50 dark:bg-[#191D24] dark:text-[#F3F4F6] dark:focus:border-[#38BDF8]"
          >
            {catalog.map((m) => (
              <option key={m.id} value={m.id}>
                A: {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Bay B Challenger Material"
            value={bayBMaterial.id}
            onChange={(e) => onSelectBayB(e.target.value)}
            className="font-mono-num h-7 max-w-[195px] truncate rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[11px] font-medium text-[#57585C] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#D4D6DC] dark:focus:border-[#FF4D00]"
          >
            {catalog.map((m) => (
              <option key={m.id} value={m.id}>
                B: {m.name}
              </option>
            ))}
          </select>

          <div className="inline-flex h-7 items-center rounded-[3px] border border-[#D4D3CC] bg-[#EAE9E3] p-0.5 font-mono-num text-[10px] dark:border-[#282E38] dark:bg-[#0F1217]">
            <button
              type="button"
              onClick={() => setViewMode("dual")}
              className={`inline-flex h-full items-center gap-1 rounded-[2px] px-2 font-semibold transition ${
                viewMode === "dual"
                  ? "bg-[#111214] text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              <Columns2 className="h-3 w-3" />
              Dual
            </button>
            <button
              type="button"
              onClick={() => setViewMode("single")}
              className={`inline-flex h-full items-center gap-1 rounded-[2px] px-2 font-semibold transition ${
                viewMode === "single"
                  ? "bg-[#111214] text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              <Maximize2 className="h-3 w-3" />
              Single
            </button>
          </div>
        </div>
      </div>

      {/* Mesh + Boundary Conditions + FE Mesh Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#D4D3CC] bg-[#EAE9E3] px-2.5 py-2 dark:border-[#282E38] dark:bg-[#191D24]">
        {/* Left: Upload Dropzone Trigger + 6+ Built-In Primitives */}
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={dropInputRef}
            type="file"
            accept=".stl,.obj"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadFile(file);
                e.target.value = "";
              }
            }}
          />
          <button
            type="button"
            onClick={() => dropInputRef.current?.click()}
            className="font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border border-[#FF4D00] bg-white px-2 text-[10.5px] font-bold text-[#FF4D00] transition hover:bg-[#FF4D00] hover:text-white active:scale-95 dark:bg-[#13161B]"
          >
            <Upload className="h-3 w-3" />
            Drop / Upload .STL/.OBJ
          </button>

          <select
            aria-label="Built-in 3D Geometry"
            value={meshAsset.source === "builtin" ? meshAsset.builtinId ?? "astm_dogbone" : "__uploaded__"}
            onChange={(e) => {
              if (e.target.value !== "__uploaded__") {
                onSelectBuiltInGeometry(e.target.value as BuiltInGeometryId);
              }
            }}
            className="font-mono-num h-7 rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[10.5px] font-semibold text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
          >
            {meshAsset.source === "uploaded" && (
              <option value="__uploaded__">Uploaded: {meshAsset.name}</option>
            )}
            {BUILTIN_GEOMETRIES.map((g) => (
              <option key={g.id} value={g.id}>
                Geometry: {g.shortLabel}
              </option>
            ))}
          </select>

          <label className="font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[10px] text-[#57585C] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#9AA0AB]">
            <span>L:</span>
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
              className="w-12 bg-transparent font-bold text-[#111214] focus:outline-none dark:text-[#F3F4F6]"
            />
            <span>mm</span>
          </label>

          <select
            aria-label="Voxel Mesh Resolution"
            value={resolution}
            onChange={(e) => onResolutionChange(Number(e.target.value) as VoxelResolution)}
            className="font-mono-num h-7 rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[10.5px] font-medium text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
          >
            <option value={18}>Mesh: Fast (18)</option>
            <option value={24}>Mesh: Standard (24)</option>
            <option value={28}>Mesh: Fine (28)</option>
          </select>
        </div>

        {/* Right: BC Tools (Support, Load, Direction, Reset) + Show FE Mesh */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setPickMode((m) => (m === "support" ? "orbit" : "support"))
            }
            className={`font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[10px] font-semibold transition active:scale-95 ${
              pickMode === "support"
                ? "border-[#0284C7] bg-[#0284C7] text-white"
                : "border-[#D4D3CC] bg-white text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#D4D6DC] dark:hover:border-[#38BDF8]"
            }`}
          >
            <Anchor className="h-3 w-3" />
            Place Support
          </button>

          <button
            type="button"
            onClick={() =>
              setPickMode((m) => (m === "load" ? "orbit" : "load"))
            }
            className={`font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[10px] font-semibold transition active:scale-95 ${
              pickMode === "load"
                ? "border-[#FF4D00] bg-[#FF4D00] text-white"
                : "border-[#D4D3CC] bg-white text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#D4D6DC] dark:hover:border-[#FF4D00]"
            }`}
          >
            <Crosshair className="h-3 w-3" />
            Place Load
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
            className="font-mono-num h-7 rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[10px] font-semibold text-[#111214] focus:border-[#111214] focus:outline-none dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6] dark:focus:border-[#FF4D00]"
          >
            <option value="-Y">Load: -Y Bending</option>
            <option value="+X">Load: +X Tension</option>
            <option value="-Z">Load: -Z Lateral</option>
            <option value="internal_pressure">Load: Int. Pressure</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setPickMode("orbit");
              onResetBoundaryConditions();
            }}
            title="Reset Supports & Load Vector to Auto"
            className="font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border border-[#D4D3CC] bg-white px-2 text-[10px] font-semibold text-[#57585C] transition hover:border-[#111214] hover:text-[#111214] active:scale-95 dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#9AA0AB] dark:hover:border-[#9AA0AB] dark:hover:text-[#F3F4F6]"
          >
            <RotateCcw className="h-3 w-3" />
            Reset BCs
          </button>

          <button
            type="button"
            onClick={() => setShowFeMesh((v) => !v)}
            className={`font-mono-num inline-flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[10px] font-bold transition active:scale-95 ${
              showFeMesh
                ? "border-[#111214] bg-[#111214] text-[#F2F1EC] dark:border-[#FF4D00] dark:bg-[#FF4D00] dark:text-white"
                : "border-[#D4D3CC] bg-white text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#D4D6DC] dark:hover:border-[#9AA0AB]"
            }`}
          >
            <Grid3x3 className="h-3 w-3" />
            Show FE Mesh
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="font-mono-num rounded-[3px] border border-[#EF4444] bg-[#FEF2F2] px-3 py-1.5 text-[11px] font-medium text-[#B91C1C]">
          Mesh upload error: {uploadError}
        </div>
      )}

      {/* Dual-Bay or Single 3D Matte-Obsidian Hex8 FEA Chambers */}
      <div
        className={
          viewMode === "dual"
            ? "grid grid-cols-1 gap-3 xl:grid-cols-2"
            : "grid grid-cols-1"
        }
      >
        <CadStressViewport
          bayLabel="BAY A · #1 RECOMMENDED"
          material={bayAMaterial}
          meshAsset={meshAsset}
          evaluation={evalBayA}
          isSolving={isSolvingFea}
          matchScorePct={bayAMatchPct}
          deformationScale={deformationScale}
          showFeMesh={showFeMesh}
          pickMode={pickMode}
          onPickPoint={handlePickPoint}
          heightClass={viewMode === "single" ? "h-[380px]" : "h-[310px]"}
        />
        {viewMode === "dual" && (
          <CadStressViewport
            bayLabel="BAY B · CHALLENGER"
            material={bayBMaterial}
            meshAsset={meshAsset}
            evaluation={evalBayB}
            isSolving={isSolvingFea}
            matchScorePct={bayBMatchPct}
            deformationScale={deformationScale}
            showFeMesh={showFeMesh}
            pickMode={pickMode}
            onPickPoint={handlePickPoint}
            heightClass="h-[310px]"
          />
        )}
      </div>

      {/* Von Mises Colorbar Legend + BC Key */}
      <div className="flex flex-wrap items-center gap-3 rounded-[3px] border border-[#D4D3CC] bg-[#EAE9E3] px-3 py-1.5 font-mono-num text-[10px] dark:border-[#282E38] dark:bg-[#191D24]">
        <span className="font-bold tracking-[0.05em] text-[#111214] uppercase dark:text-[#F3F4F6]">
          Von Mises (MPa)
        </span>
        <span className="text-[#57585C] dark:text-[#9AA0AB]">0</span>
        <div
          className="h-2.5 min-w-[140px] flex-1 rounded-[2px] border border-black/15 dark:border-white/10"
          style={{
            background:
              "linear-gradient(90deg, #2563EB 0%, #06B6D4 25%, #10B981 50%, #F59E0B 78%, #EF4444 100%)",
          }}
        />
        <span className="font-bold text-[#B91C1C] dark:text-[#F87171]">
          YIELD LIMIT (σ_y,eff)
        </span>
        <span className="hidden text-[#D4D3CC] dark:text-[#282E38] md:inline">|</span>
        <span className="hidden items-center gap-1 text-[#57585C] dark:text-[#9AA0AB] md:inline-flex">
          <span className="h-2 w-2 rounded-full bg-[#38BDF8]" /> Fixed Support
        </span>
        <span className="hidden items-center gap-1 text-[#57585C] dark:text-[#9AA0AB] md:inline-flex">
          <ArrowDown className="h-3 w-3 text-[#FF4D00]" /> Load Vector
        </span>
      </div>

      {/* Virtual UTM Action Bar: ▶ RUN DESTRUCTIVE TEST + Synchronized Machined Sliders */}
      <div className="grid grid-cols-1 items-center gap-3 rounded-[3px] border border-[#D4D3CC] bg-[#EAE9E3] p-3 dark:border-[#282E38] dark:bg-[#191D24] lg:grid-cols-12">
        {/* Tactile Play/Pause Destructive Test Button */}
        <div className="flex flex-col justify-between gap-1.5 lg:col-span-3">
          <button
            type="button"
            onClick={onToggleDestructiveTest}
            className={`font-mono-num flex h-full min-h-[54px] w-full items-center justify-center gap-2 rounded-[3px] px-3 py-2 text-[11.5px] font-bold tracking-[0.05em] uppercase transition active:scale-[0.98] ${
              isRunningDestructiveTest
                ? "border border-[#FF4D00] bg-[#111214] text-[#FF4D00]"
                : "bg-[#FF4D00] text-white hover:bg-[#E04400]"
            }`}
          >
            {isRunningDestructiveTest ? (
              <>
                <Pause className="h-4 w-4" />
                PAUSE UTM TEST
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                RUN DESTRUCTIVE TEST
              </>
            )}
          </button>
          <div className="font-mono-num text-center text-[9px] text-[#57585C] dark:text-[#9AA0AB]">
            Ramps load smoothly at 60 FPS past material yield
          </div>
        </div>

        {/* 3 Synchronized Hardware Sliders */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:col-span-9">
          <HardwareSlider
            label={isPressureMode ? "Internal Load / Pressure" : "Applied Load"}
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
              { label: "1× True", val: 1 },
              { label: "5×", val: 5 },
              { label: "12×", val: 12 },
              { label: "25× Max", val: 25 },
            ]}
          />
        </div>
      </div>

      {/* Honest Solver Telemetry Footer */}
      <div className="font-mono-num flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#D4D3CC] bg-[#E2E1DA] px-3 py-1.5 text-[10px] text-[#3F4045] dark:border-[#282E38] dark:bg-[#0F1217] dark:text-[#9AA0AB]">
        <span>
          <strong className="text-[#111214] dark:text-[#F3F4F6]">Solver:</strong>{" "}
          3D Linear-Elastic Hex8 Voxel FEA (EbE-PCG) ·{" "}
          <strong className="text-[#111214] dark:text-[#F3F4F6]">
            {activeBase ? activeBase.elementCount.toLocaleString() : "—"} Elements
          </strong>{" "}
          ({activeBase ? `${activeBase.nodeCount.toLocaleString()} nodes` : "—"}) ·
          Solved in{" "}
          <strong className="text-[#111214] dark:text-[#F3F4F6]">
            {activeBase ? `${activeBase.solveTimeMs} ms` : "—"}
          </strong>{" "}
          · Quasi-Isotropic Approximation for Composites
        </span>
        {activeBase && (
          <span className="text-[#57585C] dark:text-[#6B7280]">
            PCG {activeBase.iterations} iters · res{" "}
            {activeBase.residual.toExponential(1)}
            {activeBase.droppedDisconnectedVoxels > 0
              ? ` · cleaned ${activeBase.droppedDisconnectedVoxels} stray voxels`
              : ""}
          </span>
        )}
      </div>

      {/* Coupled Stress–Strain Oscilloscope + Analytical Verification Card */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Live Coupled Stress–Strain Oscilloscope */}
        <div className="rounded-[4px] border border-[#242830] bg-[#0F1114] p-3 text-[#F2F1EC] xl:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono-num text-[10px] font-bold tracking-[0.06em] text-[#A1A1AA] uppercase">
                OSCILLOSCOPE · ENGINEERING STRESS–STRAIN (σ–ε)
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-3 font-mono-num text-[10px]">
                <span className="inline-flex items-center gap-1 text-[#38BDF8]">
                  <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                  BAY A: {bayAMaterial.name}
                </span>
                <span className="inline-flex items-center gap-1 text-[#FF4D00]">
                  <span className="h-2 w-2 rounded-full bg-[#FF4D00]" />
                  BAY B: {bayBMaterial.name}
                </span>
              </div>
            </div>
            <div className="font-mono-num text-[10px] text-[#A1A1AA]">
              Mass Δ (A vs B):{" "}
              <span
                className={
                  massDeltaPct >= 0
                    ? "font-bold text-[#34D399]"
                    : "font-bold text-[#F59E0B]"
                }
              >
                {massDeltaPct >= 0
                  ? `${massDeltaPct.toFixed(0)}% LIGHTER`
                  : `${Math.abs(massDeltaPct).toFixed(0)}% HEAVIER`}
              </span>
            </div>
          </div>

          <div className="h-[175px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={oscData}
                margin={{ top: 8, right: 16, bottom: 14, left: 0 }}
              >
                <CartesianGrid stroke="#22262E" strokeDasharray="3 3" />
                <XAxis
                  dataKey="strain_pct"
                  type="number"
                  domain={[0, "dataMax"]}
                  tick={{ fill: "#8A8B8E", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  stroke="#323741"
                  label={{
                    value: "Strain ε (%)",
                    position: "insideBottomRight",
                    offset: -4,
                    fill: "#8A8B8E",
                    fontSize: 10,
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <YAxis
                  tick={{ fill: "#8A8B8E", fontSize: 10, fontFamily: "JetBrains Mono" }}
                  stroke="#323741"
                  width={44}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#111214",
                    border: "1px solid #323741",
                    borderRadius: "3px",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono",
                    color: "#F2F1EC",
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
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="bayB"
                  stroke="#FF4D00"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <ReferenceDot
                  x={opPointA.strain_pct}
                  y={opPointA.stress_mpa}
                  r={5}
                  fill="#38BDF8"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
                <ReferenceDot
                  x={opPointB.strain_pct}
                  y={opPointB.stress_mpa}
                  r={5}
                  fill="#FF4D00"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Analytical Closed-Form Verification Reference */}
        <div className="flex flex-col justify-between rounded-[4px] border border-[#D4D3CC] bg-white p-3 dark:border-[#282E38] dark:bg-[#191D24] xl:col-span-5">
          <div>
            <div className="mb-2 flex items-center justify-between border-b border-[#E2E1DA] pb-1.5 dark:border-[#282E38]">
              <span className="font-mono-num text-[10px] font-bold tracking-[0.06em] text-[#111214] uppercase dark:text-[#F3F4F6]">
                Analytical Reference · Bay A
              </span>
              <span className="font-mono-num text-[9.5px] font-semibold text-[#FF4D00]">
                CLOSED-FORM CHECK
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5 font-mono-num text-[10.5px]">
              {analyticalBayA.equations.slice(0, 4).map((eq) => (
                <div
                  key={eq.symbol}
                  className="flex items-baseline justify-between gap-2 border-b border-[#F0EFEA] pb-1 last:border-b-0 dark:border-[#282E38]/70"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-[#111214] dark:text-[#F3F4F6]">
                      {eq.symbol} = {eq.formula}
                    </span>
                    <div className="truncate text-[9.5px] text-[#57585C] dark:text-[#9AA0AB]">
                      = {eq.substituted}
                    </div>
                  </div>
                  <span className="shrink-0 font-bold text-[#111214] dark:text-[#F3F4F6]">
                    {eq.value_display}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 230W Cable Electrical Joule Loss Telemetry */}
          {analyticalBayA.electrical && analyticalBayB.electrical && (
            <div className="mt-2 rounded-[3px] border border-[#FF4D00]/40 bg-[#FFF7F4] px-2.5 py-2 font-mono-num text-[10px] dark:bg-[#FF4D00]/10">
              <div className="font-bold text-[#FF4D00] uppercase">
                230W Cable Joule Loss (20V / 11.5A · 1m)
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2 text-[#111214] dark:text-[#F3F4F6]">
                <div>
                  <span className="text-[#57585C] dark:text-[#9AA0AB]">Bay A: </span>
                  <strong>
                    {analyticalBayA.electrical.joule_loss_w.toFixed(2)} W
                  </strong>{" "}
                  ({analyticalBayA.electrical.voltage_drop_v.toFixed(2)} V)
                </div>
                <div>
                  <span className="text-[#57585C] dark:text-[#9AA0AB]">Bay B: </span>
                  <strong>
                    {analyticalBayB.electrical.joule_loss_w.toFixed(2)} W
                  </strong>{" "}
                  ({analyticalBayB.electrical.voltage_drop_v.toFixed(2)} V)
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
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
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(max - min, 1)) * 100));
  return (
    <div className="flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-num text-[10px] font-bold tracking-[0.05em] text-[#57585C] uppercase dark:text-[#9AA0AB]">
          {label}
        </span>
        <span className="font-mono-num min-w-[68px] rounded-[2px] bg-[#111214] px-1.5 py-0.5 text-center text-[10.5px] font-bold text-[#F2F1EC] dark:bg-[#0C0E11] dark:text-[#F3F4F6] dark:ring-1 dark:ring-[#282E38]">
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
          background: `linear-gradient(to right, var(--accent-orange) 0%, var(--accent-orange) ${pct}%, var(--slider-track) ${pct}%, var(--slider-track) 100%)`,
        }}
        className="console-slider w-full"
      />
      <div className="flex items-center justify-between gap-1 font-mono-num text-[9.5px]">
        {stops.map((s) => {
          const active = Math.abs(value - s.val) < step * 0.5 + 1e-6;
          return (
            <button
              key={s.label}
              type="button"
              onClick={() => onChange(s.val)}
              className={`rounded-[2px] px-1.5 py-0.5 transition active:scale-95 ${
                active
                  ? "bg-[#FF4D00] font-bold text-white"
                  : "text-[#57585C] hover:bg-white hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:bg-[#1E232C] dark:hover:text-[#F3F4F6]"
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
