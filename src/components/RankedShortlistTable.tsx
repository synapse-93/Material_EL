import { useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import type {
  AshbyDescriptor,
  HardConstraints,
  RankedMaterial,
  RelaxationSuggestion,
} from "../engine";

interface RankedShortlistTableProps {
  ranked: RankedMaterial[];
  ashby: AshbyDescriptor;
  relaxationSuggestions: RelaxationSuggestion[];
  compareIds: string[];
  onToggleCompare: (materialId: string) => void;
  onInspectMaterial: (materialId: string) => void;
  onApplyRelaxation: (patch: Partial<HardConstraints>) => void;
  onOpenDisqualified: () => void;
}

export function RankedShortlistTable({
  ranked,
  ashby,
  relaxationSuggestions,
  compareIds,
  onToggleCompare,
  onInspectMaterial,
  onApplyRelaxation,
  onOpenDisqualified,
}: RankedShortlistTableProps) {
  const [showAll, setShowAll] = useState(false);
  const visibleRows = showAll ? ranked : ranked.slice(0, 5);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">
          Ranked Shortlist
        </h2>
        <div className="flex items-center gap-3">
          <span className="font-mono-num text-[11.5px] text-[#71717A]">
            TOPSIS Multi-Criteria Ranking · {visibleRows.length} of{" "}
            {ranked.length} shown
          </span>
          {ranked.length > 5 && (
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="text-[12px] font-medium text-[#0A0A0A] underline decoration-[#D4D4D8] underline-offset-4 hover:decoration-[#0A0A0A]"
            >
              {showAll ? "Show Top 5" : `Show All (${ranked.length})`}
            </button>
          )}
        </div>
      </div>

      {/* Zero-Survivor Safe Relaxation Banner */}
      {ranked.length === 0 ? (
        <div className="rounded-[4px] border border-[#0A0A0A] bg-[#FAFAFA] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-mono-num inline-flex items-center gap-1.5 text-[10.5px] font-semibold tracking-[0.06em] text-[#0A0A0A] uppercase">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Zero-Survivor Safety Gate · Relax Constraints
              </div>
              <h3 className="text-[15px] font-semibold text-[#0A0A0A]">
                0 materials satisfied all active hard constraints.
              </h3>
              <p className="text-[12.5px] text-[#52525B]">
                Apply a single-constraint relaxation below to restore feasible
                candidates, or inspect exact rejection rules.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDisqualified}
              className="rounded-[4px] border border-[#E4E4E7] bg-white px-3 py-1.5 text-[12px] font-medium text-[#0A0A0A] hover:border-[#0A0A0A]"
            >
              View Disqualified Reasons →
            </button>
          </div>

          {relaxationSuggestions.length > 0 && (
            <div className="mt-4 divide-y divide-[#E4E4E7] border-t border-[#E4E4E7]">
              {relaxationSuggestions.slice(0, 4).map((sug) => (
                <div
                  key={sug.constraint_key}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="text-[12.5px] font-medium text-[#0A0A0A]">
                      {sug.label}
                      <span className="font-mono-num ml-2 text-[11px] font-normal text-[#71717A]">
                        eliminated {sug.eliminated_count} materials
                      </span>
                    </div>
                    <p className="text-[12px] text-[#52525B]">
                      {sug.action_description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRelaxation(sug.suggested_patch)}
                    className="rounded-[4px] bg-[#0A0A0A] px-3 py-1.5 text-[11.5px] font-medium text-white transition hover:bg-[#27272A]"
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
              <tr className="border-y border-[#E4E4E7] bg-[#F7F7F8] font-mono-num text-[10.5px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                <th className="w-9 py-2.5 pl-3 pr-1" aria-label="Compare" />
                <th className="w-14 py-2.5 px-2">Rank</th>
                <th className="py-2.5 px-3">Material &amp; Family</th>
                <th className="w-48 py-2.5 px-3">TOPSIS Score (C_i)</th>
                <th className="py-2.5 px-3 text-right">
                  Ashby ({ashby.unit_string.split(" ")[0]})
                </th>
                <th className="py-2.5 px-3 text-right">Cost (₹/kg)</th>
                <th className="py-2.5 px-3 text-right">Density (g/cm³)</th>
                <th className="w-24 py-2.5 pl-3 pr-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4E7] border-b border-[#E4E4E7]">
              {visibleRows.map((row) => {
                const m = row.material;
                const checked = compareIds.includes(m.id);
                const disableCheck = !checked && compareIds.length >= 3;
                const rankStr = `#${String(row.rank).padStart(2, "0")}`;

                return (
                  <tr
                    key={m.id}
                    className="group transition hover:bg-[#FAFAFA]"
                  >
                    <td className="py-4 pl-3 pr-1 align-middle">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disableCheck}
                        onChange={() => onToggleCompare(m.id)}
                        title={
                          disableCheck
                            ? "Maximum 3 materials can be compared side by side"
                            : "Select for side-by-side comparison"
                        }
                        className="h-3.5 w-3.5 cursor-pointer accent-[#0A0A0A] disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>

                    <td className="font-mono-num py-4 px-2 align-middle text-[12.5px] font-semibold text-[#0A0A0A]">
                      {rankStr}
                    </td>

                    <td className="py-4 px-3 align-middle">
                      <div className="text-[13.5px] font-medium text-[#0A0A0A]">
                        {m.name}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-num rounded-[3px] border border-[#E4E4E7] bg-[#F7F7F8] px-1.5 py-0.5 text-[10px] text-[#52525B]">
                          {m.category}
                        </span>
                        {row.is_pareto_optimal && (
                          <span className="font-mono-num rounded-[3px] border border-[#0A0A0A] bg-white px-1.5 py-0.5 text-[10px] font-medium text-[#0A0A0A]">
                            Pareto
                          </span>
                        )}
                        {!m.is_electrically_conductive && (
                          <span className="font-mono-num rounded-[3px] border border-[#E4E4E7] bg-white px-1.5 py-0.5 text-[10px] text-[#52525B]">
                            RF-Safe
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-4 px-3 align-middle">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono-num w-14 text-[13px] font-semibold text-[#0A0A0A]">
                          {row.topsis_score.toFixed(4)}
                        </span>
                        <div className="h-[4px] flex-1 overflow-hidden rounded-[2px] bg-[#E4E4E7]">
                          <div
                            className="h-full bg-[#0A0A0A]"
                            style={{
                              width: `${Math.max(4, Math.round(row.topsis_score * 100))}%`,
                            }}
                          />
                        </div>
                      </div>
                    </td>

                    <td className="font-mono-num py-4 px-3 text-right align-middle text-[13px] font-medium text-[#0A0A0A]">
                      {row.ashby_index.toFixed(2)}
                    </td>

                    <td className="font-mono-num py-4 px-3 text-right align-middle text-[13px] text-[#0A0A0A]">
                      ₹{m.cost_inr_per_kg.toLocaleString("en-IN")}
                    </td>

                    <td className="font-mono-num py-4 px-3 text-right align-middle text-[13px] text-[#52525B]">
                      {m.density_g_cm3.toFixed(2)}
                    </td>

                    <td className="py-4 pl-3 pr-2 text-right align-middle">
                      <button
                        type="button"
                        onClick={() => onInspectMaterial(m.id)}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[#52525B] transition hover:text-[#0A0A0A]"
                      >
                        Inspect
                        <ArrowRight className="h-3 w-3" />
                      </button>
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
}
