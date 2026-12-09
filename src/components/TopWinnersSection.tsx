import {
  AlertTriangle,
  Award,
  Cpu,
  Radio,
  RefreshCw,
  ShieldOff,
  Star,
} from "lucide-react";
import type { RankedMaterial, UAVComponentProfile } from "../engine";
import type { TradeoffBriefingResponse } from "../lib/api";

interface TopWinnersSectionProps {
  component: UAVComponentProfile;
  overallTop3: RankedMaterial[];
  briefing: TradeoffBriefingResponse | null;
  isLoadingBriefing: boolean;
  onRefreshBriefing: () => void;
}

const CATEGORY_BADGE: Record<string, string> = {
  Composites: "border-sky-500/40 bg-sky-950/60 text-sky-300",
  Metals: "border-amber-500/40 bg-amber-950/60 text-amber-300",
  Polymers: "border-emerald-500/40 bg-emerald-950/60 text-emerald-300",
  Cores: "border-violet-500/40 bg-violet-950/60 text-violet-300",
};

export function TopWinnersSection({
  component,
  overallTop3,
  briefing,
  isLoadingBriefing,
  onRefreshBriefing,
}: TopWinnersSectionProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-bold tracking-wider text-slate-200 uppercase">
            Overall Top 3 — Multi-Criteria TOPSIS Winners
          </h2>
          <p className="text-[11px] text-slate-400">
            Vector-normalized Euclidean closeness score C_i ∈ [0, 1] across Ashby
            performance, cost, thermal margin, and machinability.
          </p>
        </div>
      </div>

      {overallTop3.length === 0 ? (
        <div className="rounded border border-rose-800/60 bg-rose-950/20 p-6 text-center">
          <p className="text-sm font-semibold text-rose-200">
            No feasible materials pass all active hard constraints.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Inspect the Disqualified drawer above or relax numeric bounds in
            Advanced Mode.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          {overallTop3.map((entry) => {
            const m = entry.material;
            const isFirst = entry.rank === 1;
            return (
              <article
                key={m.id}
                className={`flex flex-col justify-between rounded border p-4 transition ${
                  isFirst
                    ? "border-sky-500/70 bg-slate-900 shadow-[inset_0_1px_0_0_rgba(56,189,248,0.25)]"
                    : "border-slate-800 bg-slate-900/75"
                }`}
              >
                <div className="space-y-3">
                  {/* Top Header Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono-num inline-flex h-6 w-6 items-center justify-center rounded text-xs font-bold ${
                          isFirst
                            ? "bg-sky-500 text-slate-950"
                            : "border border-slate-700 bg-slate-950 text-slate-300"
                        }`}
                      >
                        #{entry.rank}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          CATEGORY_BADGE[m.category] ??
                          "border-slate-700 bg-slate-950 text-slate-300"
                        }`}
                      >
                        {m.category}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {entry.isParetoOptimal && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-950/50 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-amber-300">
                          <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                          PARETO
                        </span>
                      )}
                      {m.is_electrically_conductive ? (
                        <span
                          className="inline-flex items-center gap-0.5 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400"
                          title="Electrically conductive — blocks/attenuates RF"
                        >
                          <ShieldOff className="h-2.5 w-2.5 text-amber-400" />
                          COND
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-950/50 px-1.5 py-0.5 font-mono-num text-[10px] text-emerald-300"
                          title="Electrically insulating / RF transparent"
                        >
                          <Radio className="h-2.5 w-2.5" />
                          RF-OK
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Material Name */}
                  <div>
                    <h3 className="text-sm font-bold leading-snug text-slate-100">
                      {m.name}
                    </h3>
                    <p className="mt-0.5 truncate text-[10px] text-slate-500">
                      {m.source_ref}
                    </p>
                  </div>

                  {/* Closeness Score Bar */}
                  <div className="rounded border border-slate-800 bg-slate-950/80 p-2.5">
                    <div className="mb-1.5 flex items-baseline justify-between">
                      <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                        TOPSIS Closeness (C_i)
                      </span>
                      <span className="font-mono-num text-base font-bold text-sky-300">
                        {entry.topsisScore.toFixed(4)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                      <div
                        className={`h-full ${
                          isFirst ? "bg-sky-400" : "bg-sky-600/80"
                        }`}
                        style={{
                          width: `${Math.max(4, Math.round(entry.topsisScore * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Engineering Spec Grid */}
                  <div className="grid grid-cols-3 gap-1.5">
                    <SpecCell
                      label="Ashby Index"
                      value={entry.ashbyIndex.toFixed(2)}
                      unit={component.ashby_unit.split(" ")[0]}
                      highlight
                    />
                    <SpecCell
                      label="Unit Cost"
                      value={`₹${m.cost_per_kg_inr.toLocaleString("en-IN")}`}
                      unit="/kg"
                    />
                    <SpecCell
                      label="Density"
                      value={m.density_g_cm3.toFixed(2)}
                      unit="g/cm³"
                    />
                    <SpecCell
                      label="Yield σ_y"
                      value={m.yield_strength_mpa.toLocaleString("en-IN", {
                        maximumFractionDigits: 0,
                      })}
                      unit="MPa"
                    />
                    <SpecCell
                      label="Modulus E"
                      value={m.youngs_modulus_gpa.toFixed(1)}
                      unit="GPa"
                    />
                    <SpecCell
                      label="Max Temp"
                      value={`${m.max_service_temp_c}`}
                      unit="°C"
                    />
                    <SpecCell
                      label="Toughness"
                      value={m.fracture_toughness_mpa_m05.toFixed(1)}
                      unit="MPa√m"
                    />
                    <SpecCell
                      label="Elongation"
                      value={`${m.elongation_at_break_pct.toFixed(1)}%`}
                      unit="break"
                    />
                    <SpecCell
                      label="Machine"
                      value={`${m.machinability_rating.toFixed(1)}/5`}
                      unit="rating"
                    />
                  </div>
                </div>

                {/* Known Pitfalls */}
                <div className="mt-3 border-t border-slate-800 pt-2.5">
                  <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
                    <AlertTriangle className="h-3 w-3" />
                    Known Engineering Pitfalls
                  </div>
                  <div className="space-y-1">
                    {m.known_pitfalls.slice(0, 2).map((pitfall, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-amber-900/40 bg-amber-950/20 px-2 py-1 text-[10.5px] leading-snug text-amber-100/90"
                      >
                        {pitfall}
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Grounded AI Trade-Off Briefing Panel */}
      <div className="rounded border border-slate-800 bg-slate-900/90 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-bold tracking-wider text-slate-100 uppercase">
              Grounded Engineering Trade-Off Briefing
            </h3>
            {briefing && (
              <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono-num text-[10px] text-slate-400">
                {briefing.source === "gemini"
                  ? "GEMINI GROUNDED"
                  : "DETERMINISTIC BRIEFING"}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onRefreshBriefing}
            disabled={isLoadingBriefing}
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-sky-500/60 hover:text-sky-200 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${isLoadingBriefing ? "animate-spin" : ""}`}
            />
            {isLoadingBriefing ? "Analyzing..." : "Refresh Briefing"}
          </button>
        </div>

        {isLoadingBriefing && !briefing ? (
          <div className="font-mono-num py-3 text-xs text-slate-400">
            Generating strictly grounded trade-off briefing from deterministic
            engine output...
          </div>
        ) : briefing ? (
          <div className="space-y-3 text-xs leading-relaxed">
            <div className="flex items-center gap-2 font-semibold text-sky-300">
              <Award className="h-4 w-4 shrink-0" />
              <span>{briefing.headline}</span>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <div className="space-y-2 rounded border border-slate-800 bg-slate-950/70 p-3">
                <div className="font-mono-num text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  Why #1 Won &amp; Runner-Up Trade-Offs
                </div>
                <p className="text-slate-200">{briefing.winner_verdict}</p>
                <p className="text-slate-300">{briefing.runner_up_comparison}</p>
                <p className="border-t border-slate-800 pt-2 text-[11px] text-slate-400">
                  <strong className="text-slate-300">Category Split: </strong>
                  {briefing.category_insight}
                </p>
              </div>

              <div className="space-y-2 rounded border border-slate-800 bg-slate-950/70 p-3">
                <div className="font-mono-num text-[10px] font-semibold tracking-wider text-amber-400 uppercase">
                  Grounded Pitfall Warnings &amp; Screening Gate
                </div>
                <ul className="space-y-1.5">
                  {briefing.pitfall_warnings.map((w, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-1.5 text-[11px] text-amber-100/90"
                    >
                      <span className="mt-0.5 text-amber-400">▸</span>
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
                <p className="border-t border-slate-800 pt-2 text-[11px] text-rose-300/90">
                  <strong className="text-rose-200">Screening Gate: </strong>
                  {briefing.disqualification_note}
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

interface SpecCellProps {
  label: string;
  value: string;
  unit: string;
  highlight?: boolean;
}

function SpecCell({ label, value, unit, highlight }: SpecCellProps) {
  return (
    <div className="rounded border border-slate-800/90 bg-slate-950/70 px-2 py-1.5">
      <div className="text-[9.5px] font-medium text-slate-500 uppercase">
        {label}
      </div>
      <div className="mt-0.5 flex items-baseline gap-1">
        <span
          className={`font-mono-num text-xs font-semibold ${
            highlight ? "text-sky-300" : "text-slate-100"
          }`}
        >
          {value}
        </span>
        <span className="font-mono-num text-[9.5px] text-slate-500">
          {unit}
        </span>
      </div>
    </div>
  );
}
