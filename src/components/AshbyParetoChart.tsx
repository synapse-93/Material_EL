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
  Composites: { fill: "#0A0A0A", shapeLabel: "●" },
  Metals: { fill: "#52525B", shapeLabel: "■" },
  Polymers: { fill: "#71717A", shapeLabel: "▲" },
  Cores: { fill: "#A1A1AA", shapeLabel: "◆" },
  Ceramics: { fill: "#3F3F46", shapeLabel: "✕" },
};

const FAMILY_STYLE_DARK: Record<
  MaterialCategory,
  { fill: string; shapeLabel: string }
> = {
  Composites: { fill: "#F3F4F6", shapeLabel: "●" },
  Metals: { fill: "#93C5FD", shapeLabel: "■" },
  Polymers: { fill: "#CBD5E1", shapeLabel: "▲" },
  Cores: { fill: "#94A3B8", shapeLabel: "◆" },
  Ceramics: { fill: "#E2E8F0", shapeLabel: "✕" },
};

export const AshbyParetoChart = memo(function AshbyParetoChart({
  ashby,
  ranked,
  paretoFrontier,
  onSelectMaterial,
  isDark = false,
}: AshbyParetoChartProps) {
  const familyStyle = isDark ? FAMILY_STYLE_DARK : FAMILY_STYLE_LIGHT;
  const [xScale, setXScale] = useState<"linear" | "log">("linear");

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
    <section className="flex flex-col rounded-[4px] border border-[#D4D3CC] bg-[#F7F6F2] p-4 transition-colors dark:border-[#282E38] dark:bg-[#13161B]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#D4D3CC] pb-2.5 dark:border-[#282E38]">
        <div>
          <h2 className="font-display text-[14px] font-bold tracking-[0.02em] text-[#111214] uppercase dark:text-[#F3F4F6]">
            2D Cost vs. Ashby Pareto Map
          </h2>
          <p className="font-mono-num text-[10.5px] text-[#57585C] dark:text-[#9AA0AB]">
            Y: {ashby.formula_string} [{ashby.unit_string}] · X: Cost (₹/kg)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Monochrome Shape Legend + Safety Orange Pareto Line */}
          <div className="font-mono-num hidden flex-wrap items-center gap-2.5 text-[10px] text-[#57585C] dark:text-[#9AA0AB] xl:flex">
            {FAMILIES.map((fam) => (
              <span key={fam} className="inline-flex items-center gap-1">
                <span style={{ color: familyStyle[fam].fill }}>
                  {familyStyle[fam].shapeLabel}
                </span>
                <span>{fam}</span>
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#FF4D00]">
              <span className="inline-block w-3.5 border-t-[2px] border-dashed border-[#FF4D00]" />
              PARETO
            </span>
          </div>

          {/* Linear X | Log X Segmented Toggle */}
          <div className="inline-flex rounded-[3px] border border-[#D4D3CC] bg-[#E9E8E2] p-0.5 font-mono-num text-[10px] dark:border-[#282E38] dark:bg-[#0F1217]">
            <button
              type="button"
              onClick={() => setXScale("linear")}
              className={`rounded-[2px] px-2 py-0.5 transition ${
                xScale === "linear"
                  ? "bg-[#111214] font-semibold text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Linear X
            </button>
            <button
              type="button"
              onClick={() => setXScale("log")}
              className={`rounded-[2px] px-2 py-0.5 transition ${
                xScale === "log"
                  ? "bg-[#111214] font-semibold text-[#F2F1EC] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Log X
            </button>
          </div>
        </div>
      </div>

      {ranked.length === 0 ? (
        <div className="flex h-[320px] items-center justify-center rounded-[3px] border border-[#D4D3CC] bg-[#F2F1EC] text-[12px] text-[#57585C] dark:border-[#282E38] dark:bg-[#0F1217] dark:text-[#9AA0AB]">
          No passing materials to plot.
        </div>
      ) : (
        <div className="h-[340px] w-full rounded-[3px] border border-[#D4D3CC] bg-[#FDFCFA] p-2 dark:border-[#282E38] dark:bg-[#0F1217]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              margin={{ top: 18, right: 28, bottom: 26, left: 16 }}
            >
              <CartesianGrid
                stroke={isDark ? "#1F2530" : "#F0F0F2"}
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
                stroke={isDark ? "#2E3542" : "#D4D4D8"}
                tick={{
                  fill: isDark ? "#9AA0AB" : "#71717A",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
                label={{
                  value: `Material Cost (₹/kg)${xScale === "log" ? " [Log Scale]" : ""}`,
                  position: "insideBottom",
                  offset: -16,
                  fill: isDark ? "#9AA0AB" : "#52525B",
                  fontSize: 11,
                  fontFamily: "JetBrains Mono",
                }}
              />
              <YAxis
                type="number"
                dataKey="ashby"
                name="Ashby Index"
                domain={[0, Number((maxAshby * 1.14).toFixed(2))]}
                stroke={isDark ? "#2E3542" : "#D4D4D8"}
                tick={{
                  fill: isDark ? "#9AA0AB" : "#71717A",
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
                    fill: isDark ? "#9AA0AB" : "#52525B",
                    fontSize: 11,
                    fontFamily: "JetBrains Mono",
                  },
                }}
              />
              <ZAxis range={[64, 64]} />

              <Tooltip
                cursor={{
                  stroke: isDark ? "#4B5563" : "#A1A1AA",
                  strokeDasharray: "3 3",
                  strokeWidth: 1,
                }}
                content={<MonochromeSpecTooltip unit={ashby.unit_string} />}
              />

              {/* Dashed Safety Orange Pareto Frontier Line */}
              {paretoPoints.length >= 2 && (
                <Line
                  data={paretoPoints}
                  type="linear"
                  dataKey="ashby"
                  stroke="#FF4D00"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}

              {/* Material Family Monochrome Shape Series */}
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
                      const dotStroke = isDark ? "#0F1217" : "#FFFFFF";
                      const size = p.rank <= 3 ? 5 : 4;

                      return (
                        <g className="cursor-pointer">
                          {p.isPareto && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r={p.rank === 1 ? 9.5 : 8}
                              fill="none"
                              stroke="#FF4D00"
                              strokeWidth={p.rank === 1 ? 1.8 : 1.2}
                              strokeOpacity={p.rank === 1 ? 1 : 0.7}
                            />
                          )}
                          {p.category === "Composites" && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r={size}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1}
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
                              strokeWidth={1}
                            />
                          )}
                          {p.category === "Polymers" && (
                            <polygon
                              points={`${cx},${cy - size - 1} ${cx - size - 1},${cy + size} ${cx + size + 1},${cy + size}`}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1}
                            />
                          )}
                          {p.category === "Cores" && (
                            <polygon
                              points={`${cx},${cy - size - 1} ${cx + size + 1},${cy} ${cx},${cy + size + 1} ${cx - size - 1},${cy}`}
                              fill={fill}
                              stroke={dotStroke}
                              strokeWidth={1}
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
                              x={cx + 10}
                              y={cy + 3.5}
                              fill={isDark ? "#F3F4F6" : "#0A0A0A"}
                              fontSize={10}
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

function MonochromeSpecTooltip({ active, payload, unit }: TooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  return (
    <div className="w-72 rounded-[4px] border border-[#0A0A0A] bg-white p-3.5 shadow-[0_6px_20px_rgba(0,0,0,0.08)] dark:border-[#38BDF8]/50 dark:bg-[#13161B] dark:shadow-[0_10px_28px_rgba(0,0,0,0.5)]">
      <div className="mb-2 flex items-start justify-between gap-2 border-b border-[#E4E4E7] pb-2 dark:border-[#282E38]">
        <div>
          <div className="text-[12.5px] font-semibold leading-snug text-[#0A0A0A] dark:text-[#F3F4F6]">
            #{String(p.rank).padStart(2, "0")} {p.name}
          </div>
          <div className="font-mono-num mt-0.5 text-[10.5px] text-[#71717A] dark:text-[#9AA0AB]">
            {p.category} · {p.conductive ? "Conductive" : "RF-Safe"}
          </div>
        </div>
        {p.isPareto && (
          <span className="font-mono-num shrink-0 rounded-[3px] border border-[#0A0A0A] px-1.5 py-0.5 text-[9.5px] font-medium text-[#0A0A0A] dark:border-[#FF4D00] dark:text-[#FF7A40]">
            Pareto
          </span>
        )}
      </div>

      <div className="font-mono-num grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <span className="text-[#71717A] dark:text-[#9AA0AB]">TOPSIS C_i:</span>
        <span className="text-right font-semibold text-[#0A0A0A] dark:text-[#F3F4F6]">
          {p.topsisScore.toFixed(4)}
        </span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">Ashby Index:</span>
        <span className="text-right font-semibold text-[#0A0A0A] dark:text-[#F3F4F6]">
          {p.ashby.toFixed(2)} {unit.split(" ")[0]}
        </span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">Unit Cost:</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">
          ₹{p.cost.toLocaleString("en-IN")}/kg
        </span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">Density (ρ):</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">{p.density} g/cm³</span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">Yield / E:</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">
          {p.yieldStrength} MPa · {p.modulus} GPa
        </span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">Max Temp:</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">{p.maxTemp} °C</span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">K_Ic / Elong:</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">
          {p.kic} MPa√m · {p.elongation}%
        </span>

        <span className="text-[#71717A] dark:text-[#9AA0AB]">σ_e / Thermal k:</span>
        <span className="text-right text-[#0A0A0A] dark:text-[#F3F4F6]">
          {p.elecCond} MS/m · {p.thermCond} W/m·K
        </span>
      </div>
    </div>
  );
}
