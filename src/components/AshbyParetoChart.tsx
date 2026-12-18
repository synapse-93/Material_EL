import { memo, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import type {
  AshbyDescriptor,
  MaterialCategory,
  RankedMaterial,
} from "../engine";

interface AshbyParetoChartProps {
  ashby: AshbyDescriptor;
  ranked: RankedMaterial[];
  paretoFrontier: RankedMaterial[];
  onSelectMaterial?: (materialId: string) => void;
  isDark?: boolean;
}

interface ScatterPoint {
  id: string;
  name: string;
  category: MaterialCategory;
  cost: number;
  ashby: number;
  rank: number;
  topsisScore: number;
  isPareto: boolean;
  density: number;
  modulus: number;
  yieldStrength: number;
  maxTemp: number;
  kic: number;
  elongation: number;
  elecCond: number;
  thermCond: number;
  machinability: number;
  conductive: boolean;
}

const FAMILIES: MaterialCategory[] = [
  "Composites",
  "Metals",
  "Polymers",
  "Cores",
  "Ceramics",
];

const FAMILY_STYLE_LIGHT: Record<
  MaterialCategory,
  { fill: string; shapeLabel: string }
> = {
  Composites: { fill: "#0284C7", shapeLabel: "●" },
  Metals: { fill: "#0F172A", shapeLabel: "■" },
  Polymers: { fill: "#0D9488", shapeLabel: "▲" },
  Cores: { fill: "#64748B", shapeLabel: "◆" },
  Ceramics: { fill: "#6366F1", shapeLabel: "✕" },
};

const FAMILY_STYLE_DARK: Record<
  MaterialCategory,
  { fill: string; shapeLabel: string }
> = {
  Composites: { fill: "#22D3EE", shapeLabel: "●" },
  Metals: { fill: "#93C5FD", shapeLabel: "■" },
  Polymers: { fill: "#34D399", shapeLabel: "▲" },
  Cores: { fill: "#94A3B8", shapeLabel: "◆" },
  Ceramics: { fill: "#A5B4FC", shapeLabel: "✕" },
};

export const AshbyParetoChart = memo(function AshbyParetoChart({
  ashby,
  ranked,
  paretoFrontier,
  onSelectMaterial,
  isDark = true,
}: AshbyParetoChartProps) {
  const [xScale, setXScale] = useState<"linear" | "log">("linear");
  const familyStyle = isDark ? FAMILY_STYLE_DARK : FAMILY_STYLE_LIGHT;

  const { byFamily, paretoPoints, minCost, maxCost, maxAshby } = useMemo(() => {
    const toPoint = (r: RankedMaterial): ScatterPoint => ({
      id: r.material.id,
      name: r.material.name,
      category: r.material.category,
      cost: r.material.cost_inr_per_kg,
      ashby: Number(r.ashby_index.toFixed(3)),
      rank: r.rank,
      topsisScore: r.topsis_score,
      isPareto: r.is_pareto_optimal,
      density: r.material.density_g_cm3,
      modulus: r.material.youngs_modulus_gpa,
      yieldStrength: r.material.yield_strength_mpa,
      maxTemp: r.material.max_service_temp_c,
      kic: r.material.fracture_toughness_mpa_m05,
      elongation: r.material.elongation_at_break_pct,
      elecCond: r.material.electrical_conductivity_ms_m,
      thermCond: r.material.thermal_conductivity_w_mk,
      machinability: r.material.machinability_1_to_5,
      conductive: r.material.is_electrically_conductive,
    });

    const fam: Record<MaterialCategory, ScatterPoint[]> = {
      Composites: [],
      Metals: [],
      Polymers: [],
      Cores: [],
      Ceramics: [],
    };
    for (const r of ranked) {
      fam[r.material.category].push(toPoint(r));
    }

    const costs = ranked.map((r) => r.material.cost_inr_per_kg);
    return {
      byFamily: fam,
      paretoPoints: paretoFrontier.map(toPoint),
      minCost: costs.length > 0 ? Math.min(...costs) : 200,
      maxCost: costs.length > 0 ? Math.max(...costs) : 10000,
      maxAshby: Math.max(1, ...ranked.map((r) => r.ashby_index)),
    };
  }, [ranked, paretoFrontier]);

  const xDomain: [number, number] =
    xScale === "log"
      ? [Math.max(100, Math.floor(minCost * 0.7)), Math.ceil(maxCost * 1.25)]
      : [0, Math.ceil(maxCost * 1.08)];

  return (
    <section className="flex flex-col rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
            Cost vs. Ashby Pareto Map
          </h2>
          <p className="font-mono-num mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Y: {ashby.formula_string} [{ashby.unit_string}] · X: Cost (₹/kg)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setXScale("linear")}
              className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                xScale === "linear"
                  ? "bg-[var(--accent)] font-semibold text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Linear
            </button>
            <button
              type="button"
              onClick={() => setXScale("log")}
              className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                xScale === "log"
                  ? "bg-[var(--accent)] font-semibold text-[var(--accent-ink)]"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              Log X
            </button>
          </div>
        </div>
      </div>

      {/* Compact Family Legend */}
      <div className="font-mono-num mb-3 flex flex-wrap items-center gap-3 text-[10.5px] text-[var(--ink-secondary)]">
        {FAMILIES.map((fam) => (
          <span key={fam} className="inline-flex items-center gap-1">
            <span style={{ color: familyStyle[fam].fill }}>
              {familyStyle[fam].shapeLabel}
            </span>
            <span>{fam}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--signal-amber)]">
          <span className="inline-block w-3.5 border-t-[2px] border-dashed border-[var(--signal-amber)]" />
          Pareto Frontier
        </span>
      </div>

      {ranked.length === 0 ? (
        <div className="flex h-[340px] items-center justify-center rounded-[12px] bg-[var(--bg-subtle)] text-[13px] text-[var(--ink-muted)]">
          No passing materials to plot.
        </div>
      ) : (
        <div className="h-[360px] w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart margin={{ top: 18, right: 28, bottom: 26, left: 16 }}>
              <CartesianGrid
                stroke={isDark ? "#1E293B" : "#E2E8F0"}
                strokeDasharray="3 3"
                strokeWidth={1}
              />
              <XAxis
                type="number"
                dataKey="cost"
                name="Cost"
                scale={xScale}
                domain={xDomain}
                allowDataOverflow={false}
                tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN")}`}
                stroke={isDark ? "#334155" : "#CBD5E1"}
                tick={{
                  fill: isDark ? "#94A3B8" : "#475569",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
                label={{
                  value: `Material Cost (₹/kg)${xScale === "log" ? " [Log]" : ""}`,
                  position: "insideBottom",
                  offset: -16,
                  fill: isDark ? "#94A3B8" : "#475569",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
              />
              <YAxis
                type="number"
                dataKey="ashby"
                name="Ashby Index"
                domain={[0, Number((maxAshby * 1.14).toFixed(2))]}
                stroke={isDark ? "#334155" : "#CBD5E1"}
                tick={{
                  fill: isDark ? "#94A3B8" : "#475569",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
                label={{
                  value: `${ashby.formula_string} (${ashby.unit_string.split(" ")[0]})`,
                  angle: -90,
                  position: "insideLeft",
                  offset: -2,
                  style: {
                    textAnchor: "middle",
                    fill: isDark ? "#94A3B8" : "#475569",
                    fontSize: 11,
                    fontFamily: "JetBrains Mono",
                  },
                }}
              />
              <ZAxis range={[64, 64]} />

              <Tooltip
                cursor={{
                  stroke: isDark ? "#475569" : "#94A3B8",
                  strokeDasharray: "3 3",
                  strokeWidth: 1,
                }}
                content={<SpecTooltip unit={ashby.unit_string} />}
              />

              {paretoPoints.length >= 2 && (
                <Line
                  data={paretoPoints}
                  type="linear"
                  dataKey="ashby"
                  stroke="#F59E0B"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}

              {FAMILIES.map((family) =>
                byFamily[family].length > 0 ? (
                  <Scatter
                    key={family}
                    name={family}
                    data={byFamily[family]}
                    fill={familyStyle[family].fill}
                    isAnimationActive={false}
                    onClick={(data) => {
                      const pt = data as unknown as ScatterPoint | undefined;
                      if (pt?.id && onSelectMaterial) {
                        onSelectMaterial(pt.id);
                      }
                    }}
                    shape={(rawProps: unknown) => {
                      const props = rawProps as {
                        cx?: number;
                        cy?: number;
                        payload?: ScatterPoint;
                      };
                      const cx = props.cx ?? 0;
                      const cy = props.cy ?? 0;
                      const p = props.payload;
                      if (!p) return <g />;

                      const fill = familyStyle[p.category].fill;
                      const dotStroke = isDark ? "#0C1220" : "#FFFFFF";
                      const size = p.rank <= 3 ? 5.5 : 4.2;

                      return (
                        <g className="cursor-pointer">
                          {p.isPareto && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r={p.rank === 1 ? 10 : 8.5}
                              fill="none"
                              stroke="#F59E0B"
                              strokeWidth={p.rank === 1 ? 2 : 1.3}
                              strokeOpacity={p.rank === 1 ? 1 : 0.75}
                            />
                          )}
                          {p.category === "Composites" && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r={size}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1.2}
                            />
                          )}
                          {p.category === "Metals" && (
                            <rect
                              x={cx - size}
                              y={cy - size}
                              width={size * 2}
                              height={size * 2}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1.2}
                            />
                          )}
                          {p.category === "Polymers" && (
                            <polygon
                              points={`${cx},${cy - size - 1} ${cx - size - 1},${cy + size} ${cx + size + 1},${cy + size}`}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1.2}
                            />
                          )}
                          {p.category === "Cores" && (
                            <polygon
                              points={`${cx},${cy - size - 1} ${cx + size + 1},${cy} ${cx},${cy + size + 1} ${cx - size - 1},${cy}`}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1.2}
                            />
                          )}
                          {p.category === "Ceramics" && (
                            <g stroke={fill} strokeWidth={1.8}>
                              <line
                                x1={cx - size}
                                y1={cy - size}
                                x2={cx + size}
                                y2={cy + size}
                              />
                              <line
                                x1={cx + size}
                                y1={cy - size}
                                x2={cx - size}
                                y2={cy + size}
                              />
                            </g>
                          )}
                          {p.rank <= 3 && (
                            <text
                              x={cx + 11}
                              y={cy + 3.5}
                              fill={isDark ? "#F1F5FB" : "#0B1324"}
                              fontSize={10.5}
                              fontFamily="JetBrains Mono"
                              fontWeight={600}
                            >
                              #{String(p.rank).padStart(2, "0")}
                            </text>
                          )}
                        </g>
                      );
                    }}
                  />
                ) : null
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
});

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ScatterPoint }>;
  unit: string;
}

function SpecTooltip({ active, payload, unit }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  return (
    <div className="w-72 rounded-[12px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
      <div className="mb-2 flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
        <div>
          <div className="text-[13px] font-semibold leading-snug text-[var(--ink-primary)]">
            #{String(p.rank).padStart(2, "0")} {p.name}
          </div>
          <div className="font-mono-num mt-0.5 text-[10.5px] text-[var(--ink-muted)]">
            {p.category} · {p.conductive ? "Conductive" : "RF-Safe"}
          </div>
        </div>
        {p.isPareto && (
          <span className="font-mono-num shrink-0 rounded-full bg-[var(--signal-amber)]/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--signal-amber)]">
            Pareto
          </span>
        )}
      </div>

      <div className="font-mono-num grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <span className="text-[var(--ink-muted)]">TOPSIS C_i</span>
        <span className="text-right font-semibold text-[var(--accent)]">
          {p.topsisScore.toFixed(4)}
        </span>
        <span className="text-[var(--ink-muted)]">Ashby Index</span>
        <span className="text-right font-semibold text-[var(--ink-primary)]">
          {p.ashby.toFixed(2)} {unit.split(" ")[0]}
        </span>
        <span className="text-[var(--ink-muted)]">Unit Cost</span>
        <span className="text-right text-[var(--ink-primary)]">
          ₹{p.cost.toLocaleString("en-IN")}/kg
        </span>
        <span className="text-[var(--ink-muted)]">Density (ρ)</span>
        <span className="text-right text-[var(--ink-primary)]">
          {p.density} g/cm³
        </span>
        <span className="text-[var(--ink-muted)]">Yield / E</span>
        <span className="text-right text-[var(--ink-primary)]">
          {p.yieldStrength} MPa · {p.modulus} GPa
        </span>
        <span className="text-[var(--ink-muted)]">Max Temp</span>
        <span className="text-right text-[var(--ink-primary)]">
          {p.maxTemp} °C
        </span>
      </div>
    </div>
  );
}
