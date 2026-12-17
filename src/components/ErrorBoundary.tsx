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
        <div className="flex min-h-screen items-center justify-center bg-[#F2F1EC] p-6 text-[#111214] dark:bg-[#0C0E11] dark:text-[#F3F4F6]">
          <div className="max-w-lg space-y-3 rounded-[4px] border border-[#FF4D00] bg-white p-6 dark:bg-[#13161B]">
            <div className="font-mono-num text-[11px] font-bold tracking-[0.06em] text-[#FF4D00] uppercase">
              AEROMAT // RUNTIME DIAGNOSTIC
            </div>
            <h1 className="font-display text-[18px] font-bold">
              A rendering error interrupted the workbench
            </h1>
            <pre className="font-mono-num overflow-x-auto rounded-[3px] bg-[#0F1114] p-3 text-[11px] text-[#FCA5A5]">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-mono-num rounded-[3px] bg-[#111214] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#FF4D00]"
            >
              Reload Workbench
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
