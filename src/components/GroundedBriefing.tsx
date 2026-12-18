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
    <section className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-[17px] font-bold tracking-[-0.015em] text-[var(--ink-primary)]">
            Grounded Engineering Briefing
          </h2>
          <span className="font-mono-num rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10.5px] text-[var(--ink-muted)]">
            Audit #{trace.input_hash}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-[0.97] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`}
          />
          {isLoading ? "Updating…" : "Refresh"}
        </button>
      </div>

      {isLoading && !briefing ? (
        <div className="py-4 text-[13px] text-[var(--ink-muted)]">
          Synthesizing grounded engineering recommendation from deterministic
          engine results…
        </div>
      ) : briefing ? (
        <div className="grid grid-cols-1 gap-7 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[var(--border-hairline)]">
          <div className="space-y-3 md:pr-7">
            <h3 className="text-[13px] font-semibold text-[var(--accent)]">
              Why #1 Won &amp; Trade-Offs
            </h3>
            <p className="font-display text-[17px] font-semibold leading-snug text-[var(--ink-primary)]">
              {briefing.headline}
            </p>
            <p className="text-[13.5px] leading-[1.65] text-[var(--ink-secondary)]">
              {briefing.winner_verdict}
            </p>
            <p className="text-[13.5px] leading-[1.65] text-[var(--ink-secondary)]">
              {briefing.runner_up_comparison}
            </p>
            <div className="space-y-1.5 border-t border-[var(--border-hairline)] pt-3 text-[12.5px] leading-[1.6] text-[var(--ink-secondary)]">
              <div>
                <span className="font-semibold text-[var(--ink-primary)]">
                  Single-Axis Extremes:{" "}
                </span>
                {briefing.category_insight}
              </div>
              <div>
                <span className="font-semibold text-[var(--ink-primary)]">
                  Screening Summary:{" "}
                </span>
                {briefing.disqualification_note}
              </div>
            </div>
          </div>

          <div className="space-y-3.5 md:pl-7">
            <h3 className="text-[13px] font-semibold text-[var(--signal-amber)]">
              Verified Caveats &amp; Validation Checklist
            </h3>

            <ul className="space-y-2.5 text-[13px] leading-[1.6] text-[var(--ink-secondary)]">
              {briefing.pitfall_warnings.map((warning, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--signal-amber)]" />
                  <span>{warning}</span>
                </li>
              ))}
            </ul>

            {briefing.validation_checklist &&
              briefing.validation_checklist.length > 0 && (
                <ol className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3.5">
                  {briefing.validation_checklist.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-baseline gap-2.5 text-[13px] leading-[1.55] text-[var(--ink-primary)]"
                    >
                      <span className="font-mono-num shrink-0 text-[11.5px] font-bold text-[var(--accent)]">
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
