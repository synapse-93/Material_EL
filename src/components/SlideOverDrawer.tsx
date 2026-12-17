import { useEffect, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import type {
  AshbyDescriptor,
  AuditTrace,
  CategoryLeadersSummary,
  DisqualifiedMaterial,
  MaterialRecord,
  RankedMaterial,
} from "../engine";

export type DrawerTab = "disqualified" | "compare" | "leaders" | "inspect";

interface SlideOverDrawerProps {
  openTab: DrawerTab | null;
  onChangeTab: (tab: DrawerTab) => void;
  onClose: () => void;
  trace: AuditTrace;
  ashby: AshbyDescriptor;
  disqualified: DisqualifiedMaterial[];
  ranked: RankedMaterial[];
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  categoryLeaders: CategoryLeadersSummary;
  inspectedMaterialId: string | null;
  catalog: MaterialRecord[];
}

export function SlideOverDrawer({
  openTab,
  onChangeTab,
  onClose,
  trace,
  ashby,
  disqualified,
  ranked,
  compareIds,
  onToggleCompare,
  categoryLeaders,
  inspectedMaterialId,
  catalog,
}: SlideOverDrawerProps) {
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (!openTab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openTab, onClose]);

  if (!openTab) return null;

  const isWide = openTab === "compare" || openTab === "leaders";

  const filteredDq = disqualified.filter((d) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      d.material.name.toLowerCase().includes(q) ||
      d.material.category.toLowerCase().includes(q) ||
      d.reasons.some((r) => r.toLowerCase().includes(q)) ||
      d.structured_reasons.some((r) => r.tag.toLowerCase().includes(q))
    );
  });

  // Resolve compared materials (default to Top 3 if user clicked Compare with 0 checked)
  const effectiveCompareRows: RankedMaterial[] =
    compareIds.length > 0
      ? compareIds
          .map((id) => ranked.find((r) => r.material.id === id))
          .filter((x): x is RankedMaterial => Boolean(x))
      : ranked.slice(0, 3);

  const inspectedRanked = inspectedMaterialId
    ? ranked.find((r) => r.material.id === inspectedMaterialId) ?? null
    : null;
  const inspectedMaterial =
    inspectedRanked?.material ??
    catalog.find((m) => m.id === inspectedMaterialId) ??
    null;

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end">
      {/* Subtle Apple-style warm charcoal scrim */}
      <div
        className="fixed inset-0 bg-[#111214]/25 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right Slide-Over Panel */}
      <div
        role="dialog"
        aria-modal="true"
        className={`drawer-panel relative z-10 flex h-full w-full flex-col border-l border-[#D4D3CC] bg-[#F7F6F2] text-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6] ${
          isWide ? "max-w-[740px]" : "max-w-[620px]"
        }`}
      >
        {/* Top Drawer Navigation Bar */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E4E4E7] px-6 py-4 dark:border-[#282E38]">
          <div className="inline-flex rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] p-0.5 text-[12px] dark:border-[#282E38] dark:bg-[#0F1217]">
            <button
              type="button"
              onClick={() => onChangeTab("disqualified")}
              className={`rounded-[3px] px-3 py-1.5 font-medium transition ${
                openTab === "disqualified"
                  ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#52525B] hover:text-[#0A0A0A] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Disqualified ({disqualified.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeTab("compare")}
              className={`rounded-[3px] px-3 py-1.5 font-medium transition ${
                openTab === "compare"
                  ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#52525B] hover:text-[#0A0A0A] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Compare ({effectiveCompareRows.length})
            </button>
            <button
              type="button"
              onClick={() => onChangeTab("leaders")}
              className={`rounded-[3px] px-3 py-1.5 font-medium transition ${
                openTab === "leaders"
                  ? "bg-white text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#FF4D00] dark:text-white"
                  : "text-[#52525B] hover:text-[#0A0A0A] dark:text-[#9AA0AB] dark:hover:text-[#F3F4F6]"
              }`}
            >
              Category Leaders
            </button>
            {openTab === "inspect" && (
              <span className="rounded-[3px] bg-white px-3 py-1.5 font-medium text-[#0A0A0A] shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:bg-[#FF4D00] dark:text-white">
                Datasheet
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 items-center justify-center rounded-[4px] border border-[#E4E4E7] text-[#52525B] transition hover:border-[#0A0A0A] hover:text-[#0A0A0A] dark:border-[#282E38] dark:text-[#9AA0AB] dark:hover:border-[#FF4D00] dark:hover:text-[#F3F4F6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-8 py-6">
          {/* ====== DISQUALIFIED CANDIDATES ====== */}
          {openTab === "disqualified" && (
            <div className="space-y-5">
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">
                  Disqualified ({disqualified.length}) — {trace.objective_label}
                </h2>
                <p className="mt-1 text-[12.5px] text-[#52525B]">
                  Hard-constraint eliminations executed prior to TOPSIS
                  normalization.
                </p>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#71717A]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by material, family, or rejection rule..."
                  className="w-full rounded-[4px] border border-[#E4E4E7] bg-white py-2 pr-3 pl-8 text-[12.5px] text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>

              {/* Active Hard Gates Pill Strip */}
              {trace.active_constraints_summary.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {trace.active_constraints_summary.map((item) => (
                    <span
                      key={item}
                      className="font-mono-num rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] px-2 py-0.5 text-[10.5px] text-[#52525B]"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}

              {/* Hairline-Separated Rejection List */}
              {filteredDq.length === 0 ? (
                <div className="border-t border-[#E4E4E7] py-8 text-center text-[12.5px] text-[#71717A]">
                  {disqualified.length === 0
                    ? "Zero materials were disqualified under active constraints."
                    : "No disqualified materials match your search filter."}
                </div>
              ) : (
                <div className="divide-y divide-[#E4E4E7] border-y border-[#E4E4E7]">
                  {filteredDq.map(({ material, structured_reasons }) => (
                    <div key={material.id} className="py-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="text-[13.5px] font-semibold text-[#0A0A0A]">
                            {material.name}
                          </span>
                          <span className="font-mono-num ml-2 text-[11px] text-[#71717A]">
                            [{material.category}]
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {structured_reasons.map((sr, idx) => (
                            <span
                              key={idx}
                              className="font-mono-num rounded-[3px] border border-[#D4D4D8] bg-[#F7F7F8] px-1.5 py-0.5 text-[9.5px] font-medium tracking-[0.04em] text-[#0A0A0A] uppercase"
                            >
                              FAILED: {sr.tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <ul className="mt-1.5 space-y-1">
                        {structured_reasons.map((sr, idx) => (
                          <li
                            key={idx}
                            className="text-[12px] leading-[1.5] text-[#52525B]"
                          >
                            {sr.detail}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ====== SIDE-BY-SIDE COMPARE (UP TO 3) ====== */}
          {openTab === "compare" && (
            <div className="space-y-8">
              <div>
                <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">
                  Side-by-Side Material Comparison
                </h2>
                <p className="mt-1 text-[12.5px] text-[#52525B]">
                  {compareIds.length > 0
                    ? `Comparing ${effectiveCompareRows.length} selected shortlist candidate(s). Bold monochrome ink highlights the leading value per row.`
                    : "No checkboxes selected — showing Top 3 ranked candidates automatically."}
                </p>
              </div>

              {effectiveCompareRows.length === 0 ? (
                <p className="text-[12.5px] text-[#71717A]">
                  No passing candidates available for comparison.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-y border-[#E4E4E7] align-top">
                        <th className="font-mono-num w-40 py-3 pr-3 text-[10.5px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                          Property
                        </th>
                        {effectiveCompareRows.map((row) => (
                          <th
                            key={row.material.id}
                            className="border-l border-[#E4E4E7] py-3 px-3 align-top"
                          >
                            <div className="text-[12.5px] font-semibold leading-snug text-[#0A0A0A]">
                              #{String(row.rank).padStart(2, "0")}{" "}
                              {row.material.name}
                            </div>
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              <span className="font-mono-num rounded-[3px] border border-[#E4E4E7] bg-[#F7F7F8] px-1.5 py-0.5 text-[9.5px] font-normal text-[#52525B]">
                                {row.material.category}
                              </span>
                              {row.is_pareto_optimal && (
                                <span className="font-mono-num rounded-[3px] border border-[#0A0A0A] px-1.5 py-0.5 text-[9.5px] font-medium text-[#0A0A0A]">
                                  Pareto
                                </span>
                              )}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E4E7] border-b border-[#E4E4E7] text-[12px]">
                      <CompareMetricRow
                        label="TOPSIS Closeness (C_i)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.topsis_score}
                        format={(v) => v.toFixed(4)}
                        direction="max"
                      />
                      <CompareMetricRow
                        label={`${ashby.formula_string.replace(/^M\s*=\s*/, "")}`}
                        rows={effectiveCompareRows}
                        getValue={(r) => r.ashby_index}
                        format={(v) =>
                          `${v.toFixed(2)} ${ashby.unit_string.split(" ")[0]}`
                        }
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Unit Cost (₹/kg)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.cost_inr_per_kg}
                        format={(v) => `₹${v.toLocaleString("en-IN")}`}
                        direction="min"
                      />
                      <CompareMetricRow
                        label="Density (ρ)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.density_g_cm3}
                        format={(v) => `${v.toFixed(2)} g/cm³`}
                        direction="min"
                      />
                      <CompareMetricRow
                        label="Young's Modulus (E)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.youngs_modulus_gpa}
                        format={(v) => `${v.toFixed(1)} GPa`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Yield Strength (σ_y)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.yield_strength_mpa}
                        format={(v) =>
                          `${v.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MPa`
                        }
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Fracture Toughness K_Ic"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.fracture_toughness_mpa_m05}
                        format={(v) => `${v.toFixed(1)} MPa√m`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Elongation at Break"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.elongation_at_break_pct}
                        format={(v) => `${v.toFixed(1)}%`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Max Service Temp"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.max_service_temp_c}
                        format={(v) => `${v} °C`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Elec Conductivity (σ_e)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.electrical_conductivity_ms_m}
                        format={(v) => `${v} MS/m`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Thermal Conductivity (k)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.thermal_conductivity_w_mk}
                        format={(v) => `${v} W/m·K`}
                        direction="max"
                      />
                      <CompareMetricRow
                        label="Machinability (1–5)"
                        rows={effectiveCompareRows}
                        getValue={(r) => r.material.machinability_1_to_5}
                        format={(v) => `${v.toFixed(1)} / 5`}
                        direction="max"
                      />
                      <tr>
                        <td className="py-2.5 pr-3 text-[#52525B]">
                          RF Transparency
                        </td>
                        {effectiveCompareRows.map((r) => (
                          <td
                            key={r.material.id}
                            className="font-mono-num border-l border-[#E4E4E7] py-2.5 px-3 text-[11.5px] text-[#0A0A0A]"
                          >
                            {r.material.is_electrically_conductive
                              ? "Conductive"
                              : "RF-Safe (Insulator)"}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="py-3 pr-3 align-top text-[#52525B]">
                          Primary Pitfall
                        </td>
                        {effectiveCompareRows.map((r) => (
                          <td
                            key={r.material.id}
                            className="border-l border-[#E4E4E7] py-3 px-3 align-top text-[11.5px] leading-[1.45] text-[#52525B]"
                          >
                            {r.material.known_pitfalls[0]}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}

              {/* Embedded Independent Category Leaders below Compare Matrix (matching Stitch Screen 3) */}
              <div className="border-t border-[#E4E4E7] pt-6">
                <CategoryLeadersGrid
                  categoryLeaders={categoryLeaders}
                  passingCount={trace.passing_count}
                />
              </div>
            </div>
          )}

          {/* ====== INDEPENDENT CATEGORY LEADERS ====== */}
          {openTab === "leaders" && (
            <CategoryLeadersGrid
              categoryLeaders={categoryLeaders}
              passingCount={trace.passing_count}
            />
          )}

          {/* ====== SINGLE MATERIAL DATASHEET INSPECTOR ====== */}
          {openTab === "inspect" && inspectedMaterial && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono-num text-[10.5px] tracking-[0.06em] text-[#71717A] uppercase">
                    Verified Engineering Datasheet · {inspectedMaterial.category}
                  </div>
                  <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">
                    {inspectedMaterial.name}
                  </h2>
                  <p className="font-mono-num mt-1 text-[11px] text-[#71717A]">
                    Source: {inspectedMaterial.source_ref}
                  </p>
                </div>

                {inspectedRanked && (
                  <button
                    type="button"
                    onClick={() => onToggleCompare(inspectedMaterial.id)}
                    className={`rounded-[4px] border px-3 py-1.5 text-[12px] font-medium transition ${
                      compareIds.includes(inspectedMaterial.id)
                        ? "border-[#0A0A0A] bg-[#0A0A0A] text-white"
                        : "border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#F7F7F8]"
                    }`}
                  >
                    {compareIds.includes(inspectedMaterial.id)
                      ? "In Compare List ✓"
                      : "+ Add to Compare"}
                  </button>
                )}
              </div>

              {inspectedRanked && (
                <div className="grid grid-cols-3 divide-x divide-[#E4E4E7] rounded-[4px] border border-[#E4E4E7] bg-[#FAFAFA]">
                  <div className="p-3.5">
                    <div className="font-mono-num text-[10px] text-[#71717A] uppercase">
                      TOPSIS Rank / C_i
                    </div>
                    <div className="font-mono-num mt-1 text-[15px] font-semibold text-[#0A0A0A]">
                      #{String(inspectedRanked.rank).padStart(2, "0")} ·{" "}
                      {inspectedRanked.topsis_score.toFixed(4)}
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="font-mono-num text-[10px] text-[#71717A] uppercase">
                      Active Ashby Index
                    </div>
                    <div className="font-mono-num mt-1 text-[15px] font-semibold text-[#0A0A0A]">
                      {inspectedRanked.ashby_index.toFixed(2)}{" "}
                      <span className="text-[11px] font-normal text-[#71717A]">
                        {ashby.unit_string.split(" ")[0]}
                      </span>
                    </div>
                  </div>
                  <div className="p-3.5">
                    <div className="font-mono-num text-[10px] text-[#71717A] uppercase">
                      2D Pareto Status
                    </div>
                    <div className="font-mono-num mt-1 text-[14px] font-semibold text-[#0A0A0A]">
                      {inspectedRanked.is_pareto_optimal
                        ? "Pareto-Optimal"
                        : "Dominated"}
                    </div>
                  </div>
                </div>
              )}

              {/* Full Verified Property Table */}
              <div className="divide-y divide-[#E4E4E7] border-y border-[#E4E4E7] text-[12.5px]">
                {[
                  ["Density (ρ)", `${inspectedMaterial.density_g_cm3} g/cm³`],
                  [
                    "Young's Modulus (E)",
                    `${inspectedMaterial.youngs_modulus_gpa} GPa`,
                  ],
                  [
                    "Yield / Allowable Strength (σ_y)",
                    `${inspectedMaterial.yield_strength_mpa} MPa`,
                  ],
                  [
                    "Elongation at Break (ε)",
                    `${inspectedMaterial.elongation_at_break_pct}%`,
                  ],
                  [
                    "Fracture Toughness (K_Ic)",
                    `${inspectedMaterial.fracture_toughness_mpa_m05} MPa·m^0.5`,
                  ],
                  [
                    "Max Continuous Service Temp",
                    `${inspectedMaterial.max_service_temp_c} °C`,
                  ],
                  [
                    "Melting Point / Tg",
                    `${inspectedMaterial.melting_or_tg_c} °C`,
                  ],
                  [
                    "Electrical Conductivity (σ_e)",
                    `${inspectedMaterial.electrical_conductivity_ms_m} MS/m`,
                  ],
                  [
                    "Thermal Conductivity (k)",
                    `${inspectedMaterial.thermal_conductivity_w_mk} W/m·K`,
                  ],
                  [
                    "Electrical / RF Behavior",
                    inspectedMaterial.is_electrically_conductive
                      ? "Conductive (RF-Attenuating)"
                      : "Non-Conductive (RF-Transparent)",
                  ],
                  [
                    "Unit Material Cost",
                    `₹${inspectedMaterial.cost_inr_per_kg.toLocaleString("en-IN")}/kg`,
                  ],
                  [
                    "Machinability Rating",
                    `${inspectedMaterial.machinability_1_to_5} / 5`,
                  ],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between py-2.5"
                  >
                    <span className="text-[#52525B]">{k}</span>
                    <span className="font-mono-num font-medium text-[#0A0A0A]">
                      {v}
                    </span>
                  </div>
                ))}
              </div>

              {/* Manufacturing Processes */}
              <div className="space-y-2">
                <div className="font-mono-num text-[10.5px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                  Supported Manufacturing Processes
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {inspectedMaterial.processes.map((proc) => (
                    <span
                      key={proc}
                      className="font-mono-num rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] px-2 py-1 text-[11px] text-[#0A0A0A]"
                    >
                      {proc}
                    </span>
                  ))}
                </div>
              </div>

              {/* Known Pitfalls */}
              <div className="space-y-2">
                <div className="font-mono-num text-[10.5px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                  Known Engineering Pitfalls
                </div>
                <ul className="space-y-2 text-[12.5px] leading-[1.55] text-[#52525B]">
                  {inspectedMaterial.known_pitfalls.map((pitfall, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0A0A0A]" />
                      <span>{pitfall}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Typical Aerospace / UAV Use Cases */}
              {inspectedMaterial.uav_use_cases.length > 0 && (
                <div className="space-y-2">
                  <div className="font-mono-num text-[10.5px] font-medium tracking-[0.06em] text-[#71717A] uppercase">
                    Verified Aerospace / UAV Use Cases
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedMaterial.uav_use_cases.map((useCase) => (
                      <span
                        key={useCase}
                        className="rounded-[4px] border border-[#E4E4E7] bg-white px-2 py-1 text-[11.5px] text-[#52525B]"
                      >
                        {useCase}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Clean Footer */}
        <div className="flex items-center justify-between border-t border-[#E4E4E7] bg-[#FAFAFA] px-8 py-4 text-[12px]">
          <span className="font-mono-num text-[#71717A]">
            {openTab === "disqualified"
              ? `Showing ${filteredDq.length} of ${disqualified.length} disqualified · ${trace.objective_label}`
              : `${trace.passing_count} passing · ${trace.pareto_count} Pareto-optimal`}
          </span>

          {openTab === "disqualified" ? (
            <button
              type="button"
              onClick={() => onChangeTab("compare")}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#0A0A0A] px-3.5 py-2 text-[12px] font-medium text-white transition hover:bg-[#27272A]"
            >
              Switch to Side-by-Side Compare ({effectiveCompareRows.length})
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-[4px] border border-[#E4E4E7] bg-white px-3.5 py-1.5 font-medium text-[#0A0A0A] hover:border-[#0A0A0A]"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

interface CompareMetricRowProps {
  label: string;
  rows: RankedMaterial[];
  getValue: (row: RankedMaterial) => number;
  format: (val: number) => string;
  direction: "max" | "min";
}

function CompareMetricRow({
  label,
  rows,
  getValue,
  format,
  direction,
}: CompareMetricRowProps) {
  const vals = rows.map(getValue);
  const best = direction === "max" ? Math.max(...vals) : Math.min(...vals);

  return (
    <tr>
      <td className="py-2.5 pr-3 text-[#52525B]">{label}</td>
      {rows.map((r) => {
        const v = getValue(r);
        const isBest = Math.abs(v - best) < 1e-9;
        return (
          <td
            key={r.material.id}
            className={`font-mono-num border-l border-[#E4E4E7] py-2.5 px-3 text-[12px] ${
              isBest ? "font-semibold text-[#0A0A0A]" : "text-[#52525B]"
            }`}
          >
            {format(v)}
          </td>
        );
      })}
    </tr>
  );
}

function CategoryLeadersGrid({
  categoryLeaders,
  passingCount,
}: {
  categoryLeaders: CategoryLeadersSummary;
  passingCount: number;
}) {
  const cols = [
    {
      key: "stress",
      title: `STRESS LIMIT (${categoryLeaders.stress_limit.unit})`,
      entries: categoryLeaders.stress_limit.entries,
    },
    {
      key: "ductility",
      title: "DUCTILITY / IMPACT",
      entries: categoryLeaders.ductility_impact.entries,
    },
    {
      key: "ashby",
      title: "ACTIVE ASHBY OBJECTIVE",
      entries: categoryLeaders.stiffness_to_weight.entries,
    },
    {
      key: "thermal",
      title: `THERMAL LIMIT (${categoryLeaders.thermal_limit.unit})`,
      entries: categoryLeaders.thermal_limit.entries,
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">
          Independent Single-Property Leaders
        </h3>
        <p className="mt-0.5 text-[12px] text-[#71717A]">
          Extremes across all {passingCount} passing candidates (independent of
          weighted TOPSIS rank).
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[#E4E4E7]">
        {cols.map((col, idx) => (
          <div
            key={col.key}
            className={`space-y-2.5 ${idx > 0 ? "lg:pl-4" : ""} ${idx < 3 ? "lg:pr-4" : ""}`}
          >
            <div className="font-mono-num text-[10px] font-semibold tracking-[0.06em] text-[#71717A] uppercase">
              {col.title}
            </div>
            {col.entries.length === 0 ? (
              <p className="text-[11.5px] text-[#A1A1AA]">No passing items</p>
            ) : (
              <ol className="space-y-2">
                {col.entries.map((entry) => (
                  <li
                    key={entry.material_id}
                    className={`font-mono-num text-[11.5px] leading-[1.45] ${
                      entry.rank === 1
                        ? "font-semibold text-[#0A0A0A]"
                        : "text-[#52525B]"
                    }`}
                  >
                    #{entry.rank} {entry.material_name.split(" (")[0]}{" "}
                    <span className="block text-[10.5px] text-[#71717A]">
                      {entry.metric_display}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
