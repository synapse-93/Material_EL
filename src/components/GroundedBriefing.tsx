import { RefreshCw } from "lucide-react";
import type { AuditTrace } from "../engine";
import type { TradeoffBriefingResponse } from "../lib/api";

interface GroundedBriefingProps {
  trace: AuditTrace;
  briefing: TradeoffBriefingResponse | null;
  isLoading: boolean;
  onRefresh: () => void;
}

export function GroundedBriefing({
  trace,
  briefing,
  isLoading,
  onRefresh,
}: GroundedBriefingProps) {
  return (
    <section className="space-y-5 border-t border-[#E4E4E7] pt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[#0A0A0A]">
            Grounded Engineering Briefing
          </h2>
          <span className="font-mono-num rounded-[4px] border border-[#E4E4E7] bg-[#F7F7F8] px-2 py-0.5 text-[10px] tracking-[0.04em] text-[#71717A] uppercase">
            Derived from Deterministic Engine JSON · #{trace.input_hash}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#E4E4E7] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#52525B] transition hover:border-[#0A0A0A] hover:text-[#0A0A0A] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`}
          />
          {isLoading ? "Updating..." : "Refresh"}
        </button>
      </div>

      {isLoading && !briefing ? (
        <div className="font-mono-num py-4 text-[12px] text-[#71717A]">
          Synthesizing strictly grounded trade-off briefing from deterministic
          engine output...
        </div>
      ) : briefing ? (
        <div className="grid grid-cols-1 gap-8 border-t border-[#E4E4E7] pt-6 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[#E4E4E7]">
          {/* Left Column: Why #1 Won & Key Trade-Offs */}
          <div className="space-y-3 md:pr-8">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">
              Why #1 Won &amp; Key Trade-Offs
            </h3>
            <p className="text-[13px] font-medium text-[#0A0A0A]">
              {briefing.headline}
            </p>
            <p className="text-[13px] leading-[1.6] text-[#52525B]">
              {briefing.winner_verdict}
            </p>
            <p className="text-[13px] leading-[1.6] text-[#52525B]">
              {briefing.runner_up_comparison}
            </p>
            <div className="border-t border-[#E4E4E7] pt-3 text-[12px] leading-[1.55] text-[#71717A]">
              <span className="font-semibold text-[#0A0A0A]">
                Single-Axis Extremes:{" "}
              </span>
              {briefing.category_insight}
            </div>
            <div className="text-[12px] leading-[1.55] text-[#71717A]">
              <span className="font-semibold text-[#0A0A0A]">
                Screening Summary:{" "}
              </span>
              {briefing.disqualification_note}
            </div>
          </div>

          {/* Right Column: Verified Pitfalls & 3-Point Validation Checklist */}
          <div className="space-y-4 md:pl-8">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[#0A0A0A]">
              Verified Pitfalls &amp; 3-Point Validation Checklist
            </h3>

            <ul className="space-y-2.5 text-[12.5px] leading-[1.55] text-[#52525B]">
              {briefing.pitfall_warnings.map((warning, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0A0A0A]" />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>

            {briefing.validation_checklist &&
              briefing.validation_checklist.length > 0 && (
                <ol className="space-y-2 border-t border-[#E4E4E7] pt-4">
                  {briefing.validation_checklist.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-baseline gap-2.5 text-[12px] leading-[1.5] text-[#0A0A0A]"
                    >
                      <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[#71717A]">
                        {String(idx + 1).padStart(2, "0")}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ol>
              )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
