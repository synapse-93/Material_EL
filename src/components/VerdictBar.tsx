import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  XCircle,
} from "lucide-react";
import type { DisqualifiedMaterial, UAVComponentProfile } from "../engine";

interface VerdictBarProps {
  component: UAVComponentProfile;
  passedCount: number;
  disqualified: DisqualifiedMaterial[];
  paretoCount: number;
  totalCatalog: number;
}

export function VerdictBar({
  component,
  passedCount,
  disqualified,
  paretoCount,
  totalCatalog,
}: VerdictBarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [filterQuery, setFilterQuery] = useState("");

  const filteredDisqualified = disqualified.filter((d) => {
    if (!filterQuery.trim()) return true;
    const q = filterQuery.toLowerCase();
    return (
      d.material.name.toLowerCase().includes(q) ||
      d.material.category.toLowerCase().includes(q) ||
      d.reasons.some((r) => r.toLowerCase().includes(q))
    );
  });

  return (
    <div className="rounded border border-slate-800 bg-slate-900/90">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span className="font-mono-num text-sm font-bold text-emerald-300">
              {passedCount}
            </span>
            <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              Passing
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 text-rose-400" />
            <span className="font-mono-num text-sm font-bold text-rose-300">
              {disqualified.length}
            </span>
            <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              Disqualified
            </span>
          </div>

          <div className="h-4 w-px bg-slate-800" />

          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <span className="font-mono-num text-sm font-bold text-amber-300">
              {paretoCount}
            </span>
            <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              Pareto-Optimal
            </span>
          </div>

          <div className="hidden h-4 w-px bg-slate-800 xl:block" />

          <div className="hidden items-center gap-2 text-xs text-slate-400 xl:flex">
            <span className="text-slate-500">Catalog:</span>
            <span className="font-mono-num text-slate-200">
              {totalCatalog} materials
            </span>
            <span className="text-slate-600">·</span>
            <span className="font-mono-num text-sky-300">
              {component.ashby_formula_label}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-semibold tracking-wide transition ${
            disqualified.length > 0
              ? "border-rose-500/40 bg-rose-950/40 text-rose-200 hover:bg-rose-950/70"
              : "border-slate-700 bg-slate-950 text-slate-400"
          }`}
        >
          Won&apos;t Work / Disqualified ({disqualified.length})
          {drawerOpen ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Collapsible Disqualified Engineering Drawer */}
      {drawerOpen && (
        <div className="border-t border-slate-800 bg-slate-950/90 p-4">
          {disqualified.length === 0 ? (
            <p className="text-xs text-slate-400">
              Zero materials disqualified under the current hard constraints.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-400">
                  Hard-gate eliminations applied prior to TOPSIS normalization.
                </p>
                <input
                  type="text"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  placeholder="Filter by name, family, or failure reason..."
                  className="w-64 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
                {filteredDisqualified.map(({ material, reasons }) => (
                  <div
                    key={material.id}
                    className="rounded border border-rose-900/50 bg-slate-900/90 p-2.5"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100">
                        {material.name}
                      </span>
                      <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400">
                        {material.category}
                      </span>
                    </div>
                    <ul className="space-y-1">
                      {reasons.map((reason, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-1.5 text-[11px] leading-snug text-rose-300"
                        >
                          <span className="mt-0.5 text-rose-500">×</span>
                          <span>{reason}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
