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
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#D4D3CC] bg-[#E9E8E2] px-3.5 py-2 text-[12px] transition-colors dark:border-[#282E38] dark:bg-[#191D24]">
      {/* Left Deterministic Gate Metrics */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-mono-num font-bold text-[#111214] dark:text-[#F3F4F6]">
          {trace.passing_count} PASSING
        </span>
        <span className="text-[#B6B5AE] dark:text-[#374151]">|</span>
        <button
          type="button"
          onClick={onOpenDisqualified}
          className="font-mono-num inline-flex items-center gap-1 font-semibold text-[#B91C1C] underline decoration-[#B91C1C]/40 underline-offset-4 transition hover:decoration-[#B91C1C] active:scale-[0.98] dark:text-[#F87171] dark:decoration-[#F87171]/40 dark:hover:decoration-[#F87171]"
        >
          {trace.disqualified_count} DISQUALIFIED
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
        <span className="text-[#B6B5AE] dark:text-[#374151]">|</span>
        <span className="font-mono-num font-semibold text-[#111214] dark:text-[#F3F4F6]">
          {trace.pareto_count} PARETO
        </span>
        <span className="text-[#B6B5AE] dark:text-[#374151]">|</span>
        <span className="font-mono-num rounded-[2px] border border-[#D4D3CC] bg-[#F7F6F2] px-2 py-0.5 text-[11px] font-medium text-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6]">
          {trace.formula_string}{" "}
          <span className="text-[#57585C] dark:text-[#9AA0AB]">
            [{trace.formula_unit}]
          </span>
        </span>
      </div>

      {/* Right Drawer Triggers */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenCategoryLeaders}
          className="font-mono-num h-7 rounded-[3px] border border-[#D4D3CC] bg-[#F7F6F2] px-2.5 text-[10.5px] font-semibold text-[#57585C] uppercase transition hover:border-[#111214] hover:text-[#111214] active:scale-[0.97] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#9AA0AB] dark:hover:border-[#9AA0AB] dark:hover:text-[#F3F4F6]"
        >
          Category Leaders
        </button>
        <button
          type="button"
          onClick={onOpenCompare}
          className={`font-mono-num h-7 rounded-[3px] border px-2.5 text-[10.5px] font-semibold uppercase transition active:scale-[0.97] ${
            compareCount > 0
              ? "border-[#FF4D00] bg-[#FF4D00] text-white"
              : "border-[#D4D3CC] bg-[#F7F6F2] text-[#111214] hover:border-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#F3F4F6] dark:hover:border-[#FF4D00]"
          }`}
        >
          Compare ({compareCount})
        </button>
      </div>
    </div>
  );
}
