import { useRef } from "react";
import { Download, Moon, Printer, Sun, Upload } from "lucide-react";

export type VivaPresetId =
  | "rotor_arm_demo"
  | "thermal_mount_demo"
  | "water_pipe_demo"
  | "cable_230w_demo";

export interface VivaPresetItem {
  id: VivaPresetId;
  code: string;
  label: string;
  hint: string;
}

export const VIVA_DEMO_PRESETS: VivaPresetItem[] = [
  {
    id: "rotor_arm_demo",
    code: "01",
    label: "Rotor Arm",
    hint: "Hollow CFRP T700S vs ABS cantilever boom @ 380 N",
  },
  {
    id: "thermal_mount_demo",
    code: "02",
    label: "Thermal Mount",
    hint: "4-bolt firewall mount: Ti-6Al-4V vs CFRP @ 185 °C",
  },
  {
    id: "water_pipe_demo",
    code: "03",
    label: "Water Pipe",
    hint: "Pressurized pipe: Al 6061-T6 vs Rigid PVC (hoop expansion)",
  },
  {
    id: "cable_230w_demo",
    code: "04",
    label: "230W Cable",
    hint: "Copper C11000 vs Al 1350-H19 · Joule loss & CFRP gate",
  },
];

interface TopInstrumentHeaderProps {
  activePresetId: VivaPresetId | null;
  onSelectPreset: (presetId: VivaPresetId) => void;
  onUploadFile: (file: File) => void;
  onExportStl: () => void;
  onPrintDossier: () => void;
  isSolvingFea: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function TopInstrumentHeader({
  activePresetId,
  onSelectPreset,
  onUploadFile,
  onExportStl,
  onPrintDossier,
  isSolvingFea,
  theme,
  onToggleTheme,
}: TopInstrumentHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="no-print sticky top-0 z-30 flex min-h-[54px] flex-wrap items-center justify-between gap-2.5 border-b border-[#D4D3CC] bg-[#F2F1EC]/95 px-4 py-2 backdrop-blur-md transition-colors dark:border-[#282E38] dark:bg-[#0C0E11]/95">
      {/* Brand Mark */}
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#FF4D00] shadow-[0_0_0_2px_rgba(255,77,0,0.22)]" />
        <span className="font-display text-[14px] font-bold tracking-[0.04em] text-[#111214] uppercase dark:text-[#F3F4F6]">
          AEROMAT <span className="text-[#57585C] dark:text-[#6B7280]">//</span>{" "}
          FEA MATERIALS LAB
        </span>
      </div>

      {/* 4 One-Click Demo Presets */}
      <nav
        aria-label="Engineering Demo Presets"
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
              className={`font-mono-num inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[3px] border px-2.5 text-[11px] font-medium transition duration-150 active:scale-[0.97] ${
                active
                  ? "border-[#FF4D00] bg-white font-semibold text-[#111214] shadow-[inset_0_-2px_0_0_#FF4D00] dark:bg-[#191D24] dark:text-[#F3F4F6]"
                  : "border-[#D4D3CC] bg-[#EAE9E3] text-[#57585C] hover:border-[#111214]/40 hover:bg-white hover:text-[#111214] dark:border-[#282E38] dark:bg-[#13161B] dark:text-[#9AA0AB] dark:hover:border-[#4B5563] dark:hover:bg-[#1E232C] dark:hover:text-[#F3F4F6]"
              }`}
            >
              <span
                className={
                  active
                    ? "font-bold text-[#FF4D00]"
                    : "text-[#8A8B8E] dark:text-[#6B7280]"
                }
              >
                {preset.code}
              </span>
              <span>{preset.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Primary Upload .STL/.OBJ + Engine Status + Theme + Export/Print */}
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
          className="font-mono-num inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#FF4D00] px-2.5 text-[11px] font-bold tracking-[0.03em] text-white transition duration-150 hover:bg-[#E04400] active:scale-[0.97]"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload .STL / .OBJ
        </button>

        <span className="font-mono-num hidden h-8 items-center gap-1.5 rounded-[3px] bg-[#111214] px-2.5 text-[10px] font-semibold tracking-[0.04em] text-[#F2F1EC] uppercase dark:border dark:border-[#282E38] dark:bg-[#13161B] 2xl:inline-flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isSolvingFea ? "animate-pulse bg-[#F59E0B]" : "bg-[#10B981]"
            }`}
          />
          {isSolvingFea
            ? "ENGINE: HEX8 SOLVING..."
            : "ENGINE: PHYSICS-FEA · READY"}
        </span>

        <button
          type="button"
          onClick={onExportStl}
          className="font-mono-num inline-flex h-8 items-center gap-1.5 rounded-[3px] border border-[#111214]/25 bg-white px-2.5 text-[11px] font-semibold text-[#111214] transition duration-150 hover:border-[#111214] hover:bg-[#EAE9E3] active:scale-[0.97] dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:hover:border-[#4B5563] dark:hover:bg-[#1E232C]"
        >
          <Download className="h-3.5 w-3.5" />
          Export .STL
        </button>

        <button
          type="button"
          onClick={onPrintDossier}
          className="font-mono-num inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-[#111214] px-2.5 text-[11px] font-semibold text-[#F2F1EC] transition duration-150 hover:bg-[#27282C] active:scale-[0.97] dark:border dark:border-[#282E38] dark:bg-[#1E232C] dark:text-[#F3F4F6] dark:hover:border-[#FF4D00] dark:hover:text-white"
        >
          <Printer className="h-3.5 w-3.5" />
          Print Report
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label={
            theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
          }
          className="inline-flex h-8 w-8 items-center justify-center rounded-[3px] border border-[#D4D3CC] bg-white text-[#111214] transition duration-150 hover:border-[#111214] hover:bg-[#EAE9E3] active:scale-95 dark:border-[#282E38] dark:bg-[#191D24] dark:text-[#F3F4F6] dark:hover:border-[#FF4D00] dark:hover:text-[#FF5A14]"
        >
          {theme === "dark" ? (
            <Sun className="h-3.5 w-3.5" />
          ) : (
            <Moon className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
}
