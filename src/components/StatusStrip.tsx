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
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-[12.5px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
          {trace.passing_count}{" "}
          <span className="font-normal text-[var(--ink-secondary)]">passing</span>
        </span>
        <span className="h-3.5 w-px bg-[var(--border-hairline)]" />
        <button
          type="button"
          onClick={onOpenDisqualified}
          className="font-mono-num inline-flex items-center gap-1 font-semibold text-[var(--signal-rose)] underline decoration-[var(--signal-rose)]/40 underline-offset-4 transition hover:decoration-[var(--signal-rose)]"
        >
          {trace.disqualified_count} disqualified
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
        <span className="h-3.5 w-px bg-[var(--border-hairline)]" />
        <span className="font-mono-num font-semibold text-[var(--signal-amber)]">
          {trace.pareto_count}{" "}
          <span className="font-normal text-[var(--ink-secondary)]">Pareto</span>
        </span>
        <span className="h-3.5 w-px bg-[var(--border-hairline)]" />
        <span className="font-mono-num rounded-full bg-[var(--bg-subtle)] px-3 py-0.5 text-[11.5px] text-[var(--ink-primary)]">
          {trace.formula_string}{" "}
          <span className="text-[var(--ink-muted)]">[{trace.formula_unit}]</span>
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCategoryLeaders}
          className="h-8 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3.5 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
        >
          Category Leaders
        </button>
        <button
          type="button"
          onClick={onOpenCompare}
          className={`h-8 rounded-full border px-3.5 text-[12px] font-semibold transition active:scale-[0.97] ${
            compareCount > 0
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--accent)]"
          }`}
        >
          Compare ({compareCount})
        </button>
      </div>
    </div>
  );
}
