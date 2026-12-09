import { ArrowUpRight } from "lucide-react";
import type { AuditTrace } from "../engine";

interface StatusStripProps {
  trace: AuditTrace;
  aiConfigured: boolean;
  aiModel: string | null;
  compareCount: number;
  onOpenDisqualified: () => void;
  onOpenCompare: () => void;
  onOpenCategoryLeaders: () => void;
}

export function StatusStrip({
  trace,
  aiConfigured,
  aiModel,
  compareCount,
  onOpenDisqualified,
  onOpenCompare,
  onOpenCategoryLeaders,
}: StatusStripProps) {
  return (
    <header className="space-y-3 border-b border-[#E4E4E7] pb-5">
      {/* Row 1: Deterministic KPI Counters & Active Ashby Equation */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        <span className="font-mono-num font-semibold text-[#0A0A0A]">
          {trace.passing_count} Passing
        </span>

        <span className="text-[#D4D4D8]">|</span>

        <button
          type="button"
          onClick={onOpenDisqualified}
          className="font-mono-num inline-flex items-center gap-1 font-medium text-[#52525B] underline decoration-[#D4D4D8] underline-offset-4 transition hover:text-[#0A0A0A] hover:decoration-[#0A0A0A]"
        >
          {trace.disqualified_count} Disqualified
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>

        <span className="text-[#D4D4D8]">|</span>

        <span className="font-mono-num font-medium text-[#0A0A0A]">
          {trace.pareto_count} Pareto-Optimal
        </span>

        <span className="text-[#D4D4D8]">|</span>

        <span className="font-mono-num rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] px-2.5 py-0.5 text-[11.5px] text-[#0A0A0A]">
          {trace.formula_string}{" "}
          <span className="text-[#71717A]">[{trace.formula_unit}]</span>
        </span>
      </div>

      {/* Row 2: Engine Mode Pill + Secondary Drawer Triggers */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] px-2.5 py-1 text-[11px] text-[#0A0A0A]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                aiConfigured ? "bg-[#0A0A0A]" : "bg-[#A1A1AA]"
              }`}
            />
            {aiConfigured
              ? `Engine: Live Gemini (${aiModel || "gemini-2.5-flash"})`
              : "Engine: Offline Deterministic"}
          </span>

          <button
            type="button"
            onClick={onOpenCategoryLeaders}
            className="rounded-[4px] px-2.5 py-1 text-[12px] font-medium text-[#52525B] transition hover:bg-[#F4F4F5] hover:text-[#0A0A0A]"
          >
            Category Leaders
          </button>

          <button
            type="button"
            onClick={onOpenCompare}
            className={`rounded-[4px] border px-2.5 py-1 text-[12px] font-medium transition ${
              compareCount > 0
                ? "border-[#0A0A0A] bg-white text-[#0A0A0A] hover:bg-[#F7F7F8]"
                : "border-[#E4E4E7] bg-white text-[#52525B] hover:border-[#A1A1AA] hover:text-[#0A0A0A]"
            }`}
          >
            Compare ({compareCount})
          </button>
        </div>

        <span className="font-mono-num text-[10.5px] text-[#71717A]">
          {trace.objective_label} · #{trace.input_hash}
        </span>
      </div>
    </header>
  );
}
