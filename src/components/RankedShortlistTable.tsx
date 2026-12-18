import { memo, useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import {
  scaleHex8Solution,
  type AshbyDescriptor,
  type HardConstraints,
  type Hex8BaseSolution,
  type RankedMaterial,
  type RelaxationSuggestion,
} from "../engine";

interface RankedShortlistTableProps {
  ranked: RankedMaterial[];
  ashby: AshbyDescriptor;
  baseSolution: Hex8BaseSolution | null;
  meshVolumeCm3: number;
  appliedLoadN: number;
  operatingTempC: number;
  bayAId: string;
  bayBId: string;
  relaxationSuggestions: RelaxationSuggestion[];
  compareIds: string[];
  onToggleCompare: (materialId: string) => void;
  onInspectMaterial: (materialId: string) => void;
  onAssignBayA: (materialId: string) => void;
  onAssignBayB: (materialId: string) => void;
  onApplyRelaxation: (patch: Partial<HardConstraints>) => void;
  onOpenDisqualified: () => void;
}

export const RankedShortlistTable = memo(function RankedShortlistTable({
  ranked,
  ashby,
  baseSolution,
  meshVolumeCm3,
  appliedLoadN,
  operatingTempC,
  bayAId,
  bayBId,
  relaxationSuggestions,
  compareIds,
  onToggleCompare,
  onInspectMaterial,
  onAssignBayA,
  onAssignBayB,
  onApplyRelaxation,
  onOpenDisqualified,
}: RankedShortlistTableProps) {
  const [showAll, setShowAll] = useState(false);
  const visibleRows = showAll ? ranked : ranked.slice(0, 8);

  return (
    <section className="flex flex-col rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-display text-[17px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
            Ranked Material Shortlist
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--ink-muted)]">
            Send any material into Bay A or Bay B for live 3D simulation ·{" "}
            {visibleRows.length} of {ranked.length} shown
          </p>
        </div>
        {ranked.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="text-[12.5px] font-semibold text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-4 hover:decoration-[var(--accent)]"
          >
            {showAll ? "Show Top 8" : `Show All (${ranked.length})`}
          </button>
        )}
      </div>

      {ranked.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--signal-amber)]/40 bg-[var(--signal-amber)]/10 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--signal-amber)]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Zero candidates survived active constraints
              </div>
              <p className="text-[14px] font-semibold text-[var(--ink-primary)]">
                Relax one gate below or inspect why materials were eliminated.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDisqualified}
              className="h-8 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 text-[12px] font-semibold text-[var(--ink-primary)] hover:border-[var(--accent)]"
            >
              Inspect Rejections →
            </button>
          </div>

          {relaxationSuggestions.length > 0 && (
            <div className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
              {relaxationSuggestions.slice(0, 3).map((sug) => (
                <div
                  key={sug.constraint_key}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div>
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {sug.label}
                    </div>
                    <div className="font-mono-num text-[11.5px] text-[var(--ink-secondary)]">
                      {sug.action_description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRelaxation(sug.suggested_patch)}
                    className="h-8 rounded-full bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] active:scale-95"
                  >
                    Relax {sug.label.split(" (")[0]}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] text-[11px] font-semibold text-[var(--ink-muted)]">
                <th className="w-7 py-2.5 pr-1" aria-label="Compare" />
                <th className="w-10 py-2.5 px-1">Rank</th>
                <th className="py-2.5 px-2">Material</th>
                <th className="w-24 py-2.5 px-2">Match</th>
                <th className="py-2.5 px-2 text-right" title={ashby.formula_string}>
                  Ashby
                </th>
                <th className="py-2.5 px-2 text-right">Mass (g)</th>
                <th className="py-2.5 px-2 text-right">FoS</th>
                <th className="py-2.5 px-2 text-right">Cost</th>
                <th className="py-2.5 pl-2 text-right">Simulate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)] text-[12.5px]">
              {visibleRows.map((row) => {
                const m = row.material;
                const checked = compareIds.includes(m.id);
                const disableCheck = !checked && compareIds.length >= 3;
                const isBayA = bayAId === m.id;
                const isBayB = bayBId === m.id;
                const matchPct = Math.round(row.topsis_score * 100);

                const scaled = baseSolution
                  ? scaleHex8Solution(baseSolution, m, appliedLoadN, operatingTempC)
                  : null;
                const massG = scaled
                  ? scaled.partMassG
                  : meshVolumeCm3 * m.density_g_cm3;

                return (
                  <tr
                    key={m.id}
                    className="transition hover:bg-[var(--bg-subtle)]/70"
                  >
                    <td className="py-3 pr-1 align-middle">
                      <input
                        type="checkbox"
                        aria-label={`Compare ${m.name}`}
                        checked={checked}
                        disabled={disableCheck}
                        onChange={() => onToggleCompare(m.id)}
                        className="h-3.5 w-3.5 cursor-pointer accent-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-35"
                      />
                    </td>

                    <td className="font-mono-num py-3 px-1 align-middle text-[12px] font-bold">
                      <span
                        className={
                          row.rank === 1
                            ? "text-[var(--accent)]"
                            : "text-[var(--ink-secondary)]"
                        }
                      >
                        #{String(row.rank).padStart(2, "0")}
                      </span>
                    </td>

                    <td className="py-3 px-2 align-middle">
                      <div className="font-medium leading-snug text-[var(--ink-primary)]">
                        {m.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.2 text-[10px] font-medium text-[var(--ink-secondary)]">
                          {m.category}
                        </span>
                        {row.is_pareto_optimal && (
                          <span className="rounded-full bg-[var(--signal-amber)]/15 px-2 py-0.2 text-[10px] font-semibold text-[var(--signal-amber)]">
                            Pareto
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-2 align-middle">
                      <div className="font-mono-num text-[12px] font-semibold text-[var(--ink-primary)]">
                        {matchPct}%
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                        <div
                          className={
                            row.rank === 1
                              ? "h-full rounded-full bg-[var(--accent)]"
                              : "h-full rounded-full bg-[var(--ink-secondary)]"
                          }
                          style={{ width: `${Math.max(6, matchPct)}%` }}
                        />
                      </div>
                    </td>

                    <td className="font-mono-num py-3 px-2 text-right align-middle text-[12px] font-medium text-[var(--ink-primary)]">
                      {row.ashby_index.toFixed(2)}
                    </td>

                    <td className="font-mono-num py-3 px-2 text-right align-middle text-[12px] text-[var(--ink-secondary)]">
                      {massG.toFixed(1)}
                    </td>

                    <td className="font-mono-num py-3 px-2 text-right align-middle text-[12px] font-bold">
                      {scaled ? (
                        <span
                          className={
                            scaled.failureMode !== "SAFE"
                              ? "text-[var(--signal-rose)]"
                              : scaled.fos < 1.5
                                ? "text-[var(--signal-amber)]"
                                : "text-[var(--signal-emerald)]"
                          }
                        >
                          {scaled.fos >= 99 ? "99+" : scaled.fos.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-[var(--ink-muted)]">…</span>
                      )}
                    </td>

                    <td className="font-mono-num py-3 px-2 text-right align-middle text-[12px] text-[var(--ink-primary)]">
                      ₹{m.cost_inr_per_kg.toLocaleString("en-IN")}
                    </td>

                    <td className="py-3 pl-2 text-right align-middle">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAssignBayA(m.id)}
                          title="Load into Bay A"
                          className={`font-mono-num h-7 rounded-[7px] border px-2 text-[10.5px] font-semibold transition active:scale-95 ${
                            isBayA
                              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          Bay A
                        </button>
                        <button
                          type="button"
                          onClick={() => onAssignBayB(m.id)}
                          title="Load into Bay B"
                          className={`font-mono-num h-7 rounded-[7px] border px-2 text-[10.5px] font-semibold transition active:scale-95 ${
                            isBayB
                              ? "border-[var(--signal-amber)] bg-[var(--signal-amber)] text-[var(--accent-ink)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--signal-amber)] hover:text-[var(--ink-primary)]"
                          }`}
                        >
                          Bay B
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectMaterial(m.id)}
                          title="Inspect full datasheet"
                          className="ml-0.5 flex h-7 w-7 items-center justify-center rounded-[7px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
});
