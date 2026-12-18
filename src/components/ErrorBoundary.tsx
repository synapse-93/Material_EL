import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { error: null };

  public static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AeroMat UI runtime error:", error, info.componentStack);
  }

  public render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6 text-[var(--ink-primary)]">
          <div className="max-w-lg space-y-3 rounded-[14px] border border-[var(--signal-rose)]/50 bg-[var(--bg-surface)] p-6">
            <div className="font-mono-num text-[11px] font-bold text-[var(--signal-rose)]">
              AeroMat · Runtime Diagnostic
            </div>
            <h1 className="font-display text-[19px] font-bold">
              A rendering error interrupted the workbench
            </h1>
            <pre className="font-mono-num overflow-x-auto rounded-[10px] bg-[#050810] p-3 text-[11px] text-[#FDA4AF]">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 rounded-full bg-[var(--accent)] px-4 text-[12.5px] font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
