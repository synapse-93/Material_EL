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
  const visibleRows = showAll ? ranked : ranked.slice(0, 6);

  return (
    <section className="flex flex-col rounded-[4px] border border-[#D4D3CC] bg-[#F7F6F2] p-4 transition-colors dark:border-[#282E38] dark:bg-[#13161B]">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D4D3CC] pb-2.5 dark:border-[#282E38]">
        <div>
          <h2 className="font-display text-[14px] font-bold tracking-[0.02em] text-[#111214] uppercase dark:text-[#F3F4F6]">
            Ranked Material Shortlist
          </h2>
          <p className="font-mono-num text-[10.5px] text-[#57585C] dark:text-[#9AA0AB]">
            Load any candidate into Bay A or Bay B for live 3D Hex8 FEA ·{" "}
            {visibleRows.length} of {ranked.length} shown
          </p>
        </div>
        {ranked.length > 6 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="font-mono-num text-[11px] font-semibold text-[#FF4D00] underline decoration-[#FF4D00]/40 underline-offset-4 hover:decoration-[#FF4D00]"
          >
            {showAll ? "Show Top 6" : `Show All (${ranked.length})`}
          </button>
        )}
      </div>

      {/* Zero-Survivor Safety Gate */}
      {ranked.length === 0 ? (
        <div className="rounded-[3px] border border-[#FF4D00] bg-[#FFF7F4] p-4 dark:bg-[#FF4D00]/10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="font-mono-num inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.06em] text-[#FF4D00] uppercase">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Zero-Survivor Safety Gate
              </div>
              <p className="text-[13px] font-semibold text-[#111214] dark:text-[#F3F4F6]">
                0 materials passed all active hard constraints.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDisqualified}
              className="font-mono-num rounded-[3px] border border-[#111214] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111214] hover:bg-[#EAE9E3] dark:border-[#4B5563] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:hover:bg-[#1E232C]"
            >
              Inspect Rejections →
            </button>
          </div>

          {relaxationSuggestions.length > 0 && (
            <div className="mt-3 divide-y divide-[#D4D3CC] border-t border-[#D4D3CC] dark:divide-[#282E38] dark:border-[#282E38]">
              {relaxationSuggestions.slice(0, 3).map((sug) => (
                <div
                  key={sug.constraint_key}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <div className="text-[12px] font-semibold text-[#111214] dark:text-[#F3F4F6]">
                      {sug.label}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#57585C] dark:text-[#9AA0AB]">
                      {sug.action_description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRelaxation(sug.suggested_patch)}
                    className="font-mono-num rounded-[3px] bg-[#111214] px-2.5 py-1 text-[10.5px] font-semibold text-[#F2F1EC] hover:bg-[#FF4D00] active:scale-95 dark:bg-[#FF4D00] dark:text-white dark:hover:bg-[#E04400]"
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
              <tr className="border-b border-[#D4D3CC] font-mono-num text-[9.5px] font-semibold tracking-[0.06em] text-[#57585C] uppercase dark:border-[#282E38] dark:text-[#9AA0AB]">
                <th className="w-6 py-2 pr-1" aria-label="Compare" />
                <th className="w-9 py-2 px-1">Rank</th>
                <th className="py-2 px-2">Material</th>
                <th className="w-24 py-2 px-2">Match %</th>
                <th className="py-2 px-2 text-right" title={ashby.formula_string}>
                  Ashby
                </th>
                <th className="py-2 px-2 text-right">Mass (g)</th>
                <th className="py-2 px-2 text-right">FoS</th>
                <th className="py-2 px-2 text-right">Cost</th>
                <th className="py-2 pl-2 text-right">Test in Bay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E1DA] text-[12px] dark:divide-[#1F242D]">
              {visibleRows.map((row) => {
                const m = row.material;
                const checked = compareIds.includes(m.id);
                const disableCheck = !checked && compareIds.length >= 3;
                const isBayA = bayAId === m.id;
                const isBayB = bayBId === m.id;
                const matchPct = Math.round(row.topsis_score * 100);

                // Instant 60 FPS Hex8-scaled FoS & exact mesh mass
                const scaled = baseSolution
                  ? scaleHex8Solution(baseSolution, m, appliedLoadN, operatingTempC)
                  : null;
                const massG = scaled
                  ? scaled.partMassG
                  : meshVolumeCm3 * m.density_g_cm3;

                return (
                  <tr
                    key={m.id}
                    className="transition hover:bg-[#EAE9E3]/70 dark:hover:bg-[#191D24]"
                  >
                    <td className="py-2.5 pr-1 align-middle">
                      <input
                        type="checkbox"
                        aria-label={`Compare ${m.name}`}
                        checked={checked}
                        disabled={disableCheck}
                        onChange={() => onToggleCompare(m.id)}
                        className="h-3.5 w-3.5 cursor-pointer accent-[#FF4D00] disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>

                    <td className="font-mono-num py-2.5 px-1 align-middle text-[11.5px] font-bold">
                      <span
                        className={
                          row.rank === 1
                            ? "text-[#FF4D00]"
                            : "text-[#111214] dark:text-[#F3F4F6]"
                        }
                      >
                        #{String(row.rank).padStart(2, "0")}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 align-middle">
                      <div className="font-medium leading-tight text-[#111214] dark:text-[#F3F4F6]">
                        {m.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="font-mono-num rounded-[2px] border border-[#D4D3CC] bg-[#EAE9E3] px-1 py-0.2 text-[9px] text-[#57585C] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB]">
                          {m.category}
                        </span>
                        {row.is_pareto_optimal && (
                          <span className="font-mono-num rounded-[2px] border border-[#FF4D00]/60 bg-[#FF4D00]/10 px-1 py-0.2 text-[9px] font-semibold text-[#C23B00] dark:text-[#FF7A40]">
                            PARETO
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 align-middle">
                      <div className="font-mono-num text-[11.5px] font-semibold text-[#111214] dark:text-[#F3F4F6]">
                        {matchPct}%
                      </div>
                      <div className="mt-1 h-[3px] w-full overflow-hidden rounded-[1px] bg-[#D4D3CC] dark:bg-[#282E38]">
                        <div
                          className={
                            row.rank === 1
                              ? "h-full bg-[#FF4D00]"
                              : "h-full bg-[#111214] dark:bg-[#9AA0AB]"
                          }
                          style={{
                            width: `${Math.max(5, matchPct)}%`,
                          }}
                        />
                      </div>
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] font-medium text-[#111214] dark:text-[#F3F4F6]">
                      {row.ashby_index.toFixed(2)}
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] text-[#57585C] dark:text-[#9AA0AB]">
                      {massG.toFixed(1)}
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] font-bold">
                      {scaled ? (
                        <span
                          className={
                            scaled.failureMode !== "SAFE"
                              ? "text-[#DC2626] dark:text-[#F87171]"
                              : scaled.fos < 1.5
                                ? "text-[#D97706] dark:text-[#FBBF24]"
                                : "text-[#059669] dark:text-[#34D399]"
                          }
                        >
                          {scaled.fos >= 99 ? "99+" : scaled.fos.toFixed(2)}
                        </span>
                      ) : (
                        <span className="text-[#8A8B8E] dark:text-[#6B7280]">…</span>
                      )}
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] text-[#111214] dark:text-[#F3F4F6]">
                      ₹{m.cost_inr_per_kg.toLocaleString("en-IN")}
                    </td>

                    <td className="py-2.5 pl-2 text-right align-middle">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAssignBayA(m.id)}
                          title="Test in Bay A"
                          className={`font-mono-num rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold transition active:scale-95 ${
                            isBayA
                              ? "border-[#111214] bg-[#111214] text-[#F2F1EC] dark:border-[#38BDF8] dark:bg-[#38BDF8] dark:text-[#090B0E]"
                              : "border-[#D4D3CC] bg-white text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#D4D6DC] dark:hover:border-[#38BDF8]"
                          }`}
                        >
                          Bay A
                        </button>
                        <button
                          type="button"
                          onClick={() => onAssignBayB(m.id)}
                          title="Test in Bay B"
                          className={`font-mono-num rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold transition active:scale-95 ${
                            isBayB
                              ? "border-[#FF4D00] bg-[#FF4D00] text-white"
                              : "border-[#D4D3CC] bg-white text-[#57585C] hover:border-[#111214] hover:text-[#111214] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB] dark:hover:border-[#FF4D00] dark:hover:text-[#F3F4F6]"
                          }`}
                        >
                          Bay B
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectMaterial(m.id)}
                          title="Inspect full material datasheet"
                          className="ml-0.5 inline-flex items-center text-[#57585C] hover:text-[#111214] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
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
