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
  MaterialCategory,
  RankedMaterial,
  UAVComponentProfile,
} from "../engine";

interface AshbyParetoChartProps {
  component: UAVComponentProfile;
  ranked: RankedMaterial[];
  paretoFrontier: RankedMaterial[];
}

interface ScatterPoint {
  id: string;
  name: string;
  category: MaterialCategory;
  cost: number;
  ashby: number;
  rank: number;
  topsisScore: number;
  isParetoOptimal: boolean;
  density: number;
  modulus: number;
  yieldStrength: number;
  elongation: number;
  kic: number;
  maxTemp: number;
  machinability: number;
  conductive: boolean;
}

const FAMILY_COLORS: Record<MaterialCategory, string> = {
  Composites: "#38bdf8",
  Metals: "#f59e0b",
  Polymers: "#34d399",
  Cores: "#a78bfa",
};

const FAMILIES: MaterialCategory[] = ["Composites", "Metals", "Polymers", "Cores"];

export function AshbyParetoChart({
  component,
  ranked,
  paretoFrontier,
}: AshbyParetoChartProps) {
  const toPoint = (r: RankedMaterial): ScatterPoint => ({
    id: r.material.id,
    name: r.material.name,
    category: r.material.category,
    cost: r.material.cost_per_kg_inr,
    ashby: Number(r.ashbyIndex.toFixed(3)),
    rank: r.rank,
    topsisScore: r.topsisScore,
    isParetoOptimal: r.isParetoOptimal,
    density: r.material.density_g_cm3,
    modulus: r.material.youngs_modulus_gpa,
    yieldStrength: r.material.yield_strength_mpa,
    elongation: r.material.elongation_at_break_pct,
    kic: r.material.fracture_toughness_mpa_m05,
    maxTemp: r.material.max_service_temp_c,
    machinability: r.material.machinability_rating,
    conductive: r.material.is_electrically_conductive,
  });

  const byFamily: Record<MaterialCategory, ScatterPoint[]> = {
    Composites: [],
    Metals: [],
    Polymers: [],
    Cores: [],
  };

  for (const r of ranked) {
    byFamily[r.material.category].push(toPoint(r));
  }

  const paretoPoints = paretoFrontier
    .map(toPoint)
    .sort((a, b) => a.cost - b.cost);

  const maxCost = Math.max(
    1000,
    ...ranked.map((r) => r.material.cost_per_kg_inr)
  );
  const maxAshby = Math.max(1, ...ranked.map((r) => r.ashbyIndex));

  return (
    <section className="rounded border border-slate-800 bg-slate-900/90 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold tracking-wider text-slate-100 uppercase">
            2D Ashby / Pareto Trade-Off Map — Cost vs. Performance
          </h2>
          <p className="font-mono-num text-[11px] text-slate-400">
            Y: {component.ashby_formula_label} [{component.ashby_unit}] · X:
            Unit Cost (₹/kg) · Upper-Left = Optimal
          </p>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {FAMILIES.map((fam) => (
            <div key={fam} className="flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: FAMILY_COLORS[fam] }}
              />
              <span className="text-slate-300">{fam}</span>
            </div>
          ))}
          <div className="flex items-center gap-1.5 border-l border-slate-700 pl-3">
            <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-amber-300 bg-amber-500/20" />
            <span className="font-medium text-amber-300">Pareto Frontier</span>
          </div>
        </div>
      </div>

      {ranked.length === 0 ? (
        <div className="flex h-72 items-center justify-center rounded border border-slate-800 bg-slate-950/70 text-xs text-slate-500">
          No passing candidates to plot.
        </div>
      ) : (
        <div className="blueprint-grid h-[360px] w-full rounded border border-slate-800 bg-slate-950/85 p-2">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              margin={{ top: 18, right: 28, bottom: 26, left: 16 }}
            >
              <CartesianGrid
                stroke="#1e293b"
                strokeDasharray="3 3"
                strokeOpacity={0.9}
              />
              <XAxis
                type="number"
                dataKey="cost"
                name="Cost"
                domain={[0, Math.ceil(maxCost * 1.08)]}
                tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN")}`}
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                label={{
                  value: "Material Cost (₹/kg) — Minimize →",
                  position: "insideBottom",
                  offset: -16,
                  fill: "#94a3b8",
                  fontSize: 11,
                }}
              />
              <YAxis
                type="number"
                dataKey="ashby"
                name="Ashby Index"
                domain={[0, Number((maxAshby * 1.12).toFixed(2))]}
                stroke="#64748b"
                tick={{ fill: "#94a3b8", fontSize: 11, fontFamily: "IBM Plex Mono" }}
                label={{
                  value: `Ashby (${component.ashby_unit})`,
                  angle: -90,
                  position: "insideLeft",
                  offset: -2,
                  style: { textAnchor: "middle", fill: "#94a3b8", fontSize: 11 },
                }}
              />
              <ZAxis range={[65, 65]} />

              <Tooltip
                cursor={{ stroke: "#38bdf8", strokeDasharray: "3 3", strokeOpacity: 0.5 }}
                content={<CustomSpecTooltip unit={component.ashby_unit} />}
              />

              {/* Dashed Pareto Frontier Line */}
              {paretoPoints.length >= 2 && (
                <Line
                  data={paretoPoints}
                  type="linear"
                  dataKey="ashby"
                  stroke="#fbbf24"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  dot={false}
                  activeDot={false}
                  isAnimationActive={false}
                />
              )}

              {/* Material Family Scatter Series */}
              {FAMILIES.map((family) =>
                byFamily[family].length > 0 ? (
                  <Scatter
                    key={family}
                    name={family}
                    data={byFamily[family]}
                    fill={FAMILY_COLORS[family]}
                    isAnimationActive={false}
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
                      const color = FAMILY_COLORS[p.category];
                      return (
                        <g>
                          {p.isParetoOptimal && (
                            <circle
                              cx={cx}
                              cy={cy}
                              r={p.rank === 1 ? 10 : 8}
                              fill="none"
                              stroke="#fbbf24"
                              strokeWidth={p.rank === 1 ? 2.2 : 1.5}
                            />
                          )}
                          <circle
                            cx={cx}
                            cy={cy}
                            r={p.rank <= 3 ? 5.5 : 4.2}
                            fill={color}
                            stroke="#020617"
                            strokeWidth={1.2}
                          />
                          {p.rank <= 3 && (
                            <text
                              x={cx + 10}
                              y={cy + 3}
                              fill="#e2e8f0"
                              fontSize={10}
                              fontFamily="IBM Plex Mono"
                              fontWeight={600}
                            >
                              #{p.rank}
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
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ScatterPoint }>;
  unit: string;
}

function CustomSpecTooltip({ active, payload, unit }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const p = payload[0]?.payload;
  if (!p) return null;

  return (
    <div className="w-72 rounded border border-slate-700 bg-slate-950/95 p-3 shadow-xl">
      <div className="mb-1.5 flex items-start justify-between gap-2 border-b border-slate-800 pb-1.5">
        <div>
          <div className="text-xs font-bold text-slate-100">{p.name}</div>
          <div className="font-mono-num text-[10px] text-slate-400">
            {p.category} · TOPSIS Rank #{p.rank} (C_i = {p.topsisScore.toFixed(4)})
          </div>
        </div>
        {p.isParetoOptimal && (
          <span className="rounded border border-amber-500/50 bg-amber-950/70 px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-amber-300">
            PARETO
          </span>
        )}
      </div>

      <div className="font-mono-num grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        <div className="text-slate-400">Ashby Index:</div>
        <div className="text-right font-semibold text-sky-300">
          {p.ashby.toFixed(3)} {unit.split(" ")[0]}
        </div>

        <div className="text-slate-400">Cost:</div>
        <div className="text-right text-slate-100">
          ₹{p.cost.toLocaleString("en-IN")}/kg
        </div>

        <div className="text-slate-400">Density (ρ):</div>
        <div className="text-right text-slate-100">{p.density} g/cm³</div>

        <div className="text-slate-400">Modulus (E):</div>
        <div className="text-right text-slate-100">{p.modulus} GPa</div>

        <div className="text-slate-400">Yield (σ_y):</div>
        <div className="text-right text-slate-100">{p.yieldStrength} MPa</div>

        <div className="text-slate-400">Toughness / Elong:</div>
        <div className="text-right text-slate-100">
          {p.kic} MPa√m · {p.elongation}%
        </div>

        <div className="text-slate-400">Max Service Temp:</div>
        <div className="text-right text-slate-100">{p.maxTemp} °C</div>

        <div className="text-slate-400">Machinability:</div>
        <div className="text-right text-slate-100">{p.machinability}/5</div>

        <div className="text-slate-400">RF / Electrical:</div>
        <div
          className={`text-right font-medium ${
            p.conductive ? "text-amber-300" : "text-emerald-300"
          }`}
        >
          {p.conductive ? "Conductive (RF Shield)" : "Non-Conductive (RF Safe)"}
        </div>
      </div>
    </div>
  );
}
