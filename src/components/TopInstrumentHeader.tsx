import { Download, Printer } from "lucide-react";

export type VivaPresetId =
  | "rotor_snap"
  | "thermal_fail"
  | "drop_impact"
  | "rf_gate"
  | "cable_230w";

export interface VivaPresetItem {
  id: VivaPresetId;
  code: string;
  label: string;
  hint: string;
}

export const VIVA_DEMO_PRESETS: VivaPresetItem[] = [
  {
    id: "rotor_snap",
    code: "01",
    label: "Rotor Snap",
    hint: "CFRP T700S vs ABS @ 135 N, 25 °C",
  },
  {
    id: "thermal_fail",
    code: "02",
    label: "Thermal Fail",
    hint: "Ti-6Al-4V vs CFRP @ 70 N, 185 °C",
  },
  {
    id: "drop_impact",
    code: "03",
    label: "Drop Impact",
    hint: "Kevlar 49 vs Al 7075 @ 160 N, 25 °C",
  },
  {
    id: "rf_gate",
    code: "04",
    label: "RF Shield Gate",
    hint: "G10/FR-4 vs CFRP · Non-Conductive Gate",
  },
  {
    id: "cable_230w",
    code: "05",
    label: "230W Cable",
    hint: "Copper C11000 vs Al 1350 · Joule Loss",
  },
];

interface TopInstrumentHeaderProps {
  activePresetId: VivaPresetId | null;
  onSelectPreset: (presetId: VivaPresetId) => void;
  onExportStl: () => void;
  onPrintDossier: () => void;
}

export function TopInstrumentHeader({
  activePresetId,
  onSelectPreset,
  onExportStl,
  onPrintDossier,
}: TopInstrumentHeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 flex min-h-[52px] flex-wrap items-center justify-between gap-2 border-b border-[#D4D3CC] bg-[#F2F1EC]/95 px-4 py-1.5 backdrop-blur-sm">
      {/* Brand Mark */}
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D00] shadow-[0_0_0_2px_rgba(255,77,0,0.18)]" />
        <span className="font-display text-[14px] font-bold tracking-[0.04em] text-[#111214] uppercase">
          AEROMAT <span className="text-[#57585C]">//</span> STRUCTURAL LAB
        </span>
        <span className="font-mono-num hidden rounded-[2px] border border-[#D4D3CC] bg-[#E9E8E2] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#57585C] sm:inline">
          REV 4.2
        </span>
      </div>

      {/* 5 One-Click Viva Demo Preset Hardware Pills */}
      <nav
        aria-label="Viva Demo Presets"
        className="flex items-center gap-1 overflow-x-auto py-0.5"
      >
        {VIVA_DEMO_PRESETS.map((preset) => {
          const active = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset.id)}
              title={preset.hint}
              className={`font-mono-num inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-2.5 py-1 text-[11px] font-medium transition duration-150 active:scale-[0.97] ${
                active
                  ? "border-[#FF4D00] bg-white font-semibold text-[#111214] shadow-[inset_0_-2px_0_0_#FF4D00]"
                  : "border-[#D4D3CC] bg-[#EAE9E3] text-[#57585C] hover:border-[#111214]/40 hover:bg-white hover:text-[#111214]"
              }`}
            >
              <span
                className={
                  active ? "font-bold text-[#FF4D00]" : "text-[#8A8B8E]"
                }
              >
                {preset.code}
              </span>
              <span>{preset.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Telemetry Status Pill + Export / Print Triggers */}
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="font-mono-num hidden items-center gap-1.5 rounded-[3px] bg-[#111214] px-2.5 py-1 text-[10px] font-semibold tracking-[0.04em] text-[#F2F1EC] uppercase 2xl:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
          ENGINE: PHYSICS-FEA HYBRID · READY
        </span>

        <button
          type="button"
          onClick={onExportStl}
          className="font-mono-num inline-flex items-center gap-1.5 rounded-[3px] border border-[#111214]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111214] transition duration-150 hover:border-[#111214] hover:bg-[#EAE9E3] active:scale-[0.97]"
        >
          <Download className="h-3.5 w-3.5" />
          Export .STL
        </button>

        <button
          type="button"
          onClick={onPrintDossier}
          className="font-mono-num inline-flex items-center gap-1.5 rounded-[3px] bg-[#111214] px-2.5 py-1 text-[11px] font-semibold text-[#F2F1EC] transition duration-150 hover:bg-[#27282C] active:scale-[0.97]"
        >
          <Printer className="h-3.5 w-3.5" />
          Print Dossier
        </button>
      </div>
    </header>
  );
}
