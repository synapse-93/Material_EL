import { useState } from "react";
import { ArrowRight, SlidersHorizontal } from "lucide-react";
import {
  runClosedFormFea,
  type AshbyDescriptor,
  type FeaGeometryMode,
  type HardConstraints,
  type RankedMaterial,
  type RelaxationSuggestion,
} from "../engine";

interface RankedShortlistTableProps {
  ranked: RankedMaterial[];
  ashby: AshbyDescriptor;
  geometryMode: FeaGeometryMode;
  appliedLoadN: number;
  operatingTempC: number;
  wallThicknessMm: number;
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

export function RankedShortlistTable({
  ranked,
  ashby,
  geometryMode,
  appliedLoadN,
  operatingTempC,
  wallThicknessMm,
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
    <section className="flex flex-col rounded-[4px] border border-[#D4D3CC] bg-[#F7F6F2] p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#D4D3CC] pb-2.5">
        <div>
          <h2 className="font-display text-[14px] font-bold tracking-[0.02em] text-[#111214] uppercase">
            TOPSIS Ranked Material Shortlist
          </h2>
          <p className="font-mono-num text-[10.5px] text-[#57585C]">
            Click Bay A / Bay B to load any material directly into the 3D FEA
            chamber · {visibleRows.length} of {ranked.length} shown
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
        <div className="rounded-[3px] border border-[#FF4D00] bg-[#FFF7F4] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="font-mono-num inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.06em] text-[#FF4D00] uppercase">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Zero-Survivor Safety Gate
              </div>
              <p className="text-[13px] font-semibold text-[#111214]">
                0 materials passed all active hard constraints.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenDisqualified}
              className="font-mono-num rounded-[3px] border border-[#111214] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111214] hover:bg-[#EAE9E3]"
            >
              Inspect Rejections →
            </button>
          </div>

          {relaxationSuggestions.length > 0 && (
            <div className="mt-3 divide-y divide-[#D4D3CC] border-t border-[#D4D3CC]">
              {relaxationSuggestions.slice(0, 3).map((sug) => (
                <div
                  key={sug.constraint_key}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <div className="text-[12px] font-semibold text-[#111214]">
                      {sug.label}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#57585C]">
                      {sug.action_description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyRelaxation(sug.suggested_patch)}
                    className="font-mono-num rounded-[3px] bg-[#111214] px-2.5 py-1 text-[10.5px] font-semibold text-[#F2F1EC] hover:bg-[#FF4D00] active:scale-95"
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
              <tr className="border-b border-[#D4D3CC] font-mono-num text-[9.5px] font-semibold tracking-[0.06em] text-[#57585C] uppercase">
                <th className="w-7 py-2 pr-1" aria-label="Compare" />
                <th className="w-10 py-2 px-1">Rank</th>
                <th className="py-2 px-2">Material</th>
                <th className="w-28 py-2 px-2">TOPSIS</th>
                <th className="py-2 px-2 text-right">
                  {ashby.unit_string.split(" ")[0]}
                </th>
                <th className="py-2 px-2 text-right">FoS</th>
                <th className="py-2 px-2 text-right">₹/kg</th>
                <th className="py-2 pl-2 text-right">Chamber / Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E1DA] text-[12px]">
              {visibleRows.map((row) => {
                const m = row.material;
                const checked = compareIds.includes(m.id);
                const disableCheck = !checked && compareIds.length >= 3;
                const isBayA = bayAId === m.id;
                const isBayB = bayBId === m.id;

                // Instant closed-form FoS readout at current bench load/temp
                const quickFea = runClosedFormFea({
                  material: m,
                  geometry_mode: geometryMode,
                  applied_load_n: appliedLoadN,
                  operating_temp_c: operatingTempC,
                  wall_thickness_mm: wallThicknessMm,
                });

                return (
                  <tr
                    key={m.id}
                    className="transition hover:bg-[#EAE9E3]/70"
                  >
                    <td className="py-2.5 pr-1 align-middle">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disableCheck}
                        onChange={() => onToggleCompare(m.id)}
                        className="h-3.5 w-3.5 cursor-pointer accent-[#FF4D00] disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>

                    <td className="font-mono-num py-2.5 px-1 align-middle text-[11.5px] font-bold">
                      <span
                        className={
                          row.rank === 1 ? "text-[#FF4D00]" : "text-[#111214]"
                        }
                      >
                        #{String(row.rank).padStart(2, "0")}
                      </span>
                    </td>

                    <td className="py-2.5 px-2 align-middle">
                      <div className="font-medium text-[#111214] leading-tight">
                        {m.name}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="font-mono-num rounded-[2px] border border-[#D4D3CC] bg-[#EAE9E3] px-1 py-0.2 text-[9px] text-[#57585C]">
                          {m.category}
                        </span>
                        {row.is_pareto_optimal && (
                          <span className="font-mono-num rounded-[2px] border border-[#FF4D00]/60 bg-[#FF4D00]/10 px-1 py-0.2 text-[9px] font-semibold text-[#C23B00]">
                            PARETO
                          </span>
                        )}
                        {!m.is_electrically_conductive && (
                          <span className="font-mono-num rounded-[2px] border border-[#D4D3CC] bg-white px-1 py-0.2 text-[9px] text-[#57585C]">
                            RF-OK
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 align-middle">
                      <div className="font-mono-num text-[11.5px] font-semibold text-[#111214]">
                        {row.topsis_score.toFixed(3)}
                      </div>
                      <div className="mt-1 h-[3px] w-full overflow-hidden rounded-[1px] bg-[#D4D3CC]">
                        <div
                          className={
                            row.rank === 1 ? "h-full bg-[#FF4D00]" : "h-full bg-[#111214]"
                          }
                          style={{
                            width: `${Math.max(5, Math.round(row.topsis_score * 100))}%`,
                          }}
                        />
                      </div>
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] font-medium text-[#111214]">
                      {row.ashby_index.toFixed(2)}
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] font-bold">
                      <span
                        className={
                          quickFea.failure_mode !== "SAFE"
                            ? "text-[#DC2626]"
                            : quickFea.fos < 1.5
                              ? "text-[#D97706]"
                              : "text-[#059669]"
                        }
                      >
                        {quickFea.fos >= 99 ? "99+" : quickFea.fos.toFixed(2)}
                      </span>
                    </td>

                    <td className="font-mono-num py-2.5 px-2 text-right align-middle text-[11.5px] text-[#111214]">
                      ₹{m.cost_inr_per_kg.toLocaleString("en-IN")}
                    </td>

                    <td className="py-2.5 pl-2 text-right align-middle">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onAssignBayA(m.id)}
                          className={`font-mono-num rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold transition active:scale-95 ${
                            isBayA
                              ? "border-[#111214] bg-[#111214] text-[#F2F1EC]"
                              : "border-[#D4D3CC] bg-white text-[#111214] hover:border-[#111214]"
                          }`}
                        >
                          Bay A
                        </button>
                        <button
                          type="button"
                          onClick={() => onAssignBayB(m.id)}
                          className={`font-mono-num rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold transition active:scale-95 ${
                            isBayB
                              ? "border-[#FF4D00] bg-[#FF4D00] text-white"
                              : "border-[#D4D3CC] bg-white text-[#57585C] hover:border-[#111214] hover:text-[#111214]"
                          }`}
                        >
                          Bay B
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectMaterial(m.id)}
                          title="Inspect full material datasheet"
                          className="ml-0.5 inline-flex items-center text-[#57585C] hover:text-[#111214]"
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
}
