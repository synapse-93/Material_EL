import { useRef } from "react";
import {
  BarChart3,
  Box,
  Download,
  Moon,
  Printer,
  Sun,
  Upload,
} from "lucide-react";
import { AeroMatLogoMark } from "./LandingPage";

export type VivaPresetId =
  | "rotor_arm_demo"
  | "thermal_mount_demo"
  | "water_pipe_demo"
  | "cable_230w_demo";

export type StudioTab = "simulation" | "rankings";

export interface VivaPresetItem {
  id: VivaPresetId;
  label: string;
  hint: string;
}

export const VIVA_DEMO_PRESETS: VivaPresetItem[] = [
  {
    id: "rotor_arm_demo",
    label: "Rotor Arm",
    hint: "Hollow CFRP T700S vs ABS cantilever boom @ 380 N",
  },
  {
    id: "thermal_mount_demo",
    label: "Thermal Mount",
    hint: "4-bolt firewall mount: Ti-6Al-4V vs CFRP @ 185 °C",
  },
  {
    id: "water_pipe_demo",
    label: "Water Pipe",
    hint: "Pressurized pipe: PVC Sch-40 vs Al 6061-T6 (hoop expansion)",
  },
  {
    id: "cable_230w_demo",
    label: "230W Cable",
    hint: "Copper C11000 vs Al 1350-H19 · Joule loss & CFRP gate",
  },
];

interface TopInstrumentHeaderProps {
  studioTab: StudioTab;
  onChangeStudioTab: (tab: StudioTab) => void;
  passingCount: number;
  totalCount: number;
  onGoHome: () => void;
  onUploadFile: (file: File) => void;
  onExportStl: () => void;
  onPrintDossier: () => void;
  isSolvingFea: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function TopInstrumentHeader({
  studioTab,
  onChangeStudioTab,
  passingCount,
  totalCount,
  onGoHome,
  onUploadFile,
  onExportStl,
  onPrintDossier,
  isSolvingFea,
  theme,
  onToggleTheme,
}: TopInstrumentHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1520px] items-center justify-between gap-3 px-4 lg:px-6">
        {/* Left: Brand (returns to Landing) + Live Solver Dot */}
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onGoHome}
            title="Return to AeroMat overview"
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 transition hover:opacity-85 active:scale-[0.98]"
          >
            <AeroMatLogoMark />
            <span className="font-display text-[16px] font-bold tracking-[-0.02em] text-[var(--ink-primary)]">
              AeroMat
            </span>
          </button>

          <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />

          <span className="font-mono-num hidden items-center gap-2 text-[11.5px] text-[var(--ink-secondary)] sm:inline-flex">
            <span
              className={`h-2 w-2 rounded-full ${
                isSolvingFea
                  ? "animate-pulse bg-[var(--signal-amber)]"
                  : "bg-[var(--signal-emerald)]"
              }`}
            />
            {isSolvingFea ? "Solving Hex8 FEA…" : "Hex8 Solver Ready"}
          </span>
        </div>

        {/* Center: Clean 2-Workspace Tab Switcher */}
        <div
          role="tablist"
          aria-label="Studio Workspace View"
          className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={studioTab === "simulation"}
            onClick={() => onChangeStudioTab("simulation")}
            className={`inline-flex h-8 items-center gap-2 rounded-full px-4 text-[12.5px] font-semibold transition duration-150 ${
              studioTab === "simulation"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Box className="h-3.5 w-3.5" />
            <span>3D Stress Lab</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={studioTab === "rankings"}
            onClick={() => onChangeStudioTab("rankings")}
            className={`inline-flex h-8 items-center gap-2 rounded-full px-4 text-[12.5px] font-semibold transition duration-150 ${
              studioTab === "rankings"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Rankings &amp; Pareto</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.2 text-[10.5px] ${
                studioTab === "rankings"
                  ? "bg-black/15 text-[var(--accent-ink)]"
                  : "bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
              }`}
            >
              {passingCount}/{totalCount}
            </span>
          </button>
        </div>

        {/* Right: Single Upload CTA + Export/Print + Theme Toggle */}
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".stl,.obj"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadFile(file);
                e.target.value = "";
              }
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Upload any watertight 3D .STL or .OBJ model to simulate"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-3.5 text-[12px] font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-[var(--accent-ink)] active:scale-[0.97]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Upload 3D Mesh</span>
          </button>

          <button
            type="button"
            onClick={onExportStl}
            title="Export active 3D geometry as .STL"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-[0.97]"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Export .STL</span>
          </button>

          <button
            type="button"
            onClick={onPrintDossier}
            title="Print 1-page Lab Validation Report"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-95"
          >
            <Printer className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] active:scale-95"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
