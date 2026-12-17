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
    <section className="rounded-[4px] border border-[#D4D3CC] bg-[#F7F6F2] p-4 transition-colors dark:border-[#282E38] dark:bg-[#13161B]">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#D4D3CC] pb-3 dark:border-[#282E38]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="font-display text-[14px] font-bold tracking-[0.02em] text-[#111214] uppercase dark:text-[#F3F4F6]">
            Grounded Engineering Briefing
          </h2>
          <span className="font-mono-num rounded-[3px] border border-[#D4D3CC] bg-[#EAE9E3] px-2 py-0.5 text-[9.5px] tracking-[0.04em] text-[#57585C] uppercase dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB]">
            Derived from Deterministic Engine JSON · #{trace.input_hash}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="font-mono-num inline-flex h-7 items-center gap-1.5 rounded-[3px] border border-[#D4D3CC] bg-white px-2.5 text-[10.5px] font-semibold text-[#57585C] uppercase transition hover:border-[#111214] hover:text-[#111214] active:scale-[0.97] disabled:opacity-50 dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#9AA0AB] dark:hover:border-[#9AA0AB] dark:hover:text-[#F3F4F6]"
        >
          <RefreshCw
            className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`}
          />
          {isLoading ? "Updating..." : "Refresh"}
        </button>
      </div>

      {isLoading && !briefing ? (
        <div className="font-mono-num py-3 text-[11.5px] text-[#57585C] dark:text-[#9AA0AB]">
          Synthesizing grounded trade-off briefing from deterministic engine output...
        </div>
      ) : briefing ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[#D4D3CC] dark:md:divide-[#282E38]">
          {/* Left Column: Why #1 Won & Key Trade-Offs */}
          <div className="space-y-2.5 md:pr-6">
            <h3 className="font-mono-num text-[11px] font-bold tracking-[0.05em] text-[#111214] uppercase dark:text-[#F3F4F6]">
              Why #1 Won &amp; Key Trade-Offs
            </h3>
            <p className="text-[13px] font-semibold text-[#111214] dark:text-[#F3F4F6]">
              {briefing.headline}
            </p>
            <p className="text-[12.5px] leading-[1.6] text-[#57585C] dark:text-[#B4BAC5]">
              {briefing.winner_verdict}
            </p>
            <p className="text-[12.5px] leading-[1.6] text-[#57585C] dark:text-[#B4BAC5]">
              {briefing.runner_up_comparison}
            </p>
            <div className="border-t border-[#D4D3CC] pt-2.5 text-[11.5px] leading-[1.55] text-[#57585C] dark:border-[#282E38] dark:text-[#9AA0AB]">
              <span className="font-semibold text-[#111214] dark:text-[#F3F4F6]">
                Single-Axis Extremes:{" "}
              </span>
              {briefing.category_insight}
            </div>
            <div className="text-[11.5px] leading-[1.55] text-[#57585C] dark:text-[#9AA0AB]">
              <span className="font-semibold text-[#111214] dark:text-[#F3F4F6]">
                Screening Summary:{" "}
              </span>
              {briefing.disqualification_note}
            </div>
          </div>

          {/* Right Column: Verified Pitfalls & 3-Point Validation Checklist */}
          <div className="space-y-3 md:pl-6">
            <h3 className="font-mono-num text-[11px] font-bold tracking-[0.05em] text-[#111214] uppercase dark:text-[#F3F4F6]">
              Verified Pitfalls &amp; 3-Point Validation Checklist
            </h3>

            <ul className="space-y-2 text-[12px] leading-[1.55] text-[#57585C] dark:text-[#B4BAC5]">
              {briefing.pitfall_warnings.map((warning, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-[1px] bg-[#FF4D00]" />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>

            {briefing.validation_checklist &&
              briefing.validation_checklist.length > 0 && (
                <ol className="space-y-2 border-t border-[#D4D3CC] pt-3 dark:border-[#282E38]">
                  {briefing.validation_checklist.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-baseline gap-2 text-[12px] leading-[1.5] text-[#111214] dark:text-[#E5E7EB]"
                    >
                      <span className="font-mono-num shrink-0 text-[10.5px] font-bold text-[#FF4D00]">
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
