import { useMemo, useState } from "react";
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
import { Columns2, Maximize2 } from "lucide-react";
import type { FeaResult, MaterialRecord } from "../engine";
import { CadStressViewport } from "./CadStressViewport";

interface StressLabSectionProps {
  bayA: FeaResult;
  bayB: FeaResult;
  bayATopsis?: number;
  bayBTopsis?: number;
  catalog: MaterialRecord[];
  onSelectBayA: (materialId: string) => void;
  onSelectBayB: (materialId: string) => void;
  appliedLoadN: number;
  onLoadChange: (value: number) => void;
  operatingTempC: number;
  onTempChange: (value: number) => void;
  wallThicknessMm: number;
  onWallChange: (value: number) => void;
  onRegisterStlExporter: (fn: (() => void) | null) => void;
}

interface MergedCurvePoint {
  strain: number;
  bayAStress?: number;
  bayBStress?: number;
}

export function StressLabSection({
  bayA,
  bayB,
  bayATopsis,
  bayBTopsis,
  catalog,
  onSelectBayA,
  onSelectBayB,
  appliedLoadN,
  onLoadChange,
  operatingTempC,
  onTempChange,
  wallThicknessMm,
  onWallChange,
  onRegisterStlExporter,
}: StressLabSectionProps) {
  const [viewMode, setViewMode] = useState<"dual" | "single">("dual");

  // Merge both 40-point curves onto a sorted strain grid for smooth oscilloscope rendering
  const { mergedCurve, maxStressAxis, maxStrainAxis } = useMemo(() => {
    const strainSet = new Set<number>();
    for (const p of bayA.stress_strain_curve) strainSet.add(p.strain_pct);
    for (const p of bayB.stress_strain_curve) strainSet.add(p.strain_pct);
    const sortedStrains = Array.from(strainSet).sort((a, b) => a - b);

    const sampleCurve = (
      pts: Array<{ strain_pct: number; stress_mpa: number }>,
      eps: number
    ): number | undefined => {
      if (pts.length === 0) return undefined;
      const last = pts[pts.length - 1];
      if (eps > last.strain_pct + 1e-4) return undefined;
      if (eps <= pts[0].strain_pct) return pts[0].stress_mpa;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (eps >= a.strain_pct && eps <= b.strain_pct) {
          const span = b.strain_pct - a.strain_pct;
          if (span <= 1e-6) return b.stress_mpa;
          const f = (eps - a.strain_pct) / span;
          return Number((a.stress_mpa + (b.stress_mpa - a.stress_mpa) * f).toFixed(1));
        }
      }
      return last.stress_mpa;
    };

    const merged: MergedCurvePoint[] = sortedStrains.map((eps) => ({
      strain: eps,
      bayAStress: sampleCurve(bayA.stress_strain_curve, eps),
      bayBStress: sampleCurve(bayB.stress_strain_curve, eps),
    }));

    const peakStress = Math.max(
      100,
      ...bayA.stress_strain_curve.map((p) => p.stress_mpa),
      ...bayB.stress_strain_curve.map((p) => p.stress_mpa),
      bayA.operating_point.stress_mpa,
      bayB.operating_point.stress_mpa
    );
    const peakStrain = Math.max(
      2,
      ...sortedStrains,
      bayA.operating_point.strain_pct,
      bayB.operating_point.strain_pct
    );

    return {
      mergedCurve: merged,
      maxStressAxis: Math.ceil((peakStress * 1.12) / 50) * 50,
      maxStrainAxis: Number((peakStrain * 1.08).toFixed(1)),
    };
  }, [bayA, bayB]);

  const massDeltaPct =
    bayB.mass_g > 0 ? ((bayA.mass_g - bayB.mass_g) / bayB.mass_g) * 100 : 0;
  const massDeltaG = bayA.mass_g - bayB.mass_g;

  return (
    <section className="space-y-3">
      {/* Instrument Chamber Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono-num rounded-[3px] bg-[#111214] px-2 py-0.5 text-[10px] font-semibold tracking-[0.06em] text-[#F2F1EC] uppercase">
            CHAMBER 01–02
          </span>
          <h2 className="font-display text-[15px] font-bold tracking-[-0.01em] text-[#111214] uppercase">
            Dual-Bay 3D Live Stress &amp; Break-Test Chamber
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-num hidden text-[11px] text-[#57585C] xl:inline">
            {bayA.geometry_summary}
          </span>

          {/* Quick Material Bay Swappers */}
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Select Bay A Material"
              value={bayA.material_id}
              onChange={(e) => onSelectBayA(e.target.value)}
              className="font-mono-num max-w-[148px] truncate rounded-[3px] border border-[#D4D3CC] bg-white px-2 py-1 text-[10.5px] text-[#111214] focus:border-[#FF4D00] focus:outline-none"
            >
              {catalog.map((m) => (
                <option key={m.id} value={m.id}>
                  A: {m.name}
                </option>
              ))}
            </select>

            {viewMode === "dual" && (
              <select
                aria-label="Select Bay B Challenger Material"
                value={bayB.material_id}
                onChange={(e) => onSelectBayB(e.target.value)}
                className="font-mono-num max-w-[148px] truncate rounded-[3px] border border-[#D4D3CC] bg-white px-2 py-1 text-[10.5px] text-[#111214] focus:border-[#FF4D00] focus:outline-none"
              >
                {catalog.map((m) => (
                  <option key={m.id} value={m.id}>
                    B: {m.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Dual vs Single Expanded CAD Toggle */}
          <div className="inline-flex rounded-[3px] border border-[#D4D3CC] bg-[#E9E8E2] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("dual")}
              title="Dual Head-to-Head Chamber"
              className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 font-mono-num text-[10px] font-medium transition ${
                viewMode === "dual"
                  ? "bg-[#111214] text-[#F2F1EC]"
                  : "text-[#57585C] hover:text-[#111214]"
              }`}
            >
              <Columns2 className="h-3 w-3" />
              Dual
            </button>
            <button
              type="button"
              onClick={() => setViewMode("single")}
              title="Single Expanded CAD Chamber"
              className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-0.5 font-mono-num text-[10px] font-medium transition ${
                viewMode === "single"
                  ? "bg-[#111214] text-[#F2F1EC]"
                  : "text-[#57585C] hover:text-[#111214]"
              }`}
            >
              <Maximize2 className="h-3 w-3" />
              Single
            </button>
          </div>
        </div>
      </div>

      {/* 3D CAD Viewport Grid */}
      <div
        className={`grid gap-3 ${
          viewMode === "dual" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
        }`}
      >
        <CadStressViewport
          bayLabel="BAY A · #1 WINNER"
          bayRole="winner"
          fea={bayA}
          topsisScore={bayATopsis}
          expanded={viewMode === "single"}
          onRegisterStlExporter={onRegisterStlExporter}
        />

        {viewMode === "dual" && (
          <CadStressViewport
            bayLabel="BAY B · CHALLENGER"
            bayRole="challenger"
            fea={bayB}
            topsisScore={bayBTopsis}
          />
        )}
      </div>

      {/* Horizontal Von Mises Stress Legend Bar */}
      <div className="flex items-center gap-3 rounded-[4px] border border-[#D4D3CC] bg-[#E9E8E2] px-3 py-1.5">
        <span className="font-mono-num shrink-0 text-[10px] font-semibold tracking-[0.05em] text-[#111214] uppercase">
          VON MISES (MPa) · 0
        </span>
        <div
          className="h-2 flex-1 rounded-[2px] border border-[#111214]/15"
          style={{
            background:
              "linear-gradient(90deg, #2563EB 0%, #06B6D4 28%, #10B981 55%, #F59E0B 80%, #EF4444 100%)",
          }}
        />
        <span className="font-mono-num shrink-0 text-[10px] font-semibold tracking-[0.05em] text-[#B91C1C]">
          YIELD LIMIT (σ_y,eff)
        </span>
      </div>

      {/* Shared Hardware Test Bench Control Bar */}
      <div className="grid grid-cols-1 gap-4 rounded-[4px] border border-[#D4D3CC] bg-[#E9E8E2] p-3.5 md:grid-cols-3">
        <HardwareTestSlider
          label="APPLIED LOAD"
          valueDisplay={`${appliedLoadN.toFixed(0)} N`}
          min={0}
          max={250}
          step={5}
          value={appliedLoadN}
          onChange={onLoadChange}
          detents={[
            { label: "0 N", value: 0 },
            { label: "70 N", value: 70 },
            { label: "135 N", value: 135 },
            { label: "250 N", value: 250 },
          ]}
        />
        <HardwareTestSlider
          label="OPERATING TEMP"
          valueDisplay={`${operatingTempC.toFixed(0)} °C`}
          min={25}
          max={280}
          step={5}
          value={operatingTempC}
          onChange={onTempChange}
          detents={[
            { label: "25 °C", value: 25 },
            { label: "100 °C", value: 100 },
            { label: "185 °C", value: 185 },
            { label: "280 °C", value: 280 },
          ]}
        />
        <HardwareTestSlider
          label={
            bayA.geometry_mode === "electrical_conductor"
              ? "CONDUCTOR Ø"
              : "WALL GAUGE"
          }
          valueDisplay={`${wallThicknessMm.toFixed(1)} mm`}
          min={1.0}
          max={6.0}
          step={0.5}
          value={wallThicknessMm}
          onChange={onWallChange}
          detents={[
            { label: "1.0 mm", value: 1.0 },
            { label: "2.0 mm", value: 2.0 },
            { label: "3.5 mm", value: 3.5 },
            { label: "6.0 mm", value: 6.0 },
          ]}
        />
      </div>

      {/* Coupled Telemetry Strip: Left = σ-ε Oscilloscope | Right = Closed-Form Equations */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        {/* Matte-Obsidian Engineering Stress-Strain Oscilloscope */}
        <div className="flex flex-col rounded-[4px] border border-[#2A2D34] bg-[#0F1114] p-3.5 xl:col-span-7">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-num text-[10.5px] font-semibold tracking-[0.05em] text-[#D4D3CC]">
              OSCILLOSCOPE · ENGINEERING STRESS–STRAIN (σ–ε)
            </span>
            <div className="font-mono-num flex items-center gap-3 text-[10px]">
              <span className="inline-flex items-center gap-1.5 text-[#38BDF8]">
                <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
                BAY A: {bayA.material_name.split(" (")[0]}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#EF4444]">
                <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                BAY B: {bayB.material_name.split(" (")[0]}
              </span>
            </div>
          </div>

          <div className="h-[188px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={mergedCurve}
                margin={{ top: 10, right: 18, bottom: 16, left: 4 }}
              >
                <CartesianGrid
                  stroke="#1E222A"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <XAxis
                  type="number"
                  dataKey="strain"
                  domain={[0, maxStrainAxis]}
                  stroke="#4B5563"
                  tick={{
                    fill: "#9CA3AF",
                    fontSize: 10,
                    fontFamily: "JetBrains Mono",
                  }}
                  tickFormatter={(v: number) => `${v}%`}
                  label={{
                    value: "Strain ε (%)",
                    position: "insideBottom",
                    offset: -10,
                    fill: "#6B7280",
                    fontSize: 10,
                    fontFamily: "JetBrains Mono",
                  }}
                />
                <YAxis
                  type="number"
                  domain={[0, maxStressAxis]}
                  stroke="#4B5563"
                  tick={{
                    fill: "#9CA3AF",
                    fontSize: 10,
                    fontFamily: "JetBrains Mono",
                  }}
                  tickFormatter={(v: number) => `${v}`}
                  width={44}
                  label={{
                    value: "σ (MPa)",
                    angle: -90,
                    position: "insideLeft",
                    offset: 8,
                    style: {
                      textAnchor: "middle",
                      fill: "#6B7280",
                      fontSize: 10,
                      fontFamily: "JetBrains Mono",
                    },
                  }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B0D10",
                    border: "1px solid #374151",
                    borderRadius: "4px",
                    fontSize: "11px",
                    fontFamily: "JetBrains Mono",
                    color: "#F2F1EC",
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    `${Number(value).toFixed(1)} MPa`,
                    name === "bayAStress" ? "Bay A" : "Bay B",
                  ]}
                  labelFormatter={(v) => `Strain ε = ${Number(v).toFixed(2)}%`}
                />
                <Line
                  type="monotone"
                  dataKey="bayAStress"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="bayBStress"
                  stroke="#EF4444"
                  strokeWidth={2}
                  dot={false}
                  connectNulls={false}
                  isAnimationActive={false}
                />
                {/* Live Moving Operating-Point Crosshair Dots */}
                <ReferenceDot
                  x={bayA.operating_point.strain_pct}
                  y={bayA.operating_point.stress_mpa}
                  r={5}
                  fill="#FF4D00"
                  stroke="#F2F1EC"
                  strokeWidth={1.5}
                />
                <ReferenceDot
                  x={bayB.operating_point.strain_pct}
                  y={bayB.operating_point.stress_mpa}
                  r={4.5}
                  fill="#EF4444"
                  stroke="#F2F1EC"
                  strokeWidth={1.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live Substituted Closed-Form Equations Panel */}
        <div className="flex flex-col justify-between rounded-[4px] border border-[#D4D3CC] bg-[#E9E8E2] p-3.5 xl:col-span-5">
          <div>
            <div className="mb-2.5 flex items-center justify-between border-b border-[#D4D3CC] pb-2">
              <span className="font-mono-num text-[10.5px] font-semibold tracking-[0.06em] text-[#111214] uppercase">
                CLOSED-FORM MECHANICS · BAY A LIVE
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[#FF4D00] uppercase">
                EXACT SOLVER
              </span>
            </div>

            <div className="divide-y divide-[#D4D3CC]">
              {bayA.equations.map((eq) => (
                <div
                  key={eq.symbol}
                  className="flex items-baseline justify-between gap-2 py-2"
                >
                  <div className="min-w-0">
                    <div className="font-mono-num text-[11.5px] font-semibold text-[#111214]">
                      {eq.symbol} = {eq.formula}
                    </div>
                    <div className="font-mono-num truncate text-[10px] text-[#57585C]">
                      = {eq.substituted}
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-[12.5px] font-bold text-[#111214]">
                    {eq.value_display}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Comparative Delta Footer (Bay A vs Bay B) */}
          <div className="mt-2 flex items-center justify-between border-t border-[#D4D3CC] pt-2.5">
            <div>
              <div className="font-mono-num text-[10px] font-medium text-[#57585C] uppercase">
                Mass Δ (Bay A vs Bay B)
              </div>
              <div className="font-mono-num text-[10px] text-[#57585C]">
                FoS A: {bayA.fos >= 99 ? "99+" : bayA.fos.toFixed(2)} · FoS B:{" "}
                {bayB.fos >= 99 ? "99+" : bayB.fos.toFixed(2)}
              </div>
            </div>
            <div className="font-mono-num text-right text-[12.5px] font-bold text-[#111214]">
              {massDeltaPct >= 0 ? "+" : ""}
              {massDeltaPct.toFixed(0)}%{" "}
              <span className="text-[11px] font-medium text-[#57585C]">
                ({massDeltaG >= 0 ? "+" : ""}
                {massDeltaG.toFixed(1)} g)
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

interface HardwareTestSliderProps {
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
  detents: Array<{ label: string; value: number }>;
}

function HardwareTestSlider({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  onChange,
  detents,
}: HardwareTestSliderProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="font-mono-num text-[10.5px] font-semibold tracking-[0.06em] text-[#111214] uppercase">
          {label}
        </span>
        <span className="font-mono-num rounded-[3px] bg-[#111214] px-2 py-0.5 text-[11.5px] font-semibold text-[#F2F1EC]">
          {valueDisplay}
        </span>
      </div>

      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="hardware-slider w-full"
      />

      {/* Etched calibration tick ruler */}
      <div
        className="flex justify-between px-0.5"
        aria-hidden="true"
      >
        {Array.from({ length: 17 }).map((_, idx) => (
          <span
            key={idx}
            className={`block w-[1px] ${
              idx % 4 === 0
                ? "h-2 bg-[#57585C]"
                : "h-1 bg-[#B6B5AE]"
            }`}
          />
        ))}
      </div>

      {/* Tactile Detent Preset Stops */}
      <div className="flex items-center justify-between gap-1 pt-0.5">
        {detents.map((d) => {
          const isNear = Math.abs(value - d.value) <= step * 0.5;
          return (
            <button
              key={d.label}
              type="button"
              onClick={() => onChange(d.value)}
              className={`font-mono-num rounded-[2px] px-1 py-0.5 text-[9.5px] transition active:scale-95 ${
                isNear
                  ? "bg-[#FF4D00] font-semibold text-white"
                  : "text-[#57585C] hover:bg-[#DCDCD4] hover:text-[#111214]"
              }`}
            >
              {d.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
