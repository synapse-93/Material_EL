import { ArrowUpRight } from "lucide-react";
import type { AuditTrace } from "../engine";

interface StatusStripProps {
  trace: AuditTrace;
  compareCount: number;
  onOpenDisqualified: () => void;
  onOpenCompare: () => void;
  onOpenCategoryLeaders: () => void;
}

export function StatusStrip({
  trace,
  compareCount,
  onOpenDisqualified,
  onOpenCompare,
  onOpenCategoryLeaders,
}: StatusStripProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#D4D3CC] bg-[#E9E8E2] px-3.5 py-2 text-[12px]">
      {/* Left Deterministic Gate Metrics */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono-num font-bold text-[#111214]">
          {trace.passing_count} PASSING
        </span>
        <span className="text-[#B6B5AE]">|</span>
        <button
          type="button"
          onClick={onOpenDisqualified}
          className="font-mono-num inline-flex items-center gap-1 font-semibold text-[#B91C1C] underline decoration-[#B91C1C]/40 underline-offset-4 transition hover:decoration-[#B91C1C] active:scale-[0.98]"
        >
          {trace.disqualified_count} DISQUALIFIED
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
        <span className="text-[#B6B5AE]">|</span>
        <span className="font-mono-num font-semibold text-[#111214]">
          {trace.pareto_count} PARETO
        </span>
        <span className="text-[#B6B5AE]">|</span>
        <span className="font-mono-num rounded-[2px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 py-0.5 text-[11px] font-medium text-[#111214]">
          {trace.formula_string}{" "}
          <span className="text-[#57585C]">[{trace.formula_unit}]</span>
        </span>
      </div>

      {/* Right Drawer Triggers */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenCategoryLeaders}
          className="font-mono-num rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 py-1 text-[10.5px] font-semibold text-[#57585C] uppercase transition hover:border-[#111214] hover:text-[#111214] active:scale-[0.97]"
        >
          Category Leaders
        </button>
        <button
          type="button"
          onClick={onOpenCompare}
          className={`font-mono-num rounded-[3px] border px-2.5 py-1 text-[10.5px] font-semibold uppercase transition active:scale-[0.97] ${
            compareCount > 0
              ? "border-[#FF4D00] bg-[#FF4D00] text-white"
              : "border-[#D4D3CC] bg-[#F7F6F2] text-[#111214] hover:border-[#111214]"
          }`}
        >
          Compare ({compareCount})
        </button>
      </div>
    </div>
  );
}
